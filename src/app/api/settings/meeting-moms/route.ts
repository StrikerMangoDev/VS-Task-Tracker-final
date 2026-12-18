import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import { extractMeetingMomEntries } from '@/lib/meeting-moms';
import {
  getIstDateString,
  shiftIstDateString,
  isMeetingBreakType,
  sanitizeBreaksForDate,
} from '@/lib/date/ist';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const GLOBAL_ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST']);
const MANAGER_ROLES = new Set(['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'MANAGER', 'TL']);
const RETENTION_DAYS = 45;

async function resolveMeetingMomScope(session: { userId: string; role?: string }) {
  const currentUser = await withDbRetry(() =>
    prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        departmentId: true,
        role: { select: { name: true } },
        department: { select: { id: true, name: true, parentId: true } },
        managedDepartments: { select: { departmentId: true } },
      },
    })
  );

  if (!currentUser) return null;

  const roleName = (currentUser.role?.name || session.role || '').toUpperCase();
  const isGlobalAdmin = GLOBAL_ADMIN_ROLES.has(roleName);
  const isManager = !isGlobalAdmin && MANAGER_ROLES.has(roleName);

  let allowedDeptIds: string[] = [];
  if (!isGlobalAdmin && isManager) {
    const scope = await resolveExpandedUserDepartmentIds(currentUser.id);
    const deptSet = new Set<string>(scope.allDepartmentIds);
    for (const md of currentUser.managedDepartments || []) {
      if (md.departmentId) deptSet.add(md.departmentId);
    }
    if (currentUser.departmentId) deptSet.add(currentUser.departmentId);
    allowedDeptIds = Array.from(deptSet);
  }

  let baseUserWhere: Prisma.UserWhereInput;
  if (isGlobalAdmin) {
    baseUserWhere = {};
  } else if (isManager) {
    const orClauses: Prisma.UserWhereInput[] = [
      { id: currentUser.id },
      { managerId: currentUser.id },
    ];
    if (allowedDeptIds.length > 0) {
      orClauses.push(
        { departmentId: { in: allowedDeptIds } },
        { department: { parentId: { in: allowedDeptIds } } },
        { managedDepartments: { some: { departmentId: { in: allowedDeptIds } } } }
      );
    }
    baseUserWhere = { OR: orClauses };
  } else {
    baseUserWhere = {
      OR: [
        { id: currentUser.id },
        { managerId: currentUser.id },
      ],
    };
  }

  return { currentUser, isGlobalAdmin, isManager, allowedDeptIds, baseUserWhere };
}

/**
 * Strips stored MOM text from Attendance.breaks older than 45 days while preserving
 * attendance status, break durations, and working-hour calculations.
 */
