import { cookies } from 'next/headers';
import { verifyToken, getCachedUser } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';
import { Prisma } from '@prisma/client';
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
  department: { select: { id: true, name: true } },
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

  // Check if role is manager or admin
  const isManagerOrAdmin = ['ADMIN', 'CEO', 'SUPER_ADMIN', 'DEPARTMENT_MANAGER', 'TL'].includes(currentUser.role.name);

  let teamMembers: TeamMemberItem[] = [];
  if (isManagerOrAdmin) {
    const isGlobal = ['ADMIN', 'CEO', 'SUPER_ADMIN'].includes(currentUser.role.name);

    const buildWhere = (): Prisma.UserWhereInput => {
      const where: Prisma.UserWhereInput = { status: 'ACTIVE' };
      if (!isGlobal) {
        const conditions: Prisma.UserWhereInput[] = [{ managerId: currentUser.id }];
        if (currentUser.departmentId) {
          conditions.push({ departmentId: currentUser.departmentId });
          conditions.push({ department: { parentId: currentUser.departmentId } });
        }
        where.OR = conditions;
      }
      return where;
    };

    try {
      teamMembers = await prisma.user.findMany({
        where: buildWhere(),
        select: memberSelect,
        orderBy: { name: 'asc' }
      });
    } catch (e: unknown) {
      if ((e as { code?: string })?.code === 'P2024') {
        await new Promise(r => setTimeout(r, 400));
        teamMembers = await prisma.user.findMany({
          where: buildWhere(),
          select: memberSelect,
          orderBy: { name: 'asc' }
        });
      }
    }
  }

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

