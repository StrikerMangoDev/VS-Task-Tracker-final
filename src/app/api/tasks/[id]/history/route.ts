import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const history = await prisma.taskHistory.findMany({
      where: { taskId: id },
      orderBy: { createdAt: 'desc' },
      take: 100
    });

    return NextResponse.json({ history });
  } catch (error) {
    console.error('Error fetching task history:', error);
    return NextResponse.json({ error: 'Failed to fetch task history' }, { status: 500 });
  }
}
