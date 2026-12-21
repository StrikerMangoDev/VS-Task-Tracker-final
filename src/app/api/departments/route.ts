import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [parentDepts, tasks] = await Promise.all([
      prisma.department.findMany({
        where: { isActive: true, parentId: null },
        include: {
          subDepartments: {
            where: { isActive: true },
            select: { id: true, name: true }
          }
        },
        orderBy: { name: 'asc' }
      }),
      prisma.task.findMany({
        select: { departmentId: true }
      })
    ]);

    const taskCountMap = new Map<string, number>();
    for (const t of tasks) {
      if (t.departmentId) {
        taskCountMap.set(t.departmentId, (taskCountMap.get(t.departmentId) || 0) + 1);
      }
    }

    const departments = parentDepts.map(d => {
      const subDeptIds = (d.subDepartments || []).map(s => s.id);
      const allIds = [d.id, ...subDeptIds];
      const count = allIds.reduce((sum, id) => sum + (taskCountMap.get(id) || 0), 0);
      return {
        id: d.id,
        name: d.name,
        taskCount: count
      };
    });

    return NextResponse.json({ departments });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
