import { NextRequest, NextResponse } from 'next/server';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession, getCachedUser } from '@/lib/auth/jwt';
import { format, getDaysInMonth } from 'date-fns';
import { PointDeduction } from '@prisma/client';
import { resolveAllowedPointUserIds } from '@/lib/points/scope';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import {
  isDeliverableWorkEmail,
  isMicrosoftGraphConfigured,
  sendPointDeductionOutlookEmail,
} from '@/lib/microsoft-graph';
import { getOutlookMailTemplate, renderMailTemplateString } from '@/lib/outlook-mail-templates';

export const dynamic = 'force-dynamic';

function resolvePointsPortalUrl(): string {
  const configured = process.env.APP_BASE_URL?.trim();
  const base = configured || 'https://ehroyg4sornspjktkmrelsol5a.apigateway.ap-mumbai-1.oci.customer-oci.com';
  return `${base.replace(/\/+$/, '')}/points`;
}

async function dispatchApprovedPointDeductionEmail(params: {
  userId: string;
  pointsDeducted: number;
  reason: string;
  date: string;
  recordedByName: string;
  approvedByName: string;
}): Promise<{ sent: boolean; reason?: string; error?: string }> {
  if (!isMicrosoftGraphConfigured()) {
    return { sent: false, reason: 'graph_not_configured' };
  }
  try {
    const tmpl = await getOutlookMailTemplate('POINT_DEDUCTION');
    if (!tmpl.isEnabled) {
      return { sent: false, reason: 'disabled_in_settings' };
    }

    const employee = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: params.userId },
        select: {
          id: true,
          name: true,
          email: true,
          manager: { select: { email: true } },
        },
      })
    );
    if (!employee) {
      return { sent: false, reason: 'employee_not_found' };
    }

    const primaryRecipient = isDeliverableWorkEmail(employee.email) ? employee.email.trim() : '';
    const recipientToUse = primaryRecipient || tmpl.toEmails[0] || '';
    if (!recipientToUse) {
      return { sent: false, reason: 'non_deliverable_email' };
    }

    const ccList = [...tmpl.ccEmails];
    if (tmpl.includeManager && isDeliverableWorkEmail(employee.manager?.email)) {
      ccList.push(employee.manager!.email.trim());
    }

    const portalUrl = resolvePointsPortalUrl();
    const vars = {
      '{{User Name}}': employee.name,
      '{{Points Deducted}}': String(params.pointsDeducted),
      '{{Reason}}': params.reason,
      '{{Deduction Date}}': params.date,
      '{{Approved By}}': params.approvedByName,
      '{{Recorded By}}': params.recordedByName,
      '{{Portal Link}}': portalUrl,
    };

    const result = await sendPointDeductionOutlookEmail({
      senderEmail: tmpl.fromEmail || 'hr@mangotreetechnology.com',
      recipientEmail: recipientToUse,
      recipientName: employee.name,
      extraToEmails: primaryRecipient ? tmpl.toEmails : tmpl.toEmails.slice(1),
      ccEmails: ccList,
      pointsDeducted: params.pointsDeducted,
      reason: params.reason,
      deductionDate: params.date,
      recordedByName: params.recordedByName,
      approvedByName: params.approvedByName,
      portalUrl,
      subjectOverride: renderMailTemplateString(tmpl.subject, vars),
      bodyTextOverride: renderMailTemplateString(tmpl.bodyTemplate, vars),
    });
    if (!result.sent) {
      console.warn('Point deduction Outlook email skipped/failed:', result.error);
    }
    return { sent: result.sent, error: result.error };
  } catch (err) {
    console.error('Point deduction Outlook email error:', err);
    return { sent: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// GET /api/points?userId=...&all=true&month=YYYY-MM
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const targetUserId = searchParams.get('userId') || session.userId;
    const fetchAll = searchParams.get('all') === 'true';
    const rawMonth = searchParams.get('month') || '';
    const defaultMonth = format(new Date(), 'yyyy-MM');
    const currentMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth) ? rawMonth : defaultMonth;

    // Parse month to calculate days and daily quota (100 / totalDays)
    const [yearStr, monthNumStr] = currentMonth.split('-');
    const sampleDate = new Date(Number(yearStr), Number(monthNumStr) - 1, 1);
    const totalDays = getDaysInMonth(sampleDate);
    const dailyQuota = Number((100 / totalDays).toFixed(2));

    const allowedUserIds = await resolveAllowedPointUserIds(session);

    // Return scoped point deduction records for calendar and records view
    if (fetchAll) {
      const monthFilter = {
        OR: [
          { month: currentMonth },
          { date: { startsWith: currentMonth } }
        ]
      };
      const scopedWhere = allowedUserIds === null
        ? monthFilter
        : { AND: [monthFilter, { userId: { in: Array.from(allowedUserIds) } }] };

      const [records, distinctMonths] = await Promise.all([
        withDbRetry(() =>
          prisma.pointDeduction.findMany({
            where: scopedWhere,
            orderBy: { createdAt: 'desc' }
          })
        ),
        withDbRetry(() =>
          prisma.pointDeduction.findMany({
            where: allowedUserIds === null ? undefined : { userId: { in: Array.from(allowedUserIds) } },
            select: { month: true },
            distinct: ['month']
          })
        )
      ]);

      const nowYear = new Date().getFullYear();
      const yearSet = new Set<number>([nowYear - 1, nowYear, nowYear + 1]);
      for (const row of distinctMonths) {
        const y = Number((row.month || '').slice(0, 4));
        if (Number.isInteger(y) && y >= 2020 && y <= 2100) {
          yearSet.add(y);
        }
      }
      const availableYears = Array.from(yearSet).sort((a, b) => b - a);
      const pendingCount = records.filter(r => r.status === 'PENDING').length;

      return NextResponse.json({
        success: true,
        month: currentMonth,
        totalDays,
        dailyQuota,
        pendingCount,
        availableYears,
        records
      });
    }

    // Single user points inquiry — enforce strict role & department visibility scope
    if (allowedUserIds !== null && !allowedUserIds.has(targetUserId)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const records = await withDbRetry(() =>
      prisma.pointDeduction.findMany({
        where: {
          userId: targetUserId,
          month: currentMonth
        },
        orderBy: { createdAt: 'desc' }
      })
    );

    // Only APPROVED deductions reduce employee score; PENDING are awaiting Super Admin verification
    const approvedRecords = records.filter(r => r.status === 'APPROVED');
    const pendingRecords = records.filter(r => r.status === 'PENDING');
    const totalDeducted = Number(approvedRecords.reduce((sum, r) => sum + r.pointsDeducted, 0).toFixed(2));
    const pendingDeduction = Number(pendingRecords.reduce((sum, r) => sum + r.pointsDeducted, 0).toFixed(2));
    const currentPoints = Math.max(0, Number((100 - totalDeducted).toFixed(2)));

    // Generate daily breakdown for calendar view
    const dailyBreakdown: Record<string, {
      date: string;
      dayNumber: number;
      allocated: number;
      deducted: number;
      pending: number;
      net: number;
      records: PointDeduction[];
    }> = {};

    for (let day = 1; day <= totalDays; day++) {
      const dateKey = `${currentMonth}-${String(day).padStart(2, '0')}`;
      const dayRecords = records.filter(r => r.date.startsWith(dateKey));
      const dayApprovedRecs = dayRecords.filter(r => r.status === 'APPROVED');
      const dayPendingRecs = dayRecords.filter(r => r.status === 'PENDING');
      const dayDeducted = Number(dayApprovedRecs.reduce((sum, r) => sum + r.pointsDeducted, 0).toFixed(2));
      const dayPending = Number(dayPendingRecs.reduce((sum, r) => sum + r.pointsDeducted, 0).toFixed(2));
      const net = Math.max(0, Number((dailyQuota - dayDeducted).toFixed(2)));

      dailyBreakdown[dateKey] = {
        date: dateKey,
        dayNumber: day,
        allocated: dailyQuota,
        deducted: dayDeducted,
        pending: dayPending,
        net,
        records: dayRecords
      };
    }

    return NextResponse.json({
      success: true,
      userId: targetUserId,
      month: currentMonth,
      totalDays,
      dailyQuota,
      currentPoints,
      totalDeducted,
      pendingDeduction,
      dailyBreakdown,
      records
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Server error';
    console.error('Error fetching points:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/points (Record a point deduction with daily limit enforcement)
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { userId, pointsDeducted, reason, date, parameterId, parameterName } = body;

    if (!userId || pointsDeducted === undefined || !reason) {
      return NextResponse.json({ error: 'Missing required deduction fields' }, { status: 400 });
    }

    const numPoints = Number(Number(pointsDeducted).toFixed(2));
    if (isNaN(numPoints) || numPoints < 1 || numPoints > 5) {
      return NextResponse.json({ error: 'Points deducted must be between 1 and 5 points' }, { status: 400 });
    }

    const cleanReason = String(reason).trim();
    if (!cleanReason || cleanReason.length < 3) {
      return NextResponse.json({ error: 'A valid reason is mandatory for point deduction' }, { status: 400 });
    }

    // Target date formatting (YYYY-MM-DD)
    const targetDate = date ? (date.includes('T') ? date.split('T')[0] : date.split(' ')[0]) : format(new Date(), 'yyyy-MM-dd');
    const targetMonth = targetDate.substring(0, 7);

    // Verify target user and authorization
    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        departmentId: true,
        department: { select: { parentId: true } },
        managerId: true,
        manager: { select: { id: true, name: true } },
        role: { select: { name: true } }
      }
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'Target user not found' }, { status: 404 });
    }

    const isGlobalAdmin = ['ADMIN', 'CEO', 'SUPER_ADMIN'].includes(session.role);
    const isAssignedReportingManager = Boolean(targetUser.managerId && targetUser.managerId === session.userId);
    let isSuperManagerForTarget = false;
    if (session.role === 'SUPER_MANAGER') {
      const scope = await resolveExpandedUserDepartmentIds(session.userId);
      const allowedSet = new Set(scope.allDepartmentIds);
      isSuperManagerForTarget = Boolean(
        (targetUser.departmentId && allowedSet.has(targetUser.departmentId)) ||
        (targetUser.department?.parentId && allowedSet.has(targetUser.department.parentId))
      );
    }

    // Strict rule: Only assigned reporting manager, Super Manager of the dept, or global Admin/CEO can deduct points
    if (!isGlobalAdmin && !isAssignedReportingManager && !isSuperManagerForTarget) {
      return NextResponse.json({ 
        error: `Permission Denied: Only ${targetUser.name}'s assigned Reporting Manager (${targetUser.manager?.name || 'Assigned Manager'}) can deduct their points.` 
      }, { status: 403 });
    }

    const dateStr = `${targetDate} ${format(new Date(), 'HH:mm')}`;
    const managerUser = await getCachedUser(session.userId);
    const managerName = managerUser?.name || 'Manager';

    const isSuperAdminRole = ['SUPER_ADMIN', 'CEO'].includes(session.role);
    const initialStatus = isSuperAdminRole ? 'APPROVED' : 'PENDING';

    const deduction = await prisma.pointDeduction.create({
      data: {
        userId: targetUser.id,
        recordedById: session.userId,
        recordedByName: managerName,
        parameterId: parameterId ? Number(parameterId) : 1,
        parameterName: parameterName ? String(parameterName) : 'Point Deduction',
        pointsDeducted: numPoints,
        reason: cleanReason,
        date: dateStr,
        month: targetMonth,
        status: initialStatus,
        verifiedById: isSuperAdminRole ? session.userId : null,
        verifiedByName: isSuperAdminRole ? managerName : null,
        verifiedAt: isSuperAdminRole ? new Date() : null
      }
    });

    let emailResult: { sent: boolean; reason?: string; error?: string } = { sent: false };
    if (initialStatus === 'APPROVED') {
      emailResult = await dispatchApprovedPointDeductionEmail({
        userId: targetUser.id,
        pointsDeducted: numPoints,
        reason: cleanReason,
        date: dateStr,
        recordedByName: managerName,
        approvedByName: managerName,
      });
    }

    return NextResponse.json({ 
      success: true, 
      deduction,
      status: initialStatus,
      isPending: initialStatus === 'PENDING',
      emailSent: emailResult.sent,
      emailReason: emailResult.reason || null,
      emailError: emailResult.error || null,
      message: initialStatus === 'PENDING' 
        ? 'Deduction record submitted successfully. It will be deducted after verification by Super Admin.' 
        : 'Deduction recorded and approved.'
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Server error';
    console.error('Error recording deduction:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// PATCH /api/points (Super Admin Verify / Approve or Deny a point deduction)
export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isSuperAdmin = ['SUPER_ADMIN', 'CEO', 'ADMIN'].includes(session.role);
    if (!isSuperAdmin) {
      return NextResponse.json({ 
        error: 'Permission Denied: Only Super Admin can verify, approve or deny point deductions.' 
      }, { status: 403 });
    }

    const body = await req.json();
    const { id, action, rejectionReason } = body;

    if (!id || !['APPROVE', 'REJECT'].includes(action)) {
      return NextResponse.json({ error: 'Invalid verification parameters' }, { status: 400 });
    }

    const existing = await prisma.pointDeduction.findUnique({
      where: { id }
    });

    if (!existing) {
      return NextResponse.json({ error: 'Deduction record not found' }, { status: 404 });
    }

    const adminUser = await getCachedUser(session.userId);
    const adminName = adminUser?.name || 'Super Admin';
    const newStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';

    const updated = await prisma.pointDeduction.update({
      where: { id },
      data: {
        status: newStatus,
        verifiedById: session.userId,
        verifiedByName: adminName,
        verifiedAt: new Date(),
        rejectionReason: action === 'REJECT' ? (rejectionReason || 'Denied by Super Admin') : null
      }
    });

    let emailResult: { sent: boolean; reason?: string; error?: string } = { sent: false };
    if (newStatus === 'APPROVED' && existing.status !== 'APPROVED') {
      emailResult = await dispatchApprovedPointDeductionEmail({
        userId: existing.userId,
        pointsDeducted: existing.pointsDeducted,
        reason: existing.reason,
        date: existing.date,
        recordedByName: existing.recordedByName,
        approvedByName: adminName,
      });
    }

    return NextResponse.json({ 
      success: true, 
      deduction: updated,
      emailSent: emailResult.sent,
      emailReason: emailResult.reason || null,
      emailError: emailResult.error || null,
      message: action === 'APPROVE' 
        ? 'Point deduction verified and approved. Points are now deducted.' 
        : 'Point deduction denied. Points will not be deducted.'
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Server error';
    console.error('Error verifying deduction:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/points?id=... (Remove a deduction)
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const deductionId = searchParams.get('id');

    if (!deductionId) {
      return NextResponse.json({ error: 'Missing deduction id' }, { status: 400 });
    }

    const existing = await prisma.pointDeduction.findUnique({
      where: { id: deductionId }
    });

    if (!existing) {
      return NextResponse.json({ error: 'Deduction record not found' }, { status: 404 });
    }

    const isGlobalAdmin = ['ADMIN', 'CEO', 'SUPER_ADMIN'].includes(session.role);
    const isAuthor = existing.recordedById === session.userId;

    if (!isGlobalAdmin && !isAuthor) {
      return NextResponse.json({ error: 'Permission Denied: Only the manager who recorded this deduction can remove it.' }, { status: 403 });
    }

    await prisma.pointDeduction.delete({
      where: { id: deductionId }
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Server error';
    console.error('Error deleting deduction:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
