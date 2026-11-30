import { Prisma } from '@prisma/client';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import {
  isGlobalPointViewRole,
  isManagerPointViewRole,
} from './roles';

export {
  GLOBAL_POINT_VIEW_ROLES,
  GLOBAL_POINT_ADMIN_ROLES,
  MANAGER_POINT_VIEW_ROLES,
  isGlobalPointViewRole,
  isGlobalPointAdminRole,
  isManagerPointViewRole,
} from './roles';

export function buildScopedMemberWhere(user: {
  id: string;
  roleName: string;
  departmentId: string | null;
}): Prisma.UserWhereInput {
  if (isGlobalPointViewRole(user.roleName)) {
    return { status: 'ACTIVE' };
  }

  if (isManagerPointViewRole(user.roleName)) {
    const conditions: Prisma.UserWhereInput[] = [
      { id: user.id },
      { managerId: user.id },
    ];
    if (user.departmentId) {
      conditions.push({ departmentId: user.departmentId });
      conditions.push({ department: { parentId: user.departmentId } });
    }
    return {
      status: 'ACTIVE',
      OR: conditions,
    };
  }

  // Team members and other non-manager roles only ever see themselves.
  return {
    id: user.id,
    status: 'ACTIVE',
  };
}

/**
 * Resolves the set of user IDs whose point deductions the caller may read.
 * Returns `null` when the caller has unrestricted global visibility.
 */
export async function resolveAllowedPointUserIds(session: {
  userId: string;
  role: string;
  departmentId?: string | null;
}): Promise<Set<string> | null> {
  if (isGlobalPointViewRole(session.role)) {
    return null;
  }

  if (isManagerPointViewRole(session.role)) {
    const dbUser = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: session.userId },
        select: { departmentId: true },
      })
    );
    const departmentId = dbUser ? dbUser.departmentId : (session.departmentId ?? null);

    const visibleUsers = await withDbRetry(() =>
      prisma.user.findMany({
        where: buildScopedMemberWhere({
          id: session.userId,
          roleName: session.role,
          departmentId,
        }),
        select: { id: true },
      })
    );

    const allowed = new Set<string>([session.userId]);
    for (const u of visibleUsers) {
      allowed.add(u.id);
    }
    return allowed;
  }

  return new Set<string>([session.userId]);
}
