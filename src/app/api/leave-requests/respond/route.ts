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

/**
 * GET /api/leave-requests/respond?token=...&decision=APPROVED|REJECTED
 * Called directly when Manager / Admin clicks Approve or Reject inside Outlook email.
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

    const decision: LeaveDecision = rawDecision;
    const result = await applyLeaveDecision({
      leaveRequestId: leave.id,
      decision,
      actorUserId: leave.approverId,
      actorName: leave.approver?.name || 'Manager / Admin (Outlook)',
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

    const finalStatus = result.leaveRequest.status;
    const typeLabel =
      result.leaveRequest.leaveType === 'HALF_DAY' ? 'Half Day Leave' : 'Full Day Leave';

    if (result.alreadyDecided) {
      return renderHtmlPage({
        title: `Already ${finalStatus}`,
        heading: `Already ${finalStatus === 'APPROVED' ? 'Approved' : 'Rejected'}`,
        message: `This leave request was already marked as ${finalStatus}. No duplicate changes were made.`,
        accentColor: finalStatus === 'APPROVED' ? '#059669' : '#e11d48',
        badgeText: finalStatus,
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
          ? 'The employee has been notified on the portal and their attendance calendar has been updated.'
          : 'The employee has been notified that their leave request was not approved.',
      accentColor: finalStatus === 'APPROVED' ? '#059669' : '#e11d48',
      badgeText: finalStatus === 'APPROVED' ? 'Approved' : 'Rejected',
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
      decisionNote: parsed.data.decisionNote || null,
    });

    if (!result) {
      return NextResponse.json({ error: 'Leave request not found' }, { status: 404 });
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
