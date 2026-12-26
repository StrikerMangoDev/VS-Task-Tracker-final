import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import { ensureHrDepartment } from '@/lib/departments/hr';
import { ensureSocialMediaSubDepartments } from '@/lib/departments/social-media';
import { listDepartmentTaskTypeConfigs } from '@/lib/task-types';
import { ensureSalesTodayReportTasksForToday } from '@/lib/sales-today-report';
import { listUserAttendanceSettingsMap } from '@/lib/user-attendance-settings';
import SettingsPageClient from './SettingsPageClient';

export default async function SettingsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  const payload = verifyToken(token!);
  
  const user = await prisma.user.findUnique({
    where: { id: payload!.userId },
    include: {
      department: true,
      role: true,
      managedDepartments: {
        include: { department: { select: { id: true, name: true, parentId: true } } }
      }
    }
  });

  let modules: any[] = [];
  if (user?.departmentId) {
    modules = await prisma.module.findMany({
      where: { departmentId: user.departmentId, isActive: true },
      select: { id: true, name: true, channels: true }
    });
  }

  await ensureHrDepartment();
  await ensureSocialMediaSubDepartments();
  await ensureSalesTodayReportTasksForToday().catch(() => {});

  let departments = await prisma.department.findMany({
    where: { parentId: null },
    include: {
      subDepartments: true,
      users: {
        include: { role: true }
      }
    },
    orderBy: { name: 'asc' }
  });

  const hasGlobalAccess = ['ADMIN', 'CEO', 'DATA_ANALYST'].includes(user?.role?.name || '');
  const isSuperManager = user?.role?.name === 'SUPER_MANAGER';
  const expandedScope = user?.id ? await resolveExpandedUserDepartmentIds(user.id) : null;

  if (!hasGlobalAccess) {
    if (isSuperManager && expandedScope && expandedScope.rootDepartmentIds.length > 0) {
      const rootSet = new Set(expandedScope.rootDepartmentIds);
      departments = departments.filter(d => rootSet.has(d.id) || d.subDepartments.some(sub => rootSet.has(sub.id)));
    } else {
      departments = departments.filter(d => d.id === user?.departmentId || d.subDepartments.some(sub => sub.id === user?.departmentId));
    }
  }

  const managerWhereClause: any = {
    role: { name: { in: ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'TL', 'ADMIN', 'CEO', 'SUPER_ADMIN'] } },
    status: 'ACTIVE'
  };

  const managers = await prisma.user.findMany({
    where: managerWhereClause,
    select: {
      id: true,
      name: true,
      departmentId: true,
      department: { select: { id: true, name: true } },
      managedDepartments: {
        select: {
          departmentId: true,
          department: { select: { id: true, name: true } }
        }
      },
      role: { select: { id: true, name: true } }
    },
    orderBy: { name: 'asc' }
  });

  const allUsersWhereClause: any = {};
  if (!hasGlobalAccess) {
    if (isSuperManager && expandedScope && expandedScope.allDepartmentIds.length > 0) {
      allUsersWhereClause.OR = [
        { departmentId: { in: expandedScope.allDepartmentIds } },
        { managedDepartments: { some: { departmentId: { in: expandedScope.allDepartmentIds } } } },
        { id: user!.id }
      ];
    } else if (user?.departmentId) {
      allUsersWhereClause.OR = [
        { departmentId: user.departmentId },
        { department: { parentId: user.departmentId } }
      ];
    }
  }

  const allUsers = await prisma.user.findMany({
    where: allUsersWhereClause,
    include: { 
      role: true, 
      department: { include: { parent: true } },
      managedDepartments: {
        include: { department: { select: { id: true, name: true, parentId: true } } }
      },
      manager: { select: { id: true, name: true, role: { select: { name: true } } } }
    },
    orderBy: { name: 'asc' }
  });

  await prisma.role.upsert({
    where: { name: 'SUPER_MANAGER' },
    update: {},
    create: { name: 'SUPER_MANAGER' }
  });

  await prisma.role.upsert({
    where: { name: 'DATA_ANALYST' },
    update: {},
    create: { name: 'DATA_ANALYST' }
  });

  const roles = await prisma.role.findMany({
    orderBy: { name: 'asc' }
  });

  const activeScopedDepts = departments
    .filter((d) => d.isActive)
    .map((d) => ({ id: d.id, name: d.name }));
  const [initialTaskTypeConfigs, attendanceSettingsMap] = await Promise.all([
    listDepartmentTaskTypeConfigs(activeScopedDepts),
    listUserAttendanceSettingsMap(allUsers.map((u) => u.id)).catch(() => new Map()),
  ]);

  const usersWithAttendanceSettings = allUsers.map((u) => {
    const s = attendanceSettingsMap.get(u.id);
    return {
      ...u,
      autoBreakEnabled: s ? s.autoBreakEnabled : true,
      checkInRequired: s ? s.checkInRequired : true,
    };
  });

  return <SettingsPageClient 
    user={user} 
    modules={modules} 
    initialDepartments={departments} 
    availableManagers={managers}
    initialUsers={usersWithAttendanceSettings}
    roles={roles}
    hasGlobalAccess={hasGlobalAccess}
    initialTaskTypeConfigs={initialTaskTypeConfigs}
  />;
}
