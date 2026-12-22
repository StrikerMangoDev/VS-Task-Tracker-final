import { NextResponse } from 'next/server';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { TASK_ASSIGNED_TITLE_PREFIX } from '@/lib/task-notifications';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import {
  listRecentUnseenWebinarAlerts,
  syncScheduledWebinarOwnerEmails,
} from '@/lib/webinar-calendar';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function resolveTeamDepartmentIds(departmentId: string | null): Promise<string[]> {
  if (!departmentId) return [];
  const dept = await withDbRetry(() =>
    prisma.department.findUnique({
      where: { id: departmentId },
      include: {
        parent: { include: { subDepartments: { select: { id: true } } } },
        subDepartments: { select: { id: true } },
      },
    })
  );
  if (!dept) return [departmentId];
  if (dept.parentId) {
    const siblingIds = dept.parent?.subDepartments?.map((s) => s.id) || [];
    return Array.from(new Set([dept.parentId, dept.id, ...siblingIds]));
  }
  const subIds = dept.subDepartments?.map((s) => s.id) || [];
  return Array.from(new Set([dept.id, ...subIds]));
}

/**
 * Lightweight endpoint polled by TaskAssignmentNotifier (including background tabs)
 * to deliver desktop & in-app alerts for new Tasks, Mail, and Chat messages.
 */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const recentChatCutoff = new Date(Date.now() - 10 * 60_000);

    const recentAssignedTasks = await withDbRetry(() =>
      prisma.task.findMany({
        where: {
          assignedToId: session.userId,
          createdById: { not: session.userId },
          createdAt: { gte: recentChatCutoff },
          status: { notIn: ['COMPLETED', 'VERIFIED', 'CANCELLED', 'STOPPED'] },
        },
        select: {
          id: true,
          title: true,
          frequency: true,
          dueDate: true,
          createdAt: true,
          createdBy: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
      })
    );

    const alerts = recentAssignedTasks.map((t) => {
      const senderName = t.createdBy?.name || 'Manager';
      const timeline = (t.frequency || 'TASK').toUpperCase();
      const dueStr = t.dueDate
        ? new Intl.DateTimeFormat('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          }).format(t.dueDate)
        : 'No Fixed Due Date';
      return {
        id: `task-${t.id}`,
        kind: 'TASK' as const,
        title: `${TASK_ASSIGNED_TITLE_PREFIX} ${t.title}`,
        message: `Assigned by ${senderName} • ${timeline} • Due: ${dueStr}`,
        senderName,
        tag: `mtt-task-${t.id}`,
        createdAt: t.createdAt,
      };
    });

    const [webinarAlerts] = await Promise.all([
      listRecentUnseenWebinarAlerts(session.userId, recentChatCutoff).catch(() => []),
      syncScheduledWebinarOwnerEmails().catch(() => 0),
    ]);

    return NextResponse.json(
      { alerts: [...alerts, ...webinarAlerts], chatAlerts: [] },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
    );
  } catch (error) {
    console.error('Error fetching portal alerts:', error);
    return NextResponse.json({ error: 'Failed to fetch alerts' }, { status: 500 });
  }
}
