import { NextResponse } from 'next/server';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import {
  SALES_TODAY_REPORT_TAG,
  parseSalesTodayReportMetrics,
  ensureSalesTodayReportTasksForToday,
} from '@/lib/sales-today-report';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const GLOBAL_VIEW_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST']);
const MANAGER_ROLES = new Set(['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'MANAGER', 'TL']);

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureSalesTodayReportTasksForToday().catch(() => {});

    const currentUser = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          status: true,
          departmentId: true,
          role: { select: { name: true } },
          department: {
            select: {
              id: true,
              name: true,
              parentId: true,
              parent: { select: { id: true, name: true } },
            },
          },
          managedDepartments: {
            select: {
              departmentId: true,
              department: { select: { id: true, name: true } },
            },
          },
        },
      })
    );

    if (!currentUser || currentUser.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const roleUpper = (currentUser.role?.name || session.role || '').toUpperCase();
    const isGlobal = GLOBAL_VIEW_ROLES.has(roleUpper);
    const isManager = MANAGER_ROLES.has(roleUpper);

    const deptNamesLower = [
      currentUser.department?.name || '',
      currentUser.department?.parent?.name || '',
      ...(currentUser.managedDepartments || []).map((md) => md.department?.name || ''),
    ]
      .map((s) => s.toLowerCase())
      .filter(Boolean);

    const belongsToSales = deptNamesLower.some(
      (n) => n.includes('sales') || n.includes('recovery')
    );

    if (!isGlobal && !belongsToSales) {
      return NextResponse.json(
        { error: 'Forbidden: Sales Today Report is only available to Admin and Sales members' },
        { status: 403 }
      );
    }

    const scope: 'ADMIN' | 'MANAGER' | 'SELF' = isGlobal
      ? 'ADMIN'
      : isManager
        ? 'MANAGER'
        : 'SELF';

    // Find all Sales department IDs
    const allActiveDepts = await withDbRetry(() =>
      prisma.department.findMany({
        where: { isActive: true },
        select: { id: true, name: true, parentId: true },
      })
    );
    const salesDeptIds = new Set(
      allActiveDepts
        .filter((d) => {
          const lower = d.name.toLowerCase();
          return lower.includes('sales') || lower.includes('recovery');
        })
        .map((d) => d.id)
    );
    for (const d of allActiveDepts) {
      if (d.parentId && salesDeptIds.has(d.parentId)) {
        salesDeptIds.add(d.id);
      }
    }

    let allowedUserIds: string[] | null = null;
    if (scope === 'SELF') {
      allowedUserIds = [currentUser.id];
    } else if (scope === 'MANAGER') {
      const expanded = await resolveExpandedUserDepartmentIds(currentUser.id);
      const mgrSalesDeptIds = expanded.allDepartmentIds.filter((id) => salesDeptIds.has(id));
      const deptScopeIds = mgrSalesDeptIds.length > 0 ? mgrSalesDeptIds : Array.from(salesDeptIds);
      const deptUsers = await withDbRetry(() =>
        prisma.user.findMany({
          where: {
            status: 'ACTIVE',
            departmentId: { in: deptScopeIds },
          },
          select: { id: true },
        })
      );
      allowedUserIds = Array.from(new Set([currentUser.id, ...deptUsers.map((u) => u.id)]));
    }

    const { searchParams } = new URL(request.url);
    const fromParam = (searchParams.get('from') || '').trim();
    const toParam = (searchParams.get('to') || '').trim();
    const userIdParam = (searchParams.get('userId') || 'all').trim();
    const searchParam = (searchParams.get('q') || '').trim().toLowerCase();

    const tasks = await withDbRetry(() =>
      prisma.task.findMany({
        where: {
          description: { contains: SALES_TODAY_REPORT_TAG },
          ...(allowedUserIds ? { assignedToId: { in: allowedUserIds } } : {}),
        },
        include: {
          assignedTo: {
            select: {
              id: true,
              name: true,
              email: true,
              department: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 1000,
      })
    );

    const salesMembers = await withDbRetry(() =>
      prisma.user.findMany({
        where: {
          status: 'ACTIVE',
          ...(allowedUserIds
            ? { id: { in: allowedUserIds } }
            : { departmentId: { in: Array.from(salesDeptIds) } }),
        },
        select: {
          id: true,
          name: true,
          email: true,
        },
        orderBy: { name: 'asc' },
      })
    );

    const allSavedEntries = tasks
      .map((t) => {
        const metrics = parseSalesTodayReportMetrics(t);
        if (!metrics.isSaved) return null;
        return {
          id: t.id,
          date: metrics.occurrenceDate,
          userId: t.assignedTo?.id || t.assignedToId || '',
          userName: t.assignedTo?.name || 'Sales Member',
          userEmail: t.assignedTo?.email || '',
          departmentName: t.assignedTo?.department?.name || 'Sales',
          callReached: metrics.callReached,
          amountReached: metrics.amountReached,
          remark: metrics.remark,
          savedAt: (t.completedAt || t.updatedAt).toISOString(),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .filter((item) => {
        if (fromParam && item.date < fromParam) return false;
        if (toParam && item.date > toParam) return false;
        if (userIdParam && userIdParam !== 'all' && item.userId !== userIdParam) return false;
        if (searchParam) {
          const hay = `${item.userName} ${item.userEmail} ${item.departmentName} ${item.remark}`.toLowerCase();
          if (!hay.includes(searchParam)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.savedAt.localeCompare(a.savedAt);
      });

    return NextResponse.json(
      {
        entries: allSavedEntries,
        members: salesMembers,
        scope,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Error fetching Sales Today Reports:', error);
    return NextResponse.json(
      { error: 'Failed to load Sales Today Report records' },
      { status: 500 }
    );
  }
}
