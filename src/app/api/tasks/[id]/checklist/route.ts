import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { recordTaskHistory } from '@/lib/task-history';
import { 
  parseChecklistFromDesc, 
  encodeChecklistIntoDesc, 
  TaskChecklistItem 
} from '@/lib/task-checklist';
import { syncTaskChecklistBackToAutomation } from '@/lib/webinar-calendar';
import { isWebinarCalendarTask } from '@/lib/webinar-task-helpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: taskId } = await params;
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, description: true }
    });

    if (!task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    const checklist = parseChecklistFromDesc(task.description || '');
    return NextResponse.json({ checklist });
  } catch (error: any) {
    console.error('Error fetching task checklist:', error);
    return NextResponse.json({ error: 'Failed to fetch checklist' }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: taskId } = await params;
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        assignedTo: true,
        department: true
      }
    });

    if (!task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    const currentUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, role: { select: { name: true } } }
    });
    const currentUserName = currentUser?.name || 'User';
    const currentUserRole = currentUser?.role?.name || session.role;

    const body = await request.json();
    const { action = 'TOGGLE', itemId, items, text, assignedToId, assignedToName } = body;

    const currentChecklist = parseChecklistFromDesc(task.description || '');
    const taskGroupMatch = (task.description || '').match(/TASK_GROUP:([^|\s]+)/);
    const taskGroupId = taskGroupMatch ? taskGroupMatch[1] : null;

    const isWebinarCalTask = isWebinarCalendarTask(task);

    const syncChecklistAcrossGroup = async (updatedChecklist: TaskChecklistItem[]) => {
      const siblingTasks = taskGroupId
        ? await prisma.task.findMany({
            where: {
              departmentId: task.departmentId,
              description: { contains: `TASK_GROUP:${taskGroupId}` }
            },
            select: { id: true, description: true, status: true, completedAt: true }
          })
        : [{ id: taskId, description: task.description, status: task.status, completedAt: task.completedAt }];

      const targetIds = siblingTasks.some((t) => t.id === taskId)
        ? siblingTasks
        : [{ id: taskId, description: task.description, status: task.status, completedAt: task.completedAt }, ...siblingTasks];

      const allChecklistDone =
        isWebinarCalTask &&
        updatedChecklist.length > 0 &&
        updatedChecklist.every((it) => Boolean(it.completed));

      const updatedList = await withDbRetry(() =>
        prisma.$transaction(
          targetIds.map((t) => {
            const nextStatusData = isWebinarCalTask
              ? allChecklistDone
                ? { status: 'COMPLETED', completedAt: t.completedAt || new Date(), startedAt: null }
                : t.status === 'COMPLETED'
                  ? { status: 'ASSIGNED', completedAt: null }
                  : {}
              : {};
            return prisma.task.update({
              where: { id: t.id },
              data: {
                description: encodeChecklistIntoDesc(t.description || '', updatedChecklist),
                ...nextStatusData,
              },
              include: {
                assignedTo: true,
                createdBy: true
              }
            });
          })
        )
      );

      await syncTaskChecklistBackToAutomation(task.description, updatedChecklist);
      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');
      revalidatePath('/webinar-calendar');

      const primaryTask = updatedList.find((t) => t.id === taskId) || updatedList[0];
      return {
        updatedTask: primaryTask,
        syncedTasks: updatedList.map((t) => ({ id: t.id, description: t.description }))
      };
    };

    if (action === 'TOGGLE') {
      if (!itemId) {
        return NextResponse.json({ error: 'itemId is required' }, { status: 400 });
      }

      const targetItem = currentChecklist.find(it => it.id === itemId);
      if (!targetItem) {
        return NextResponse.json({ error: 'Checklist item not found' }, { status: 404 });
      }

      const nextCompleted = !targetItem.completed;
      const updatedChecklist = currentChecklist.map(it => {
        if (it.id !== itemId) return it;
        return {
          ...it,
          completed: nextCompleted,
          completedByName: nextCompleted ? currentUserName : undefined,
          completedById: nextCompleted ? session.userId : undefined,
          completedAt: nextCompleted ? new Date().toISOString() : undefined
        };
      });

      const { updatedTask, syncedTasks } = await syncChecklistAcrossGroup(updatedChecklist);

      // Record task history
      await recordTaskHistory({
        taskId,
        taskTitle: task.title,
        departmentId: task.departmentId,
        userId: session.userId,
        userName: currentUserName,
        userRole: currentUserRole,
        action: 'TASK_EDITED',
        fieldName: 'checklist',
        details: nextCompleted
          ? `Key Point completed by ${currentUserName}: "${targetItem.text}"`
          : `Key Point unmarked by ${currentUserName}: "${targetItem.text}"`
      });

      return NextResponse.json({
        success: true,
        checklist: updatedChecklist,
        task: updatedTask,
        syncedTasks
      });
    }

    if (action === 'SET_ALL') {
      if (!Array.isArray(items)) {
        return NextResponse.json({ error: 'items array is required' }, { status: 400 });
      }

      const { updatedTask, syncedTasks } = await syncChecklistAcrossGroup(items);

      return NextResponse.json({
        success: true,
        checklist: items,
        task: updatedTask,
        syncedTasks
      });
    }

    if (action === 'ADD') {
      if (!text || !text.trim()) {
        return NextResponse.json({ error: 'Text is required' }, { status: 400 });
      }

      const newItem: TaskChecklistItem = {
        id: `kp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        text: text.trim(),
        completed: false,
        assignedToId,
        assignedToName
      };

      const updatedChecklist = [...currentChecklist, newItem];
      const { updatedTask, syncedTasks } = await syncChecklistAcrossGroup(updatedChecklist);

      return NextResponse.json({
        success: true,
        checklist: updatedChecklist,
        task: updatedTask,
        syncedTasks
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Error updating task checklist:', error);
    return NextResponse.json({ error: 'Failed to update checklist' }, { status: 500 });
  }
}

