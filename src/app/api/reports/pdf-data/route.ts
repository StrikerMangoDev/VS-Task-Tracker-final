import { NextResponse } from 'next/server';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { parseChecklistFromDesc } from '@/lib/task-checklist';
import { sumNonWorkingBreakSeconds, getIstDateString, type BreakLikeEntry } from '@/lib/date/ist';
import { syncAutoCheckouts } from '@/lib/attendance-auto-checkout';
import { isPermanentSalesTodayReportTask } from '@/lib/sales-today-report-helpers';
import { hasDataAnalystAccess } from '@/lib/auth/data-analyst';
import { ensureSocialMediaSubDepartments } from '@/lib/departments/social-media';
import type {
  PdfCategoryCard,
  PdfKeyTaskRow,
  PdfMatrixColumn,
  PdfMatrixRow,
  PdfMemberSummaryRow,
  PdfModuleSummaryRow,
  PdfReportData,
  ReportDepartmentMode,
  ReportPeriodType,
} from '@/lib/monthly-report-pdf';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function formatWorkHours(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function enumerateDateStrings(fromStr: string, toStr: string): string[] {
  const dates: string[] = [];
  const cur = new Date(`${fromStr}T00:00:00.000Z`);
  const end = new Date(`${toStr}T00:00:00.000Z`);
  let guard = 0;
  while (cur <= end && guard < 370) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return dates;
}

function parseBlockersTag(desc: string): Array<{ type?: string; reason?: string; status?: string; taggedUserName?: string }> {
  const match = desc.match(/BLOCKERS_DATA:([A-Za-z0-9+/=]+)/);
  if (!match) return [];
  try {
    return JSON.parse(Buffer.from(match[1], 'base64').toString('utf-8')) as Array<{
      type?: string;
      reason?: string;
      status?: string;
      taggedUserName?: string;
    }>;
  } catch {
    return [];
  }
}

interface ParsedTaskMeta {
  taskType: string;
  taskName: string;
  timelineType: string;
  moduleId: string;
  startDateStr: string;
  stoppedFromStr: string | null;
  dueDateStr: string | null;
  weekDays: string[];
  monthStartDay: number;
  monthEndDay: number;
  target: number;
  achieved: number;
  callsTarget: number;
  callsAchieved: number;
  amountTarget: number;
  amountAchieved: number;
  shortTarget: number;
  shortAchieved: number;
  longTarget: number;
  longAchieved: number;
  postTarget: number;
  postAchieved: number;
  carouselTarget: number;
  carouselAchieved: number;
  bannerTarget: number;
  bannerAchieved: number;
  thumbnailTarget: number;
  thumbnailAchieved: number;
  changesCount: number;
  remark: string;
}

function numTag(desc: string, tag: string): number {
  const m = desc.match(new RegExp(`${tag}:(\\d+)`));
  return m ? parseInt(m[1], 10) : 0;
}

function parseTaskMeta(task: {
  title: string;
  description: string | null;
  frequency: string | null;
  status: string;
  startDate: Date | null;
  dueDate: Date | null;
  createdAt: Date;
  completionRemark: string | null;
}): ParsedTaskMeta {
  const desc = task.description || '';
  const typeMatch = desc.match(/TYPE:([^|]+)/);
  const nameMatch = desc.match(/NAME:([^|]+)/);
  const timelineMatch = desc.match(/TIMELINE:([^|]+)/);
  const modMatch = desc.match(/MODULE:([^|\s]+)/);
  const startMatch = desc.match(/START_DATE:([^|\s]+)/);
  const stoppedMatch = desc.match(/STOPPED_FROM:(\d{4}-\d{2}-\d{2})/);
  const weekMatch = desc.match(/WEEK_DAYS:([^|]+)/);
  const mStartMatch = desc.match(/MONTH_START_DAY:(\d+)/) || desc.match(/MONTH_DAY:(\d+)/);
  const mEndMatch = desc.match(/MONTH_END_DAY:(\d+)/);
  const remarkMatch = desc.match(/REMARK:([^|]+)/);

  const taskType = (typeMatch ? typeMatch[1].trim() : '') || (task.title.includes(':') ? task.title.split(':')[0].trim() : 'General Task');
  const taskName = (nameMatch ? nameMatch[1].trim() : '') || task.title;
  const timelineType = (timelineMatch ? timelineMatch[1].trim() : task.frequency || 'DAILY').toUpperCase();

  const startObj = task.startDate
    ? new Date(task.startDate)
    : startMatch
      ? new Date(startMatch[1])
      : new Date(task.createdAt);
  const startDateStr = !isNaN(startObj.getTime()) ? getIstDateString(startObj) : getIstDateString(new Date(task.createdAt));
  const dueDateStr = task.dueDate ? getIstDateString(new Date(task.dueDate)) : null;

  const shortTarget = numTag(desc, 'SHORT_TARGET');
  const longTarget = numTag(desc, 'LONG_TARGET');
  const postTarget = numTag(desc, 'POST_TARGET');
  const carouselTarget = numTag(desc, 'CAROUSEL_TARGET');
  const bannerTarget = numTag(desc, 'BANNER_TARGET');
  const thumbnailTarget = numTag(desc, 'THUMBNAIL_TARGET');

  const shortAchieved = numTag(desc, 'SHORT_ACHIEVED');
  const longAchieved = numTag(desc, 'LONG_ACHIEVED');
  const postAchieved = numTag(desc, 'POST_ACHIEVED');
  const carouselAchieved = numTag(desc, 'CAROUSEL_ACHIEVED');
  const bannerAchieved = numTag(desc, 'BANNER_ACHIEVED');
  const thumbnailAchieved = numTag(desc, 'THUMBNAIL_ACHIEVED');

  const isSalesReport = isPermanentSalesTodayReportTask(task);
  const isAmountTask =
    isSalesReport ||
    desc.includes('CHANNEL:amount') ||
    task.title.toLowerCase().includes('amount');
  const callsTarget = numTag(desc, 'TARGET_CALL') || (task.title.toLowerCase().includes('call') ? numTag(desc, 'TARGET') : 0);
  const callsAchieved = isSalesReport
    ? numTag(desc, 'ACHIEVED_CALL')
    : numTag(desc, 'ACHIEVED_CALL') || (task.title.toLowerCase().includes('call') && !desc.includes('IS_ACHIEVED_SAVED') ? numTag(desc, 'ACHIEVED') : 0);
  const amountTarget = numTag(desc, 'TARGET_AMOUNT') || (isAmountTask && !isSalesReport ? numTag(desc, 'TARGET') : 0);
  const amountAchieved = isSalesReport
    ? numTag(desc, 'ACHIEVED_AMOUNT')
    : numTag(desc, 'ACHIEVED_AMOUNT') || (isAmountTask ? numTag(desc, 'ACHIEVED') : 0);

  const subTargets = shortTarget + longTarget + postTarget + carouselTarget + bannerTarget + thumbnailTarget;
  const subAchieved = shortAchieved + longAchieved + postAchieved + carouselAchieved + bannerAchieved + thumbnailAchieved;

  // Never coerce a 0-target task to 1; Sales "Today Report" tracks Calls & Amount separately from generic task Target
  const rawTarget = isSalesReport ? 0 : (numTag(desc, 'TARGET') || subTargets || 0);
  let achieved = isSalesReport ? 0 : (numTag(desc, 'ACHIEVED') || subAchieved || 0);
  if (!isSalesReport && (task.status === 'COMPLETED' || task.status === 'VERIFIED') && achieved === 0 && rawTarget > 0) {
    achieved = rawTarget;
  }
  const target = !isSalesReport ? (rawTarget > 0 ? rawTarget : (achieved > 0 ? achieved : 0)) : 0;

  return {
    taskType,
    taskName,
    timelineType,
    moduleId: modMatch ? modMatch[1].trim() : '',
    startDateStr,
    stoppedFromStr: stoppedMatch ? stoppedMatch[1] : null,
    dueDateStr,
    weekDays: weekMatch ? weekMatch[1].split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) : [],
    monthStartDay: mStartMatch ? parseInt(mStartMatch[1], 10) : 1,
    monthEndDay: mEndMatch ? parseInt(mEndMatch[1], 10) : (mStartMatch ? parseInt(mStartMatch[1], 10) : 1),
    target,
    achieved,
    callsTarget,
    callsAchieved,
    amountTarget,
    amountAchieved,
    shortTarget,
    shortAchieved,
    longTarget,
    longAchieved,
    postTarget,
    postAchieved,
    carouselTarget,
    carouselAchieved,
    bannerTarget,
    bannerAchieved,
    thumbnailTarget,
    thumbnailAchieved,
    changesCount: numTag(desc, 'CHANGES'),
    remark: (task.completionRemark || (remarkMatch ? remarkMatch[1].trim() : '')).trim(),
  };
}

