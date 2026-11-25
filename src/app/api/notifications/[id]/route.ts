import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await request.json();

    const existing = await prisma.notification.findUnique({
      where: { id }
    });

    if (!existing || (existing.userId !== session.userId && existing.senderId !== session.userId)) {
      return NextResponse.json({ error: 'Not found or forbidden' }, { status: 404 });
    }

    const dataToUpdate: any = {};
    if (typeof body.isRead === 'boolean') dataToUpdate.isRead = body.isRead;
    if (typeof body.isStarred === 'boolean') dataToUpdate.isStarred = body.isStarred;

    const notification = await prisma.notification.update({
      where: { id },
      data: dataToUpdate
    });

    return NextResponse.json(notification);
  } catch (error) {
    console.error('Error updating notification:', error);
    return NextResponse.json({ error: 'Failed to update notification' }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;

    const existing = await prisma.notification.findUnique({
      where: { id }
    });

    if (!existing || (existing.userId !== session.userId && existing.senderId !== session.userId)) {
      return NextResponse.json({ error: 'Not found or forbidden' }, { status: 404 });
    }

    await prisma.notification.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting notification:', error);
    return NextResponse.json({ error: 'Failed to delete notification' }, { status: 500 });
  }
}
