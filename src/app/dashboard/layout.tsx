import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { verifyToken, getCachedUser } from '@/lib/auth/jwt';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db/prisma';
import Sidebar from '@/components/dashboard/Sidebar';
import DashboardHeader from '@/components/dashboard/Header';
import DashboardLayoutClient from '@/components/dashboard/DashboardLayoutClient';
import PendingApprovalsFloatingWidget from '@/components/dashboard/PendingApprovalsFloatingWidget';
import BirthdayRobotWidget from '@/components/dashboard/BirthdayRobotWidget';
import TaskAssignmentNotifier from '@/components/dashboard/TaskAssignmentNotifier';
import SalesTodayReportPrompt from '@/components/dashboard/SalesTodayReportPrompt';
import { listUserUnseenWebinarIds, resolveUserWebinarAccess } from '@/lib/webinar-calendar';
import { getUserAttendanceSettings } from '@/lib/user-attendance-settings';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;

  if (!token) {
    redirect('/login');
  }

  const payload = verifyToken(token);
  if (!payload) {
    redirect('/login');
  }

  const user = await getCachedUser(payload.userId);

  if (!user) {
    cookieStore.delete('auth_token');
    redirect('/login');
  }

  let departments: any[] = [];
  if (['ADMIN', 'CEO', 'SUPER_ADMIN'].includes(user.role.name)) {
    try {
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

      departments = parentDepts.map(d => {
        const subDeptIds = (d.subDepartments || []).map(s => s.id);
        const allIds = [d.id, ...subDeptIds];
        const count = allIds.reduce((sum, id) => sum + (taskCountMap.get(id) || 0), 0);
        return {
          id: d.id,
          name: d.name,
          taskCount: count
        };
      });
    } catch (e) {
      console.error('Error fetching departments for sidebar:', e);
    }
  }

  const isSuperAdminUser = ['ADMIN', 'CEO', 'SUPER_ADMIN'].includes(user.role.name) || user.name.toLowerCase().includes('admin');
  const isGlobalWebinarAdmin = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO'].includes(user.role.name.toUpperCase());
  const webinarAccess = await resolveUserWebinarAccess(user.id).catch(() => (isGlobalWebinarAdmin ? 'EDIT' as const : 'NONE' as const));
  const [webinarUnseen, attendanceSettings] = await Promise.all([
    isGlobalWebinarAdmin || webinarAccess !== 'NONE'
      ? listUserUnseenWebinarIds(user.id).catch(() => ({ entityIds: [], count: 0 }))
      : Promise.resolve({ entityIds: [], count: 0 }),
    getUserAttendanceSettings(user.id).catch(() => ({
      autoBreakEnabled: true,
      checkInRequired: true,
    })),
  ]);

  return (
    <DashboardLayoutClient>
      <Suspense fallback={<div className="flex w-64 flex-col sidebar-bg border-r border-t border-b border-white/20 rounded-r-[2.5rem] z-50 shrink-0" />}>
        <Sidebar
          role={user.role.name}
          departments={departments}
          showWebinarCalendar={isGlobalWebinarAdmin || webinarAccess !== 'NONE'}
          webinarUnseenCount={webinarUnseen.count}
        />
      </Suspense>
      <div className="flex flex-1 flex-col overflow-hidden">
        <DashboardHeader 
          user={{
            id: user.id,
            name: user.name,
            role: user.role.name,
            department: user.department?.name,
            avatarUrl: user.avatarUrl,
            autoBreakEnabled: attendanceSettings.autoBreakEnabled,
            checkInRequired: attendanceSettings.checkInRequired,
          }} 
        />
        <main className="flex-1 overflow-y-auto p-3 md:p-4 lg:p-5">
          {children}
        </main>
      </div>

      {/* Floating Pending Approvals Circle for Super Admin (Bottom-Right) */}
      <PendingApprovalsFloatingWidget isSuperAdmin={isSuperAdminUser} />

      {/* Interactive Birthday Robot Mascot (Bottom-Right) */}
      <BirthdayRobotWidget />

      {/* Background + Desktop Task Assignment Alerts */}
      <TaskAssignmentNotifier userId={user.id} userRole={user.role.name} />
      <SalesTodayReportPrompt userId={user.id} />
    </DashboardLayoutClient>
  );
}