async function purgeExpiredMeetingMoms(cutoffDateStr: string): Promise<number> {
  const expiredRows = await withDbRetry(() =>
    prisma.$queryRaw<Array<{ id: string; breaks: unknown }>>`
      SELECT "id", "breaks"
      FROM "Attendance"
      WHERE "date" < ${cutoffDateStr}
        AND "breaks" IS NOT NULL
        AND "breaks"::text LIKE '%"mom"%'
    `
  );

  let cleanedCount = 0;
  for (const row of expiredRows) {
    if (!Array.isArray(row.breaks)) continue;
    let changed = false;
    const nextBreaks = row.breaks.map((b: any) => {
      if (b && typeof b === 'object' && typeof b.mom === 'string' && b.mom.trim().length > 0) {
        changed = true;
        const copy = { ...b };
        delete copy.mom;
        return copy;
      }
      return b;
    });
    if (changed) {
      await withDbRetry(() =>
        prisma.attendance.update({
          where: { id: row.id },
          data: { breaks: nextBreaks as Prisma.InputJsonValue },
        })
      );
      cleanedCount += 1;
    }
  }
  return cleanedCount;
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const monthParam = (searchParams.get('month') || '').trim();
    const departmentIdParam = (searchParams.get('departmentId') || 'all').trim();
    const userIdParam = (searchParams.get('userId') || 'all').trim();
    const searchParam = (searchParams.get('search') || '').trim().toLowerCase();

    const scopeData = await resolveMeetingMomScope(session);
    if (!scopeData) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const { currentUser, isGlobalAdmin, isManager, allowedDeptIds, baseUserWhere } = scopeData;
    const todayIstStr = getIstDateString();
    const cutoffDateStr = shiftIstDateString(todayIstStr, -(RETENTION_DAYS - 1));

    // Automatically remove MOM notes older than 45 days on load
    await purgeExpiredMeetingMoms(cutoffDateStr).catch((err) =>
      console.warn('Auto-purge expired Meeting MOMs failed:', err)
    );

    // Fetch scoped departments and members for filter controls
    const [allActiveDepartments, scopedMembers] = await Promise.all([
      withDbRetry(() =>
        prisma.department.findMany({
          where: { isActive: true },
          select: { id: true, name: true, parentId: true },
          orderBy: { name: 'asc' },
        })
      ),
      withDbRetry(() =>
        prisma.user.findMany({
          where: {
            ...baseUserWhere,
            status: 'ACTIVE',
          },
          select: {
            id: true,
            name: true,
            email: true,
            departmentId: true,
            department: { select: { id: true, name: true, parentId: true } },
          },
          orderBy: { name: 'asc' },
        })
      ),
    ]);

    const visibleDepartments = isGlobalAdmin
      ? allActiveDepartments
      : isManager
        ? allActiveDepartments.filter(
            (d) =>
              allowedDeptIds.includes(d.id) ||
              (d.parentId ? allowedDeptIds.includes(d.parentId) : false)
          )
        : currentUser.department
          ? [{ id: currentUser.department.id, name: currentUser.department.name, parentId: currentUser.department.parentId }]
          : [];

    // Narrow query by optional department / member filters without exceeding role scope
    const filterClauses: Prisma.UserWhereInput[] = [baseUserWhere];

    if (departmentIdParam && departmentIdParam !== 'all') {
      const childIds = allActiveDepartments
        .filter((d) => d.id === departmentIdParam || d.parentId === departmentIdParam)
        .map((d) => d.id);
      const deptMatchIds = childIds.length > 0 ? childIds : [departmentIdParam];
      filterClauses.push({
        OR: [
          { departmentId: { in: deptMatchIds } },
          { managedDepartments: { some: { departmentId: { in: deptMatchIds } } } },
        ],
      });
    }

    if (userIdParam && userIdParam !== 'all') {
      filterClauses.push({ id: userIdParam });
    }

    const combinedUserWhere: Prisma.UserWhereInput =
      filterClauses.length === 1 ? filterClauses[0] : { AND: filterClauses };

    const attendanceWhere: Prisma.AttendanceWhereInput = {
      user: combinedUserWhere,
      date:
        monthParam && monthParam !== 'all' && /^\d{4}-\d{2}$/.test(monthParam)
          ? { startsWith: monthParam, gte: cutoffDateStr }
          : { gte: cutoffDateStr },
      breaks: { not: Prisma.AnyNull },
    };

    const attendanceRows = await withDbRetry(() =>
      prisma.attendance.findMany({
        where: attendanceWhere,
        select: {
          id: true,
          date: true,
          breaks: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarUrl: true,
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
              manager: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
            },
          },
        },
        orderBy: { date: 'desc' },
        take: 1500,
      })
    );

    let entries = extractMeetingMomEntries(attendanceRows, {
      isMeetingBreakType,
      sanitizeBreaksForDate,
    });

    if (searchParam) {
      entries = entries.filter((entry) =>
        entry.mom.toLowerCase().includes(searchParam) ||
        entry.userName.toLowerCase().includes(searchParam) ||
        entry.userEmail.toLowerCase().includes(searchParam) ||
        entry.departmentName.toLowerCase().includes(searchParam) ||
        entry.rootDepartmentName.toLowerCase().includes(searchParam) ||
        (entry.managerName || '').toLowerCase().includes(searchParam)
      );
    }

    return NextResponse.json(
      {
        entries,
        scope: isGlobalAdmin ? 'ADMIN' : isManager ? 'MANAGER' : 'SELF',
        departments: visibleDepartments,
        members: scopedMembers,
        currentIstMonth: todayIstStr.slice(0, 7),
        retentionDays: RETENTION_DAYS,
        cutoffDate: cutoffDateStr,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Error fetching Meeting MOMs:', error);
    return NextResponse.json({ error: 'Failed to load Meeting MOM records' }, { status: 500 });
  }
}
