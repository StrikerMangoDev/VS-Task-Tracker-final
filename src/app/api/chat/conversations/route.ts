import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';

export async function GET() {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const currentUserId = session.userId;

    // 1. Fetch recent direct messages involving the current user
    const recentDmMessages = await prisma.chatMessage.findMany({
      where: {
        group: {
          startsWith: 'dm_',
          contains: currentUserId
        }
      },
      orderBy: {
        createdAt: 'desc'
      },
      take: 400,
      select: {
        id: true,
        group: true,
        text: true,
        fileUrl: true,
        fileName: true,
        fileType: true,
        fileSize: true,
        senderId: true,
        isRead: true,
        createdAt: true
      }
    });

    // 2. Map messages to partner users
    const partnerDataMap = new Map<string, { lastMessage: any; unreadCount: number }>();

    for (const msg of recentDmMessages) {
      const parts = msg.group.replace('dm_', '').split('_');
      const partnerId = parts.find(id => id !== currentUserId);
      if (!partnerId) continue;

      if (!partnerDataMap.has(partnerId)) {
        partnerDataMap.set(partnerId, {
          lastMessage: {
            id: msg.id,
            text: msg.text,
            fileUrl: msg.fileUrl,
            fileName: msg.fileName,
            fileType: msg.fileType,
            senderId: msg.senderId,
            createdAt: msg.createdAt
          },
          unreadCount: 0
        });
      }

      // Count unread if message was sent by the partner to current user and isRead is false
      if (msg.senderId === partnerId && !msg.isRead) {
        const item = partnerDataMap.get(partnerId)!;
        item.unreadCount += 1;
      }
    }

    // 3. Fetch all active users who can be messaged (all active colleagues)
    const allUsers = await prisma.user.findMany({
      where: {
        id: { not: currentUserId },
        status: 'ACTIVE'
      },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        role: { select: { name: true } },
        department: { select: { name: true } }
      },
      orderBy: {
        name: 'asc'
      }
    });

    let totalUnread = 0;

    const conversations = allUsers.map(user => {
      const partnerData = partnerDataMap.get(user.id);
      const unreadCount = partnerData?.unreadCount || 0;
      totalUnread += unreadCount;

      // Transform raw Base64 strings to lightweight cached endpoints to protect 5GB egress cap
      const avatarUrl = user.avatarUrl
        ? (user.avatarUrl.startsWith('data:') ? `/api/user/${user.id}/avatar` : user.avatarUrl)
        : null;

      return {
        ...user,
        avatarUrl,
        unreadCount,
        lastMessage: partnerData?.lastMessage || null,
        hasHistory: !!partnerData
      };
    });

    // 4. Sort conversations:
    // First: contacts with unread messages (newest first)
    // Second: contacts with message history (newest first)
    // Third: contacts without history (alphabetically by name)
    conversations.sort((a, b) => {
      if (a.unreadCount > 0 && b.unreadCount === 0) return -1;
      if (b.unreadCount > 0 && a.unreadCount === 0) return 1;

      if (a.lastMessage && b.lastMessage) {
        return new Date(b.lastMessage.createdAt).getTime() - new Date(a.lastMessage.createdAt).getTime();
      }
      if (a.lastMessage && !b.lastMessage) return -1;
      if (!a.lastMessage && b.lastMessage) return 1;

      return a.name.localeCompare(b.name);
    });

    return NextResponse.json({
      totalUnread,
      conversations
    });
  } catch (error) {
    console.error('Error in GET /api/chat/conversations:', error);
    return NextResponse.json({ error: 'Failed to fetch conversations' }, { status: 500 });
  }
}
