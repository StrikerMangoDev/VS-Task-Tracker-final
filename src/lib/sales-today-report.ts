import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getIstDateString } from '@/lib/date/ist';
import { extractDescTagValue, stripAndSetDescTag } from '@/lib/daily-tasks-helpers';
import {
  SALES_TODAY_REPORT_TAG,
  SALES_TODAY_REPORT_TITLE,
  isPermanentSalesTodayReportTask,
  parseSalesTodayReportMetrics,
} from '@/lib/sales-today-report-helpers';

export {
  SALES_TODAY_REPORT_TAG,
  SALES_TODAY_REPORT_TITLE,
  isPermanentSalesTodayReportTask,
  parseSalesTodayReportMetrics,
};

/**
 * Ensures every active Sales department (and sub-department like Recovery) member
 * has a permanent daily "Today Report" task for today in IST.
 * Idempotent and concurrency-safe via PostgreSQL advisory transaction lock.
 */
export async function ensureSalesTodayReportTasksForToday(): Promise<void> {
  const todayDateStr = getIstDateString();
  const noonIst = new Date(`${todayDateStr}T12:00:00+05:30`);
  if (noonIst.getDay() === 0) {
    return;
  }

  const todayHoliday = await withDbRetry(() =>
    prisma.holiday.findFirst({
      where: {
        date: todayDateStr,
        type: 'HOLIDAY',
      },
      select: { id: true },
    })
  );
  if (todayHoliday) {
    return;
  }

  const todayStartIst = new Date(`${todayDateStr}T10:00:00+05:30`);
  const todayDueIst = new Date(`${todayDateStr}T19:15:00+05:30`);

  await withDbRetry(() =>
    prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ensure_sales_today_report_tasks'))`;

      const allActiveDepts = await tx.department.findMany({
        where: { isActive: true },
        select: { id: true, name: true, parentId: true },
      });

      const directSalesIds = new Set(
        allActiveDepts
          .filter((d) => {
            const lower = d.name.toLowerCase();
            return lower.includes('sales') || lower.includes('recovery');
          })
          .map((d) => d.id)
      );

      for (const d of allActiveDepts) {
        if (d.parentId && directSalesIds.has(d.parentId)) {
          directSalesIds.add(d.id);
        }
      }

      if (directSalesIds.size === 0) {
        return;
      }

      const salesDeptIds = Array.from(directSalesIds);

      const salesMembers = await tx.user.findMany({
        where: {
          status: 'ACTIVE',
          departmentId: { in: salesDeptIds },
        },
        select: {
          id: true,
          departmentId: true,
        },
      });

      if (salesMembers.length === 0) {
        return;
      }

      const systemCreator = await tx.user.findFirst({
        where: {
          status: 'ACTIVE',
          role: { name: { in: ['ADMIN', 'SUPER_ADMIN', 'CEO'] } },
        },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });

      const existingReportTasks = await tx.task.findMany({
        where: {
          description: { contains: SALES_TODAY_REPORT_TAG },
          assignedToId: { in: salesMembers.map((m) => m.id) },
        },
        select: {
          id: true,
          assignedToId: true,
          description: true,
          startDate: true,
          dueDate: true,
          isPinned: true,
          createdAt: true,
        },
      });

      const hasTodayForUser = new Set<string>();

      for (const t of existingReportTasks) {
        if (!t.assignedToId) continue;
        const occTag = extractDescTagValue(t.description, 'OCCURRENCE_DATE');
        const occDateStr =
          occTag && /^\d{4}-\d{2}-\d{2}$/.test(occTag)
            ? occTag
            : getIstDateString(new Date(t.startDate || t.createdAt));

        if (occDateStr >= todayDateStr) {
          hasTodayForUser.add(t.assignedToId);
          if (!t.isPinned) {
            await tx.task.update({
              where: { id: t.id },
              data: { isPinned: true },
            });
          }
          continue;
        }

        // Freeze any un-anchored past occurrence to its own date so its saved calls/amount remain historical
        const freezeDue = new Date(`${occDateStr}T23:59:59.999+05:30`);
        const needsOccTag = !occTag;
        const needsDueFreeze = !t.dueDate || Math.abs(t.dueDate.getTime() - freezeDue.getTime()) > 2000;
        if (needsOccTag || needsDueFreeze) {
          let frozenDesc = t.description || '';
          if (needsOccTag) {
            frozenDesc = stripAndSetDescTag(frozenDesc, 'OCCURRENCE_DATE', occDateStr);
          }
          await tx.task.update({
            where: { id: t.id },
            data: {
              dueDate: freezeDue,
              ...(needsOccTag ? { description: frozenDesc } : {}),
            },
          });
        }
      }

      const toCreate = salesMembers
        .filter((m) => m.departmentId && !hasTodayForUser.has(m.id))
        .map((m) => ({
          title: SALES_TODAY_REPORT_TITLE,
          description: `TIMELINE:DAILY | TYPE:Today Report | NAME:Today Report | ASSIGNED_BY:System | OCCURRENCE_DATE:${todayDateStr} | SERIES_START_DATE:${todayDateStr} | ${SALES_TODAY_REPORT_TAG}`,
          priority: 'MEDIUM',
          status: 'ASSIGNED',
          frequency: 'DAILY',
          startDate: todayStartIst,
          dueDate: todayDueIst,
          departmentId: m.departmentId!,
          assignedToId: m.id,
          createdById: systemCreator?.id || m.id,
          isPinned: true,
          isSystem: false,
        }));

      if (toCreate.length > 0) {
        await tx.task.createMany({ data: toCreate });
      }
    })
  );
}
