import { NextResponse } from 'next/server';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { TASK_ASSIGNED_TITLE_PREFIX } from '@/lib/task-notifications';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';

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
    const canSeeMgmtChat = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'DATA_ANALYST', 'ADMIN', 'CEO'].includes(session.role);
    const isGlobalTeamObserver = ['ADMIN', 'CEO'].includes(session.role);

    const relatedDeptIds = session.role === 'SUPER_MANAGER'
      ? (await resolveExpandedUserDepartmentIds(session.userId)).allDepartmentIds
      : await (async () => {
          const dbUser = await withDbRetry(() =>
            prisma.user.findUnique({
              where: { id: session.userId },
              select: { departmentId: true },
            })
          );
          return resolveTeamDepartmentIds(dbUser?.departmentId ?? session.departmentId ?? null);
        })();

    const [unreadNotifs, rawChatMsgs] = await Promise.all([
      withDbRetry(() =>
        prisma.notification.findMany({
          where: {
            userId: session.userId,
            isRead: false,
          },
          select: {
            id: true,
            title: true,
            message: true,
            senderName: true,
            batchId: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 15,
        })
      ),
      withDbRetry(() =>
        prisma.chatMessage.findMany({
          where: {
            senderId: { not: session.userId },
            OR: [
              {
                group: {
                  startsWith: 'dm_',
                  contains: session.userId,
                },
                isRead: false,
              },
              ...(canSeeMgmtChat
                ? [{ group: 'management', createdAt: { gte: recentChatCutoff } }]
                : []),
              {
                group: 'team',
                createdAt: { gte: recentChatCutoff },
                ...(isGlobalTeamObserver
                  ? {}
                  : relatedDeptIds.length > 0
                    ? { OR: [{ departmentId: { in: relatedDeptIds } }, { departmentId: null }] }
                    : { departmentId: null }),
              },
            ],
          },
          select: {
            id: true,
            group: true,
            text: true,
            fileName: true,
            createdAt: true,
            sender: { select: { name: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 15,
        })
      ),
    ]);

    const alerts = unreadNotifs.map((n) => ({
      id: n.id,
      kind: n.title.startsWith(TASK_ASSIGNED_TITLE_PREFIX) ? ('TASK' as const) : ('MAIL' as const),
      title: n.title,
      message: n.message,
      senderName: n.senderName,
      tag: n.title.startsWith(TASK_ASSIGNED_TITLE_PREFIX)
        ? `mtt-mail-${n.id}`
        : `mtt-mail-${n.batchId || n.id}`,
      createdAt: n.createdAt,
    }));

    const chatAlerts = rawChatMsgs.map((m) => {
      const channelLabel = m.group.startsWith('dm_')
        ? 'Direct Message'
        : m.group === 'management'
          ? 'Management Chat'
          : 'Team Chat';
      const senderName = m.sender?.name || 'Colleague';
      const bodyText = m.text?.trim() || (m.fileName ? `Sent attachment: ${m.fileName}` : 'Sent a message');
      return {
        id: `chat-${m.id}`,
        kind: 'CHAT' as const,
        title: `${channelLabel}: ${senderName}`,
        message: bodyText,
        senderName,
        tag: `mtt-chat-${m.id}`,
        createdAt: m.createdAt,
      };
    });

    return NextResponse.json(
      { alerts, chatAlerts },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
    );
  } catch (error) {
    console.error('Error fetching portal alerts:', error);
    return NextResponse.json({ error: 'Failed to fetch alerts' }, { status: 500 });
  }
}
