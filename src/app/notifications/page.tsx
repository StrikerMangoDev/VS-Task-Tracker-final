import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import NotificationsClient from './NotificationsClient';

export default async function NotificationsPage() {
  const user = await getSession();
  if (!user) {
    return (
      <div className="flex items-center justify-center h-screen">
        <h1 className="text-2xl font-bold">Unauthorized</h1>
      </div>
    );
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.userId },
    include: { role: true }
  });

  if (!dbUser) {
    return (
      <div className="flex items-center justify-center h-screen">
        <h1 className="text-2xl font-bold">Unauthorized</h1>
      </div>
    );
  }

  // 1. Fetch Inbox notifications
  const inbox = await prisma.notification.findMany({
    where: {
      userId: user.userId,
    },
    orderBy: {
      createdAt: 'desc'
    }
  });

  // 2. Fetch Sent notifications
  const sent = await prisma.notification.findMany({
    where: {
      senderId: user.userId,
    },
    orderBy: {
      createdAt: 'desc'
    }
  });

  const seenBatches = new Set<string>();
  const uniqueSent = sent.filter(n => {
    if (!n.batchId) return true;
    if (seenBatches.has(n.batchId)) return false;
    seenBatches.add(n.batchId);
    return true;
  });

  // Compute thread counts
  const threadCounts = await prisma.notification.groupBy({
    by: ['threadId'],
    _count: { id: true },
    where: {
      threadId: { not: null },
      OR: [
        { userId: user.userId },
        { senderId: user.userId }
      ]
    }
  }).catch(() => []);

  const threadCountMap = new Map<string, number>();
  for (const tc of threadCounts) {
    if (tc.threadId) threadCountMap.set(tc.threadId, tc._count.id);
  }

  const inboxWithMeta = inbox.map(n => ({
    ...n,
    threadCount: (n.threadId && threadCountMap.get(n.threadId)) || 1
  }));

  const sentWithMeta = uniqueSent.map(n => ({
    ...n,
    threadCount: (n.threadId && threadCountMap.get(n.threadId)) || 1
  }));

  // 3. Fetch active users as available recipients
  const recipients = await prisma.user.findMany({
    where: {
      status: 'ACTIVE'
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: { select: { name: true } },
      department: { select: { name: true } }
    },
    orderBy: { name: 'asc' }
  });

  return (
    <NotificationsClient 
      initialInbox={inboxWithMeta} 
      initialSent={sentWithMeta} 
      recipients={recipients}
      userRole={dbUser.role.name} 
      currentUserId={user.userId}
      currentUserName={dbUser.name}
    />
  );
}
