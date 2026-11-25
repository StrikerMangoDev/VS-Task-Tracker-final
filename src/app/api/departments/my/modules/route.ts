import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !session.departmentId) {
      return NextResponse.json({ error: 'Unauthorized or no department' }, { status: 401 });
    }

    const modules = await prisma.module.findMany({
      where: { 
        departmentId: session.departmentId,
        isActive: true
      },
      include: {
        fields: true
      },
      orderBy: {
        name: 'asc'
      }
    });

    return NextResponse.json(modules);
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
