import { prisma, withDbRetry } from '@/lib/db/prisma';

export function isSuperManagerRole(role?: string | null): boolean {
  return (role || '').toUpperCase() === 'SUPER_MANAGER';
}

export function extractDirectDepartmentIds(user: {
  departmentId?: string | null;
  managedDepartments?: Array<{
    departmentId?: string;
    department?: { id: string; parentId?: string | null } | null;
  }>;
}): string[] {
  const ids = new Set<string>();
  if (Array.isArray(user.managedDepartments)) {
    for (const entry of user.managedDepartments) {
      const id = entry.departmentId || entry.department?.id;
      if (id) ids.add(id);
    }
  }
  if (user.departmentId) {
    ids.add(user.departmentId);
  }
  return Array.from(ids);
}

/**
 * Resolves all active parent + sub-department IDs accessible to a user.
 * For SUPER_MANAGER, expands every assigned department (including parent & child sub-departments).
 */
export async function resolveExpandedUserDepartmentIds(userId: string): Promise<{
  roleName: string;
  primaryDepartmentId: string | null;
  rootDepartmentIds: string[];
  allDepartmentIds: string[];
}> {
  const user = await withDbRetry(() =>
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        departmentId: true,
        role: { select: { name: true } },
        department: { select: { id: true, parentId: true } },
        managedDepartments: {
          select: {
            departmentId: true,
            department: { select: { id: true, parentId: true } },
          },
        },
      },
    })
  );

  if (!user) {
    return {
      roleName: '',
      primaryDepartmentId: null,
      rootDepartmentIds: [],
      allDepartmentIds: [],
    };
  }

  const roleName = (user.role?.name || '').toUpperCase();
  const seedIds = new Set<string>();
  const rootIds = new Set<string>();

  if (user.departmentId) {
    seedIds.add(user.departmentId);
    rootIds.add(user.department?.parentId || user.departmentId);
  }

  if (isSuperManagerRole(roleName) && Array.isArray(user.managedDepartments)) {
    for (const md of user.managedDepartments) {
      if (md.departmentId) seedIds.add(md.departmentId);
      const rootId = md.department?.parentId || md.departmentId;
      if (rootId) rootIds.add(rootId);
    }
  }

  const allDeptIdSet = new Set<string>(seedIds);
  if (rootIds.size > 0) {
    const familyDepts = await withDbRetry(() =>
      prisma.department.findMany({
        where: {
          isActive: true,
          OR: [
            { id: { in: Array.from(rootIds) } },
            { parentId: { in: Array.from(rootIds) } },
          ],
        },
        select: { id: true, parentId: true },
      })
    );
    for (const d of familyDepts) {
      allDeptIdSet.add(d.id);
      rootIds.add(d.parentId || d.id);
    }
  }

  return {
    roleName,
    primaryDepartmentId: user.departmentId || Array.from(rootIds)[0] || null,
    rootDepartmentIds: Array.from(rootIds),
    allDepartmentIds: Array.from(allDeptIdSet),
  };
}