function resolveTaskStatusInfo(
  task: { status: string; completedAt: Date | null },
  meta: ParsedTaskMeta,
  todayStr: string
): {
  bucket: 'COMPLETED' | 'DUE_COMPLETE' | 'IN_PROGRESS' | 'PENDING';
  isDone: boolean;
  isInProgress: boolean;
  isOverdue: boolean;
  label: string;
} {
  const statusUpper = (task.status || 'ASSIGNED').toUpperCase();
  const isDone = statusUpper === 'COMPLETED' || statusUpper === 'VERIFIED';

  if (isDone) {
    const completedStr = task.completedAt ? getIstDateString(new Date(task.completedAt)) : null;
    const isDueComplete = Boolean(meta.dueDateStr && completedStr && completedStr > meta.dueDateStr);
    return {
      bucket: isDueComplete ? 'DUE_COMPLETE' : 'COMPLETED',
      isDone: true,
      isInProgress: false,
      isOverdue: false,
      label: isDueComplete ? 'Due Complete' : 'Completed',
    };
  }

  const isOverdue = Boolean(meta.dueDateStr && meta.dueDateStr < todayStr);
  const isInProgress = statusUpper === 'IN_PROGRESS' || statusUpper === 'PAUSED' || statusUpper === 'WORKING';

  if (isInProgress) {
    return {
      bucket: 'IN_PROGRESS',
      isDone: false,
      isInProgress: true,
      isOverdue,
      label: isOverdue ? 'In Progress (Overdue)' : 'In Progress',
    };
  }

  return {
    bucket: 'PENDING',
    isDone: false,
    isInProgress: false,
    isOverdue,
    label: isOverdue ? 'Pending (Overdue)' : 'Pending',
  };
}

