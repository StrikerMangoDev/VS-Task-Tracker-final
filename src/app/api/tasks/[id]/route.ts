import { NextResponse, after } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { compareAndRecordTaskChanges, recordTaskHistory } from '@/lib/task-history';
import { notifyUsersOfTaskAssignment } from '@/lib/task-notifications';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import { getIstDateString, shiftIstDateString } from '@/lib/date/ist';
import { isPermanentSalesTodayReportTask } from '@/lib/sales-today-report';
import { isWebinarCalendarTask } from '@/lib/webinar-task-helpers';
import { encodeChecklistIntoDesc, parseChecklistFromDesc, type TaskChecklistItem } from '@/lib/task-checklist';
import { syncTaskChecklistBackToAutomation } from '@/lib/webinar-calendar';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function stripChecklistTag(desc: string | null | undefined): string {
  return (desc || '')
    .replace(/\s*\|\s*CHECKLIST_DATA:[A-Za-z0-9+/=]+/g, '')
    .replace(/CHECKLIST_DATA:[A-Za-z0-9+/=]+\s*\|\s*/g, '')
    .replace(/CHECKLIST_DATA:[A-Za-z0-9+/=]+/g, '')
    .trim();
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await request.json();
    const editScope: 'from_today' | 'include_past' = body.editScope === 'include_past' ? 'include_past' : 'from_today';

    const allowedFields = ['title', 'description', 'priority', 'status', 'frequency', 'startDate', 'dueDate', 'isPinned', 'assignedToId'];
    const updateData: any = {};
    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updateData[field] = body[field];
      }
    }

    const hasExplicitChecklist = Array.isArray(body.checklist);
    if (Object.keys(updateData).length === 0 && !hasExplicitChecklist) {
      return NextResponse.json({ error: 'No valid fields provided' }, { status: 400 });
    }

    const [oldTask, currentUser] = await Promise.all([
      withDbRetry(() =>
        prisma.task.findUnique({
          where: { id },
          include: { department: { select: { id: true, parentId: true } } }
        })
      ),
      withDbRetry(() =>
        prisma.user.findUnique({
          where: { id: session.userId },
          select: {
            id: true,
            name: true,
            departmentId: true,
            department: { select: { id: true, parentId: true } },
            role: { select: { name: true } }
          }
        })
      )
    ]);
    if (!oldTask) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    if (isPermanentSalesTodayReportTask(oldTask)) {
      return NextResponse.json(
        { error: 'Permanent Sales "Today Report" task cannot be edited.' },
        { status: 403 }
      );
    }

    const isWebinarCalTask = isWebinarCalendarTask(oldTask);
    let syncedChecklist: TaskChecklistItem[] | null = null;
    if (isWebinarCalTask) {
      const sameTimestamp = (a: unknown, b: Date | null) => {
        if (a === undefined) return true;
        if (!a && !b) return true;
        if (!a || !b) return false;
        const pa = new Date(String(a)).getTime();
        return !Number.isNaN(pa) && Math.abs(pa - b.getTime()) < 60_000;
      };
      const attemptNonChecklistEdit =
        (updateData.title !== undefined && updateData.title !== oldTask.title) ||
        (updateData.priority !== undefined && updateData.priority !== oldTask.priority) ||
        (updateData.frequency !== undefined && updateData.frequency !== oldTask.frequency) ||
        (updateData.assignedToId !== undefined && (updateData.assignedToId || null) !== (oldTask.assignedToId || null)) ||
        (updateData.isPinned === false) ||
        !sameTimestamp(updateData.startDate, oldTask.startDate) ||
        !sameTimestamp(updateData.dueDate, oldTask.dueDate) ||
        (!hasExplicitChecklist &&
          updateData.description !== undefined &&
          stripChecklistTag(updateData.description) !== stripChecklistTag(oldTask.description));

      if (attemptNonChecklistEdit) {
        return NextResponse.json(
          { error: 'System (Webinar Calendar) tasks are pinned and locked. Only the checklist can be edited.' },
          { status: 403 }
        );
      }

      delete updateData.title;
      delete updateData.priority;
      delete updateData.frequency;
      delete updateData.startDate;
      delete updateData.dueDate;
      delete updateData.assignedToId;
      updateData.isPinned = true;

      if (hasExplicitChecklist || updateData.description !== undefined) {
        const rawList: TaskChecklistItem[] = hasExplicitChecklist
          ? body.checklist
          : parseChecklistFromDesc(updateData.description || '');
        syncedChecklist = rawList
          .filter((it) => it && typeof it.text === 'string' && it.text.trim().length > 0)
          .map((it) => ({
            id: (it.id || '').trim() || `kp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            text: it.text.trim(),
            completed: Boolean(it.completed),
            ...(it.assignedToId ? { assignedToId: it.assignedToId } : {}),
            ...(it.assignedToName ? { assignedToName: it.assignedToName } : {}),
            ...(it.completedById ? { completedById: it.completedById } : {}),
            ...(it.completedByName ? { completedByName: it.completedByName } : {}),
            ...(it.completedAt ? { completedAt: it.completedAt } : {}),
          }));
        updateData.description = encodeChecklistIntoDesc(oldTask.description || '', syncedChecklist);
        if (syncedChecklist.length > 0 && syncedChecklist.every((it) => it.completed)) {
          updateData.status = 'COMPLETED';
          updateData.completedAt = oldTask.completedAt || new Date();
        } else if (oldTask.status === 'COMPLETED' && updateData.status === undefined) {
          updateData.status = 'ASSIGNED';
          updateData.completedAt = null;
        }
      }
    }

    // SECURITY: Admin can edit/extend any task; Department/Super Manager can edit/extend tasks in their own department(s)
    const roleUpper = (currentUser?.role?.name || session.role || '').toUpperCase();
    const isAdmin = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO'].includes(roleUpper);
    const isDeptManager = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'MANAGER'].includes(roleUpper);
    const isManager = isAdmin || isDeptManager;
    const isEditingDefinition = updateData.title !== undefined || updateData.description !== undefined || updateData.dueDate !== undefined || updateData.startDate !== undefined || updateData.assignedToId !== undefined;

    if (isEditingDefinition && !isManager) {
      return NextResponse.json(
        { error: 'You do not have access to edit this task. Only Admin or Department Manager can edit tasks.' },
        { status: 403 }
      );
    }

    const userRootDeptId = currentUser?.department?.parentId || currentUser?.departmentId || null;
    const taskRootDeptId = oldTask.department?.parentId || oldTask.departmentId || null;
    let isInSameDepartment = Boolean(
      currentUser?.departmentId && (
        oldTask.departmentId === currentUser.departmentId ||
        (userRootDeptId && oldTask.departmentId === userRootDeptId) ||
        (taskRootDeptId && taskRootDeptId === currentUser.departmentId) ||
        (userRootDeptId && taskRootDeptId && userRootDeptId === taskRootDeptId)
      )
    );
    if (!isInSameDepartment && roleUpper === 'SUPER_MANAGER') {
      const scope = await resolveExpandedUserDepartmentIds(session.userId);
      const allowedSet = new Set(scope.allDepartmentIds);
      isInSameDepartment = Boolean(
        (oldTask.departmentId && allowedSet.has(oldTask.departmentId)) ||
        (taskRootDeptId && allowedSet.has(taskRootDeptId))
      );
    }

    const isAssignee = oldTask.assignedToId === session.userId;
    const isCreator = oldTask.createdById === session.userId;

    if (isEditingDefinition && isDeptManager && !isAdmin && !isInSameDepartment && !isCreator) {
      return NextResponse.json(
        { error: 'You do not have access to edit this task. Department Managers can only edit tasks they created or tasks in their own department.' },
        { status: 403 }
      );
    }

    if (!isAssignee && !isCreator && !isAdmin && !(isDeptManager && isInSameDepartment)) {
      return NextResponse.json({ error: 'You do not have access to update this task.' }, { status: 403 });
    }

    if (updateData.startDate) {
      const parsedStart = new Date(updateData.startDate);
      if (Number.isNaN(parsedStart.getTime())) {
        return NextResponse.json({ error: 'Invalid start date format' }, { status: 400 });
      }
      updateData.startDate = parsedStart;
    }

    if (updateData.dueDate) {
      const parsedDue = new Date(updateData.dueDate);
      if (Number.isNaN(parsedDue.getTime())) {
        return NextResponse.json({ error: 'Invalid due date format' }, { status: 400 });
      }
      updateData.dueDate = parsedDue;
    }

    const todayIst = getIstDateString();
    const yesterdayIst = shiftIstDateString(todayIst, -1);
    const oldStoppedMatch = (oldTask.description || '').match(/STOPPED_FROM:(\d{4}-\d{2}-\d{2})/);
    const oldDueIst = oldTask.dueDate ? getIstDateString(new Date(oldTask.dueDate)) : null;
    const oldStartIst = oldTask.startDate
      ? getIstDateString(new Date(oldTask.startDate))
      : getIstDateString(new Date(oldTask.createdAt));
    const isOldRecurring = oldTask.frequency === 'DAILY' || oldTask.frequency === 'WEEKLY' || oldTask.frequency === 'MONTHLY';
    const isStoppedRecord = Boolean(oldStoppedMatch && oldStoppedMatch[1] <= todayIst);
    const isPastDueEnded = Boolean(!isStoppedRecord && oldDueIst && oldDueIst < todayIst);
    const isStoppedOrPastEnded = isStoppedRecord || isPastDueEnded;
    const isExtendingDueToActiveDate = Boolean(
      updateData.dueDate instanceof Date && getIstDateString(updateData.dueDate) >= todayIst
    );

    if (isEditingDefinition) {
      if (isStoppedRecord && !isAdmin) {
        return NextResponse.json({
          error: 'You do not have access to edit stopped task records. Only Admin can modify stopped tasks.'
        }, { status: 403 });
      }
      if (editScope === 'include_past' && !isAdmin) {
        return NextResponse.json({
          error: 'You do not have access to modify past task records. Only Admin can edit past history.'
        }, { status: 403 });
      }
      if (isPastDueEnded && !isAdmin && !isExtendingDueToActiveDate && !isWebinarCalTask) {
        return NextResponse.json({
          error: 'Please select today or a future due date to extend this overdue task.'
        }, { status: 403 });
      }
    }

    if (updateData.assignedToId === '') {
      updateData.assignedToId = null;
    }
    if (updateData.assignedToId) {
      const targetUser = await withDbRetry(() =>
        prisma.user.findUnique({ where: { id: updateData.assignedToId }, select: { id: true } })
      );
      if (!targetUser) {
        return NextResponse.json({ error: 'Selected assignee does not exist' }, { status: 400 });
      }
    }

    if (updateData.status === 'COMPLETED') {
      updateData.completedAt = new Date();
    } else if (updateData.status && updateData.status !== 'COMPLETED') {
      updateData.completedAt = null;
    }

    const effectiveAssignedToId = updateData.assignedToId !== undefined ? updateData.assignedToId : oldTask.assignedToId;
    const effectiveDueDate = updateData.dueDate !== undefined ? updateData.dueDate : oldTask.dueDate;
    const effectiveFreq = updateData.frequency || oldTask.frequency;
    const isRecurring = effectiveFreq === 'DAILY' || effectiveFreq === 'WEEKLY' || effectiveFreq === 'MONTHLY';
    const isDailySunday = effectiveFreq === 'DAILY' && new Date().getDay() === 0;

    if (effectiveAssignedToId && (effectiveDueDate || isRecurring) && !isDailySunday) {
      const dateStr = isRecurring
        ? todayIst
        : getIstDateString(new Date(effectiveDueDate));
      const absentRecord = await withDbRetry(() =>
        prisma.attendance.findUnique({
          where: {
            userId_date: {
              userId: effectiveAssignedToId,
              date: dateStr
            }
          }
        })
      );
      if (absentRecord && absentRecord.status === 'ABSENT') {
        const u = await withDbRetry(() =>
          prisma.user.findUnique({ where: { id: effectiveAssignedToId }, select: { name: true } })
        );
        return NextResponse.json({ 
          error: `Cannot assign task to ${u?.name || 'Member'}: Member is marked Absent on ${dateStr}.` 
        }, { status: 400 });
      }
    }

    const userContext = {
      id: session.userId,
      name: currentUser?.name || 'User',
      role: currentUser?.role?.name || session.role
    };

    // Split recurring task from today onwards so past dates (before today) stay untouched
    const shouldSplitFromToday =
      isEditingDefinition &&
      isOldRecurring &&
      isRecurring &&
      !isStoppedOrPastEnded &&
      editScope === 'from_today' &&
      oldStartIst < todayIst;

    if (shouldSplitFromToday) {
      const todayStartDate = new Date(`${todayIst}T10:00:00.000+05:30`);
      const yesterdayEndDate = new Date(`${yesterdayIst}T23:59:59.999+05:30`);
      const updatedIst = getIstDateString(new Date(oldTask.updatedAt));
      const workedToday = updatedIst === todayIst && oldTask.status !== 'ASSIGNED';

      const baseNewDesc = (updateData.description ?? oldTask.description ?? '')
        .replace(/\s*\|\s*STOPPED_FROM:[^\s|]+/g, '')
        .replace(/\s*\|\s*REPLACED_BY:[^\s|]+/g, '')
        .replace(/\s*\|\s*REPLACED_TASK:[^\s|]+/g, '')
        .replace(/\s*\|\s*RECURRING_PARENT:[^\s|]+/g, '')
        .replace(/\s*\|\s*OCCURRENCE_DATE:[^\s|]+/g, '')
        .replace(/\s*\|\s*SERIES_START_DATE:[^\s|]+/g, '')
        .replace(/START_DATE:[^|]+/g, `START_DATE:${todayStartDate.toISOString()} `)
        .trim();
      const newTaskDesc = `${baseNewDesc} | SERIES_START_DATE:${todayIst} | OCCURRENCE_DATE:${todayIst} | REPLACED_TASK:${oldTask.id}`;

      const { newTask, frozenOldTask } = await withDbRetry(() =>
        prisma.$transaction(async (tx) => {
        const createdNew = await tx.task.create({
          data: {
            title: updateData.title ?? oldTask.title,
            description: newTaskDesc,
            priority: updateData.priority ?? oldTask.priority,
            status: workedToday ? oldTask.status : 'ASSIGNED',
            frequency: updateData.frequency ?? oldTask.frequency,
            startDate: todayStartDate,
            dueDate: null,
            startedAt: workedToday ? oldTask.startedAt : null,
            completedAt: workedToday ? oldTask.completedAt : null,
            timeSpent: workedToday ? oldTask.timeSpent : 0,
            completionRemark: workedToday ? oldTask.completionRemark : null,
            departmentId: oldTask.departmentId,
            assignedToId: updateData.assignedToId !== undefined ? updateData.assignedToId : oldTask.assignedToId,
            createdById: oldTask.createdById,
            isPinned: updateData.isPinned ?? oldTask.isPinned,
            isSystem: oldTask.isSystem,
          },
          include: {
            department: true,
            assignedTo: true,
            createdBy: true,
            comments: {
              include: { user: true },
              orderBy: { createdAt: 'asc' }
            }
          }
        });

        const cleanOldDesc = (oldTask.description || '')
          .replace(/\s*\|\s*STOPPED_FROM:[^\s|]+/g, '')
          .replace(/\s*\|\s*REPLACED_BY:[^\s|]+/g, '')
          .trim();
        const frozenOld = await tx.task.update({
          where: { id: oldTask.id },
          data: {
            dueDate: yesterdayEndDate,
            description: `${cleanOldDesc} | STOPPED_FROM:${todayIst} | REPLACED_BY:${createdNew.id}`
          },
          include: {
            department: true,
            assignedTo: true,
            createdBy: true,
            comments: {
              include: { user: true },
              orderBy: { createdAt: 'asc' }
            }
          }
        });

        return { newTask: createdNew, frozenOldTask: frozenOld };
      }));

      const runSplitHistory = async () => {
        try {
          await recordTaskHistory({
            taskId: newTask.id,
            taskTitle: newTask.title,
            departmentId: newTask.departmentId,
            userId: userContext.id,
            userName: userContext.name,
            userRole: userContext.role,
            action: 'TASK_EDITED_FROM_TODAY',
            details: `Recurring task "${oldTask.title}" edited from ${todayIst} onwards by ${userContext.name}. Past records before ${todayIst} preserved.`
          });
        } catch (err) {
          console.error('Background task history recording error:', err);
        }
      };
      try {
        after(runSplitHistory);
      } catch {
        runSplitHistory().catch(() => {});
      }

      try {
        revalidatePath('/admin/departments');
        revalidatePath('/departments/my');
      } catch {}

      if (newTask.assignedToId && newTask.assignedToId !== oldTask.assignedToId) {
        await notifyUsersOfTaskAssignment({
          items: [{
            taskId: newTask.id,
            taskTitle: newTask.title,
            assigneeId: newTask.assignedToId,
            departmentId: newTask.departmentId,
            timelineType: newTask.frequency,
            startDate: newTask.startDate,
            dueDate: newTask.dueDate,
            description: newTask.description,
          }],
          assignerId: session.userId,
          assignerName: userContext.name,
          isReassignment: true,
        }).catch((notifyErr) => {
          console.error('Task reassignment notification error:', notifyErr);
        });
      }

      return NextResponse.json({
        ...newTask,
        splitFromToday: true,
        replacedTask: frozenOldTask
      });
    }

    const task = await withDbRetry(() =>
      prisma.task.update({
        where: { id },
        data: updateData,
        include: {
          department: true,
          assignedTo: true,
          createdBy: true,
          comments: {
            include: { user: true },
            orderBy: { createdAt: 'asc' }
          }
        }
      })
    );

    const runHistoryUpdate = async () => {
      try {
        await compareAndRecordTaskChanges(oldTask, updateData, userContext);
        if (isEditingDefinition && (isStoppedOrPastEnded || editScope === 'include_past')) {
          await recordTaskHistory({
            taskId: id,
            taskTitle: task.title,
            departmentId: task.departmentId,
            userId: userContext.id,
            userName: userContext.name,
            userRole: userContext.role,
            action: 'PAST_TASK_EDITED_BY_ADMIN',
            details: `Past/retroactive task "${task.title}" edited by Admin (${userContext.name}).`
          });
        }
      } catch (err) {
        console.error('Background task history recording error:', err);
      }
    };
    try {
      after(runHistoryUpdate);
    } catch {
      runHistoryUpdate().catch(() => {});
    }

    if (updateData.status && updateData.status !== oldTask.status) {
      const getStatusDisplay = (status: string) => {
        if (status === 'ASSIGNED') return 'TO DO';
        return status.replace('_', ' ');
      };
      
      const oldStatusDisplay = getStatusDisplay(oldTask.status);
      const newStatusDisplay = getStatusDisplay(updateData.status);
      
      const newComment = await withDbRetry(() =>
        prisma.taskComment.create({
          data: {
            content: `Changed status from ${oldStatusDisplay} to ${newStatusDisplay}`,
            taskId: id,
            userId: session.userId,
          },
          include: { user: true }
        })
      );
      
      task.comments.push(newComment);
    }

    try {
      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');
      if (syncedChecklist) {
        await syncTaskChecklistBackToAutomation(task.description, syncedChecklist);
        revalidatePath('/webinar-calendar');
      }
    } catch {}

    if (updateData.assignedToId !== undefined && task.assignedToId && task.assignedToId !== oldTask.assignedToId) {
      await notifyUsersOfTaskAssignment({
        items: [{
          taskId: task.id,
          taskTitle: task.title,
          assigneeId: task.assignedToId,
          departmentId: task.departmentId,
          timelineType: task.frequency,
          startDate: task.startDate,
          dueDate: task.dueDate,
          description: task.description,
        }],
        assignerId: session.userId,
        assignerName: userContext.name,
        isReassignment: true,
      }).catch((notifyErr) => {
        console.error('Task reassignment notification error:', notifyErr);
      });
    }

    return NextResponse.json(task);
  } catch (error: unknown) {
    console.error('Error updating task:', error);
    const detail = error instanceof Error ? error.message.split('\n')[0].slice(0, 140) : '';
    return NextResponse.json(
      { error: detail ? `Failed to update task: ${detail}` : 'Failed to update task' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const task = await withDbRetry(() => prisma.task.findUnique({ where: { id } }));
    if (!task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    if (isPermanentSalesTodayReportTask(task)) {
      return NextResponse.json(
        { error: 'Permanent Sales "Today Report" task cannot be deleted.' },
        { status: 403 }
      );
    }

    if (isWebinarCalendarTask(task)) {
      return NextResponse.json(
        { error: 'System (Webinar Calendar) tasks cannot be deleted.' },
        { status: 403 }
      );
    }

    const roleUpper = (session.role || '').toUpperCase();
    const allowedRoles = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'ADMIN', 'CEO', 'SUPER_ADMIN', 'SUPERADMIN', 'MANAGER', 'DATA_ANALYST'];
    const isManager = allowedRoles.includes(roleUpper);
    const isCreator = task.createdById === session.userId;

    if (!isManager && !isCreator) {
      return NextResponse.json({ error: 'Forbidden: You do not have permission to delete this task' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const hasQueryStopFrom = Boolean(searchParams.get('stopFrom'));
    const contentType = request.headers.get('content-type') || '';
    let body: any = null;
    if (!hasQueryStopFrom && contentType.includes('application/json')) {
      try {
        body = await request.json();
      } catch {
        body = null;
      }
    }

    const currentUser = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: session.userId },
        select: { name: true, role: { select: { name: true } } }
      })
    );

    const timelineMatch = (task.description || '').match(/TIMELINE:([^|\s]+)/i);
    const timelineUpper = timelineMatch ? timelineMatch[1].trim().toUpperCase() : '';
    const isRecurring =
      task.frequency === 'DAILY' ||
      task.frequency === 'WEEKLY' ||
      task.frequency === 'MONTHLY' ||
      timelineUpper === 'DAILY' ||
      timelineUpper === 'WEEKLY' ||
      timelineUpper === 'MONTHLY';
    const stopFrom = searchParams.get('stopFrom') || body?.stopFrom; // 'today' | 'tomorrow' | 'custom'
    const customDate = searchParams.get('customDate') || body?.customDate;

    // Handle Recurring Task Safe Stop (Always preserve past history — never permanently wipe recurring records)
    if (isRecurring) {
      const todayIstStr = getIstDateString();
      let stopEffectiveDateStr = '';
      let lastActiveDateStr = '';

      if (stopFrom === 'today') {
        stopEffectiveDateStr = todayIstStr;
        lastActiveDateStr = shiftIstDateString(todayIstStr, -1);
      } else if (stopFrom === 'tomorrow') {
        stopEffectiveDateStr = shiftIstDateString(todayIstStr, 1);
        lastActiveDateStr = todayIstStr;
      } else if (stopFrom === 'custom' && customDate && /^\d{4}-\d{2}-\d{2}$/.test(customDate)) {
        stopEffectiveDateStr = customDate;
        lastActiveDateStr = shiftIstDateString(customDate, -1);
      } else {
        stopEffectiveDateStr = todayIstStr;
        lastActiveDateStr = shiftIstDateString(todayIstStr, -1);
      }

      // Store end-of-day in IST (+05:30) so both UTC server and IST client resolve the exact same calendar date
      const calculatedDueDate = new Date(`${lastActiveDateStr}T23:59:59.999+05:30`);

      const cleanDesc = (task.description || '').replace(/\s*\|\s*STOPPED_FROM:[^\s|]+/g, '');
      const updatedDesc = `${cleanDesc} | STOPPED_FROM:${stopEffectiveDateStr}`;

      await withDbRetry(() =>
        prisma.task.update({
          where: { id },
          data: {
            dueDate: calculatedDueDate,
            description: updatedDesc
          }
        })
      );

      await recordTaskHistory({
        taskId: id,
        taskTitle: task.title,
        departmentId: task.departmentId,
        userId: session.userId,
        userName: currentUser?.name || 'User',
        userRole: currentUser?.role?.name || session.role,
        action: 'RECURRING_TASK_STOPPED',
        details: `Recurring task "${task.title}" stopped from ${stopEffectiveDateStr}. Past history preserved.`
      });

      try {
        revalidatePath('/admin/departments');
        revalidatePath('/departments/my');
      } catch {}

      return NextResponse.json({
        success: true,
        message: `Recurring task stopped from ${stopEffectiveDateStr}. Past records are preserved.`,
        stoppedFrom: stopEffectiveDateStr
      });
    }

    // Standard Permanent Deletion
    await recordTaskHistory({
      taskId: id,
      taskTitle: task.title,
      departmentId: task.departmentId,
      userId: session.userId,
      userName: currentUser?.name || 'User',
      userRole: currentUser?.role?.name || session.role,
      action: 'TASK_DELETED',
      details: `Task "${task.title}" permanently deleted by ${currentUser?.name || 'User'}`
    });

    // Delete cascading comments first to ensure clean removal
    await withDbRetry(() => prisma.taskComment.deleteMany({ where: { taskId: id } }));

    await withDbRetry(() =>
      prisma.task.delete({
        where: { id }
      })
    );

    try {
      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');
    } catch {}

    return NextResponse.json({ success: true, message: 'Task deleted successfully' });
  } catch (error: unknown) {
    console.error('Error deleting task:', error);
    const detail = error instanceof Error ? error.message.split('\n')[0].slice(0, 140) : '';
    return NextResponse.json(
      { error: detail ? `Failed to delete task: ${detail}` : 'Failed to delete task' },
      { status: 500 }
    );
  }
}

