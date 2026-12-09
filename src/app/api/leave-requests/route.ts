import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { getIstDateString } from '@/lib/date/ist';
import { sendLeaveApprovalOutlookEmail } from '@/lib/microsoft-graph';
import { buildLeaveApplicationText, formatLeaveDisplayDate } from '@/lib/leave-requests';
import { sendWebPushToUsers } from '@/lib/web-push';
import { getOutlookMailTemplate, renderMailTemplateString } from '@/lib/outlook-mail-templates';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';

export const dynamic = 'force-dynamic';

const GLOBAL_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST']);
const MANAGER_ROLES = new Set(['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'MANAGER', 'TL']);
const PRIMARY_HR_RECIPIENT = 'hr@mangotreetechnology.com';
const DEFAULT_CC_RECIPIENTS = ['gautam@mangotreetechnology.com'];
const DEFAULT_LEAVE_RECIPIENTS = [PRIMARY_HR_RECIPIENT, ...DEFAULT_CC_RECIPIENTS];

const createLeaveSchema = z.object({
  userId: z.string().trim().min(1).optional(),
  date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date'),
  leaveType: z.enum(['ABSENT', 'HALF_DAY']),
  reason: z.string().trim().max(500).nullable().optional(),
});

function resolvePortalBaseUrl(request: Request): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');

  const fwdHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  return new URL(request.url).origin;
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const monthParam = searchParams.get('month')?.trim();
    const userIdParam = searchParams.get('userId')?.trim();

    const currentUser = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          email: true,
          departmentId: true,
          role: { select: { name: true } },
          department: { select: { id: true, parentId: true } },
        },
      })
    );
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const roleName = (currentUser.role?.name || '').toUpperCase();
    const isDesignatedLeaveApprover = DEFAULT_LEAVE_RECIPIENTS.includes(
      (currentUser.email || '').trim().toLowerCase()
    );
    const hasGlobal = GLOBAL_ROLES.has(roleName) || roleName === 'HR' || isDesignatedLeaveApprover;
    const isManager = MANAGER_ROLES.has(roleName);

    const where: Record<string, unknown> = {};
    if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
      where.date = { startsWith: monthParam };
    }

    if (hasGlobal) {
      if (userIdParam) where.userId = userIdParam;
    } else if (roleName === 'SUPER_MANAGER') {
      const scope = await resolveExpandedUserDepartmentIds(currentUser.id);
      const deptIds = scope.allDepartmentIds;
      if (userIdParam && userIdParam !== currentUser.id) {
        where.userId = userIdParam;
      } else if (!userIdParam) {
        where.OR = [
          { userId: currentUser.id },
          ...(deptIds.length > 0 ? [{ user: { departmentId: { in: deptIds } } }] : []),
        ];
      } else {
        where.userId = currentUser.id;
      }
    } else if (isManager && currentUser.departmentId) {
      const rootDeptId = currentUser.department?.parentId || currentUser.departmentId;
      const depts = await prisma.department.findMany({
        where: { isActive: true, OR: [{ id: rootDeptId }, { parentId: rootDeptId }] },
        select: { id: true },
      });
      const deptIds = depts.map((d) => d.id);
      if (userIdParam && userIdParam !== currentUser.id) {
        where.userId = userIdParam;
      } else if (!userIdParam) {
        where.OR = [
          { userId: currentUser.id },
          { user: { departmentId: { in: deptIds } } },
        ];
      } else {
        where.userId = currentUser.id;
      }
    } else {
      where.userId = currentUser.id;
    }

    const leaveRequests = await withDbRetry(() =>
      prisma.leaveRequest.findMany({
        where,
        include: {
          user: { select: { id: true, name: true, email: true, department: { select: { name: true } } } },
          approver: { select: { id: true, name: true, email: true } },
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 200,
      })
    );

    return NextResponse.json(
      { leaveRequests },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Error fetching leave requests:', error);
    return NextResponse.json({ error: 'Failed to load leave requests' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createLeaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid leave request' },
        { status: 400 }
      );
    }

    const roleUpper = session.role.toUpperCase();
    const canActForOthers = GLOBAL_ROLES.has(roleUpper) || MANAGER_ROLES.has(roleUpper);
    const targetUserId = parsed.data.userId || session.userId;

    if (!canActForOthers && targetUserId !== session.userId) {
      return NextResponse.json({ error: 'You can only apply leave for yourself.' }, { status: 403 });
    }

    const todayIst = getIstDateString();
    if (parsed.data.date < todayIst) {
      return NextResponse.json({ error: 'Cannot plan leave for a past date.' }, { status: 400 });
    }

    const applicant = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: targetUserId },
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
          managerId: true,
          department: {
            select: {
              name: true,
              parent: { select: { name: true } },
            },
          },
          manager: {
            select: { id: true, name: true, email: true, status: true },
          },
        },
      })
    );

    if (!applicant || applicant.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Applicant account not found or inactive.' }, { status: 404 });
    }

    const leaveAppTemplate = await getOutlookMailTemplate('LEAVE_APPLICATION');

    // Collect Outlook recipients from Settings -> Mail (fallback to Reporting Manager if To list is empty)
    const configuredTo = leaveAppTemplate.toEmails.filter(Boolean);
    const toEmails =
      configuredTo.length > 0
        ? configuredTo
        : applicant.manager?.status === 'ACTIVE' && applicant.manager.email
          ? [applicant.manager.email.trim()]
          : [PRIMARY_HR_RECIPIENT];
    const toLowerSet = new Set(toEmails.map((e) => e.trim().toLowerCase()));

    const ccEmailMap = new Map<string, string>();
    const addCcEmail = (email?: string | null) => {
      const cleaned = email?.trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (toLowerSet.has(key)) return;
      if (!ccEmailMap.has(key)) {
        ccEmailMap.set(key, cleaned);
      }
    };

    for (const configuredCc of leaveAppTemplate.ccEmails) {
      addCcEmail(configuredCc);
    }

    if (leaveAppTemplate.includeManager && applicant.manager?.status === 'ACTIVE' && applicant.manager.email) {
      addCcEmail(applicant.manager.email);
    }

    if (process.env.LEAVE_APPROVER_EMAIL?.trim()) {
      for (const extraEmail of process.env.LEAVE_APPROVER_EMAIL.split(',')) {
        addCcEmail(extraEmail);
      }
    }

    // Resolve matching active portal users for in-portal notifications + fallback approverId
    const portalLookupEmails = Array.from(new Set([...toEmails, ...Array.from(ccEmailMap.values()), ...DEFAULT_LEAVE_RECIPIENTS]));
    const fixedApproverUsers = await withDbRetry(() =>
      prisma.user.findMany({
        where: {
          status: 'ACTIVE',
          OR: portalLookupEmails.map((email) => ({
            email: { equals: email, mode: 'insensitive' as const },
          })),
        },
        select: { id: true, name: true, email: true },
      })
    );

    const adminApprovers = await withDbRetry(() =>
      prisma.user.findMany({
        where: {
          status: 'ACTIVE',
          id: { not: applicant.id },
          role: { name: { in: ['ADMIN', 'SUPER_ADMIN', 'CEO'] } },
        },
        select: { id: true, name: true, email: true },
        take: 3,
      })
    );

    const primaryApprover =
      (applicant.manager && applicant.manager.status === 'ACTIVE' && applicant.manager.id !== applicant.id
        ? applicant.manager
        : null) ||
      fixedApproverUsers.find((u) => u.id !== applicant.id) ||
      adminApprovers[0] ||
      null;

    const approverUserIds = new Set<string>();
    if (applicant.manager?.status === 'ACTIVE' && applicant.manager.id !== applicant.id) {
      approverUserIds.add(applicant.manager.id);
    }
    for (const fixedUser of fixedApproverUsers) {
      if (fixedUser.id !== applicant.id) {
        approverUserIds.add(fixedUser.id);
      }
    }
    for (const adm of adminApprovers) {
      approverUserIds.add(adm.id);
    }

    const ccEmails = Array.from(ccEmailMap.values());
    const storedRecipientSummary = [...toEmails, ...ccEmails].join(', ');
    const approvalToken = randomBytes(32).toString('hex');

    const existingPending = await withDbRetry(() =>
      prisma.leaveRequest.findFirst({
        where: {
          userId: applicant.id,
          date: parsed.data.date,
          status: 'PENDING',
        },
      })
    );

    const leaveRecord = existingPending
      ? await withDbRetry(() =>
          prisma.leaveRequest.update({
            where: { id: existingPending.id },
            data: {
              leaveType: parsed.data.leaveType,
              reason: parsed.data.reason || null,
              approvalToken,
              approverId: primaryApprover?.id || null,
              approverEmail: storedRecipientSummary || null,
              emailSent: false,
              emailError: null,
            },
            include: {
              user: { select: { id: true, name: true, email: true, department: { select: { name: true } } } },
              approver: { select: { id: true, name: true, email: true } },
            },
          })
        )
      : await withDbRetry(() =>
          prisma.leaveRequest.create({
            data: {
              userId: applicant.id,
              date: parsed.data.date,
              leaveType: parsed.data.leaveType,
              reason: parsed.data.reason || null,
              status: 'PENDING',
              approvalToken,
              approverId: primaryApprover?.id || null,
              approverEmail: storedRecipientSummary || null,
            },
            include: {
              user: { select: { id: true, name: true, email: true, department: { select: { name: true } } } },
              approver: { select: { id: true, name: true, email: true } },
            },
          })
        );

    const baseUrl = resolvePortalBaseUrl(request);
    const approveUrl = `${baseUrl}/api/leave-requests/respond?token=${encodeURIComponent(approvalToken)}&decision=APPROVED`;
    const rejectUrl = `${baseUrl}/api/leave-requests/respond?token=${encodeURIComponent(approvalToken)}&decision=REJECTED`;

    const deptLabel = applicant.department?.parent
      ? `${applicant.department.parent.name} (${applicant.department.name})`
      : applicant.department?.name || 'General';

    const typeLabel = parsed.data.leaveType === 'HALF_DAY' ? 'Half Day Leave' : 'Full Day Leave';
    const leavePhrase = parsed.data.leaveType === 'HALF_DAY' ? 'half-day leave' : 'leave';
    const readableDate = formatLeaveDisplayDate(parsed.data.date);
    const trimmedReason = parsed.data.reason?.trim() || '';
    const templateVars = {
      '{{User Name}}': applicant.name,
      '{{User Email}}': applicant.email,
      '{{Department}}': deptLabel,
      '{{Leave Date}}': readableDate,
      '{{Leave Type}}': typeLabel,
      '{{Leave Phrase}}': leavePhrase,
      '{{Reason Clause}}': trimmedReason ? ` due to ${trimmedReason}` : '',
      '{{Reason}}': trimmedReason || 'Personal reason',
    };
    const configuredSender =
      leaveAppTemplate.fromMode === 'FIXED'
        ? leaveAppTemplate.fromEmail || applicant.email
        : applicant.email;

    const emailResult = leaveAppTemplate.isEnabled
      ? await sendLeaveApprovalOutlookEmail({
          senderEmail: configuredSender,
          senderName: applicant.name,
          replyToEmail: applicant.email,
          departmentName: deptLabel,
          recipientEmails: toEmails,
          ccEmails,
          leaveDate: parsed.data.date,
          leaveType: parsed.data.leaveType,
          reason: parsed.data.reason || null,
          approveUrl,
          rejectUrl,
          subjectOverride: renderMailTemplateString(leaveAppTemplate.subject, templateVars),
          bodyTextOverride: renderMailTemplateString(leaveAppTemplate.bodyTemplate, templateVars),
        })
      : { sent: false, configured: true, error: 'Outlook email disabled in Settings -> Mail.' };

    const finalLeave = await withDbRetry(() =>
      prisma.leaveRequest.update({
        where: { id: leaveRecord.id },
        data: {
          emailSent: emailResult.sent,
          emailError: emailResult.error || null,
        },
        include: {
          user: { select: { id: true, name: true, email: true, department: { select: { name: true } } } },
          approver: { select: { id: true, name: true, email: true } },
        },
      })
    );

    // Notify approvers inside portal Mail/Notifications + Desktop Web Push
    const formalMailBody = buildLeaveApplicationText({
      applicantName: applicant.name,
      leaveDate: parsed.data.date,
      leaveType: parsed.data.leaveType,
      reason: parsed.data.reason || null,
    });
    const approverList = Array.from(approverUserIds);
    if (approverList.length > 0) {
      await prisma.notification
        .createMany({
          data: approverList.map((approverUid) => ({
            userId: approverUid,
            senderId: applicant.id,
            senderName: applicant.name,
            title: `Leave Application: ${applicant.name} — ${readableDate} (${typeLabel})`,
            message: formalMailBody,
          })),
        })
        .catch(() => {});

      sendWebPushToUsers(approverList, {
        title: `Leave Request: ${applicant.name}`,
        body: `${typeLabel} on ${parsed.data.date}${parsed.data.reason ? ` — ${parsed.data.reason}` : ''}`,
        url: '/attendance',
        tag: `leave-request-${finalLeave.id}`,
      }).catch(() => {});
    }

    return NextResponse.json(
      {
        success: true,
        leaveRequest: finalLeave,
        emailSent: emailResult.sent,
        emailConfigured: emailResult.configured,
        emailError: emailResult.error || null,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error submitting leave request:', error);
    return NextResponse.json({ error: 'Failed to submit leave request' }, { status: 500 });
  }
}
