import { NextResponse, after } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { format } from 'date-fns';
import { compareAndRecordTaskChanges, recordTaskHistory } from '@/lib/task-history';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await request.json();

    const allowedFields = ['title', 'description', 'priority', 'status', 'frequency', 'startDate', 'dueDate', 'isPinned', 'assignedToId'];
    const updateData: any = {};
    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updateData[field] = body[field];
      }
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'No valid fields provided' }, { status: 400 });
    }

    const oldTask = await prisma.task.findUnique({ where: { id } });
    if (!oldTask) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    // SECURITY: Only managers and admins can edit task definitions (title, description, assignedToId, dueDate)
    const isManager = ['DEPARTMENT_MANAGER', 'ADMIN', 'CEO', 'SUPER_ADMIN'].includes(session.role);
    const isEditingDefinition = updateData.title !== undefined || updateData.description !== undefined || updateData.dueDate !== undefined || updateData.startDate !== undefined || updateData.assignedToId !== undefined;

    if (isEditingDefinition && !isManager) {
      return NextResponse.json({ error: 'Forbidden: Only managers can edit task details' }, { status: 403 });
    }

    const isAssignee = oldTask.assignedToId === session.userId;
    const isCreator = oldTask.createdById === session.userId;

    if (!isAssignee && !isCreator && !isManager) {
      return NextResponse.json({ error: 'Forbidden: You do not have permission to update this task' }, { status: 403 });
    }

    if (updateData.startDate) {
      updateData.startDate = new Date(updateData.startDate);
    }

    if (updateData.dueDate) {
      updateData.dueDate = new Date(updateData.dueDate);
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
      const dateStr = isRecurring ? format(new Date(), 'yyyy-MM-dd') : format(new Date(effectiveDueDate), 'yyyy-MM-dd');
      const absentRecord = await prisma.attendance.findUnique({
        where: {
          userId_date: {
            userId: effectiveAssignedToId,
            date: dateStr
          }
        }
      });
      if (absentRecord && absentRecord.status === 'ABSENT') {
        const u = await prisma.user.findUnique({ where: { id: effectiveAssignedToId }, select: { name: true } });
        return NextResponse.json({ 
          error: `Cannot assign task to ${u?.name || 'Member'}: Member is marked Absent on ${dateStr}.` 
        }, { status: 400 });
      }
    }

    const task = await prisma.task.update({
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
    });

    const currentUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, role: { select: { name: true } } }
    });
    const userContext = {
      id: session.userId,
      name: currentUser?.name || 'User',
      role: currentUser?.role?.name || session.role
    };

    // Offload history diff recording to non-blocking background task via after()
    after(async () => {
      try {
        await compareAndRecordTaskChanges(oldTask, updateData, userContext);
      } catch (err) {
        console.error('Background task history recording error:', err);
      }
    });

    if (updateData.status && updateData.status !== oldTask.status) {
      const getStatusDisplay = (status: string) => {
        if (status === 'ASSIGNED') return 'TO DO';
        return status.replace('_', ' ');
      };
      
      const oldStatusDisplay = getStatusDisplay(oldTask.status);
      const newStatusDisplay = getStatusDisplay(updateData.status);
      
      const newComment = await prisma.taskComment.create({
        data: {
          content: `Changed status from ${oldStatusDisplay} to ${newStatusDisplay}`,
          taskId: id,
          userId: session.userId,
        },
        include: { user: true }
      });
      
      task.comments.push(newComment);
    }

    return NextResponse.json(task);
  } catch (error) {
    console.error('Error updating task:', error);
    return NextResponse.json({ error: 'Failed to update task' }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const task = await prisma.task.findUnique({ where: { id } });
    if (!task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    const allowedRoles = ['DEPARTMENT_MANAGER', 'ADMIN', 'CEO', 'SUPER_ADMIN', 'SUPERADMIN', 'MANAGER'];
    const isManager = allowedRoles.includes(session.role);
    const isCreator = task.createdById === session.userId;

    if (!isManager && !isCreator) {
      return NextResponse.json({ error: 'Forbidden: You do not have permission to delete this task' }, { status: 403 });
    }

    let body: any = null;
    try {
      body = await request.json();
    } catch {
      body = null;
    }

    const currentUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { name: true, role: { select: { name: true } } }
    });

    const isRecurring = task.frequency === 'DAILY' || task.frequency === 'WEEKLY' || task.frequency === 'MONTHLY';
    const stopFrom = body?.stopFrom; // 'today' | 'tomorrow' | 'custom' | 'all'
    const customDate = body?.customDate;

    // Handle Recurring Task Safe Stop (Preserve Past History)
    if (isRecurring && stopFrom && stopFrom !== 'all') {
      let stopEffectiveDateStr = '';
      let calculatedDueDate: Date;

      if (stopFrom === 'today') {
        const today = new Date();
        stopEffectiveDateStr = format(today, 'yyyy-MM-dd');
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        yesterday.setHours(23, 59, 59, 999);
        calculatedDueDate = yesterday;
      } else if (stopFrom === 'tomorrow') {
        const today = new Date();
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        stopEffectiveDateStr = format(tomorrow, 'yyyy-MM-dd');
        today.setHours(23, 59, 59, 999);
        calculatedDueDate = today;
      } else if (stopFrom === 'custom' && customDate) {
        stopEffectiveDateStr = customDate;
        const targetD = new Date(`${customDate}T00:00:00`);
        const dayBefore = new Date(targetD);
        dayBefore.setDate(dayBefore.getDate() - 1);
        dayBefore.setHours(23, 59, 59, 999);
        calculatedDueDate = dayBefore;
      } else {
        const today = new Date();
        stopEffectiveDateStr = format(today, 'yyyy-MM-dd');
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        yesterday.setHours(23, 59, 59, 999);
        calculatedDueDate = yesterday;
      }

      const cleanDesc = (task.description || '').replace(/\s*\|\s*STOPPED_FROM:[^\s|]+/g, '');
      const updatedDesc = `${cleanDesc} | STOPPED_FROM:${stopEffectiveDateStr}`;

      await prisma.task.update({
        where: { id },
        data: {
          dueDate: calculatedDueDate,
          description: updatedDesc
        }
      });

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
    await prisma.taskComment.deleteMany({ where: { taskId: id } });

    await prisma.task.delete({
      where: { id }
    });

    return NextResponse.json({ success: true, message: 'Task deleted successfully' });
  } catch (error) {
    console.error('Error deleting task:', error);
    return NextResponse.json({ error: 'Failed to delete task' }, { status: 500 });
  }
}

