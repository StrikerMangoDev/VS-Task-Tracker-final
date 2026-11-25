import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isSuperAdmin = ['SUPER_ADMIN', 'CEO', 'ADMIN'].includes(session.role);
    if (!isSuperAdmin) {
      return NextResponse.json({ count: 0 });
    }

    const count = await prisma.pointDeduction.count({
      where: { status: 'PENDING' }
    });

    return NextResponse.json({ count });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Server error';
    console.error('Error fetching pending deduction count:', msg);
    return NextResponse.json({ count: 0 });
  }
}

