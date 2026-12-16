import { cookies } from 'next/headers';
import { verifyToken, getCachedUser } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';
import { getActiveUsers, invalidateUsersCache } from '@/lib/db/cache';
import AttendanceClient, { TeamMember, AttendanceRecord } from './AttendanceClient';
import { getIstDateString, sanitizeBreaksForDate } from '@/lib/date/ist';
import { syncPendingCheckInMailForToday } from '@/lib/attendance-alerts';
import { syncAutoCheckouts } from '@/lib/attendance-auto-checkout';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import { ensureHrDepartment } from '@/lib/departments/hr';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AttendancePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  const payload = token ? verifyToken(token) : null;

  if (!payload) {
    return (
      <div className="p-8 text-center text-red-600 font-semibold">
        Please log in to view attendance.
      </div>
    );
  }

  const currentUser = await getCachedUser(payload.userId);

  if (!currentUser) {
    return (
      <div className="p-8 text-center text-red-600 font-semibold">
        User account not found.
      </div>
    );
  }

  const roleName = currentUser.role?.name || '';
  const isManagerOrAdmin = ['ADMIN', 'CEO', 'DATA_ANALYST', 'SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'TL'].includes(roleName);
  const hasGlobalAccess = ['ADMIN', 'CEO', 'DATA_ANALYST'].includes(roleName);
  const currentMonthStr = getIstDateString().slice(0, 7);

  let accessibleUsers: TeamMember[] = [];
  let initialAttendances: AttendanceRecord[] = [];
  let activeDepartments: { id: string; name: string; parentId?: string | null }[] = [];
  let initialHolidays: { id: string; date: string; name: string; type: string; description: string | null }[] = [];
  let initialLeaveRequests: {
    id: string;
    userId: string;
    approverId?: string | null;
    approverEmail?: string | null;
    date: string;
    leaveType: string;
    reason?: string | null;
    status: string;
    decisionNote?: string | null;
    decidedAt?: string | null;
    emailSent?: boolean;
    emailError?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
    user?: {
      id: string;
      name: string;
      email?: string | null;
      department?: { name: string } | null;
    } | null;
    approver?: {
      id: string;
      name: string;
      email?: string | null;
    } | null;
  }[] = [];

  try {
    await ensureHrDepartment();
    await syncPendingCheckInMailForToday().catch(() => {});
    await syncAutoCheckouts({ monthPrefix: currentMonthStr }).catch((err) =>
      console.error('Auto-checkout sync failed:', err)
    );

    const [allActiveUsers, attendances, depts, holidays, rawLeaveRequests] = await Promise.all([
      getActiveUsers(),
      prisma.attendance.findMany({
        where: {
          date: { startsWith: currentMonthStr }
        },
        include: {
          user: { select: { id: true, name: true } }
        }
      }),
      prisma.department.findMany({
        where: { isActive: true },
        select: { id: true, name: true, parentId: true },
        orderBy: { name: 'asc' }
      }),
      (prisma as any).holiday?.findMany
        ? prisma.holiday.findMany({
            select: { id: true, date: true, name: true, type: true, description: true },
            orderBy: { date: 'asc' }
          })
        : Promise.resolve([]),
      prisma.leaveRequest.findMany({
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              department: { select: { name: true } }
            }
          },
          approver: {
            select: { id: true, name: true, email: true }
          }
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 200
      })
    ]);

    initialHolidays = holidays;

    if (hasGlobalAccess) {
      accessibleUsers = allActiveUsers;
      activeDepartments = depts.filter(d => !d.parentId);
    } else if (roleName === 'SUPER_MANAGER') {
      const expandedScope = await resolveExpandedUserDepartmentIds(currentUser.id);
      const familyDeptIds = new Set<string>(expandedScope.allDepartmentIds);
      accessibleUsers = allActiveUsers.filter(
        (u: any) =>
          (u.departmentId && familyDeptIds.has(u.departmentId)) ||
          (u.department?.parentId && familyDeptIds.has(u.department.parentId)) ||
          (Array.isArray(u.managedDepartments) &&
            u.managedDepartments.some((md: any) => familyDeptIds.has(md.departmentId))) ||
          u.id === currentUser.id
      );
      activeDepartments = depts.filter(
        (d) => !d.parentId && (familyDeptIds.has(d.id) || expandedScope.rootDepartmentIds.includes(d.id))
      );
    } else if (isManagerOrAdmin && currentUser.departmentId) {
      // Resolve the department family:
      // If current department has a parent, the parent is the root (e.g. Social Media for Posting/Editing/Graphics)
      const rootDeptId = currentUser.department?.parentId || currentUser.departmentId;

      const familyDeptIds = new Set<string>();
      if (rootDeptId) familyDeptIds.add(rootDeptId);
      if (currentUser.departmentId) familyDeptIds.add(currentUser.departmentId);

      for (const d of depts) {
        if (d.id === rootDeptId || d.parentId === rootDeptId) {
          familyDeptIds.add(d.id);
        }
      }

      accessibleUsers = allActiveUsers.filter(u => 
        (u.departmentId && familyDeptIds.has(u.departmentId)) ||
        (u.department?.parentId && familyDeptIds.has(u.department.parentId)) ||
        u.id === currentUser.id
      );

      // Provide the family sub-departments for filtering
      activeDepartments = depts.filter(d => familyDeptIds.has(d.id));
    } else {
      accessibleUsers = [
        {
          id: currentUser.id,
          name: currentUser.name,
          email: currentUser.email,
          avatarUrl: currentUser.avatarUrl,
          role: { name: currentUser.role?.name || '' },
          department: currentUser.department ? { id: currentUser.department.id, name: currentUser.department.name } : null
        }
      ];
    }

    const accessibleUserIds = new Set(accessibleUsers.map(u => u.id));
    const filteredRaw = !hasGlobalAccess
      ? attendances.filter(a => accessibleUserIds.has(a.userId))
      : attendances;

    initialAttendances = filteredRaw.map(a => ({
      ...a,
      breaks: sanitizeBreaksForDate(
        Array.isArray(a.breaks) ? (a.breaks as Array<{ type?: string; startTime?: number | string | Date; endTime?: number | string | Date; durationSeconds?: number }>) : [],
        a.date
      ),
      status: (['PRESENT', 'HALF_DAY', 'ABSENT'].includes(a.status) ? a.status : 'PRESENT') as 'PRESENT' | 'HALF_DAY' | 'ABSENT'
    }));

    const scopedLeaveRequests = !hasGlobalAccess
      ? rawLeaveRequests.filter((lr) => accessibleUserIds.has(lr.userId) || lr.approverId === currentUser.id)
      : rawLeaveRequests;

    initialLeaveRequests = scopedLeaveRequests.map((lr) => ({
      ...lr,
      decidedAt: lr.decidedAt ? lr.decidedAt.toISOString() : null,
      createdAt: lr.createdAt.toISOString(),
      updatedAt: lr.updatedAt.toISOString()
    }));
  } catch (e) {
    console.error('Error querying attendances:', e);
  }

  return (
    <AttendanceClient 
      currentUser={{
        id: currentUser.id,
        name: currentUser.name,
        email: currentUser.email,
        role: roleName,
        department: (currentUser.department as any)?.parent?.name || currentUser.department?.name || 'General',
        avatarUrl: currentUser.avatarUrl
      }}
      isManagerOrAdmin={isManagerOrAdmin}
      hasGlobalAccess={hasGlobalAccess}
      departments={activeDepartments}
      teamMembers={accessibleUsers}
      initialAttendances={initialAttendances}
      initialHolidays={initialHolidays}
      initialLeaveRequests={initialLeaveRequests}
      initialMonth={currentMonthStr}
    />
  );
}
