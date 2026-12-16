import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getIstDateString } from '@/lib/date/ist';
import { parseChecklistFromDesc, encodeChecklistIntoDesc } from '@/lib/task-checklist';
import { ensureSalesTodayReportTasksForToday, SALES_TODAY_REPORT_TAG } from '@/lib/sales-today-report';
import {
  buildFreshRecurringOccurrenceDescription,
  extractDescTagValue,
  isDateScheduledForRecurringTask,
  stripAndSetDescTag,
} from '@/lib/daily-tasks-helpers';

let lastSyncedDateStr: string | null = null;
let syncPromise: Promise<void> | null = null;

/**
 * Ensures each active recurring (DAILY, WEEKLY, MONTHLY) task series spawns a fresh
 * per-day Task occurrence for today in IST while preserving all past days' statuses,
 * completion timestamps, time spent, remarks, and achieved counts/amounts intact.
 */
export async function syncDailyTasksForToday(): Promise<void> {
  const todayDateStr = getIstDateString();
  if (lastSyncedDateStr === todayDateStr) {
    return;
  }

  if (syncPromise) {
    return syncPromise;
  }

  syncPromise = (async () => {
    try {
      // Check if today is an official gazetted/mandatory Holiday
      const todayHoliday = await withDbRetry(() =>
        prisma.holiday.findFirst({
          where: {
            date: todayDateStr,
            type: 'HOLIDAY',
          },
        })
      );

      if (todayHoliday) {
        await ensureSalesTodayReportTasksForToday();
      lastSyncedDateStr = todayDateStr;
        return;
      }

      const todayStartIst = new Date(`${todayDateStr}T10:00:00+05:30`);

      await withDbRetry(() =>
        prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('sync_daily_tasks_for_today'))`;

          const recurringTasks = await tx.task.findMany({
            where: {
              frequency: { in: ['DAILY', 'WEEKLY', 'MONTHLY'] },
              isSystem: false,
              NOT: [{ title: { in: ['Daily Meeting', 'Team Report'] } }],
            },
            select: {
              id: true,
              title: true,
              description: true,
              priority: true,
              status: true,
              frequency: true,
              startDate: true,
              dueDate: true,
              completedAt: true,
              departmentId: true,
              assignedToId: true,
              createdById: true,
              isPinned: true,
              createdAt: true,
              updatedAt: true,
            },
          });

          if (recurringTasks.length === 0) {
            return;
          }

          // Group occurrences by series root ID, ignoring split/replaced predecessors
          const seriesMap = new Map<string, typeof recurringTasks>();
          for (const task of recurringTasks) {
            if (task.description?.includes('REPLACED_BY:') || task.description?.includes(SALES_TODAY_REPORT_TAG)) {
              continue;
            }
            const rootId = extractDescTagValue(task.description, 'RECURRING_PARENT') || task.id;
            const list = seriesMap.get(rootId) || [];
            list.push(task);
            seriesMap.set(rootId, list);
          }

          const getOccurrenceDateStr = (t: (typeof recurringTasks)[number]): string => {
            const explicitOcc = extractDescTagValue(t.description, 'OCCURRENCE_DATE');
            if (explicitOcc && /^\d{4}-\d{2}-\d{2}$/.test(explicitOcc)) {
              return explicitOcc;
            }
            // Legacy task without OCCURRENCE_DATE: anchor to its most recent activity date so its completed/achieved work stays on that day
            const anchorDate = t.completedAt || t.updatedAt || t.startDate || t.createdAt;
            return getIstDateString(new Date(anchorDate));
          };

          for (const [seriesRootId, seriesTasks] of seriesMap.entries()) {
            const hasTodayOrFutureOccurrence = seriesTasks.some(
              (t) => getOccurrenceDateStr(t) >= todayDateStr
            );
            if (hasTodayOrFutureOccurrence) {
              continue;
            }

            // Pick the latest occurrence in the series
            const sorted = [...seriesTasks].sort((a, b) => {
              const occA = getOccurrenceDateStr(a);
              const occB = getOccurrenceDateStr(b);
              if (occA !== occB) return occB.localeCompare(occA);
              return b.createdAt.getTime() - a.createdAt.getTime();
            });
            const latest = sorted[0];
            if (!latest) continue;

            const latestOccDateStr = getOccurrenceDateStr(latest);

            // Check if series was stopped before or on todayDateStr
            const stoppedFrom = extractDescTagValue(latest.description, 'STOPPED_FROM');
            if (stoppedFrom && /^\d{4}-\d{2}-\d{2}$/.test(stoppedFrom) && todayDateStr >= stoppedFrom) {
              continue;
            }
            let futureStopDueDate: Date | null = null;
            if (latest.dueDate) {
              const dueIstStr = getIstDateString(new Date(latest.dueDate));
              if (todayDateStr > dueIstStr) {
                continue;
              }
              if (dueIstStr >= todayDateStr) {
                futureStopDueDate = latest.dueDate;
              }
            }

            if (!isDateScheduledForRecurringTask(latest, todayDateStr)) {
              continue;
            }

            // Freeze previous occurrence to its own date WITHOUT altering its status, completedAt, timeSpent, remark, or ACHIEVED tags
            const freezeDueDate = new Date(`${latestOccDateStr}T23:59:59.999+05:30`);
            const existingSeriesStart =
              extractDescTagValue(latest.description, 'SERIES_START_DATE') ||
              (latest.startDate ? getIstDateString(new Date(latest.startDate)) : latestOccDateStr);

            let frozenDesc = latest.description || '';
            if (!extractDescTagValue(frozenDesc, 'OCCURRENCE_DATE')) {
              frozenDesc = stripAndSetDescTag(frozenDesc, 'OCCURRENCE_DATE', latestOccDateStr);
            }
            if (!extractDescTagValue(frozenDesc, 'SERIES_START_DATE')) {
              frozenDesc = stripAndSetDescTag(frozenDesc, 'SERIES_START_DATE', existingSeriesStart);
            }
            // Strip future stop marker from frozen past row ONLY if carrying a future custom stop date onto today's row
            if (futureStopDueDate && stoppedFrom && stoppedFrom > todayDateStr) {
              frozenDesc = frozenDesc.replace(/\s*\|\s*STOPPED_FROM:[^|\s]+/gi, '').trim();
            }

            await tx.task.update({
              where: { id: latest.id },
              data: {
                dueDate: freezeDueDate,
                description: frozenDesc,
              },
            });

            // Create fresh Task occurrence for todayDateStr
            const newDesc = buildFreshRecurringOccurrenceDescription(latest.description, {
              seriesRootId,
              seriesStartDateStr: existingSeriesStart,
              occurrenceDateStr: todayDateStr,
              startDateIso: todayStartIst.toISOString(),
              checklistCodec: {
                parse: parseChecklistFromDesc,
                encode: encodeChecklistIntoDesc,
              },
            });

            await tx.task.create({
              data: {
                title: latest.title,
                description: newDesc,
                priority: latest.priority,
                status: 'ASSIGNED',
                frequency: latest.frequency,
                startDate: todayStartIst,
                dueDate: futureStopDueDate,
                startedAt: null,
                completedAt: null,
                timeSpent: 0,
                completionRemark: null,
                departmentId: latest.departmentId,
                assignedToId: latest.assignedToId,
                createdById: latest.createdById,
                isPinned: latest.isPinned,
                isSystem: false,
              },
            });
          }
        })
      );

      await ensureSalesTodayReportTasksForToday();
      lastSyncedDateStr = todayDateStr;
    } catch (err) {
      console.error('Error in syncDailyTasksForToday:', err);
    } finally {
      syncPromise = null;
    }
  })();

  return syncPromise;
}
