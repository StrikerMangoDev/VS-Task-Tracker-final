import { unstable_cache, revalidateTag } from 'next/cache';
import { prisma } from './prisma';

/**
 * Persistently cached active users for serverless runtimes.
 * Automatically shared across warm lambdas and cached on Vercel Data Cache for 5 minutes.
 */
export const getActiveUsers = unstable_cache(
  async () => {
    return prisma.user.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true,
        name: true,
        email: true,
        departmentId: true,
        role: { select: { name: true } },
        department: { 
          select: { 
            id: true, 
            name: true, 
            parentId: true,
            parent: { select: { id: true, name: true } }
          } 
        },
        managedDepartments: {
          select: {
            departmentId: true,
            department: { select: { id: true, name: true, parentId: true } }
          }
        }
      },
      orderBy: { name: 'asc' }
    });
  },
  ['active-users-cache-v4'],
  { revalidate: 300, tags: ['active-users'] }
);

export function invalidateUsersCache() {
  try {
    revalidateTag('active-users', 'default');
  } catch {}
}
