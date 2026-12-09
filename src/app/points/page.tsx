import { cookies } from 'next/headers';
import { verifyToken, getCachedUser } from '@/lib/auth/jwt';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { Prisma } from '@prisma/client';
import { buildScopedMemberWhere } from '@/lib/points/scope';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import PointsClient from './PointsClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const memberSelect = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  managerId: true,
  manager: { select: { id: true, name: true, role: { select: { name: true } } } },
  department: {
    select: {
      id: true,
      name: true,
      parent: { select: { id: true, name: true } }
    }
  },
  role: { select: { name: true } }
} satisfies Prisma.UserSelect;

type TeamMemberItem = Prisma.UserGetPayload<{ select: typeof memberSelect }>;

export default async function PointsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  const payload = token ? verifyToken(token) : null;
  const currentUser = payload ? await getCachedUser(payload.userId) : null;

  if (!currentUser) {
    return (
      <div className="flex items-center justify-center h-screen">
        <h1 className="text-2xl font-bold text-gray-700">Unauthorized</h1>
      </div>
    );
  }

  const expandedScope = currentUser.role.name === 'SUPER_MANAGER'
    ? await resolveExpandedUserDepartmentIds(currentUser.id)
    : null;

  const memberWhere = buildScopedMemberWhere({
    id: currentUser.id,
    roleName: currentUser.role.name,
    departmentId: currentUser.departmentId,
    departmentIds: expandedScope?.allDepartmentIds,
  });

  const teamMembers: TeamMemberItem[] = await withDbRetry(() =>
    prisma.user.findMany({
      where: memberWhere,
      select: memberSelect,
      orderBy: { name: 'asc' },
    })
  );

  return (
    <PointsClient 
      currentUser={{
        id: currentUser.id,
        name: currentUser.name,
        email: currentUser.email,
        role: currentUser.role.name,
        departmentName: currentUser.department?.name || 'Department'
      }}
      teamMembers={teamMembers}
    />
  );
}

