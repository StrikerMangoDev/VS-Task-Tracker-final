import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { verifyToken } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';
import { isHubAdminRole, resolveAllowedHubDepartmentIds } from '@/lib/department-hub';
import DepartmentHubClient from '@/components/department-hub/DepartmentHubClient';

export const dynamic = 'force-dynamic';

export default async function DepartmentHubPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  if (!token) redirect('/login');

  const payload = verifyToken(token);
  if (!payload) redirect('/login');

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      name: true,
      status: true,
      departmentId: true,
      role: { select: { name: true } },
      department: {
        select: {
          id: true,
          name: true,
          parentId: true,
          parent: { select: { id: true, name: true } },
          subDepartments: {
            where: { isActive: true },
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          },
        },
      },
    },
  });

  if (!user || user.status !== 'ACTIVE') {
    redirect('/login');
  }

  const isAdmin = isHubAdminRole(user.role?.name);

  // Load all active departments (parent + sub-departments) for Admin selector/filter,
  // or scoped department display for non-admins
  const departments = await prisma.department.findMany({
    where: { isActive: true, parentId: null },
    select: {
      id: true,
      name: true,
      subDepartments: {
        where: { isActive: true },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      },
    },
    orderBy: { name: 'asc' },
  });

  const allowedDeptIds = isAdmin ? null : resolveAllowedHubDepartmentIds(user);

  const initialResources =
    allowedDeptIds && allowedDeptIds.length === 0
      ? []
      : await prisma.departmentHubResource.findMany({
          where: allowedDeptIds ? { departmentId: { in: allowedDeptIds } } : {},
          include: {
            department: {
              select: {
                id: true,
                name: true,
                parentId: true,
                parent: { select: { id: true, name: true } },
              },
            },
            createdBy: {
              select: { id: true, name: true },
            },
          },
          orderBy: [{ createdAt: 'desc' }],
        });

  const serializedResources = initialResources.map((item) => ({
    ...item,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }));

  const currentDepartmentLabel = user.department
    ? user.department.parent
      ? `${user.department.parent.name} › ${user.department.name}`
      : user.department.name
    : 'No Department Assigned';

  return (
    <DepartmentHubClient
      isAdmin={isAdmin}
      currentDepartmentLabel={currentDepartmentLabel}
      departments={departments}
      initialResources={serializedResources}
    />
  );
}
