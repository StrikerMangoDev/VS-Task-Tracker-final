import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { randomUUID } from 'crypto';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { format } from 'date-fns';
import { recordTaskHistory } from '@/lib/task-history';
import { notifyUsersOfTaskAssignment } from '@/lib/task-notifications';
import { getIstDateString } from '@/lib/date/ist';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const allowedManagers = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST'];
    const isManagerOrAdmin = allowedManagers.includes(session.role);
    const isTeamMember = session.role === 'TEAM_MEMBER';

    if (!isManagerOrAdmin && !isTeamMember) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { assignments: rawAssignments, departmentId } = body;

    if (!rawAssignments || !Array.isArray(rawAssignments) || rawAssignments.length === 0) {
      return NextResponse.json({ error: 'No assignments provided' }, { status: 400 });
    }

    // Support multi-select assignment: expand userIds if provided and attach shared TASK_GROUP for 2+ assignees
    const assignments = rawAssignments.flatMap((a: any) => {
      if (Array.isArray(a.userIds) && a.userIds.length > 0) {
        const uniqueUserIds = Array.from(new Set(a.userIds.filter(Boolean))) as string[];
        const taskGroupId = uniqueUserIds.length > 1 ? randomUUID() : undefined;
        return uniqueUserIds.map((uid: string) => ({ ...a, userId: uid, taskGroupId }));
      }
      return [a];
    });

    // Team members can assign tasks to themselves and/or teammates in their department family
    if (isTeamMember) {
      const currentUserDept = session.departmentId
        ? await prisma.department.findUnique({
            where: { id: session.departmentId },
            select: { id: true, parentId: true }
          })
        : null;
      const rootDeptId = currentUserDept?.parentId || session.departmentId;
      const familyDepts = rootDeptId
        ? await prisma.department.findMany({
            where: { OR: [{ id: rootDeptId }, { parentId: rootDeptId }] },
            select: { id: true }
          })
        : [];
      const allowedDeptIds = new Set(familyDepts.map((d) => d.id));
      const targetUserIds = Array.from(new Set(assignments.map((a) => a.userId).filter(Boolean))) as string[];
      const targetUsers = targetUserIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: targetUserIds }, status: 'ACTIVE' },
            select: { id: true, departmentId: true }
          })
        : [];
      const targetUserMap = new Map(targetUsers.map((u) => [u.id, u]));
      const isInvalid = assignments.some((a) => {
        if (!a.userId) return true;
        if (a.userId === session.userId) return false;
        const target = targetUserMap.get(a.userId);
        if (!target) return true;
        return allowedDeptIds.size > 0 && (!target.departmentId || !allowedDeptIds.has(target.departmentId));
      });
      if (isInvalid) {
        return NextResponse.json(
          { error: 'Team members can only assign tasks to members within their department' },
          { status: 403 }
        );
      }
    }

    const missingDueDate = assignments.some((a: any) => 
      a.timelineType !== 'DAILY' && a.timelineType !== 'WEEKLY' && a.timelineType !== 'MONTHLY' && (!a.dueDate || (typeof a.dueDate === 'string' && !a.dueDate.trim()))
    );
    if (missingDueDate) {
      return NextResponse.json({ error: 'Due Date & Time is required for non-recurring tasks.' }, { status: 400 });
    }

    // Validate that no assignee is marked ABSENT or not checked in on their task start/due date
    const todayStr = getIstDateString();
    const todayDayIdx = new Date(`${todayStr}T12:00:00+05:30`).getDay();
    for (const assignment of assignments) {
      if (assignment.userId) {
        // Daily tasks do not assign on Sunday (Sunday is an off day; task starts on Monday)
        if (assignment.timelineType === 'DAILY' && todayDayIdx === 0) {
          continue;
        }

        // Weekly tasks: if today is not in the selected recurrence days, skip today's attendance check
        if (assignment.timelineType === 'WEEKLY') {
          const todayDayCode = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][todayDayIdx];
          const weekDays = Array.isArray(assignment.weekDays) ? assignment.weekDays : [];
          if (!weekDays.includes(todayDayCode)) {
            continue;
          }
        }

        // Monthly tasks: if today is outside the selected day range, skip today's attendance check
        if (assignment.timelineType === 'MONTHLY') {
          const startDay = assignment.monthStartDay || assignment.monthDay || 1;
          const endDay = assignment.monthEndDay || startDay;
          const minDay = Math.min(startDay, endDay);
          const maxDay = Math.max(startDay, endDay);
          const todayDateNum = new Date().getDate();
          if (todayDateNum < minDay || todayDateNum > maxDay) {
            continue;
          }
        }

        let dateStr: string;
        const isRecurring = assignment.timelineType === 'DAILY' || assignment.timelineType === 'WEEKLY' || assignment.timelineType === 'MONTHLY';
        if (isRecurring) {
          dateStr = todayStr;
        } else if (assignment.dueDate) {
          if (typeof assignment.dueDate === 'string' && !assignment.dueDate.includes('T')) {
            dateStr = assignment.dueDate;
          } else {
            dateStr = format(new Date(assignment.dueDate), 'yyyy-MM-dd');
          }
        } else {
          dateStr = todayStr;
        }

        const attendanceRecord = await prisma.attendance.findUnique({
          where: {
            userId_date: {
              userId: assignment.userId,
              date: dateStr
            }
          }
        });
        const isAbsent = dateStr <= todayStr
          ? (!attendanceRecord || attendanceRecord.status === 'ABSENT')
          : (attendanceRecord && attendanceRecord.status === 'ABSENT');

        if (isAbsent) {
          const u = await prisma.user.findUnique({ where: { id: assignment.userId }, select: { name: true } });
          const reason = dateStr === todayStr ? 'is absent / not checked in today' : `is on leave / absent on ${dateStr}`;
          return NextResponse.json({ 
            error: `Cannot assign task to ${u?.name || 'Member'}: Member ${reason}.` 
          }, { status: 400 });
        }
      }
    }

    // Pre-fetch module and user department mappings in bulk to eliminate N+1 queries in the loop
    const neededModuleIds = Array.from(new Set(assignments.map(a => a.moduleId).filter(Boolean)));
    const neededUserIds = Array.from(new Set(assignments.map(a => a.userId).filter(Boolean)));
    
    const [prefetchedModules, prefetchedUsers, allActiveModules] = await Promise.all([
      neededModuleIds.length > 0 
        ? prisma.module.findMany({
            where: { id: { in: neededModuleIds } },
            select: { id: true, departmentId: true, department: { select: { id: true, parentId: true } } }
          })
        : Promise.resolve([]),
      neededUserIds.length > 0
        ? prisma.user.findMany({
            where: { id: { in: neededUserIds } },
            select: { id: true, departmentId: true, department: { select: { id: true, parentId: true } } }
          })
        : Promise.resolve([]),
      prisma.module.findMany({
        where: { isActive: true },
        select: { id: true, departmentId: true },
        orderBy: { name: 'asc' }
      })
    ]);

    const moduleDeptMap = new Map(prefetchedModules.map(m => [m.id, m.departmentId]));
    const moduleParentDeptMap = new Map(prefetchedModules.map(m => [m.id, m.department?.parentId || null]));
    const userDeptMap = new Map(prefetchedUsers.map(u => [u.id, u.departmentId]));
    const userParentDeptMap = new Map(prefetchedUsers.map(u => [u.id, u.department?.parentId || null]));
    const firstModuleByDept = new Map<string, string>();
    for (const mod of allActiveModules) {
      if (mod.departmentId && !firstModuleByDept.has(mod.departmentId)) {
        firstModuleByDept.set(mod.departmentId, mod.id);
      }
    }

    const createdTasks = await Promise.all(
      assignments.map(async (assignment) => {
        const timelineType = assignment.timelineType || 'DAILY';
        let taskDueDate: Date | null = null;
        let taskStartDate: Date | null = null;

        if (timelineType === 'DAILY' || timelineType === 'WEEKLY' || timelineType === 'MONTHLY') {
          // Recurring tasks do not have an ending due date.
          // DAILY tasks assign Monday–Saturday, excluding Sunday.
          // If created on Sunday, start date moves to Monday 10:00 AM IST.
          if (timelineType === 'DAILY' && todayDayIdx === 0) {
            const monday = new Date(`${todayStr}T12:00:00+05:30`);
            monday.setDate(monday.getDate() + 1);
            taskStartDate = new Date(`${getIstDateString(monday)}T10:00:00+05:30`);
          } else {
            taskStartDate = new Date(`${todayStr}T10:00:00+05:30`);
          }
          taskDueDate = null;
        } else {
          if (assignment.dueDate) {
            if (typeof assignment.dueDate === 'string' && !assignment.dueDate.includes('T')) {
              taskDueDate = new Date(`${assignment.dueDate}T19:00:00`);
            } else {
              taskDueDate = new Date(assignment.dueDate);
            }

            const dueDayStr = format(taskDueDate, 'yyyy-MM-dd');
            const holiday = (prisma as any).holiday?.findFirst
              ? await prisma.holiday.findFirst({
                  where: { date: dueDayStr, type: 'HOLIDAY' }
                })
              : null;
            if (holiday) {
              throw new Error(
                `Cannot set task Due Date / End Date on ${dueDayStr}: Official Holiday (${holiday.name}). Tasks cannot end on an official holiday.`
              );
            }
          }
          if (assignment.startDate) {
            if (typeof assignment.startDate === 'string' && !assignment.startDate.includes('T')) {
              taskStartDate = new Date(`${assignment.startDate}T10:00:00`);
            } else {
              taskStartDate = new Date(assignment.startDate);
            }
          } else {
            taskStartDate = new Date();
          }
        }

        const isAdditional = (assignment.moduleName || '').toLowerCase().includes('additional');
        const isNonCore = assignment.brandName || assignment.taskType || isAdditional;
        const titlePrefix = isNonCore ? '' : 'Daily Target: ';
        
        let finalTitle = assignment.taskTitle;
        if (!finalTitle) {
          if (isAdditional) {
            const typePrefix = assignment.taskType ? `${assignment.taskType}: ` : '';
            finalTitle = `${typePrefix}${assignment.taskName || 'Additional Task'}`;
          } else {
            finalTitle = `${titlePrefix}${assignment.moduleName}`;
          }
        }

        const weekDaysArr = Array.isArray(assignment.weekDays) ? assignment.weekDays : [];
        const weekDaysStr = weekDaysArr.join(',');
        const monthStartDayNum = assignment.monthStartDay || assignment.monthDay || (taskStartDate ? taskStartDate.getDate() : 1) || 1;
        const monthEndDayNum = assignment.monthEndDay || monthStartDayNum;

        const forTag = assignment.forClient ? `FOR:${assignment.forClient} | ` : '';
        const brandTag = assignment.brandName ? `BRAND:${assignment.brandName} | ` : '';
        const typeTag = assignment.taskType ? `TYPE:${assignment.taskType} | ` : '';
        const nameTag = assignment.taskName ? `NAME:${assignment.taskName} | ` : '';
        const assignByTag = assignment.assignBy ? `ASSIGNED_BY:${assignment.assignBy} | ` : '';
        const startTag = taskStartDate ? `START_DATE:${taskStartDate.toISOString()} | ` : '';
        const timelineTag = `TIMELINE:${timelineType} | `;
        const weekDaysTag = weekDaysStr ? `WEEK_DAYS:${weekDaysStr} | ` : '';
        const monthDayTag = timelineType === 'MONTHLY' 
          ? `MONTH_START_DAY:${monthStartDayNum} | MONTH_END_DAY:${monthEndDayNum} | MONTH_DAY:${monthStartDayNum} | ` 
          : '';

        const shortTag = assignment.shortTarget ? `SHORT_TARGET:${assignment.shortTarget} | ` : '';
        const longTag = assignment.longTarget ? `LONG_TARGET:${assignment.longTarget} | ` : '';
        const postTag = assignment.postTarget ? `POST_TARGET:${assignment.postTarget} | ` : '';
        const carouselTag = assignment.carouselTarget ? `CAROUSEL_TARGET:${assignment.carouselTarget} | ` : '';
        const thumbnailTag = assignment.thumbnailTarget ? `THUMBNAIL_TARGET:${assignment.thumbnailTarget} | ` : '';
        const bannerTag = assignment.bannerTarget ? `BANNER_TARGET:${assignment.bannerTarget} | ` : '';

        const moduleDeptId = assignment.moduleId ? moduleDeptMap.get(assignment.moduleId) : undefined;
        const moduleParentDeptId = assignment.moduleId ? moduleParentDeptMap.get(assignment.moduleId) : null;
        const assigneeDeptId = assignment.userId ? userDeptMap.get(assignment.userId) : undefined;
        const assigneeParentDeptId = assignment.userId ? userParentDeptMap.get(assignment.userId) : null;

        const isSameDeptFamily = Boolean(
          assigneeDeptId && moduleDeptId && (
            assigneeDeptId === moduleDeptId ||
            assigneeParentDeptId === moduleDeptId ||
            moduleParentDeptId === assigneeDeptId ||
            (assigneeParentDeptId && moduleParentDeptId && assigneeParentDeptId === moduleParentDeptId)
          )
        );
        const isCrossDeptAssignment = Boolean(assigneeDeptId && moduleDeptId && !isSameDeptFamily);

        const isAssigneeInSubDept = Boolean(
          assigneeDeptId &&
          assigneeParentDeptId &&
          (!moduleDeptId || isSameDeptFamily)
        );
        const rawSubDeptId = (assignment as { subDepartmentId?: unknown }).subDepartmentId;
        const explicitSubDeptId =
          typeof rawSubDeptId === 'string' && rawSubDeptId && rawSubDeptId !== 'all'
            ? rawSubDeptId
            : undefined;

        let targetDeptId = isCrossDeptAssignment
          ? assigneeDeptId
          : isAssigneeInSubDept
            ? assigneeDeptId
            : (explicitSubDeptId || moduleDeptId || departmentId || session.departmentId);
        if (!targetDeptId && assigneeDeptId) {
          targetDeptId = assigneeDeptId;
        }

        const effectiveModuleId = isCrossDeptAssignment
          ? (
              firstModuleByDept.get(assigneeDeptId!) ||
              (assigneeParentDeptId ? firstModuleByDept.get(assigneeParentDeptId) : undefined) ||
              assignment.moduleId
            )
          : assignment.moduleId;

        const checklistItems = assignment.keyPoints || assignment.checklist || [];
        const checklistTag = Array.isArray(checklistItems) && checklistItems.length > 0
          ? `CHECKLIST_DATA:${Buffer.from(JSON.stringify(checklistItems), 'utf-8').toString('base64')} | `
          : '';
        const taskGroupTag = assignment.taskGroupId ? `TASK_GROUP:${assignment.taskGroupId} | ` : '';

        const isRecurringTask = timelineType === 'DAILY' || timelineType === 'WEEKLY' || timelineType === 'MONTHLY';
        const occDateStr = taskStartDate ? getIstDateString(taskStartDate) : todayStr;
        const recurrenceMetaTags = isRecurringTask
          ? `SERIES_START_DATE:${occDateStr} | OCCURRENCE_DATE:${occDateStr} | `
          : '';

        const descTag = assignment.description ? `DESC:${assignment.description.replace(/\|/g, '-')} | ` : '';
        const cleanRawDocLink = typeof assignment.rawDocumentLink === 'string'
          ? assignment.rawDocumentLink.trim().replace(/\|/g, '')
          : '';
        const rawDocTag = cleanRawDocLink ? `RAW_DOC_LINK:${cleanRawDocLink} | ` : '';
        const readableDesc = assignment.description 
          ? assignment.description 
          : `Complete ${assignment.target} task(s) for ${assignment.moduleName}.`;

        return withDbRetry(() =>
          prisma.task.create({
            data: {
              title: finalTitle,
              description: `${forTag}${brandTag}${typeTag}${nameTag}${assignByTag}${startTag}${timelineTag}${weekDaysTag}${monthDayTag}${recurrenceMetaTags}${taskGroupTag}${checklistTag}${descTag}${rawDocTag}TARGET:${assignment.target} | ${shortTag}${longTag}${postTag}${carouselTag}${thumbnailTag}${bannerTag}MODULE:${effectiveModuleId} | CHANNEL:${assignment.channelId || 'NONE'} | ${readableDesc}`,
              priority: 'HIGH',
              status: 'ASSIGNED',
              frequency: timelineType,
              startDate: taskStartDate,
              dueDate: taskDueDate,
              departmentId: targetDeptId || '',
              assignedToId: assignment.userId,
              createdById: session.userId,
            }
          })
        );
      })
    );

    const creator = await withDbRetry(() =>
      prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, role: { select: { name: true } } } })
    );
    const historyEntries = createdTasks.map(createdTask => {
      const dueStr = createdTask.dueDate ? format(new Date(createdTask.dueDate), 'dd MMM yyyy, hh:mm a') : 'No Due Date';
      const startStr = createdTask.startDate ? format(new Date(createdTask.startDate), 'dd MMM yyyy, hh:mm a') : 'No Start Date';
      const tType = createdTask.frequency || 'DAILY';
      const monthStart = createdTask.description?.match(/MONTH_START_DAY:([^|]+)/)?.[1] || createdTask.description?.match(/MONTH_DAY:([^|]+)/)?.[1] || '1';
      const monthEnd = createdTask.description?.match(/MONTH_END_DAY:([^|]+)/)?.[1] || monthStart;
      const monthText = monthStart === monthEnd ? `Monthly (Day ${monthStart})` : `Monthly (Day ${monthStart} - ${monthEnd})`;
      const tDetail = tType === 'WEEKLY' ? `Weekly (${createdTask.description?.match(/WEEK_DAYS:([^|]+)/)?.[1] || 'Custom Days'})` : tType === 'MONTHLY' ? monthText : 'Daily';

      return {
        taskId: createdTask.id,
        taskTitle: createdTask.title,
        departmentId: createdTask.departmentId,
        userId: session.userId,
        userName: creator?.name || 'Manager',
        userRole: creator?.role?.name || session.role,
        action: 'TASK_CREATED',
        details: `Task assigned. Timeline: ${tDetail}, Start: ${startStr}, Due: ${dueStr}`
      };
    });

    if (historyEntries.length > 0) {
      await withDbRetry(() => prisma.taskHistory.createMany({ data: historyEntries }));
    }

    await notifyUsersOfTaskAssignment({
      items: createdTasks.map((t) => ({
        taskId: t.id,
        taskTitle: t.title,
        assigneeId: t.assignedToId,
        departmentId: t.departmentId,
        timelineType: t.frequency,
        startDate: t.startDate,
        dueDate: t.dueDate,
        description: t.description,
      })),
      assignerId: session.userId,
      assignerName: creator?.name || 'Manager',
    }).catch((notifyErr) => {
      console.error('Task assignment notification error:', notifyErr);
    });

    revalidatePath('/admin/departments');
    revalidatePath('/departments/my');

    return NextResponse.json({ success: true, tasks: createdTasks });
  } catch (error: any) {
    console.error('Error assigning tasks:', error);
    return NextResponse.json({ error: error.message || 'Failed to assign tasks' }, { status: 500 });
  }
}
