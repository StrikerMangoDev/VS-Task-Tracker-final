import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { syncPendingCheckInMailForToday } from '@/lib/attendance-alerts';
import { syncOverdueTaskOutlookEmails } from '@/lib/overdue-task-alerts';

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await syncPendingCheckInMailForToday().catch(() => {});
    syncOverdueTaskOutlookEmails().catch(() => {});

    const count = await prisma.notification.count({
      where: { 
        userId: session.userId,
        isRead: false
      }
    });

    return NextResponse.json({ count });
  } catch (error) {
    console.error('Error fetching unread count:', error);
    return NextResponse.json({ error: 'Failed to fetch unread count' }, { status: 500 });
  }
}
