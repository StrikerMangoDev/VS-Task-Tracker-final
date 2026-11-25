import { prisma } from '@/lib/db/prisma';
import UsersClient from './UsersClient';

export default async function AdminUsersPage() {
  const users = await prisma.user.findMany({
    include: {
      role: true,
      department: true,
      manager: true
    },
    orderBy: { createdAt: 'desc' }
  });

  const departments = await prisma.department.findMany({
    where: { parentId: null }
  });

  const roles = await prisma.role.findMany();

  return <UsersClient initialUsers={users} departments={departments} roles={roles} />;
}
