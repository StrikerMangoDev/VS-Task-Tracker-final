import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';

export async function GET() {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ unreadCount: 0 });
    }

    const unreadCount = await prisma.chatMessage.count({
      where: {
        group: {
          startsWith: 'dm_',
          contains: session.userId
        },
        senderId: { not: session.userId },
        isRead: false
      }
    });

    return NextResponse.json({ unreadCount });
  } catch (error) {
    console.error('Error fetching unread chat count:', error);
    return NextResponse.json({ unreadCount: 0 });
  }
}
