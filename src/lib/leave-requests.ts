import { prisma, withDbRetry } from '@/lib/db/prisma';
import { sendWebPushToUsers } from '@/lib/web-push';

export type LeaveDecision = 'APPROVED' | 'REJECTED';

export function formatLeaveDisplayDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00+05:30`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function buildLeaveApplicationText(params: {
  applicantName: string;
  leaveDate: string;
  leaveType: 'ABSENT' | 'HALF_DAY';
  reason?: string | null;
}): string {
  const readableDate = formatLeaveDisplayDate(params.leaveDate);
  const leaveLabel = params.leaveType === 'HALF_DAY' ? 'half-day leave' : 'leave';
  const cleanReason = params.reason?.trim();
  const reasonPart = cleanReason ? ` due to ${cleanReason}` : '';

  return [
    'Dear HR Team,',
    '',
    `I would like to formally request ${leaveLabel} for ${readableDate}${reasonPart}.`,
    '',
    'I kindly request you to review my application and grant approval for the requested leave. I will ensure that all my assigned responsibilities and priority tasks are appropriately managed to avoid any disruption to ongoing work.',
    '',
    'I would appreciate your confirmation regarding the approval of my leave request.',
    '',
    'Thank you for your consideration.',
    '',
    'Best Regards,',
    params.applicantName,
  ].join('\n');
}

export async function applyLeaveDecision(params: {
  leaveRequestId: string;
  decision: LeaveDecision;
  actorUserId?: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  decisionNote?: string | null;
}) {
  const { leaveRequestId, decision, actorUserId, actorName, actorEmail, decisionNote } = params;

  const existing = await withDbRetry(() =>
    prisma.leaveRequest.findUnique({
      where: { id: leaveRequestId },
      include: {
        user: { select: { id: true, name: true, email: true } },
        approver: { select: { id: true, name: true, email: true } },
      },
    })
  );

  if (!existing) {
    return null;
  }

  if (actorUserId && actorUserId === existing.userId) {
    return { leaveRequest: existing, attendance: null, alreadyDecided: false, selfApprovalBlocked: true as const };
  }

  if (existing.status === 'APPROVED' || existing.status === 'REJECTED') {
    return { leaveRequest: existing, attendance: null, alreadyDecided: true, selfApprovalBlocked: false as const };
  }

  const resolvedActorName = actorName?.trim() || existing.approver?.name || 'Approver';
  const readableDate = formatLeaveDisplayDate(existing.date);
  const leaveLabel = existing.leaveType === 'HALF_DAY' ? 'half-day leave' : 'leave';
  const isApproved = decision === 'APPROVED';
  const notifTitle = isApproved
    ? `✅ Your Leave is Approved — ${readableDate}`
    : `❌ Your Leave is Rejected — ${readableDate}`;
  const noteLine = decisionNote?.trim() ? `\nRemarks: ${decisionNote.trim()}` : '';
  const notifMessage = [
    `Dear ${existing.user.name},`,
    '',
    `Your ${leaveLabel} request for ${readableDate} has been ${isApproved ? 'approved' : 'declined'} by ${resolvedActorName}.${noteLine}`,
    '',
    isApproved
      ? 'Your Attendance Calendar has been updated accordingly.'
      : 'Please reach out to HR or your Reporting Manager if you need further clarification.',
    '',
    'Best Regards,',
    'HR Team',
  ].join('\n');

  const txResult = await withDbRetry(() =>
    prisma.$transaction(async (tx) => {
      const lockUpdate = await tx.leaveRequest.updateMany({
        where: { id: existing.id, status: 'PENDING' },
        data: {
          status: decision,
          approverId: actorUserId ?? existing.approverId,
          decisionNote: decisionNote?.trim() || null,
          decidedAt: new Date(),
        },
      });

      if (lockUpdate.count === 0) {
        return null;
      }

      const updatedLeave = await tx.leaveRequest.findUniqueOrThrow({
        where: { id: existing.id },
        include: {
          user: { select: { id: true, name: true, email: true } },
          approver: { select: { id: true, name: true, email: true } },
        },
      });

      let attendanceRecord = null;
      if (decision === 'APPROVED') {
        const leaveNote = existing.reason?.trim()
          ? `Leave Approved: ${existing.reason.trim()}`
          : 'Leave Approved';
        attendanceRecord = await tx.attendance.upsert({
          where: {
            userId_date: {
              userId: existing.userId,
              date: existing.date,
            },
          },
          create: {
            userId: existing.userId,
            date: existing.date,
            status: existing.leaveType,
            markedById: actorUserId || existing.approverId || existing.userId,
            note: leaveNote,
          },
          update: {
            status: existing.leaveType,
            markedById: actorUserId || existing.approverId || existing.userId,
            note: leaveNote,
          },
          include: {
            user: { select: { id: true, name: true, avatarUrl: true } },
          },
        });
      }

      await tx.notification.create({
        data: {
          userId: existing.userId,
          senderId: actorUserId || existing.approverId || null,
          senderName: resolvedActorName,
          recipientName: existing.user.name,
          title: notifTitle,
          message: notifMessage,
        },
      });

      return { updatedLeave, attendanceRecord };
    })
  );

  if (!txResult) {
    const latest = await withDbRetry(() =>
      prisma.leaveRequest.findUnique({
        where: { id: existing.id },
        include: {
          user: { select: { id: true, name: true, email: true } },
          approver: { select: { id: true, name: true, email: true } },
        },
      })
    );
    return {
      leaveRequest: latest || existing,
      attendance: null,
      alreadyDecided: true,
      selfApprovalBlocked: false as const,
    };
  }

  sendWebPushToUsers([existing.userId], {
    title: notifTitle,
    body: notifMessage,
    url: '/attendance',
    tag: `leave-decision-${existing.id}`,
  }).catch(() => {});

  // Send final confirmation email (with APPROVED / REJECTED badge and no action buttons) using Settings -> Mail template
  import('@/lib/outlook-mail-templates')
    .then(async ({ getOutlookMailTemplate, renderMailTemplateString }) => {
      const tmpl = await getOutlookMailTemplate('LEAVE_DECISION');
      if (!tmpl.isEnabled) return;

      const leavePhrase = existing.leaveType === 'HALF_DAY' ? 'half-day leave' : 'leave';
      const typeLabel = existing.leaveType === 'HALF_DAY' ? 'Half Day Leave' : 'Full Day Leave';
      const readableDate = formatLeaveDisplayDate(existing.date);
      const isApproved = decision === 'APPROVED';
      const remarksText = decisionNote?.trim() ? `Remarks: ${decisionNote.trim()}` : '';
      const templateVars = {
        '{{User Name}}': existing.user.name,
        '{{Approver Name}}': resolvedActorName,
        '{{Decision}}': isApproved ? 'Approved' : 'Rejected',
        '{{Leave Date}}': readableDate,
        '{{Leave Type}}': typeLabel,
        '{{Leave Phrase}}': leavePhrase,
        '{{Remarks}}': remarksText,
      };
      const senderEmail =
        tmpl.fromMode === 'FIXED'
          ? tmpl.fromEmail
          : actorEmail?.trim() || existing.approver?.email || existing.user.email;

      const { sendLeaveDecisionOutlookEmail } = await import('@/lib/microsoft-graph');
      await sendLeaveDecisionOutlookEmail({
        senderEmail,
        applicantEmail: existing.user.email,
        applicantName: existing.user.name,
        extraToEmails: tmpl.toEmails,
        ccEmails: tmpl.ccEmails,
        decision,
        approverName: resolvedActorName,
        leaveDate: existing.date,
        leaveType: existing.leaveType === 'HALF_DAY' ? 'HALF_DAY' : 'ABSENT',
        decisionNote: decisionNote?.trim() || null,
        subjectOverride: renderMailTemplateString(tmpl.subject, templateVars),
        bodyTextOverride: renderMailTemplateString(tmpl.bodyTemplate, templateVars),
      });
    })
    .catch(() => {});

  return {
    leaveRequest: txResult.updatedLeave,
    attendance: txResult.attendanceRecord,
    alreadyDecided: false,
    selfApprovalBlocked: false as const,
  };
}
