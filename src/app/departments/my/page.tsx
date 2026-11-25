import { cookies } from 'next/headers';
import { verifyToken, getCachedUser } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';
import TeamReportDashboard from './TeamReportDashboard';
import { syncDailyTasksForToday } from '@/lib/daily-tasks';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function TeamReportsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  const payload = token ? verifyToken(token) : null;
  
  const user = payload ? await getCachedUser(payload.userId) : null;
  if (!user) return null;

  // Auto-sync daily tasks so they are fresh & assigned for today
  await syncDailyTasksForToday();

  const departmentId = user.departmentId;
  const isTeamMember = user.role?.name === 'TEAM_MEMBER';

  // Identify root department (e.g. Social Media for Editing / Graphics)
  const rootDeptId = user.department?.parentId || user.departmentId;

  // Find all department IDs in the family (the parent and all its subdepartments)
  const deptFamily = rootDeptId ? await prisma.department.findMany({
    where: {
      OR: [
        { id: rootDeptId },
        { parentId: rootDeptId }
      ],
      isActive: true
    },
    select: { id: true, name: true, parentId: true }
  }) : [];

  const allDeptIds = deptFamily.length > 0 
    ? deptFamily.map(d => d.id) 
    : (departmentId ? [departmentId] : []);

  const rootDept = deptFamily.find(d => !d.parentId) || user.department;
  const departmentName = rootDept?.name || user.department?.name || 'Department';

  // Parallelize all queries for this department family
  const [teamMembers, rawModules, teamReports, tasks] = await Promise.all([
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
      take: isTeamMember ? 50 : 150
    }),
    prisma.task.findMany({
      where: isTeamMember
        ? { assignedToId: user.id }
        : { 
            OR: [
              ...(allDeptIds.length > 0 ? [{ departmentId: { in: allDeptIds } }] : []),
              { assignedToId: user.id }
            ]
          },
      include: { 
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
            departmentId: true,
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
      take: 250
    })
  ]);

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

  return (
    <TeamReportDashboard 
      teamReports={teamReports} 
      tasks={tasks}
      modules={modules} 
      teamMembers={allTeamMembers}
      departmentName={departmentName} 
      currentUserRole={user.role?.name || ''}
      currentUserId={user.id}
    />
  );
}
