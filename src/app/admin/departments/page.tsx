import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { verifyToken, getCachedUser } from '@/lib/auth/jwt';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { syncDailyTasksForToday } from '@/lib/daily-tasks';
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

  // Parallelize all main queries including user and sync
  const [currentUser, , parentDepartments, allModules, allUsers, allReports, allTasks] = await withDbRetry(() =>
    Promise.all([
      payload ? getCachedUser(payload.userId) : Promise.resolve(null),
      syncDailyTasksForToday(),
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
          department: { select: { id: true, name: true } }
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
          assignedTo: { select: { id: true, name: true, avatarUrl: true, email: true } },
          createdBy: { select: { id: true, name: true } }
        },
        orderBy: { createdAt: 'desc' },
        take: 1000
      })
    ])
  );

  // Prepare each department's full dataset
  const departmentsData: any[] = [];

  for (const dept of parentDepartments) {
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

    // Members for this dept
    const deptMembers = allUsers.filter(u => u.departmentId && deptIds.includes(u.departmentId));

    // Reports for this dept
    const deptReports = allReports.filter(r => deptIds.includes(r.departmentId));

    // Tasks for this dept
    const deptTasks = allTasks.filter(t => t.departmentId && deptIds.includes(t.departmentId));

    departmentsData.push({
      id: dept.id,
      name: dept.name,
      tasks: deptTasks,
      modules: deptModules,
      teamMembers: deptMembers,
      teamReports: deptReports
    });
  }

  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-500">Loading department tasks...</div>}>
      <DepartmentTasksClient 
        departments={departmentsData} 
        currentUser={{
          id: currentUser?.id || '',
          name: currentUser?.name || 'System Admin',
          role: currentUser?.role?.name || 'ADMIN',
          departmentId: currentUser?.departmentId || ''
        }} 
      />
    </Suspense>
  );
}
