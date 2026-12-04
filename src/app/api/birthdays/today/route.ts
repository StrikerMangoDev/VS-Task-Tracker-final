import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { getIstDateString } from '@/lib/date/ist';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const todayMmDd = getIstDateString().slice(5, 10);

    const matchingUsers = await prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        dateOfBirth: {
          endsWith: `-${todayMmDd}`,
        },
      },
      select: {
        id: true,
        name: true,
        avatarUrl: true,
        birthdayAvatarUrl: true,
        dateOfBirth: true,
        department: { select: { name: true } },
        role: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });

    const birthdays = matchingUsers.map((u) => ({
      id: u.id,
      name: u.name,
      avatarUrl: u.avatarUrl,
      birthdayAvatarUrl: u.birthdayAvatarUrl,
      displayAvatarUrl: u.avatarUrl || u.birthdayAvatarUrl || null,
      departmentName: u.department?.name || null,
      roleName: u.role?.name || null,
      dateOfBirth: u.dateOfBirth,
    }));

    return NextResponse.json(
      { birthdays, todayMmDd },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Error fetching today birthdays:', error);
    return NextResponse.json({ error: 'Failed to load birthdays' }, { status: 500 });
  }
}
