import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';

export async function GET() {
  // SECURITY: Only allow seeding in development mode, and require admin auth
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const session = await getSession();
  if (!session || (session.role !== 'ADMIN' && session.role !== 'CEO')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const departments = await prisma.department.findMany();
  let createdCount = 0;

  for (const dept of departments) {
    const tasks = await prisma.task.findMany({ where: { departmentId: dept.id } });
    
    if (!tasks.some((t: any) => t.title === 'Team Report')) {
      await prisma.task.create({
        data: {
          title: 'Team Report',
          description: 'Submit daily team report.',
          status: 'ASSIGNED',
          priority: 'HIGH',
          frequency: 'DAILY',
          departmentId: dept.id
        }
      });
      createdCount++;
    }

    if (!tasks.some((t: any) => t.title === 'Daily Meeting')) {
      await prisma.task.create({
        data: {
          title: 'Daily Meeting',
          description: 'Daily team standup meeting.',
          status: 'ASSIGNED',
          priority: 'HIGH',
          frequency: 'DAILY',
          departmentId: dept.id
        }
      });
      createdCount++;
    }
  }

  return NextResponse.json({ success: true, createdCount });
}
