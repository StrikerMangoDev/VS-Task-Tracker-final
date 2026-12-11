import { prisma, withDbRetry } from '@/lib/db/prisma';

let hrEnsured = false;
let ensurePromise: Promise<void> | null = null;

/**
 * Ensures the root "HR" department exists and is active so Super Admin / HR
 * can manage and update HR tasks across Departments, Settings, Attendance, and Hub.
 */
export async function ensureHrDepartment(): Promise<void> {
  if (hrEnsured) return;
  if (ensurePromise) {
    return ensurePromise;
  }

  ensurePromise = (async () => {
    try {
      await withDbRetry(async () => {
        const existing = await prisma.department.findFirst({
          where: {
            parentId: null,
            name: { equals: 'HR', mode: 'insensitive' },
          },
          select: { id: true, isActive: true },
        });

        if (!existing) {
          await prisma.department.create({
            data: {
              name: 'HR',
              isActive: true,
            },
          });
        } else if (!existing.isActive) {
          await prisma.department.update({
            where: { id: existing.id },
            data: { isActive: true },
          });
        }
      });
      hrEnsured = true;
    } catch (error) {
      console.error('Failed to ensure HR department:', error);
    } finally {
      ensurePromise = null;
    }
  })();

  return ensurePromise;
}
