import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { verifyToken, getCachedUser } from '@/lib/auth/jwt';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { syncDailyTasksForToday } from '@/lib/daily-tasks';
import { ensureSalesTodayReportTasksForToday } from '@/lib/sales-today-report';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import { ensureHrDepartment } from '@/lib/departments/hr';
import { ensureSocialMediaSubDepartments, sortSocialSubDepartments } from '@/lib/departments/social-media';
import { resolveDepartmentTaskTypeMap } from '@/lib/task-types';
import DepartmentTasksClient from './DepartmentTasksClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface PageProps {
  searchParams?: Promise<{ dept?: string }>;
}

export default async function AdminDepartmentsTasksPage(props: PageProps) {
  const [cookieStore, resolvedParams] = await Promise.all([
    cookies(),
    props.searchParams ? props.searchParams : Promise.resolve(undefined)
  ]);

  const token = cookieStore.get('auth_token')?.value;
  const payload = token ? verifyToken(token) : null;

  await ensureHrDepartment();
  await ensureSocialMediaSubDepartments();
  await syncDailyTasksForToday();
  await ensureSalesTodayReportTasksForToday().catch((err) =>
    console.error('Failed to ensure Sales Today Report tasks:', err)
  );

  // Parallelize all main queries including user and department data
  const [currentUser, parentDepartments, allModules, allUsers, allReports, allTasks] = await withDbRetry(() =>
    Promise.all([
      payload ? getCachedUser(payload.userId) : Promise.resolve(null),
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
      prisma.module.findMany({
        where: { isActive: true },
        select: { id: true, name: true, channels: true, departmentId: true }
      }),
      prisma.user.findMany({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          departmentId: true,
          role: { select: { id: true, name: true } },
          department: { select: { id: true, name: true, parentId: true } },
          managedDepartments: { select: { departmentId: true } }
        }
      }),
      prisma.dailyReport.findMany({
        orderBy: { createdAt: 'desc' },
        include: { 
          entries: { include: { module: true } },
          user: true 
        },
        take: 250
      }),
      prisma.task.findMany({
        include: { 
          assignedTo: {
            select: {
              id: true,
              name: true,
              avatarUrl: true,
              email: true,
              departmentId: true,
              department: { select: { id: true, name: true, parentId: true } },
            },
          },
          createdBy: { select: { id: true, name: true } }
        },
        orderBy: { createdAt: 'desc' },
        take: 1000
      })
    ])
  );

  // Scope departments for SUPER_MANAGER to only their assigned departments
  const isSuperManager = currentUser?.role?.name === 'SUPER_MANAGER';
  const visibleParentDepartments = await (async () => {
    if (!isSuperManager || !currentUser?.id) return parentDepartments;
    const scope = await resolveExpandedUserDepartmentIds(currentUser.id);
    const allowedIds = new Set([...scope.rootDepartmentIds, ...scope.allDepartmentIds]);
    return parentDepartments.filter(
      (dept) => allowedIds.has(dept.id) || (dept.subDepartments || []).some((sub) => allowedIds.has(sub.id))
    );
  })();

  // Prepare each department's full dataset
  const taskTypeMap = await resolveDepartmentTaskTypeMap(
    visibleParentDepartments.map((d) => ({ id: d.id, name: d.name }))
  );
  const departmentsData: any[] = [];

  for (const dept of visibleParentDepartments) {
    const subDeptIds = (dept.subDepartments || []).map(s => s.id);
    const deptIds = [dept.id, ...subDeptIds];

    // Modules for this dept - prefer direct parent department modules
    let deptModules = allModules.filter(m => m.departmentId === dept.id);
    if (deptModules.length === 0) {
      deptModules = allModules.filter(m => deptIds.includes(m.departmentId));
    }
    if (deptModules.length === 0) {
      deptModules = [{
        id: `auto-${dept.id}`,
        name: dept.name,
        channels: [],
        departmentId: dept.id
      }] as any;
    }

    // Members for this dept (including Super Managers assigned to this dept)
    const deptMembers = allUsers.filter(
      (u) =>
        (u.departmentId && deptIds.includes(u.departmentId)) ||
        (Array.isArray(u.managedDepartments) && u.managedDepartments.some((md) => deptIds.includes(md.departmentId)))
    );

    // Reports for this dept
    const deptReports = allReports.filter(r => deptIds.includes(r.departmentId));

    // Tasks for this dept
    const deptTasks = allTasks.filter(t => t.departmentId && deptIds.includes(t.departmentId));

    departmentsData.push({
      id: dept.id,
      name: dept.name,
      subDepartments: sortSocialSubDepartments(dept.subDepartments || []),
      tasks: deptTasks,
      modules: deptModules,
      teamMembers: deptMembers,
      teamReports: deptReports,
      taskTypes: taskTypeMap[dept.id]?.taskTypes || [],
      isTaskTypesCustomized: Boolean(taskTypeMap[dept.id]?.isCustomized),
    });
  }

  const currentUserSubDept = currentUser?.department?.parentId && currentUser.department
    ? { id: currentUser.department.id, name: currentUser.department.name }
    : null;

  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-500">Loading department tasks...</div>}>
      <DepartmentTasksClient 
        departments={departmentsData} 
        allAssignableMembers={allUsers}
        currentUser={{
          id: currentUser?.id || '',
          name: currentUser?.name || 'System Admin',
          role: currentUser?.role?.name || 'ADMIN',
          departmentId: currentUser?.departmentId || '',
          departmentName: currentUser?.department?.name || '',
          subDepartmentId: currentUserSubDept?.id || null,
          subDepartmentName: currentUserSubDept?.name || null,
        }} 
      />
    </Suspense>
  );
}
