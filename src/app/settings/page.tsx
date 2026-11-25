import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';
import SettingsPageClient from './SettingsPageClient';

export default async function SettingsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  const payload = verifyToken(token!);
  
  const user = await prisma.user.findUnique({
    where: { id: payload!.userId },
    include: { department: true, role: true }
  });

  let modules: any[] = [];
  if (user?.departmentId) {
    modules = await prisma.module.findMany({
      where: { departmentId: user.departmentId, isActive: true },
      select: { id: true, name: true, channels: true }
    });
  }

  let departments = await prisma.department.findMany({
    where: { parentId: null },
    include: {
      subDepartments: true,
      users: {
        include: { role: true }
      }
    }
  });

  const hasGlobalAccess = ['ADMIN', 'CEO', 'DATA_ANALYST'].includes(user?.role?.name || '');
  if (!hasGlobalAccess) {
    departments = departments.filter(d => d.id === user?.departmentId || d.subDepartments.some(sub => sub.id === user?.departmentId));
  }

  const managerWhereClause: any = {
    role: { name: { in: ['DEPARTMENT_MANAGER', 'TL', 'ADMIN', 'CEO', 'SUPER_ADMIN'] } },
    status: 'ACTIVE'
  };

  const managers = await prisma.user.findMany({
    where: managerWhereClause,
    select: {
      id: true,
      name: true,
      departmentId: true,
      department: { select: { id: true, name: true } },
      role: { select: { id: true, name: true } }
    },
    orderBy: { name: 'asc' }
  });

  const allUsersWhereClause: any = {};
  if (!hasGlobalAccess && user?.departmentId) {
    allUsersWhereClause.OR = [
      { departmentId: user.departmentId },
      { department: { parentId: user.departmentId } }
    ];
  }

  const allUsers = await prisma.user.findMany({
    where: allUsersWhereClause,
    include: { 
      role: true, 
      department: { include: { parent: true } },
      manager: { select: { id: true, name: true, role: { select: { name: true } } } }
    },
    orderBy: { name: 'asc' }
  });

  const roles = await prisma.role.findMany();

  return <SettingsPageClient 
    user={user} 
    modules={modules} 
    initialDepartments={departments} 
    availableManagers={managers}
    initialUsers={allUsers}
    roles={roles}
    hasGlobalAccess={hasGlobalAccess}
  />;
}
