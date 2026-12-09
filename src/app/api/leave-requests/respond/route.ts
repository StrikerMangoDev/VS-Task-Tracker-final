import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { applyLeaveDecision, type LeaveDecision } from '@/lib/leave-requests';

export const dynamic = 'force-dynamic';

const APPROVER_ROLES = new Set([
  'ADMIN',
  'SUPER_ADMIN',
  'SUPERADMIN',
  'CEO',
  'HR',
  'SUPER_MANAGER',
  'DEPARTMENT_MANAGER',
  'MANAGER',
  'TL',
]);
const DESIGNATED_APPROVER_EMAILS = new Set([
  'hr@mangotreetechnology.com',
  'gautam@mangotreetechnology.com',
]);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHtmlPage(params: {
  title: string;
  heading: string;
  message: string;
  accentColor: string;
  badgeText: string;
  applicantName?: string;
  leaveDate?: string;
  leaveType?: string;
}) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0; font-family: 'Segoe UI', Arial, sans-serif; background: linear-gradient(135deg, #fbf5ea, #f1e2c8); min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px;">
  <div style="max-width: 460px; width: 100%; background: #ffffff; border-radius: 20px; border: 1px solid #e6d5b8; box-shadow: 0 20px 50px rgba(45, 22, 6, 0.14); overflow: hidden; text-align: center;">
    <div style="background: ${params.accentColor}; color: #fff; padding: 24px 20px;">
      <div style="display: inline-block; background: rgba(255,255,255,0.2); padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 800; letter-spacing: 0.8px; text-transform: uppercase;">
        ${escapeHtml(params.badgeText)}
      </div>
      <h1 style="margin: 12px 0 0; font-size: 22px; font-weight: 800;">${escapeHtml(params.heading)}</h1>
    </div>
    <div style="padding: 24px; color: #1f2421;">
      <p style="margin: 0 0 18px; font-size: 14px; line-height: 1.6; color: #4a453e;">${escapeHtml(params.message)}</p>
      ${
        params.applicantName && params.leaveDate
          ? `<div style="background: #faf5eb; border: 1px solid #ead8b8; border-radius: 12px; padding: 14px; text-align: left; font-size: 13px; margin-bottom: 20px;">
              <p style="margin: 0 0 6px;"><strong>Employee:</strong> ${escapeHtml(params.applicantName)}</p>
              <p style="margin: 0 0 6px;"><strong>Date:</strong> ${escapeHtml(params.leaveDate)}</p>
              ${params.leaveType ? `<p style="margin: 0;"><strong>Type:</strong> ${escapeHtml(params.leaveType)}</p>` : ''}
            </div>`
          : ''
      }
      <a href="/attendance" style="display: inline-block; background: #a47148; color: #fff; text-decoration: none; font-weight: 700; font-size: 13px; padding: 11px 22px; border-radius: 10px;">
        Open Attendance Calendar
      </a>
    </div>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function resolvePublicOrigin(request: Request): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const fwdHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (fwdHost) return `${fwdProto}://${fwdHost}`;
  return new URL(request.url).origin;
}

