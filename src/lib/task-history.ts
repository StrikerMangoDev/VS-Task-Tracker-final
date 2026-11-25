import { prisma } from '@/lib/db/prisma';
import { format } from 'date-fns';

export interface RecordTaskHistoryParams {
  taskId: string;
  taskTitle?: string | null;
  departmentId?: string | null;
  userId?: string | null;
  userName?: string | null;
  userRole?: string | null;
  action: string;
  fieldName?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  details?: string | null;
}

export async function recordTaskHistory(params: RecordTaskHistoryParams) {
  try {
    return await prisma.taskHistory.create({
      data: {
        taskId: params.taskId,
        taskTitle: params.taskTitle || undefined,
        departmentId: params.departmentId || undefined,
        userId: params.userId || undefined,
        userName: params.userName || undefined,
        userRole: params.userRole || undefined,
        action: params.action,
        fieldName: params.fieldName || undefined,
        oldValue: params.oldValue !== undefined && params.oldValue !== null ? String(params.oldValue) : undefined,
        newValue: params.newValue !== undefined && params.newValue !== null ? String(params.newValue) : undefined,
        details: params.details || undefined,
      }
    });
  } catch (error) {
    console.error('Failed to record task history:', error);
    return null;
  }
}

export async function compareAndRecordTaskChanges(
  oldTask: any,
  updatedData: {
    title?: string;
    description?: string;
    startDate?: string | Date | null;
    dueDate?: string | Date | null;
    assignedToId?: string | null;
    status?: string | null;
    target?: number | string | null;
  },
  currentUser: { id?: string; name?: string; role?: string }
) {
  try {
    const historyEntries: RecordTaskHistoryParams[] = [];
    const taskTitle = updatedData.title || oldTask.title || 'Task';
    const deptId = oldTask.departmentId;
    const authorId = currentUser.id;
    const authorName = currentUser.name || 'System';
    const authorRole = currentUser.role || '';

    // 0. Start Date Change
    if (updatedData.startDate !== undefined) {
      const oldStart = oldTask.startDate ? new Date(oldTask.startDate) : null;
      const newStart = updatedData.startDate ? new Date(updatedData.startDate) : null;
      const oldStartStr = oldStart && !isNaN(oldStart.getTime()) ? format(oldStart, 'dd MMM yyyy, hh:mm a') : 'No Start Date';
      const newStartStr = newStart && !isNaN(newStart.getTime()) ? format(newStart, 'dd MMM yyyy, hh:mm a') : 'No Start Date';

      if (oldStartStr !== newStartStr) {
        historyEntries.push({
          taskId: oldTask.id,
          taskTitle,
          departmentId: deptId,
          userId: authorId,
          userName: authorName,
          userRole: authorRole,
          action: 'START_DATE_CHANGED',
          fieldName: 'startDate',
          oldValue: oldStartStr,
          newValue: newStartStr,
          details: `Start date changed from "${oldStartStr}" to "${newStartStr}"`
        });
      }
    }

    // 1. Due Date Change
    if (updatedData.dueDate !== undefined) {
      const oldDue = oldTask.dueDate ? new Date(oldTask.dueDate) : null;
      const newDue = updatedData.dueDate ? new Date(updatedData.dueDate) : null;
      const oldDueStr = oldDue && !isNaN(oldDue.getTime()) ? format(oldDue, 'dd MMM yyyy, hh:mm a') : 'No Due Date';
      const newDueStr = newDue && !isNaN(newDue.getTime()) ? format(newDue, 'dd MMM yyyy, hh:mm a') : 'No Due Date';

      if (oldDueStr !== newDueStr) {
        historyEntries.push({
          taskId: oldTask.id,
          taskTitle,
          departmentId: deptId,
          userId: authorId,
          userName: authorName,
          userRole: authorRole,
          action: 'DUE_DATE_CHANGED',
          fieldName: 'dueDate',
          oldValue: oldDueStr,
          newValue: newDueStr,
          details: `Due date changed from "${oldDueStr}" to "${newDueStr}"`
        });
      }
    }

    // 2. Assignee Change
    if (updatedData.assignedToId !== undefined && updatedData.assignedToId !== oldTask.assignedToId) {
      let oldAssigneeName = oldTask.assignedTo?.name;
      if (!oldAssigneeName && oldTask.assignedToId) {
        const prevUser = await prisma.user.findUnique({ where: { id: oldTask.assignedToId }, select: { name: true } });
        oldAssigneeName = prevUser?.name || 'Unassigned';
      } else if (!oldAssigneeName) {
        oldAssigneeName = 'Unassigned';
      }

      let newAssigneeName = 'Unassigned';
      if (updatedData.assignedToId) {
        const nextUser = await prisma.user.findUnique({ where: { id: updatedData.assignedToId }, select: { name: true } });
        newAssigneeName = nextUser?.name || 'Unknown User';
      }

      historyEntries.push({
        taskId: oldTask.id,
        taskTitle,
        departmentId: deptId,
        userId: authorId,
        userName: authorName,
        userRole: authorRole,
        action: 'ASSIGNEE_CHANGED',
        fieldName: 'assignedTo',
        oldValue: oldAssigneeName,
        newValue: newAssigneeName,
        details: `Assigned member changed from "${oldAssigneeName}" to "${newAssigneeName}"`
      });
    }

    // 3. Status Change
    if (updatedData.status !== undefined && updatedData.status !== oldTask.status) {
      historyEntries.push({
        taskId: oldTask.id,
        taskTitle,
        departmentId: deptId,
        userId: authorId,
        userName: authorName,
        userRole: authorRole,
        action: 'STATUS_CHANGED',
        fieldName: 'status',
        oldValue: oldTask.status,
        newValue: updatedData.status,
        details: `Status changed from "${oldTask.status}" to "${updatedData.status}"`
      });
    }

    // 4. Target Change
    const extractTarget = (desc?: string | null) => {
      if (!desc) return null;
      const m = desc.match(/TARGET:(\d+)/);
      return m ? m[1] : null;
    };
    const oldTarget = extractTarget(oldTask.description);
    const newTarget = updatedData.target !== undefined && updatedData.target !== null 
      ? String(updatedData.target) 
      : extractTarget(updatedData.description);

    if (newTarget !== null && oldTarget !== null && newTarget !== oldTarget) {
      historyEntries.push({
        taskId: oldTask.id,
        taskTitle,
        departmentId: deptId,
        userId: authorId,
        userName: authorName,
        userRole: authorRole,
        action: 'TARGET_CHANGED',
        fieldName: 'target',
        oldValue: oldTarget,
        newValue: newTarget,
        details: `Target changed from ${oldTarget} to ${newTarget}`
      });
    }

    // 5. Title Change
    if (updatedData.title !== undefined && oldTask.title && updatedData.title !== oldTask.title) {
      historyEntries.push({
        taskId: oldTask.id,
        taskTitle: updatedData.title,
        departmentId: deptId,
        userId: authorId,
        userName: authorName,
        userRole: authorRole,
        action: 'TITLE_CHANGED',
        fieldName: 'title',
        oldValue: oldTask.title,
        newValue: updatedData.title,
        details: `Task title updated`
      });
    }

    // Batch create all changes in a single database roundtrip
    if (historyEntries.length > 0) {
      await prisma.taskHistory.createMany({
        data: historyEntries.map(entry => ({
          taskId: entry.taskId,
          taskTitle: entry.taskTitle || undefined,
          departmentId: entry.departmentId || undefined,
          userId: entry.userId || undefined,
          userName: entry.userName || undefined,
          userRole: entry.userRole || undefined,
          action: entry.action,
          fieldName: entry.fieldName || undefined,
          oldValue: entry.oldValue !== undefined && entry.oldValue !== null ? String(entry.oldValue) : undefined,
          newValue: entry.newValue !== undefined && entry.newValue !== null ? String(entry.newValue) : undefined,
          details: entry.details || undefined,
        }))
      });
    }

    return historyEntries;
  } catch (error) {
    console.error('Error comparing and recording task changes:', error);
    return [];
  }
}
