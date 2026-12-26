import { cookies } from 'next/headers';
import { verifyToken, getCachedUser } from '@/lib/auth/jwt';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import TeamReportDashboard from './TeamReportDashboard';
import { syncDailyTasksForToday } from '@/lib/daily-tasks';
import { ensureSalesTodayReportTasksForToday } from '@/lib/sales-today-report';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import { ensureSocialMediaSubDepartments, sortSocialSubDepartments } from '@/lib/departments/social-media';
import { resolveDepartmentTaskTypeMap } from '@/lib/task-types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function TeamReportsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  const payload = token ? verifyToken(token) : null;
  
  const user = payload ? await getCachedUser(payload.userId) : null;
  if (!user) return null;

  await ensureSocialMediaSubDepartments();
  // Auto-sync daily tasks so they are fresh & assigned for today
  await syncDailyTasksForToday();
  await ensureSalesTodayReportTasksForToday().catch((err) =>
    console.error('Failed to ensure Sales Today Report tasks:', err)
  );

  const departmentId = user.departmentId;
  const userRoleName = (user.role?.name || '').toUpperCase();
  const isTeamMember = userRoleName === 'TEAM_MEMBER';
  const isAllSubDeptRole = [
    'ADMIN',
    'SUPER_ADMIN',
    'SUPERADMIN',
    'CEO',
    'DATA_ANALYST',
    'SUPER_MANAGER',
    'DEPARTMENT_MANAGER',
    'MANAGER',
  ].includes(userRoleName);

  // Identify root department (e.g. Social Media for Editing / Graphics)
  const rootDeptId = user.department?.parentId || user.departmentId;
  const lockedSubDept =
    !isAllSubDeptRole && user.department?.parentId && user.department
      ? { id: user.department.id, name: user.department.name }
      : null;

  // Find all department IDs in the family (the parent and all its subdepartments)
  const deptFamily = rootDeptId
    ? await withDbRetry(() =>
        prisma.department.findMany({
          where: {
            OR: [
              { id: rootDeptId },
              { parentId: rootDeptId }
            ],
            isActive: true
          },
          select: { id: true, name: true, parentId: true }
        })
      )
    : [];

  const isSuperManager = userRoleName === 'SUPER_MANAGER';
  const expandedScope = isSuperManager ? await resolveExpandedUserDepartmentIds(user.id) : null;

  const allDeptIds = lockedSubDept
    ? [lockedSubDept.id]
    : (isSuperManager && expandedScope && expandedScope.allDepartmentIds.length > 0)
      ? expandedScope.allDepartmentIds
      : (deptFamily.length > 0 
          ? deptFamily.map(d => d.id) 
          : (departmentId ? [departmentId] : []));

  const rootDept = deptFamily.find(d => !d.parentId) || user.department;
  const departmentName = rootDept?.name || user.department?.name || 'Department';
  const visibleSubDepartments = lockedSubDept
    ? []
    : sortSocialSubDepartments(deptFamily.filter((d) => Boolean(d.parentId))).map((d) => ({
        id: d.id,
        name: d.name,
      }));

  // Parallelize all queries for this department family
  const [teamMembers, deptAssignableMembers, rawModules, teamReports, tasks] = await withDbRetry(() =>
    Promise.all([
      prisma.user.findMany({
        where: isTeamMember
          ? { id: user.id, status: 'ACTIVE' }
          : { 
              ...(allDeptIds.length > 0 ? { departmentId: { in: allDeptIds } } : {}),
              status: 'ACTIVE'
            },
        include: { role: true, department: true },
        orderBy: { name: 'asc' }
      }),
      !isTeamMember
        ? prisma.user.findMany({
            where: {
              status: 'ACTIVE'
            },
            select: {
              id: true,
              name: true,
              email: true,
              departmentId: true,
              role: { select: { name: true } },
              department: { select: { id: true, name: true, parentId: true } }
            },
            orderBy: { name: 'asc' }
          })
        : prisma.user.findMany({
            where: {
              ...(allDeptIds.length > 0 ? { departmentId: { in: allDeptIds } } : {}),
              status: 'ACTIVE'
            },
            select: {
              id: true,
              name: true,
              email: true,
              departmentId: true,
              role: { select: { name: true } },
              department: { select: { id: true, name: true, parentId: true } }
            },
            orderBy: { name: 'asc' }
          }),
      prisma.module.findMany({
        where: { 
          ...(allDeptIds.length > 0 ? { departmentId: { in: allDeptIds } } : {}),
          isActive: true 
        },
        select: { id: true, name: true, channels: true, departmentId: true }
      }),
      prisma.dailyReport.findMany({
        where: isTeamMember
          ? { userId: user.id }
          : { 
              ...(allDeptIds.length > 0 ? { departmentId: { in: allDeptIds } } : {})
            },
        orderBy: { createdAt: 'desc' },
        include: { 
          entries: { include: { module: true } },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              departmentId: true,
              role: { select: { name: true } }
            }
          } 
        },
        take: isTeamMember ? 50 : 250
      }),
      prisma.task.findMany({
        where: isTeamMember
          ? { assignedToId: user.id }
          : { 
              OR: [
                ...(allDeptIds.length > 0 ? [{ departmentId: { in: allDeptIds } }] : []),
                { assignedToId: user.id },
                { createdById: user.id }
              ]
            },
        include: { 
          assignedTo: {
            select: {
              id: true,
              name: true,
              email: true,
              departmentId: true,
              department: { select: { id: true, name: true } },
              role: { select: { name: true } }
            }
          }, 
          createdBy: {
            select: {
              id: true,
              name: true
            }
          } 
        },
        orderBy: { createdAt: 'desc' },
        take: 1000
      })
    ])
  );

  let modules = rawModules;
  if (modules.length === 0 && user?.department?.parentId) {
    modules = await prisma.module.findMany({
      where: { departmentId: user.department.parentId, isActive: true },
      select: { id: true, name: true, channels: true, departmentId: true }
    });
  }
  if (modules.length === 0 && user?.department && departmentId) {
    const newMod = await prisma.module.create({
      data: {
        name: user.department.name,
        departmentId,
        isActive: true
      },
      select: { id: true, name: true, channels: true, departmentId: true }
    });
    modules = [newMod];
  }

  // Ensure current user is present in teamMembers list
  const allTeamMembers = teamMembers.some(m => m.id === user.id) 
    ? teamMembers 
    : [user, ...teamMembers];

  const assignableMembers = deptAssignableMembers
    ? (deptAssignableMembers.some(m => m.id === user.id) ? deptAssignableMembers : [user, ...deptAssignableMembers])
    : allTeamMembers;

  const taskTypeMap = rootDept?.id
    ? await resolveDepartmentTaskTypeMap([{ id: rootDept.id, name: departmentName }])
    : {};
  const deptTaskTypeConfig = rootDept?.id ? taskTypeMap[rootDept.id] : undefined;

  return (
    <TeamReportDashboard 
      teamReports={teamReports} 
      tasks={tasks}
      modules={modules} 
      teamMembers={allTeamMembers}
      assignableMembers={assignableMembers}
      departmentName={departmentName} 
      subDepartments={visibleSubDepartments}
      lockedSubDepartment={lockedSubDept}
      departmentTaskTypes={deptTaskTypeConfig?.taskTypes}
      isDepartmentTaskTypesCustomized={deptTaskTypeConfig?.isCustomized}
      currentUserRole={user.role?.name || ''}
      currentUserDepartmentName={user.department?.name || ''}
      currentUserId={user.id}
    />
  );
}
