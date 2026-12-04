import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { z } from 'zod';
import { syncPendingCheckInMailForToday } from '@/lib/attendance-alerts';
import { sendWebPushToUsers } from '@/lib/web-push';

const composeSchema = z.object({
  recipientId: z.string().optional(), // single user ID or "ALL" (legacy support)
  recipientIds: z.array(z.string()).optional(), // array of TO user IDs
  ccUserIds: z.array(z.string()).optional(), // array of CC user IDs
  isBroadcast: z.boolean().optional(),
  threadId: z.string().optional().nullable(),
  parentId: z.string().optional().nullable(),
  title: z.string().min(1, 'Subject cannot be empty').max(200),
  message: z.string().max(5000).optional().default(''),
  fileUrl: z.string().optional().nullable(),
  fileName: z.string().optional().nullable(),
  fileType: z.string().optional().nullable(),
  fileSize: z.number().optional().nullable(),
}).refine(data => (data.message && data.message.trim().length > 0) || !!data.fileUrl, {
  message: 'Message cannot be empty without an attachment'
}).refine(data => data.isBroadcast || (data.recipientIds && data.recipientIds.length > 0) || !!data.recipientId, {
  message: 'Please select at least one recipient'
});

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await syncPendingCheckInMailForToday().catch(() => {});

    const { searchParams } = new URL(request.url);
    const threadId = searchParams.get('threadId');

    // If threadId is requested, return the full conversation thread
    if (threadId) {
      // Mark unread messages in this thread for this user as read
      await prisma.notification.updateMany({
        where: {
          OR: [
            { threadId },
            { batchId: threadId },
            { id: threadId }
          ],
          userId: session.userId,
          isRead: false
        },
        data: { isRead: true }
      }).catch(() => {});

      const messages = await prisma.notification.findMany({
        where: {
          OR: [
            { threadId },
            { batchId: threadId },
            { id: threadId }
          ],
          AND: [
            {
              OR: [
                { userId: session.userId },
                { senderId: session.userId }
              ]
            }
          ]
        },
        orderBy: { createdAt: 'asc' }
      });

      // Deduplicate messages by batchId (so multi-recipient messages appear once in the thread)
      const seenBatches = new Set<string>();
      const dedupedMessages = messages.filter(m => {
        if (!m.batchId) return true;
        if (seenBatches.has(m.batchId)) return false;
        seenBatches.add(m.batchId);
        return true;
      });

      return NextResponse.json({ threadMessages: dedupedMessages });
    }

    const tab = searchParams.get('tab') || 'inbox';

    let whereClause: any = {};
    if (tab === 'sent') {
      whereClause = { senderId: session.userId };
    } else if (tab === 'starred') {
      whereClause = {
        OR: [
          { userId: session.userId, isStarred: true },
          { senderId: session.userId, isStarred: true }
        ]
      };
    } else {
      // inbox
      whereClause = { userId: session.userId };
    }

    const notifications = await prisma.notification.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' }
    });

    let finalNotifications = notifications;
    if (tab === 'sent') {
      const seenBatches = new Set<string>();
      finalNotifications = notifications.filter(n => {
        if (!n.batchId) return true;
        if (seenBatches.has(n.batchId)) return false;
        seenBatches.add(n.batchId);
        return true;
      });
    }

    // Compute thread counts for badge display
    const threadCounts = await prisma.notification.groupBy({
      by: ['threadId'],
      _count: { id: true },
      where: {
        threadId: { not: null },
        OR: [
          { userId: session.userId },
          { senderId: session.userId }
        ]
      }
    }).catch(() => []);

    const threadCountMap = new Map<string, number>();
    for (const tc of threadCounts) {
      if (tc.threadId) threadCountMap.set(tc.threadId, tc._count.id);
    }

    const notificationsWithThreadMeta = finalNotifications.map(n => ({
      ...n,
      threadCount: (n.threadId && threadCountMap.get(n.threadId)) || 1
    }));

    return NextResponse.json({ notifications: notificationsWithThreadMeta });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    return NextResponse.json({ error: 'Failed to fetch notifications' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await syncPendingCheckInMailForToday().catch(() => {});

    const body = await request.json();
    const { 
      recipientId, 
      recipientIds, 
      ccUserIds, 
      isBroadcast, 
      threadId,
      parentId,
      title, 
      message, 
      fileUrl, 
      fileName, 
      fileType, 
      fileSize 
    } = composeSchema.parse(body);

    const sender = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, role: true }
    });

    if (!sender) {
      return NextResponse.json({ error: 'Sender not found' }, { status: 404 });
    }

    const batchId = crypto.randomUUID();
    const threadIdToUse = threadId || batchId;

    if (parentId && threadIdToUse) {
      await prisma.notification.updateMany({
        where: {
          OR: [{ id: parentId }, { batchId: parentId }],
          threadId: null
        },
        data: { threadId: threadIdToUse }
      }).catch(() => {});
    }

    // Check broadcast
    const broadcast = isBroadcast || recipientId === 'ALL' || (recipientIds && recipientIds.includes('ALL'));

    if (broadcast) {
      // Send to all other active members
      const allUsers = await prisma.user.findMany({
        where: {
          id: { not: session.userId },
          status: 'ACTIVE'
        },
        select: { id: true, name: true }
      });

      const records = allUsers.map(u => ({
        userId: u.id,
        senderId: sender.id,
        senderName: sender.name,
        recipientName: 'All Team Members',
        toList: 'All Team Members',
        ccList: null,
        isCc: false,
        batchId,
        threadId: threadIdToUse,
        parentId: parentId || null,
        title: title.trim(),
        message: (message || '').trim(),
        fileUrl: fileUrl || null,
        fileName: fileName || null,
        fileType: fileType || null,
        fileSize: fileSize || null,
        isRead: false,
        isStarred: false
      }));

      if (records.length > 0) {
        await prisma.notification.createMany({ data: records });
        const preview = (message || '').trim().slice(0, 120) || (fileName ? `Attachment: ${fileName}` : '');
        await sendWebPushToUsers(
          allUsers.map(u => u.id),
          {
            title: `New Mail: ${title.trim()}`.slice(0, 140),
            body: preview ? `From ${sender.name}: ${preview}` : `From ${sender.name}`,
            url: '/notifications',
            tag: `mtt-mail-${batchId}`,
          }
        );
      }

      return NextResponse.json({ success: true, count: records.length, threadId: threadIdToUse, batchId });
    }

    // Normal multi-recipient or single recipient
    let toIds: string[] = [];
    if (recipientIds && recipientIds.length > 0) {
      toIds = Array.from(new Set(recipientIds.filter(id => id && id !== 'ALL')));
    } else if (recipientId && recipientId !== 'ALL') {
      toIds = [recipientId];
    }

    let ccIds: string[] = [];
    if (ccUserIds && ccUserIds.length > 0) {
      ccIds = Array.from(new Set(ccUserIds.filter(id => id && !toIds.includes(id))));
    }

    if (toIds.length === 0 && ccIds.length === 0) {
      return NextResponse.json({ error: 'Please select at least one recipient.' }, { status: 400 });
    }

    // Query TO users
    const toUsers = await prisma.user.findMany({
      where: { id: { in: toIds }, status: 'ACTIVE' },
      select: { id: true, name: true, email: true }
    });

    // Query CC users
    const ccUsers = ccIds.length > 0 ? await prisma.user.findMany({
      where: { id: { in: ccIds }, status: 'ACTIVE' },
      select: { id: true, name: true, email: true }
    }) : [];

    const toListStr = toUsers.map(u => u.name).join(', ') || 'Recipients';
    const ccListStr = ccUsers.length > 0 ? ccUsers.map(u => u.name).join(', ') : null;

    const allRecords: any[] = [];

    // Create records for TO recipients
    for (const u of toUsers) {
      allRecords.push({
        userId: u.id,
        senderId: sender.id,
        senderName: sender.name,
        recipientName: toListStr,
        toList: toListStr,
        ccList: ccListStr,
        isCc: false,
        batchId,
        threadId: threadIdToUse,
        parentId: parentId || null,
        title: title.trim(),
        message: (message || '').trim(),
        fileUrl: fileUrl || null,
        fileName: fileName || null,
        fileType: fileType || null,
        fileSize: fileSize || null,
        isRead: false,
        isStarred: false
      });
    }

    // Create records for CC recipients
    for (const u of ccUsers) {
      allRecords.push({
        userId: u.id,
        senderId: sender.id,
        senderName: sender.name,
        recipientName: toListStr,
        toList: toListStr,
        ccList: ccListStr,
        isCc: true,
        batchId,
        threadId: threadIdToUse,
        parentId: parentId || null,
        title: title.trim(),
        message: (message || '').trim(),
        fileUrl: fileUrl || null,
        fileName: fileName || null,
        fileType: fileType || null,
        fileSize: fileSize || null,
        isRead: false,
        isStarred: false
      });
    }

    if (allRecords.length > 0) {
      await prisma.notification.createMany({ data: allRecords });
      const pushTargets = Array.from(new Set(allRecords.map(r => r.userId as string))).filter(id => id !== sender.id);
      const preview = (message || '').trim().slice(0, 120) || (fileName ? `Attachment: ${fileName}` : '');
      await sendWebPushToUsers(pushTargets, {
        title: `New Mail: ${title.trim()}`.slice(0, 140),
        body: preview ? `From ${sender.name}: ${preview}` : `From ${sender.name}`,
        url: '/notifications',
        tag: `mtt-mail-${batchId}`,
      });
    }

    return NextResponse.json({ success: true, count: allRecords.length, threadId: threadIdToUse, batchId });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Invalid data' }, { status: 400 });
    }
    console.error('Error sending mail/notification:', error);
    return NextResponse.json({ error: 'Failed to send mail' }, { status: 500 });
  }
}
