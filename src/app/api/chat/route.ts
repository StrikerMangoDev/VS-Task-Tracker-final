import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { z } from 'zod';
import { sendWebPushToUsers } from '@/lib/web-push';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';

const chatQuerySchema = z.object({
  group: z.string().optional(),
  directUserId: z.string().optional()
});

const chatMessageSchema = z.object({
  group: z.string().optional(),
  directUserId: z.string().optional(),
  text: z.string().max(5000, 'Message too long').optional().default(''),
  fileUrl: z.string().optional().nullable(),
  fileName: z.string().optional().nullable(),
  fileType: z.string().optional().nullable(),
  fileSize: z.number().optional().nullable(),
}).refine(data => (data.text && data.text.trim().length > 0) || !!data.fileUrl, {
  message: 'Message cannot be empty without an attachment'
});

async function getRelatedDepartmentInfo(departmentId: string | null) {
  if (!departmentId) {
    return { rootDepartmentId: null, relatedDepartmentIds: [] };
  }

  const dept = await prisma.department.findUnique({
    where: { id: departmentId },
    include: {
      parent: {
        include: { subDepartments: true }
      },
      subDepartments: true
    }
  });

  if (!dept) {
    return { rootDepartmentId: departmentId, relatedDepartmentIds: [departmentId] };
  }

  if (dept.parentId) {
    // Sub-department (e.g. Editing, Graphics)
    const rootDepartmentId = dept.parentId;
    const siblingIds = dept.parent?.subDepartments?.map(s => s.id) || [];
    const relatedDepartmentIds = Array.from(new Set([dept.parentId, dept.id, ...siblingIds]));
    return { rootDepartmentId, relatedDepartmentIds };
  } else {
    // Parent/Root department (e.g. Social Media)
    const rootDepartmentId = dept.id;
    const subIds = dept.subDepartments?.map(s => s.id) || [];
    const relatedDepartmentIds = Array.from(new Set([dept.id, ...subIds]));
    return { rootDepartmentId, relatedDepartmentIds };
  }
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const parsed = chatQuerySchema.parse({
      group: searchParams.get('group') || undefined,
      directUserId: searchParams.get('directUserId') || undefined
    });

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      include: { role: true }
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    let targetGroup: string;

    if (parsed.directUserId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: parsed.directUserId },
        select: { id: true, name: true }
      });
      if (!targetUser) {
        return NextResponse.json({ error: 'Recipient user not found' }, { status: 404 });
      }
      targetGroup = `dm_${[session.userId, targetUser.id].sort().join('_')}`;

      // Automatically mark unread messages from this user to current user as read
      await prisma.chatMessage.updateMany({
        where: {
          group: targetGroup,
          senderId: targetUser.id,
          isRead: false
        },
        data: {
          isRead: true
        }
      });
    } else {
      targetGroup = parsed.group || 'team';
      if (targetGroup === 'management') {
        const allowedRoles = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'DATA_ANALYST', 'ADMIN', 'CEO'];
        if (!allowedRoles.includes(user.role.name)) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
      }
    }

    let teamDepartmentFilter: any = {};
    if (targetGroup === 'team') {
      if (['ADMIN', 'CEO'].includes(user.role.name)) {
        // Admin and CEO oversee all departments and can see all team and general messages
        teamDepartmentFilter = {};
      } else if (user.role.name === 'SUPER_MANAGER') {
        const scope = await resolveExpandedUserDepartmentIds(user.id);
        teamDepartmentFilter = scope.allDepartmentIds.length > 0
          ? {
              OR: [
                { departmentId: { in: scope.allDepartmentIds } },
                { departmentId: null }
              ]
            }
          : { departmentId: null };
      } else if (user.departmentId) {
        const { relatedDepartmentIds } = await getRelatedDepartmentInfo(user.departmentId);
        teamDepartmentFilter = {
          OR: [
            { departmentId: { in: relatedDepartmentIds } },
            { departmentId: null }
          ]
        };
      } else {
        // Users without department see general messages
        teamDepartmentFilter = { departmentId: null };
      }
    }

    // PERFORMANCE: Add pagination — load last 100 messages by default
    const take = parseInt(searchParams.get('take') || '100', 10);
    const cursor = searchParams.get('cursor');

    const messages = await prisma.chatMessage.findMany({
      where: {
        group: targetGroup,
        ...teamDepartmentFilter
      },
      include: {
        sender: {
          select: { name: true, id: true }
        }
      },
      orderBy: {
        createdAt: 'desc'
      },
      take: Math.min(take, 200), // Cap at 200
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {})
    });

    // Reverse to return in chronological order for display
    return NextResponse.json({ 
      messages: messages.reverse(),
      nextCursor: messages.length > 0 ? messages[0].id : null
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters' }, { status: 400 });
    }
    console.error('Error fetching chat messages:', error);
    return NextResponse.json({ error: 'Failed to fetch messages' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { group, directUserId, text, fileUrl, fileName, fileType, fileSize } = chatMessageSchema.parse(body);

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      include: { role: true }
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    let targetGroup: string;
    let departmentId: string | null = null;

    if (directUserId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: directUserId },
        select: { id: true, name: true }
      });
      if (!targetUser) {
        return NextResponse.json({ error: 'Recipient user not found' }, { status: 404 });
      }
      targetGroup = `dm_${[session.userId, targetUser.id].sort().join('_')}`;
    } else {
      targetGroup = group || 'team';
      if (targetGroup === 'management') {
        const allowedRoles = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'DATA_ANALYST', 'ADMIN', 'CEO'];
        if (!allowedRoles.includes(user.role.name)) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
      } else if (targetGroup === 'team') {
        const { rootDepartmentId } = await getRelatedDepartmentInfo(user.departmentId);
        departmentId = rootDepartmentId || user.departmentId || null;
      }
    }

    const message = await prisma.chatMessage.create({
      data: {
        group: targetGroup,
        text: (text || '').trim(),
        fileUrl: fileUrl || null,
        fileName: fileName || null,
        fileType: fileType || null,
        fileSize: fileSize || null,
        senderId: user.id,
        departmentId
      },
      include: {
        sender: {
          select: { name: true, id: true }
        }
      }
    });

    // Dispatch closed-tab Web Push alerts to chat recipients
    const previewBody =
      (text || '').trim().slice(0, 140) ||
      (fileName ? `Sent attachment: ${fileName}` : 'Sent a message');

    if (directUserId) {
      if (directUserId !== user.id) {
        await sendWebPushToUsers([directUserId], {
          title: `Chat: ${user.name}`,
          body: previewBody,
          url: '/chat',
          tag: `mtt-chat-${message.id}`,
        });
      }
    } else if (targetGroup === 'management') {
      const mgmtUsers = await prisma.user.findMany({
        where: {
          id: { not: user.id },
          status: 'ACTIVE',
          role: { name: { in: ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'DATA_ANALYST', 'ADMIN', 'CEO'] } },
        },
        select: { id: true },
      });
      await sendWebPushToUsers(
        mgmtUsers.map((u) => u.id),
        {
          title: `Management Chat: ${user.name}`,
          body: previewBody,
          url: '/chat',
          tag: `mtt-chat-${message.id}`,
        }
      );
    } else if (targetGroup === 'team') {
      const { relatedDepartmentIds } = await getRelatedDepartmentInfo(user.departmentId);
      const teamUsers = await prisma.user.findMany({
        where: {
          id: { not: user.id },
          status: 'ACTIVE',
          ...(departmentId && relatedDepartmentIds.length > 0
            ? {
                OR: [
                  { departmentId: { in: relatedDepartmentIds } },
                  { role: { name: { in: ['ADMIN', 'CEO'] } } },
                ],
              }
            : {}),
        },
        select: { id: true },
      });
      await sendWebPushToUsers(
        teamUsers.map((u) => u.id),
        {
          title: `Team Chat: ${user.name}`,
          body: previewBody,
          url: '/chat',
          tag: `mtt-chat-${message.id}`,
        }
      );
    }

    return NextResponse.json({ message });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data' }, { status: 400 });
    }
    console.error('Error creating chat message:', error);
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
  }
}
