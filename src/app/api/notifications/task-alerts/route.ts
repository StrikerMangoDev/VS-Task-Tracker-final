import { NextResponse } from 'next/server';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { TASK_ASSIGNED_TITLE_PREFIX } from '@/lib/task-notifications';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Lightweight endpoint polled by TaskAssignmentNotifier (including background tabs)
 * to deliver desktop & in-app alerts when tasks are assigned to the signed-in user.
 */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const alerts = await withDbRetry(() =>
      prisma.notification.findMany({
        where: {
          userId: session.userId,
          isRead: false,
          title: { startsWith: TASK_ASSIGNED_TITLE_PREFIX },
        },
        select: {
          id: true,
          title: true,
          message: true,
          senderName: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      })
    );

    return NextResponse.json(
      { alerts },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
    );
  } catch (error) {
    console.error('Error fetching task assignment alerts:', error);
    return NextResponse.json({ error: 'Failed to fetch task alerts' }, { status: 500 });
  }
}
