import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { getIstDateString, shiftIstDateString } from '@/lib/date/ist';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import { isPermanentSalesTodayReportTask } from '@/lib/sales-today-report';
import { recordTaskHistory } from '@/lib/task-history';

type BulkAction = 'ACTIVATE' | 'DEACTIVATE' | 'DELETE';

function stripStoppedFromTag(desc: string | null | undefined): string {
  return (desc || '')
    .replace(/\s*\|\s*STOPPED_FROM:[^\s|]+/g, '')
    .replace(/STOPPED_FROM:[^\s|]+\s*\|\s*/g, '')
    .replace(/STOPPED_FROM:[^\s|]+/g, '')
    .trim();
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const roleUpper = (session.role || '').toUpperCase();
    const allowedRoles = [
      'SUPER_MANAGER',
      'DEPARTMENT_MANAGER',
      'MANAGER',
      'TL',
      'ADMIN',
      'CEO',
      'SUPER_ADMIN',
      'SUPERADMIN',
      'DATA_ANALYST',
    ];
    if (!allowedRoles.includes(roleUpper)) {
      return NextResponse.json(
        { error: 'Forbidden: Only managers and admins can manage recurring tasks.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawIds: unknown[] = Array.isArray(body?.taskIds) ? body.taskIds : [];
    const taskIds = Array.from(
      new Set(rawIds.filter((v): v is string => typeof v === 'string' && v.trim().length > 0))
    );
    const action = (typeof body?.action === 'string' ? body.action.toUpperCase() : '') as BulkAction;

    if (taskIds.length === 0) {
      return NextResponse.json({ error: 'Select at least one recurring task.' }, { status: 400 });
    }
    if (!['ACTIVATE', 'DEACTIVATE', 'DELETE'].includes(action)) {
      return NextResponse.json({ error: 'Invalid bulk action.' }, { status: 400 });
    }

    const hasGlobalAccess = ['ADMIN', 'CEO', 'SUPER_ADMIN', 'SUPERADMIN', 'DATA_ANALYST'].includes(roleUpper);
    let allowedDeptIds: string[] | null = null;
    if (!hasGlobalAccess && roleUpper === 'SUPER_MANAGER') {
      const scope = await resolveExpandedUserDepartmentIds(session.userId);
      allowedDeptIds = scope.allDepartmentIds;
    } else if (!hasGlobalAccess && session.departmentId) {
      const subDepts = await withDbRetry(() =>
        prisma.department.findMany({
          where: { parentId: session.departmentId! },
          select: { id: true },
        })
      );
      allowedDeptIds = [session.departmentId, ...subDepts.map((d) => d.id)];
    }

    const [currentUser, selectedTasks] = await withDbRetry(() =>
      Promise.all([
        prisma.user.findUnique({
          where: { id: session.userId },
          select: { name: true, role: { select: { name: true } } },
        }),
        prisma.task.findMany({
          where: {
            id: { in: taskIds },
            isSystem: false,
            ...(allowedDeptIds ? { departmentId: { in: allowedDeptIds } } : {}),
          },
        }),
      ])
    );

    const eligibleTasks = selectedTasks.filter((t) => !isPermanentSalesTodayReportTask(t));
    if (eligibleTasks.length === 0) {
      return NextResponse.json({ error: 'No eligible recurring tasks found for this action.' }, { status: 404 });
    }

    const userName = currentUser?.name || 'Manager';
    const userRole = currentUser?.role?.name || session.role;
    const todayIstStr = getIstDateString();
    const yesterdayIstStr = shiftIstDateString(todayIstStr, -1);
    const deactivatedDueDate = new Date(`${yesterdayIstStr}T23:59:59.999+05:30`);

    let processedCount = 0;

    for (const t of eligibleTasks) {
      const desc = t.description || '';
      const isReplaced = /REPLACED_BY:[^|\s]+/.test(desc);
      const seriesMatch = desc.match(/RECURRING_PARENT:([^|\s]+)/);
      const seriesRootId = seriesMatch ? seriesMatch[1].trim() : t.id;

      // Locate sibling occurrences belonging to the same active series (so status & delete stay consistent)
      const siblingTasks = isReplaced
        ? [t]
        : await withDbRetry(() =>
            prisma.task.findMany({
              where: {
                isSystem: false,
                ...(allowedDeptIds ? { departmentId: { in: allowedDeptIds } } : {}),
                OR: [
                  { id: seriesRootId },
                  { id: t.id },
                  { description: { contains: `RECURRING_PARENT:${seriesRootId}` } },
                ],
                NOT: { description: { contains: 'REPLACED_BY:' } },
              },
            })
          );

      const targetRows = siblingTasks.length > 0 ? siblingTasks : [t];

      if (action === 'ACTIVATE') {
        for (const row of targetRows) {
          const updatedDesc = stripStoppedFromTag(row.description);
          await withDbRetry(() =>
            prisma.task.update({
              where: { id: row.id },
              data: {
                dueDate: null,
                description: updatedDesc,
              },
            })
          );
        }
        await recordTaskHistory({
          taskId: t.id,
          taskTitle: t.title,
          departmentId: t.departmentId,
          userId: session.userId,
          userName,
          userRole,
          action: 'RECURRING_TASK_ACTIVATED',
          details: `Recurring task "${t.title}" activated by ${userName}`,
        });
        processedCount += 1;
      } else if (action === 'DEACTIVATE') {
        for (const row of targetRows) {
          const cleanDesc = stripStoppedFromTag(row.description);
          const updatedDesc = cleanDesc
            ? `${cleanDesc} | STOPPED_FROM:${todayIstStr}`
            : `STOPPED_FROM:${todayIstStr}`;
          await withDbRetry(() =>
            prisma.task.update({
              where: { id: row.id },
              data: {
                dueDate: deactivatedDueDate,
                description: updatedDesc,
              },
            })
          );
        }
        await recordTaskHistory({
          taskId: t.id,
          taskTitle: t.title,
          departmentId: t.departmentId,
          userId: session.userId,
          userName,
          userRole,
          action: 'RECURRING_TASK_DEACTIVATED',
          details: `Recurring task "${t.title}" deactivated from ${todayIstStr} by ${userName}`,
        });
        processedCount += 1;
      } else if (action === 'DELETE') {
        const idsToDelete = Array.from(new Set(targetRows.map((row) => row.id)));
        await recordTaskHistory({
          taskId: t.id,
          taskTitle: t.title,
          departmentId: t.departmentId,
          userId: session.userId,
          userName,
          userRole,
          action: 'TASK_DELETED',
          details: `Recurring task "${t.title}" deleted permanently by ${userName}`,
        });
        await withDbRetry(() =>
          prisma.taskComment.deleteMany({ where: { taskId: { in: idsToDelete } } })
        );
        await withDbRetry(() =>
          prisma.task.deleteMany({ where: { id: { in: idsToDelete } } })
        );
        processedCount += 1;
      }
    }

    try {
      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');
      revalidatePath('/settings');
    } catch {}

    return NextResponse.json({
      success: true,
      action,
      count: processedCount,
    });
  } catch (error: unknown) {
    console.error('Bulk recurring task error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to process bulk action' },
      { status: 500 }
    );
  }
}
