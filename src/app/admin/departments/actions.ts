'use server';

import { prisma } from '@/lib/db/prisma';
import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/auth/jwt';
import { format } from 'date-fns';
import { compareAndRecordTaskChanges, recordTaskHistory } from '@/lib/task-history';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import { notifyUsersOfTaskAssignment } from '@/lib/task-notifications';
import { getIstDateString } from '@/lib/date/ist';

// SECURITY: Shared helper to require admin role in server actions
async function requireAdmin() {
  const session = await getSession();
  if (!session || (!['ADMIN', 'CEO', 'DATA_ANALYST', 'SUPER_ADMIN'].includes(session.role))) {
    throw new Error('Unauthorized: Admin access required');
  }
  return session;
}

// SECURITY: Require manager or admin role
async function requireManagerOrAdmin() {
  const session = await getSession();
  if (!session || !['ADMIN', 'CEO', 'SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'DATA_ANALYST', 'SUPER_ADMIN'].includes(session.role)) {
    throw new Error('Unauthorized: Manager or Admin access required');
  }
  return session;
}

export async function createDepartment(data: { name: string; managerId?: string; parentId?: string }) {
  try {
    const session = await requireManagerOrAdmin();
    if (session.role === 'DEPARTMENT_MANAGER') {
      if (!data.parentId || data.parentId !== session.departmentId) {
        throw new Error('Unauthorized: Department Managers can only add sub-departments to their own department.');
      }
    } else if (session.role === 'SUPER_MANAGER') {
      const scope = await resolveExpandedUserDepartmentIds(session.userId);
      if (!data.parentId || !scope.allDepartmentIds.includes(data.parentId)) {
        throw new Error('Unauthorized: Super Managers can only add sub-departments to their assigned departments.');
      }
    }

    const dept = await prisma.department.create({
      data: {
        name: data.name,
        isActive: true,
        parentId: data.parentId || null,
      }
    });

    if (data.managerId) {
      await prisma.user.update({
        where: { id: data.managerId },
        data: { departmentId: dept.id, roleId: (await prisma.role.findFirst({ where: { name: 'DEPARTMENT_MANAGER' } }))?.id }
      });
    }

    revalidatePath('/settings');
    return { success: true, department: dept };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function toggleDepartmentStatus(id: string, isActive: boolean) {
  try {
    await requireAdmin();

    await prisma.department.update({
      where: { id },
      data: { isActive }
    });
    revalidatePath('/settings');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function createTeamTask(data: {
  title: string;
  description: string;
  priority: string;
  frequency: string;
  departmentId: string;
  assignedToId?: string;
  createdById?: string;
  dueDate?: string;
}) {
  try {
    const session = await requireManagerOrAdmin();
    const isRecurring = data.frequency === 'DAILY' || data.frequency === 'WEEKLY' || data.frequency === 'MONTHLY';
    if (!data.dueDate && !isRecurring) {
      return { success: false, error: 'Due Date & Time is required.' };
    }

    const todayStr = getIstDateString();
    const todayDayIdx = new Date(`${todayStr}T12:00:00+05:30`).getDay();
    const dateStr = isRecurring ? todayStr : (data.dueDate ? getIstDateString(new Date(data.dueDate)) : todayStr);

    // Strict Holiday Rule: Tasks cannot be scheduled for or have end date/due date on an Official Holiday
    const holidayCheck = (prisma as any).holiday?.findFirst
      ? await prisma.holiday.findFirst({
          where: {
            date: dateStr,
            type: 'HOLIDAY'
          }
        })
      : null;

    if (holidayCheck) {
      return { 
        success: false, 
        error: `Cannot set task Due Date / End Date on ${dateStr}: This date is an Official Holiday (${holidayCheck.name}). Tasks cannot end on an official holiday.` 
      };
    }

    if (data.assignedToId) {
      const skipAttendanceCheck = (data.frequency === 'DAILY' && todayDayIdx === 0);
      if (!skipAttendanceCheck) {
        const absentRecord = await prisma.attendance.findUnique({
          where: {
            userId_date: {
              userId: data.assignedToId,
              date: dateStr
            }
          }
        });
        if (absentRecord && absentRecord.status === 'ABSENT') {
          const u = await prisma.user.findUnique({ where: { id: data.assignedToId }, select: { name: true } });
          return { success: false, error: `Cannot assign task to ${u?.name || 'Member'}: Member is marked Absent on ${dateStr}.` };
        }
      }
    }

    let recurringStartDate = new Date(`${todayStr}T10:00:00+05:30`);
    if (data.frequency === 'DAILY' && todayDayIdx === 0) {
      const monday = new Date(`${todayStr}T12:00:00+05:30`);
      monday.setDate(monday.getDate() + 1);
      recurringStartDate = new Date(`${getIstDateString(monday)}T10:00:00+05:30`);
    }

    const occDateStr = getIstDateString(recurringStartDate);
    const taskDescription = isRecurring && !data.description.includes('OCCURRENCE_DATE:')
      ? `${data.description} | SERIES_START_DATE:${occDateStr} | OCCURRENCE_DATE:${occDateStr}`
      : data.description;

    const task = await prisma.task.create({
      data: {
        title: data.title,
        description: taskDescription,
        priority: data.priority,
        frequency: data.frequency,
        departmentId: data.departmentId,
        assignedToId: data.assignedToId || null,
        createdById: data.createdById || session.userId,
        status: 'ASSIGNED',
        startDate: isRecurring ? recurringStartDate : undefined,
        dueDate: isRecurring ? null : (data.dueDate ? new Date(data.dueDate) : null)
      }
    });

    const creator = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, role: { select: { name: true } } } });
    await recordTaskHistory({
      taskId: task.id,
      taskTitle: task.title,
      departmentId: task.departmentId,
      userId: session.userId,
      userName: creator?.name || 'Manager',
      userRole: creator?.role?.name || session.role,
      action: 'TASK_CREATED',
      details: isRecurring ? `${data.frequency === 'WEEKLY' ? 'Weekly' : 'Daily'} Recurring task created (auto-repeats)` : `Task created and assigned with due date: ${data.dueDate ? format(new Date(data.dueDate), 'dd MMM yyyy, hh:mm a') : 'No Due Date'}`
    });

    if (task.assignedToId) {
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
        assignerName: creator?.name || 'Manager',
      }).catch(() => {});
    }

    revalidatePath('/admin/departments');
    return { success: true, task };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateTeamTask(taskId: string, data: {
  title: string;
  description: string;
  priority: string;
  frequency: string;
  departmentId: string;
  assignedToId?: string;
  dueDate?: string;
}) {
  try {
    const session = await requireManagerOrAdmin();

    const oldTask = await prisma.task.findUnique({
      where: { id: taskId },
      include: { assignedTo: true }
    });

    const isRecurring = data.frequency === 'DAILY' || data.frequency === 'WEEKLY' || data.frequency === 'MONTHLY';
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const todayDayIdx = new Date().getDay();
    const dateStr = isRecurring ? todayStr : (data.dueDate ? format(new Date(data.dueDate), 'yyyy-MM-dd') : null);

    if (dateStr && !isRecurring) {
      const holidayCheck = (prisma as any).holiday?.findFirst
        ? await prisma.holiday.findFirst({
            where: {
              date: dateStr,
              type: 'HOLIDAY'
            }
          })
        : null;
      if (holidayCheck) {
        return { 
          success: false, 
          error: `Cannot set task Due Date / End Date on ${dateStr}: This date is an Official Holiday (${holidayCheck.name}). Tasks cannot end on an official holiday.` 
        };
      }
    }

    if (data.assignedToId && dateStr) {
      const skipAttendanceCheck = (data.frequency === 'DAILY' && todayDayIdx === 0);
      if (!skipAttendanceCheck) {
        const absentRecord = await prisma.attendance.findUnique({
          where: {
            userId_date: {
              userId: data.assignedToId,
              date: dateStr
            }
          }
        });
        if (absentRecord && absentRecord.status === 'ABSENT') {
          const u = await prisma.user.findUnique({ where: { id: data.assignedToId }, select: { name: true } });
          return { success: false, error: `Cannot assign task to ${u?.name || 'Member'}: Member is marked Absent on ${dateStr}.` };
        }
      }
    }

    let recurringStartDate = new Date(`${todayStr}T10:00:00`);
    if (data.frequency === 'DAILY' && todayDayIdx === 0) {
      const monday = new Date();
      monday.setDate(monday.getDate() + 1);
      recurringStartDate = new Date(`${format(monday, 'yyyy-MM-dd')}T10:00:00`);
    }

    const task = await prisma.task.update({
      where: { id: taskId },
      data: {
        title: data.title,
        description: data.description,
        priority: data.priority,
        frequency: data.frequency,
        departmentId: data.departmentId,
        assignedToId: data.assignedToId || null,
        startDate: isRecurring ? recurringStartDate : undefined,
        dueDate: isRecurring ? null : (data.dueDate ? new Date(data.dueDate) : null)
      }
    });

    const u = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, role: { select: { name: true } } } });
    if (oldTask) {
      await compareAndRecordTaskChanges(oldTask, data, {
        id: session.userId,
        name: u?.name || 'Manager',
        role: u?.role?.name || session.role
      });
    }

    if (task.assignedToId && task.assignedToId !== oldTask?.assignedToId) {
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
        assignerName: u?.name || 'Manager',
        isReassignment: true,
      }).catch(() => {});
    }

    revalidatePath('/admin/departments');
    return { success: true, task };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function deleteTeamTask(taskId: string) {
  try {
    const session = await requireManagerOrAdmin();

    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (task) {
      const u = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, role: { select: { name: true } } } });
      await recordTaskHistory({
        taskId,
        taskTitle: task.title,
        departmentId: task.departmentId,
        userId: session.userId,
        userName: u?.name || 'Manager',
        userRole: u?.role?.name || session.role,
        action: 'TASK_DELETED',
        details: `Task "${task.title}" was deleted by ${u?.name || 'Manager'}`
      });
    }

    await prisma.taskComment.deleteMany({ where: { taskId } });
    await prisma.task.delete({
      where: { id: taskId }
    });

    revalidatePath('/admin/departments');
    revalidatePath('/departments/my');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}
