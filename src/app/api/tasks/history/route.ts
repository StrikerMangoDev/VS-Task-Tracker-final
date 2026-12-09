import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      include: { role: true, department: true }
    });

    const roleName = (user?.role?.name || session.role || '').toUpperCase();
    const isGlobalViewer = ['ADMIN', 'CEO', 'DATA_ANALYST', 'SUPER_ADMIN', 'SUPERADMIN'].includes(roleName);

    const { searchParams } = new URL(request.url);
    const departmentId = searchParams.get('departmentId');
    const action = searchParams.get('action');
    const query = searchParams.get('query');
    const limit = parseInt(searchParams.get('limit') || '200', 10);

    const where: any = {};

    // 1. Role-based scoping:
    // ADMIN, CEO, DATA_ANALYST have global visibility over ALL departments and members
    if (isGlobalViewer) {
      if (departmentId && departmentId !== 'all') {
        where.departmentId = departmentId;
      }
    } else if (roleName === 'SUPER_MANAGER') {
      const scope = await resolveExpandedUserDepartmentIds(session.userId);
      const allowedDeptIds = scope.allDepartmentIds;
      if (departmentId && departmentId !== 'all' && allowedDeptIds.includes(departmentId)) {
        where.departmentId = departmentId;
      } else {
        where.departmentId = { in: allowedDeptIds };
      }
    } else {
      // Managers / TLs: Restricted to their department and sub-departments
      const allowedDeptIds = user?.departmentId ? [user.departmentId] : [];
      if (user?.departmentId) {
        const subDepts = await prisma.department.findMany({
          where: { parentId: user.departmentId },
          select: { id: true }
        });
        allowedDeptIds.push(...subDepts.map(s => s.id));
      }

      if (departmentId && departmentId !== 'all' && allowedDeptIds.includes(departmentId)) {
        where.departmentId = departmentId;
      } else {
        where.departmentId = { in: allowedDeptIds };
      }
    }

    // 2. Action filter
    if (action && action !== 'all') {
      where.action = action;
    }

    // 3. Search query filter (matches task title, details, user name, role, old or new values)
    if (query && query.trim()) {
      const q = query.trim();
      where.OR = [
        { taskTitle: { contains: q, mode: 'insensitive' } },
        { details: { contains: q, mode: 'insensitive' } },
        { userName: { contains: q, mode: 'insensitive' } },
        { userRole: { contains: q, mode: 'insensitive' } },
        { oldValue: { contains: q, mode: 'insensitive' } },
        { newValue: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [history, departments] = await Promise.all([
      prisma.taskHistory.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit
      }),
      prisma.department.findMany({
        select: { id: true, name: true }
      })
    ]);

    const deptMap = Object.fromEntries(departments.map(d => [d.id, d.name]));

    const enrichedHistory = history.map(item => ({
      ...item,
      departmentName: item.departmentId ? (deptMap[item.departmentId] || 'Department') : 'General'
    }));

    return NextResponse.json({ 
      history: enrichedHistory,
      isGlobalViewer,
      userRole: roleName
    });
  } catch (error) {
    console.error('Error fetching task history:', error);
    return NextResponse.json({ error: 'Failed to fetch task history' }, { status: 500 });
  }
}