/**
 * GET /api/leave-requests/respond?token=...&decision=APPROVED|REJECTED
 * Called when HR / Gautam / Reporting Manager clicks Approve or Reject inside Outlook email.
 * Requires portal session and strictly blocks self-approval by the applicant.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get('token')?.trim();
    const rawDecision = searchParams.get('decision')?.trim().toUpperCase();

    if (!token || (rawDecision !== 'APPROVED' && rawDecision !== 'REJECTED')) {
      return renderHtmlPage({
        title: 'Invalid Link',
        heading: 'Invalid Approval Link',
        message: 'This leave approval link is invalid or incomplete.',
        accentColor: '#6b7280',
        badgeText: 'Error',
      });
    }

    const nextPath = `/api/leave-requests/respond?token=${encodeURIComponent(token)}&decision=${encodeURIComponent(rawDecision)}`;
    const loginRedirectUrl = new URL(`/login?redirect=${encodeURIComponent(nextPath)}`, resolvePublicOrigin(request));

    const session = await getSession();
    if (!session) {
      return NextResponse.redirect(loginRedirectUrl);
    }

    const actor = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: session.userId },
        select: { id: true, name: true, email: true, role: { select: { name: true } } },
      })
    );
    if (!actor) {
      return NextResponse.redirect(loginRedirectUrl);
    }

    const leave = await withDbRetry(() =>
      prisma.leaveRequest.findUnique({
        where: { approvalToken: token },
        include: {
          user: { select: { id: true, name: true } },
          approver: { select: { id: true, name: true } },
        },
      })
    );

    if (!leave) {
      return renderHtmlPage({
        title: 'Not Found',
        heading: 'Leave Request Not Found',
        message: 'This leave approval link has expired or been replaced by a newer request.',
        accentColor: '#6b7280',
        badgeText: 'Not Found',
      });
    }

    // SECURITY: Strictly block the applicant from approving or rejecting their own leave request
    if (actor.id === leave.userId) {
      return renderHtmlPage({
        title: 'Self-Approval Blocked',
        heading: 'Self-Approval Not Allowed',
        message: 'You cannot approve or reject your own leave request. Only HR (hr@mangotreetechnology.com), Gautam (gautam@mangotreetechnology.com), or your Reporting Manager can authorize this request.',
        accentColor: '#dc2626',
        badgeText: 'Access Denied',
        applicantName: leave.user.name,
        leaveDate: leave.date,
        leaveType: leave.leaveType === 'HALF_DAY' ? 'Half Day Leave' : 'Full Day Leave',
      });
    }

    const actorRoleUpper = (actor.role?.name || session.role || '').toUpperCase();
    const isDesignatedApprover = Boolean(
      actor.email && DESIGNATED_APPROVER_EMAILS.has(actor.email.trim().toLowerCase())
    );
    const canApprove =
      APPROVER_ROLES.has(actorRoleUpper) || isDesignatedApprover || leave.approverId === actor.id;

    if (!canApprove) {
      return renderHtmlPage({
        title: 'Access Denied',
        heading: 'You Do Not Have Access',
        message: 'Only HR, Management, or the Reporting Manager can approve or reject leave requests.',
        accentColor: '#dc2626',
        badgeText: 'Forbidden',
      });
    }

    const decision: LeaveDecision = rawDecision;
    const result = await applyLeaveDecision({
      leaveRequestId: leave.id,
      decision,
      actorUserId: actor.id,
      actorName: actor.name,
      actorEmail: actor.email,
    });

    if (!result) {
      return renderHtmlPage({
        title: 'Not Found',
        heading: 'Leave Request Not Found',
        message: 'Could not find the leave request.',
        accentColor: '#6b7280',
        badgeText: 'Error',
      });
    }

    if (result.selfApprovalBlocked) {
      return renderHtmlPage({
        title: 'Self-Approval Blocked',
        heading: 'Self-Approval Not Allowed',
        message: 'You cannot approve or reject your own leave request.',
        accentColor: '#dc2626',
        badgeText: 'Access Denied',
      });
    }

    const finalStatus = result.leaveRequest.status;
    const typeLabel =
      result.leaveRequest.leaveType === 'HALF_DAY' ? 'Half Day Leave' : 'Full Day Leave';

    if (result.alreadyDecided) {
      const decider = result.leaveRequest.approver?.name;
      return renderHtmlPage({
        title: `Already ${finalStatus}`,
        heading: `Already ${finalStatus === 'APPROVED' ? 'Approved' : 'Rejected'} (Locked)`,
        message: `This leave request was already marked as ${finalStatus}${
          decider ? ` by ${decider}` : ''
        }. It is finalized and cannot be approved or rejected again.`,
        accentColor: finalStatus === 'APPROVED' ? '#059669' : '#e11d48',
        badgeText: `${finalStatus} • LOCKED`,
        applicantName: result.leaveRequest.user.name,
        leaveDate: result.leaveRequest.date,
        leaveType: typeLabel,
      });
    }

    return renderHtmlPage({
      title: finalStatus === 'APPROVED' ? 'Leave Approved' : 'Leave Rejected',
      heading: finalStatus === 'APPROVED' ? 'Leave Request Approved' : 'Leave Request Rejected',
      message:
        finalStatus === 'APPROVED'
          ? 'Approved! A confirmation email has been sent to the employee & HR/CC, and this leave is now locked against further changes.'
          : 'Rejected! A confirmation email has been sent to the employee & HR/CC, and this leave is now locked against further changes.',
      accentColor: finalStatus === 'APPROVED' ? '#059669' : '#e11d48',
      badgeText: finalStatus === 'APPROVED' ? 'Approved • Locked' : 'Rejected • Locked',
      applicantName: result.leaveRequest.user.name,
      leaveDate: result.leaveRequest.date,
      leaveType: typeLabel,
    });
  } catch (error) {
    console.error('Error responding to Outlook leave link:', error);
    return renderHtmlPage({
      title: 'Server Error',
      heading: 'Could Not Process Request',
      message: 'An unexpected error occurred while updating the leave status. Please try via the portal.',
      accentColor: '#e11d48',
      badgeText: 'Error',
    });
  }
}

const inPortalRespondSchema = z.object({
  id: z.string().trim().min(1),
  decision: z.enum(['APPROVED', 'REJECTED']),
  decisionNote: z.string().trim().max(500).nullable().optional(),
});

/**
 * POST /api/leave-requests/respond
 * Used by Managers / Admins inside the Attendance portal UI.
 */
export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const actor = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: session.userId },
        select: { id: true, name: true, email: true },
      })
    );

    const isDesignatedApprover = Boolean(
      actor?.email && DESIGNATED_APPROVER_EMAILS.has(actor.email.trim().toLowerCase())
    );

    if (!APPROVER_ROLES.has(session.role.toUpperCase()) && !isDesignatedApprover) {
      return NextResponse.json(
        { error: 'Forbidden: Only Manager, HR, or Admin can approve/reject leaves' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = inPortalRespondSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid decision request' },
        { status: 400 }
      );
    }

    const result = await applyLeaveDecision({
      leaveRequestId: parsed.data.id,
      decision: parsed.data.decision,
      actorUserId: session.userId,
      actorName: actor?.name || 'Manager / Admin',
      actorEmail: actor?.email || null,
      decisionNote: parsed.data.decisionNote || null,
    });

    if (!result) {
      return NextResponse.json({ error: 'Leave request not found' }, { status: 404 });
    }

    if (result.selfApprovalBlocked) {
      return NextResponse.json(
        { error: 'You cannot approve or reject your own leave request.' },
        { status: 403 }
      );
    }

    if (result.alreadyDecided) {
      return NextResponse.json(
        {
          error: `This leave request is already ${result.leaveRequest.status.toLowerCase()} and cannot be changed again.`,
          alreadyDecided: true,
          leaveRequest: result.leaveRequest,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      alreadyDecided: result.alreadyDecided,
      leaveRequest: result.leaveRequest,
      attendance: result.attendance,
    });
  } catch (error) {
    console.error('Error responding to leave request in portal:', error);
    return NextResponse.json({ error: 'Failed to update leave status' }, { status: 500 });
  }
}
