import { prisma, withDbRetry } from '@/lib/db/prisma';

const SOCIAL_MEDIA_SUB_DEPTS = ['Editing', 'Graphics'] as const;

let socialSubDeptsEnsured = false;
let ensurePromise: Promise<void> | null = null;

function subDeptOrderRank(name: string): number {
  const lower = (name || '').toLowerCase();
  if (lower.includes('edit')) return 0;
  if (lower.includes('graph')) return 1;
  return 2;
}

export function sortSocialSubDepartments<T extends { name: string }>(subs: T[]): T[] {
  return [...subs].sort((a, b) => {
    const rankDiff = subDeptOrderRank(a.name) - subDeptOrderRank(b.name);
    if (rankDiff !== 0) return rankDiff;
    return (a.name || '').localeCompare(b.name || '');
  });
}

/**
 * Ensures the root "Social Media" department has its two active sub-departments
 * ("Editing" and "Graphics") so users, tasks, and reports stay cleanly scoped.
 */
export async function ensureSocialMediaSubDepartments(): Promise<void> {
  if (socialSubDeptsEnsured) return;
  if (ensurePromise) {
    return ensurePromise;
  }

  ensurePromise = (async () => {
    try {
      await withDbRetry(async () => {
        let socialDept = await prisma.department.findFirst({
          where: {
            parentId: null,
            name: { equals: 'Social Media', mode: 'insensitive' },
          },
          select: { id: true, isActive: true },
        });

        if (!socialDept) {
          socialDept = await prisma.department.create({
            data: { name: 'Social Media', isActive: true },
            select: { id: true, isActive: true },
          });
        } else if (!socialDept.isActive) {
          await prisma.department.update({
            where: { id: socialDept.id },
            data: { isActive: true },
          });
        }

        const existingChildren = await prisma.department.findMany({
          where: { parentId: socialDept.id },
          select: { id: true, name: true, isActive: true },
        });

        for (const subName of SOCIAL_MEDIA_SUB_DEPTS) {
          const match = existingChildren.find(
            (c) => c.name.trim().toLowerCase() === subName.toLowerCase()
          );
          if (!match) {
            await prisma.department.create({
              data: {
                name: subName,
                parentId: socialDept.id,
                isActive: true,
              },
            });
          } else if (!match.isActive) {
            await prisma.department.update({
              where: { id: match.id },
              data: { isActive: true },
            });
          }
        }
      });
      socialSubDeptsEnsured = true;
    } catch (error) {
      console.error('Failed to ensure Social Media sub-departments:', error);
    } finally {
      ensurePromise = null;
    }
  })();

  return ensurePromise;
}