function doesTaskMatchRange(
  meta: ParsedTaskMeta,
  taskStatus: string,
  completedAt: Date | null | undefined,
  rangeDates: string[],
  holidaySet: Set<string>,
  fromStr: string,
  toStr: string,
  assignedToId?: string | null,
  attLookup?: Map<string, { status: string }>,
  todayStr?: string
): boolean {
  const isRecurring = meta.timelineType === 'DAILY' || meta.timelineType === 'WEEKLY' || meta.timelineType === 'MONTHLY';
  if (!isRecurring) {
    if (meta.stoppedFromStr && meta.stoppedFromStr <= fromStr) {
      return false;
    }
    const endStr = meta.dueDateStr || meta.startDateStr;
    if (!(meta.startDateStr > toStr || endStr < fromStr)) {
      return true;
    }
    const isDone = taskStatus === 'COMPLETED' || taskStatus === 'VERIFIED';
    if (!isDone) {
      // Incomplete overdue custom/one-time tasks remain pending across subsequent report ranges until completed
      return meta.startDateStr <= toStr;
    }
    if (completedAt) {
      const completedIst = getIstDateString(new Date(completedAt));
      if (completedIst >= fromStr && completedIst <= toStr) {
        return true;
      }
    }
    return false;
  }

  const minMonth = Math.min(meta.monthStartDay, meta.monthEndDay);
  const maxMonth = Math.max(meta.monthStartDay, meta.monthEndDay);

  for (const dStr of rangeDates) {
    if (dStr < meta.startDateStr) continue;
    if (meta.dueDateStr && dStr > meta.dueDateStr) continue;
    if (meta.stoppedFromStr && dStr >= meta.stoppedFromStr) continue;

    if (meta.timelineType === 'DAILY') {
      const day = new Date(`${dStr}T12:00:00+05:30`).getDay();
      if (day === 0 || holidaySet.has(dStr)) continue;
      const isDone = taskStatus === 'COMPLETED' || taskStatus === 'VERIFIED';
      if (!isDone && assignedToId && attLookup && todayStr) {
        const rec = attLookup.get(`${assignedToId}::${dStr}`);
        const isAbsent =
          (dStr < todayStr && (!rec || rec.status === 'ABSENT')) ||
          (dStr === todayStr && rec?.status === 'ABSENT');
        if (isAbsent) continue;
      }
      return true;
    }
    if (meta.timelineType === 'WEEKLY') {
      const code = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][new Date(`${dStr}T12:00:00+05:30`).getDay()];
      if (meta.weekDays.length === 0 || meta.weekDays.includes(code)) return true;
      continue;
    }
    if (meta.timelineType === 'MONTHLY') {
      const dom = parseInt(dStr.slice(8, 10), 10);
      if (dom >= minMonth && dom <= maxMonth) return true;
    }
  }
  return false;
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const requestedDeptId = searchParams.get('departmentId') || '';
    const periodParam = (searchParams.get('period') || 'monthly') as ReportPeriodType;
    const periodType: ReportPeriodType = ['weekly', '15days', 'monthly', 'custom'].includes(periodParam)
      ? periodParam
      : 'monthly';

    const todayStr = getIstDateString();
    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');
    const isValidDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

    let fromStr = isValidDate(fromParam) ? fromParam : `${todayStr.slice(0, 7)}-01`;
    let toStr = isValidDate(toParam) ? toParam : todayStr;
    if (fromStr > toStr) {
      [fromStr, toStr] = [toStr, fromStr];
    }

    const currentUser = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: session.userId },
        include: { role: true, department: true },
      })
    );
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!hasDataAnalystAccess(currentUser.role.name, currentUser.department?.name)) {
      return NextResponse.json(
        { error: 'Forbidden: Only Data Analyst can download reports.' },
        { status: 403 }
      );
    }

    await ensureSocialMediaSubDepartments();

    const isFullDeptRole = [
      'ADMIN',
      'SUPER_ADMIN',
      'SUPERADMIN',
      'CEO',
      'DATA_ANALYST',
      'DEPARTMENT_MANAGER',
      'MANAGER',
      'SUPER_MANAGER',
    ].includes(currentUser.role?.name || '');

    const userDeptHasParent = Boolean(
      (currentUser.department as { parentId?: string | null } | null)?.parentId
    );
    const isLockedSubDeptUser = !isFullDeptRole && userDeptHasParent && Boolean(currentUser.departmentId);
    const effectiveDeptId = isLockedSubDeptUser
      ? (currentUser.departmentId || '')
      : (requestedDeptId || currentUser.departmentId || '');

    const rootDeptObj = effectiveDeptId
      ? await withDbRetry(() =>
          prisma.department.findUnique({
            where: { id: effectiveDeptId },
            select: { id: true, name: true, parentId: true },
          })
        )
      : null;

    const isSubDeptScoped = Boolean(rootDeptObj?.parentId);
    const rootDeptId = rootDeptObj?.parentId || rootDeptObj?.id || currentUser.departmentId || '';
    const familyDepts = rootDeptId
      ? await withDbRetry(() =>
          prisma.department.findMany({
            where: { OR: [{ id: rootDeptId }, { parentId: rootDeptId }], isActive: true },
            select: { id: true, name: true, parentId: true },
          })
        )
      : [];

    const allDeptIds = isSubDeptScoped && rootDeptObj
      ? [rootDeptObj.id]
      : familyDepts.length > 0
        ? familyDepts.map((d) => d.id)
        : effectiveDeptId
          ? [effectiveDeptId]
          : [];
    const rootDept = familyDepts.find((d) => !d.parentId) || rootDeptObj || currentUser.department;
    const departmentName =
      isSubDeptScoped && rootDeptObj?.name && rootDept?.name && rootDeptObj.id !== rootDept.id
        ? `${rootDept.name} (${rootDeptObj.name})`
        : (rootDept?.name || 'Department');

    const [members, modules, holidays] = await withDbRetry(() =>
      Promise.all([
        prisma.user.findMany({
          where: { ...(allDeptIds.length > 0 ? { departmentId: { in: allDeptIds } } : {}), status: 'ACTIVE' },
          select: { id: true, name: true, role: { select: { name: true } } },
          orderBy: { name: 'asc' },
        }),
        prisma.module.findMany({
          where: { ...(allDeptIds.length > 0 ? { departmentId: { in: allDeptIds } } : {}), isActive: true },
          select: { id: true, name: true },
        }),
        prisma.holiday.findMany({
          where: { date: { gte: fromStr, lte: toStr }, type: 'HOLIDAY' },
          select: { date: true },
        }),
      ])
    );

    const memberIds = members.map((m) => m.id);
    if (memberIds.length > 0) {
      await syncAutoCheckouts({
        gteDate: fromStr,
        lteDate: toStr,
        userIds: memberIds,
      }).catch((err) => console.error('Auto-checkout sync failed:', err));
    }

    const [tasks, attendances] = await withDbRetry(() =>
      Promise.all([
        prisma.task.findMany({
          where: {
            OR: [
              ...(allDeptIds.length > 0 ? [{ departmentId: { in: allDeptIds } }] : []),
              ...(memberIds.length > 0 ? [{ assignedToId: { in: memberIds } }] : []),
              ...(allDeptIds.length === 0 ? [{ assignedToId: currentUser.id }] : []),
            ],
          },
          include: { assignedTo: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'desc' },
        }),
        memberIds.length > 0
          ? prisma.attendance.findMany({
              where: {
                userId: { in: memberIds },
                date: { gte: fromStr, lte: toStr },
              },
              select: {
                userId: true,
                date: true,
                status: true,
                checkInTime: true,
                checkOutTime: true,
                breaks: true,
              },
            })
          : Promise.resolve([]),
      ])
    );

    const rangeDates = enumerateDateStrings(fromStr, toStr);
    const holidaySet = new Set(holidays.map((h) => h.date));
    const workingDates = rangeDates.filter((d) => {
      const day = new Date(`${d}T12:00:00+05:30`).getDay();
      return day !== 0 && !holidaySet.has(d);
    });
    const activeWorkingPastOrToday = workingDates.filter((d) => d <= todayStr);

    const deptLower = departmentName.toLowerCase();
    const reportMode: ReportDepartmentMode = deptLower.includes('sales')
      ? 'SALES'
      : deptLower.includes('social') || deptLower.includes('video') || deptLower.includes('editing') || deptLower.includes('graphic')
        ? 'SOCIAL_MEDIA'
        : 'STANDARD';

    const attLookup = new Map<string, (typeof attendances)[number]>();
    attendances.forEach((a) => attLookup.set(`${a.userId}::${a.date}`, a));

    // Filter tasks inside [fromStr..toStr]
    const matchedTasks = tasks
      .filter((t) => {
        if (t.isSystem || t.title === 'Team Report' || t.title === 'Daily Meeting' || t.title.toLowerCase().includes('meeting')) {
          return false;
        }
        if (t.title.startsWith('Daily Target:') && reportMode !== 'SALES') {
          return false;
        }
        const meta = parseTaskMeta(t);
        return doesTaskMatchRange(
          meta,
          t.status,
          t.completedAt,
          rangeDates,
          holidaySet,
          fromStr,
          toStr,
          t.assignedToId,
          attLookup,
          todayStr
        );
      })
      .map((t) => ({ task: t, meta: parseTaskMeta(t) }));

    // Attendance aggregation per member (respecting 6.5h rule)
    const attByUser = new Map<string, { present: number; halfDay: number; absent: number; workSeconds: number }>();
    members.forEach((m) => attByUser.set(m.id, { present: 0, halfDay: 0, absent: 0, workSeconds: 0 }));

    let totalPresentCount = 0;
    let totalHalfDayCount = 0;
    let totalAbsentCount = 0;
    let totalWorkAllMembers = 0;

    for (const m of members) {
      const bucket = attByUser.get(m.id)!;
      for (const d of activeWorkingPastOrToday) {
        const rec = attLookup.get(`${m.id}::${d}`);
        if (!rec || rec.status === 'ABSENT') {
          bucket.absent++;
          totalAbsentCount++;
          continue;
        }
        let workSec = 0;
        let effectiveStatus = rec.status;
        if (rec.checkInTime) {
          const inMs = new Date(rec.checkInTime).getTime();
          const outMs = rec.checkOutTime
            ? new Date(rec.checkOutTime).getTime()
            : d < todayStr
              ? new Date(`${d}T19:10:00+05:30`).getTime()
              : Date.now();
          const bList = Array.isArray(rec.breaks) ? (rec.breaks as BreakLikeEntry[]) : [];
          const breakSec = sumNonWorkingBreakSeconds(bList);
          workSec = Math.max(0, Math.floor((outMs - inMs) / 1000) - breakSec);
          if (rec.checkOutTime || d < todayStr) {
            effectiveStatus = workSec >= 6.5 * 3600 ? 'PRESENT' : 'HALF_DAY';
          } else {
            effectiveStatus = 'PRESENT';
          }
        }
        bucket.workSeconds += workSec;
        totalWorkAllMembers += workSec;

        if (effectiveStatus === 'HALF_DAY') {
          bucket.halfDay++;
          totalHalfDayCount++;
        } else {
          bucket.present++;
          totalPresentCount++;
        }
      }
    }

    // Aggregate per member + KPIs
    let recurringCount = 0;
    let customCount = 0;
    let completedCount = 0;
    let dueCompletedCount = 0;
    let inProgressCount = 0;
    let pendingCount = 0;
    let dueCount = 0;
    let totalTarget = 0;
    let totalAchieved = 0;
    let totalCalls = 0;
    let totalCallsTarget = 0;
    let totalSalesAmount = 0;
    let totalSalesTarget = 0;
    let totalChanges = 0;

    const moduleMap = new Map<string, { name: string; target: number; achieved: number; inProgress: number; pending: number }>();
    modules.forEach((mod) => moduleMap.set(mod.id, { name: mod.name, target: 0, achieved: 0, inProgress: 0, pending: 0 }));

    const memberStats = new Map<
      string,
      {
        assigned: number;
        completed: number;
        dueCompleted: number;
        inProgress: number;
        pending: number;
        target: number;
        achieved: number;
        callsTarget: number;
        callsAchieved: number;
        amountTarget: number;
        amountAchieved: number;
        changesCount: number;
      }
    >();
    members.forEach((m) =>
      memberStats.set(m.id, {
        assigned: 0,
        completed: 0,
        dueCompleted: 0,
        inProgress: 0,
        pending: 0,
        target: 0,
        achieved: 0,
        callsTarget: 0,
        callsAchieved: 0,
        amountTarget: 0,
        amountAchieved: 0,
        changesCount: 0,
      })
    );

    const completedHighlights: string[] = [];
    const pendingHighlights: string[] = [];
    const seenChecklistHighlightKeys = new Set<string>();
    const blockersList: string[] = [];

    for (const { task, meta } of matchedTasks) {
      const isRec = meta.timelineType === 'DAILY' || meta.timelineType === 'WEEKLY' || meta.timelineType === 'MONTHLY';
      if (isRec) recurringCount++;
      else customCount++;

      const statusInfo = resolveTaskStatusInfo(task, meta, todayStr);
      if (statusInfo.isDone) {
        completedCount++;
        if (statusInfo.bucket === 'DUE_COMPLETE') {
          dueCompletedCount++;
        }
        if (completedHighlights.length < 4) {
          completedHighlights.push(`${meta.taskName}: ${statusInfo.label} (${meta.achieved}/${meta.target})`);
        }
      } else {
        if (statusInfo.isInProgress) {
          inProgressCount++;
        } else if (statusInfo.isOverdue) {
          dueCount++;
        } else {
          pendingCount++;
        }
        if (pendingHighlights.length < 4) {
          pendingHighlights.push(`${meta.taskName}: ${statusInfo.label}${meta.target > 0 ? ` (${meta.achieved}/${meta.target})` : ''}`);
        }
      }

      totalTarget += meta.target;
      totalAchieved += meta.achieved;
      totalCalls += meta.callsAchieved;
      totalCallsTarget += meta.callsTarget;
      totalSalesAmount += meta.amountAchieved;
      totalSalesTarget += meta.amountTarget;
      if (reportMode === 'SOCIAL_MEDIA') {
        totalChanges += meta.changesCount;
      }

      const ms = task.assignedToId ? memberStats.get(task.assignedToId) : undefined;
      if (ms) {
        ms.assigned++;
        if (statusInfo.isDone) {
          ms.completed++;
          if (statusInfo.bucket === 'DUE_COMPLETE') ms.dueCompleted++;
        } else if (statusInfo.isInProgress) {
          ms.inProgress++;
        } else {
          ms.pending++;
        }
        ms.target += meta.target;
        ms.achieved += meta.achieved;
        ms.callsTarget += meta.callsTarget;
        ms.callsAchieved += meta.callsAchieved;
        ms.amountTarget += meta.amountTarget;
        ms.amountAchieved += meta.amountAchieved;
        if (reportMode === 'SOCIAL_MEDIA') {
          ms.changesCount += meta.changesCount;
        }
      }

      const modEntry = moduleMap.get(meta.moduleId) || moduleMap.values().next().value;
      if (modEntry) {
        modEntry.target += meta.target;
        modEntry.achieved += meta.achieved;
        if (!statusInfo.isDone) {
          if (statusInfo.isInProgress) modEntry.inProgress++;
          else modEntry.pending++;
        }
      }

      const groupMatch = (task.description || '').match(/TASK_GROUP:([^|\s]+)/);
      const groupKey = groupMatch ? groupMatch[1] : task.id;
      const items = parseChecklistFromDesc(task.description || '');
      for (const it of items) {
        const dedup = `${groupKey}::${it.id}`;
        if (seenChecklistHighlightKeys.has(dedup)) continue;
        seenChecklistHighlightKeys.add(dedup);
        if (it.completed && completedHighlights.length < 5) {
          completedHighlights.push(`Checklist "${it.text}" done by ${it.completedByName || task.assignedTo?.name || 'Member'}`);
        } else if (!it.completed && pendingHighlights.length < 5) {
          pendingHighlights.push(`Checklist pending: "${it.text}"`);
        }
      }

      const blockers = parseBlockersTag(task.description || '');
      for (const b of blockers) {
        if (b.status === 'OPEN' && b.reason && blockersList.length < 3) {
          blockersList.push(`${meta.taskName}: ${b.reason}`);
        }
      }
    }

    const memberRows: PdfMemberSummaryRow[] = members.map((m) => {
      const att = attByUser.get(m.id)!;
      const st = memberStats.get(m.id)!;
      const scorePct = st.target > 0 ? Math.min(100, Math.round((st.achieved / st.target) * 100)) : st.assigned > 0 ? Math.round((st.completed / st.assigned) * 100) : 0;
      return {
        id: m.id,
        name: m.name,
        role: m.role.name,
        presentDays: att.present,
        halfDays: att.halfDay,
        absentDays: att.absent,
        assignedTasks: st.assigned,
        completedTasks: st.completed,
        dueCompletedTasks: st.dueCompleted,
        inProgressTasks: st.inProgress,
        pendingTasks: st.pending,
        target: st.target,
        achieved: st.achieved,
        callsTarget: st.callsTarget,
        callsAchieved: st.callsAchieved,
        amountTarget: st.amountTarget,
        amountAchieved: st.amountAchieved,
        ...(reportMode === 'SOCIAL_MEDIA' ? { changesCount: st.changesCount } : {}),
        workSeconds: att.workSeconds,
        scorePct,
      };
    });

    const totalPossibleAtt = totalPresentCount + totalHalfDayCount + totalAbsentCount;
    const attendanceRate = totalPossibleAtt > 0 ? Math.round(((totalPresentCount + totalHalfDayCount * 0.5) / totalPossibleAtt) * 100) : 100;
    const completionRate = matchedTasks.length > 0 ? Math.round((completedCount / matchedTasks.length) * 100) : 0;
    const targetRate = totalTarget > 0 ? Math.min(100, Math.round((totalAchieved / totalTarget) * 100)) : completionRate;

    const moduleRows: PdfModuleSummaryRow[] = Array.from(moduleMap.values()).map((m) => ({
      name: m.name,
      target: m.target,
      achieved: m.achieved,
      pct: m.target > 0 ? Math.min(100, Math.round((m.achieved / m.target) * 100)) : 0,
      inProgress: m.inProgress,
      pending: m.pending,
    }));

    // Build Page 2 Category Cards & Transposed Matrix (Members in columns, Task Types in rows)
    const matrixMembers = [...memberRows]
      .sort((a, b) => b.assignedTasks - a.assignedTasks || b.achieved - a.achieved)
      .slice(0, 6);
    const matrixCols: PdfMatrixColumn[] = matrixMembers.map((m) => ({
      id: m.id,
      name: m.name.split(' ')[0],
      role: m.role,
    }));

    const categoryCards: PdfCategoryCard[] = [];
    const matrixRows: PdfMatrixRow[] = [];

    if (reportMode === 'SOCIAL_MEDIA') {
      const specs = [
        { key: 'SHORT', label: 'Short Video' },
        { key: 'LONG', label: 'Long Video' },
        { key: 'AD', label: 'Ad Creative' },
        { key: 'POST', label: 'Posts' },
        { key: 'CAROUSEL', label: 'Carousels' },
        { key: 'BANNER_THUMB', label: 'Banners & Thumbnails' },
      ];

      const totalsPerMember = new Map<string, { a: number; t: number }>();
      matrixCols.forEach((c) => totalsPerMember.set(c.id, { a: 0, t: 0 }));

      for (const sp of specs) {
        const byMember = new Map<string, { a: number; t: number }>();
        matrixCols.forEach((c) => byMember.set(c.id, { a: 0, t: 0 }));
        let rowA = 0;
        let rowT = 0;

        for (const { task, meta } of matchedTasks) {
          let a = 0;
          let t = 0;
          if (sp.key === 'SHORT') {
            a = meta.shortAchieved;
            t = meta.shortTarget;
          } else if (sp.key === 'LONG') {
            a = meta.longAchieved;
            t = meta.longTarget;
          } else if (sp.key === 'AD') {
            if (`${meta.taskType} ${meta.taskName}`.toLowerCase().includes('ad')) {
              a = meta.achieved;
              t = meta.target;
            }
          } else if (sp.key === 'POST') {
            a = meta.postAchieved;
            t = meta.postTarget;
          } else if (sp.key === 'CAROUSEL') {
            a = meta.carouselAchieved;
            t = meta.carouselTarget;
          } else if (sp.key === 'BANNER_THUMB') {
            a = meta.bannerAchieved + meta.thumbnailAchieved;
            t = meta.bannerTarget + meta.thumbnailTarget;
          }
          rowA += a;
          rowT += t;
          const mb = task.assignedToId ? byMember.get(task.assignedToId) : undefined;
          if (mb) {
            mb.a += a;
            mb.t += t;
          }
          const totM = task.assignedToId ? totalsPerMember.get(task.assignedToId) : undefined;
          if (totM) {
            totM.a += a;
            totM.t += t;
          }
        }

        const pct = rowT > 0 ? Math.round((rowA / rowT) * 100) : 0;
        categoryCards.push({
          label: sp.label,
          achieved: rowA,
          target: rowT,
          subText: `${pct}% Done`,
        });

        matrixRows.push({
          label: sp.label,
          values: matrixCols.map((c) => {
            const cell = byMember.get(c.id)!;
            return cell.t > 0 || cell.a > 0 ? `${cell.a} / ${cell.t}` : '-';
          }),
          teamTotal: `${rowA} / ${rowT}`,
        });
      }

      const grandA = Array.from(totalsPerMember.values()).reduce((s, x) => s + x.a, 0);
      const grandT = Array.from(totalsPerMember.values()).reduce((s, x) => s + x.t, 0);
      matrixRows.push({
        label: 'Total Deliverables',
        values: matrixCols.map((c) => {
          const cell = totalsPerMember.get(c.id)!;
          return `${cell.a} / ${cell.t}`;
        }),
        teamTotal: `${grandA} / ${grandT}`,
        isTotal: true,
      });

      const changesByMember = new Map<string, number>();
      matrixCols.forEach((c) => changesByMember.set(c.id, 0));
      for (const { task, meta } of matchedTasks) {
        if (task.assignedToId && changesByMember.has(task.assignedToId)) {
          changesByMember.set(task.assignedToId, (changesByMember.get(task.assignedToId) || 0) + meta.changesCount);
        }
      }
      matrixRows.push({
        label: 'Changes',
        values: matrixCols.map((c) => String(changesByMember.get(c.id) || 0)),
        teamTotal: String(totalChanges),
      });
    } else {
      // Sales or Standard Task-Type aggregation
      const byType = new Map<string, { totalA: number; totalT: number; taskCount: number; perMember: Map<string, { a: number; t: number }> }>();
      for (const { task, meta } of matchedTasks) {
        const label = meta.taskType || 'General Task';
        let entry = byType.get(label);
        if (!entry) {
          entry = { totalA: 0, totalT: 0, taskCount: 0, perMember: new Map() };
          byType.set(label, entry);
        }
        const aVal = reportMode === 'SALES' && meta.callsTarget > 0 ? meta.callsAchieved : meta.achieved;
        const tVal = reportMode === 'SALES' && meta.callsTarget > 0 ? meta.callsTarget : meta.target;
        entry.totalA += aVal;
        entry.totalT += tVal;
        entry.taskCount++;
        if (task.assignedToId) {
          const prev = entry.perMember.get(task.assignedToId) || { a: 0, t: 0 };
          entry.perMember.set(task.assignedToId, { a: prev.a + aVal, t: prev.t + tVal });
        }
      }

      const topTypes = Array.from(byType.entries())
        .sort((a, b) => b[1].taskCount - a[1].taskCount || b[1].totalT - a[1].totalT)
        .slice(0, reportMode === 'SALES' ? 4 : 5);

      for (const [label, entry] of topTypes) {
        const pct = entry.totalT > 0 ? Math.round((entry.totalA / entry.totalT) * 100) : 0;
        categoryCards.push({
          label,
          achieved: entry.totalA,
          target: entry.totalT,
          subText: `${entry.taskCount} Tasks | ${pct}%`,
        });

        matrixRows.push({
          label,
          values: matrixCols.map((c) => {
            const cell = entry.perMember.get(c.id);
            return cell ? `${cell.a} / ${cell.t}` : '-';
          }),
          teamTotal: `${entry.totalA} / ${entry.totalT}`,
        });
      }

      if (reportMode === 'SALES') {
        categoryCards.push({
          label: 'Sales Revenue',
          achieved: totalSalesAmount,
          target: totalSalesTarget,
          subText: totalSalesTarget > 0 ? `${Math.round((totalSalesAmount / totalSalesTarget) * 100)}% Revenue` : 'Revenue',
          isCurrency: true,
        });
        matrixRows.push({
          label: 'Sales Revenue (Rs.)',
          values: matrixCols.map((c) => {
            const mr = memberRows.find((r) => r.id === c.id);
            return mr ? `Rs.${mr.amountAchieved.toLocaleString('en-IN')}` : '-';
          }),
          teamTotal: `Rs.${totalSalesAmount.toLocaleString('en-IN')}`,
        });
      }

      matrixRows.push({
        label: reportMode === 'SALES' ? 'Total Calls / Output' : 'Total Output (Ach / Tgt)',
        values: matrixCols.map((c) => {
          const mr = memberRows.find((r) => r.id === c.id);
          if (!mr) return '0 / 0';
          return reportMode === 'SALES' && mr.callsTarget > 0
            ? `${mr.callsAchieved} / ${mr.callsTarget}`
            : `${mr.achieved} / ${mr.target}`;
        }),
        teamTotal: reportMode === 'SALES' && totalCallsTarget > 0 ? `${totalCalls} / ${totalCallsTarget}` : `${totalAchieved} / ${totalTarget}`,
        isTotal: true,
      });
    }

    // Deduplicate Key Tasks for Page 2 Brief
    const keyTasks: PdfKeyTaskRow[] = [];
    const seenTaskGroups = new Set<string>();
    for (const { task, meta } of matchedTasks) {
      if (keyTasks.length >= 6) break;
      const gMatch = (task.description || '').match(/TASK_GROUP:([^|\s]+)/);
      const groupKey = gMatch ? gMatch[1] : task.id;
      if (seenTaskGroups.has(groupKey)) continue;
      seenTaskGroups.add(groupKey);

      const groupSiblings = gMatch
        ? matchedTasks.filter((m) => (m.task.description || '').includes(`TASK_GROUP:${groupKey}`))
        : [{ task, meta }];
      const assigneeNames = Array.from(
        new Set(groupSiblings.map((s) => s.task.assignedTo?.name || 'Member'))
      ).join(', ');

      const items = parseChecklistFromDesc(task.description || '');
      const checklistLines = items.map((it) =>
        it.completed ? `[Done] ${it.text} - by ${it.completedByName || task.assignedTo?.name || 'Member'}` : `[Pending] ${it.text}`
      );

      const statusInfo = resolveTaskStatusInfo(task, meta, todayStr);
      const isSalesRepRow = isPermanentSalesTodayReportTask(task);
      const countLabel = isSalesRepRow
        ? `Calls: ${meta.callsAchieved} | Rs.${meta.amountAchieved.toLocaleString('en-IN')}`
        : meta.target > 0 || meta.achieved > 0
          ? `${meta.achieved} / ${meta.target}`
          : '-';
      keyTasks.push({
        title: meta.taskName,
        taskType: meta.taskType,
        timeline: meta.timelineType,
        assignees: assigneeNames,
        status: statusInfo.label,
        countLabel,
        ...(reportMode === 'SOCIAL_MEDIA' ? { changesCount: meta.changesCount } : {}),
        checklistLines,
        remark: meta.remark || '-',
      });
    }

    // Complete per-assignment task details (untruncated) for Today's shareable report
    const dailyTaskItems: PdfKeyTaskRow[] = matchedTasks.map(({ task, meta }) => {
      const statusInfo = resolveTaskStatusInfo(task, meta, todayStr);
      const isSalesRepRow = isPermanentSalesTodayReportTask(task);
      const isSavedSalesRep = isSalesRepRow && ((task.description || '').includes('IS_ACHIEVED_SAVED:true') || meta.callsAchieved > 0 || meta.amountAchieved > 0);
      const countLabel = isSalesRepRow
        ? isSavedSalesRep
          ? `${meta.callsAchieved} Calls, ₹${meta.amountAchieved.toLocaleString('en-IN')}`
          : 'Not submitted'
        : meta.target > 0 || meta.achieved > 0
          ? `${meta.achieved}/${meta.target}`
          : '—';
      return {
        title: meta.taskName,
        taskType: meta.taskType,
        timeline: meta.timelineType,
        assignees: task.assignedTo?.name || 'Member',
        status: statusInfo.label,
        countLabel,
        ...(reportMode === 'SOCIAL_MEDIA' ? { changesCount: meta.changesCount } : {}),
        checklistLines: [],
        remark: meta.remark || '-',
      };
    });

    const topPerformer = [...memberRows].sort((a, b) => b.scorePct - a.scorePct)[0];
    const managementNotes: string[] = [];
    if (topPerformer && topPerformer.assignedTasks > 0) {
      managementNotes.push(`Top Performer: ${topPerformer.name} (${topPerformer.scorePct}% score)`);
    }
    managementNotes.push(`Half Days (< 6.5h rule): ${totalHalfDayCount} recorded across period`);
    if (dueCount > 0) {
      managementNotes.push(`Overdue Tasks Alert: ${dueCount} tasks past due date`);
    }

    const periodLabelMap: Record<ReportPeriodType, string> = {
      weekly: 'Weekly',
      '15days': '15-Day',
      monthly: 'Monthly',
      custom: 'Custom',
    };

    const result: PdfReportData = {
      departmentName,
      reportMode,
      periodType,
      periodLabel: periodLabelMap[periodType],
      fromDate: fromStr,
      toDate: toStr,
      generatedAt: todayStr,
      generatedBy: `${currentUser.name} (${currentUser.role.name})`,
      kpis: {
        totalTasks: matchedTasks.length,
        recurringTasks: recurringCount,
        customTasks: customCount,
        completedTasks: completedCount,
        dueCompletedTasks: dueCompletedCount,
        inProgressTasks: inProgressCount,
        pendingTasks: pendingCount,
        dueTasks: dueCount,
        completionRate,
        totalTarget,
        totalAchieved,
        targetRate,
        attendanceRate,
        totalCalls,
        totalCallsTarget,
        totalSalesAmount,
        totalSalesTarget,
        ...(reportMode === 'SOCIAL_MEDIA' ? { totalChanges } : {}),
      },
      memberRows,
      moduleRows,
      highlights: {
        completed: completedHighlights,
        pending: pendingHighlights,
        notes: managementNotes,
      },
      categoryCards,
      matrix: {
        columns: matrixCols,
        rows: matrixRows,
      },
      keyTasks,
      dailyTaskItems,
      attendanceBrief: {
        workingDays: workingDates.length,
        holidaysCount: rangeDates.length - workingDates.length,
        presentCount: totalPresentCount,
        halfDayCount: totalHalfDayCount,
        absentCount: totalAbsentCount,
        totalWorkLabel: formatWorkHours(totalWorkAllMembers),
      },
      blockers: blockersList,
      actionNotes: [
        inProgressCount + pendingCount > 0
          ? `Review ${inProgressCount} in-progress and ${pendingCount} pending tasks in next cycle.`
          : 'All assigned tasks completed in period.',
      ],
    };

    return NextResponse.json(result);
  } catch (error) {
    console.error('Error generating PDF report data:', error);
    return NextResponse.json({ error: 'Failed to prepare report data' }, { status: 500 });
  }
}
