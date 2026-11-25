import { prisma } from '@/lib/db/prisma';
import { format } from 'date-fns';
import { Prisma } from '@prisma/client';

let lastSyncedDateStr: string | null = null;
let syncPromise: Promise<void> | null = null;

/**
 * Ensures all recurring (DAILY, WEEKLY, MONTHLY) tasks are freshly auto-assigned for the current day.
 * Uses an in-memory cache to guarantee this only executes once per day per serverless container / instance.
 * Updates are batched via prisma.$transaction to avoid sequential roundtrips.
 */
export async function syncDailyTasksForToday(): Promise<void> {
  const todayDateStr = format(new Date(), 'yyyy-MM-dd');
  if (lastSyncedDateStr === todayDateStr) {
    return;
  }

  if (syncPromise) {
    return syncPromise;
  }

  syncPromise = (async () => {
    try {
      const todayMidnight = new Date();
      todayMidnight.setHours(0, 0, 0, 0);

      // Check if today is an official gazetted/mandatory Holiday
      const todayHoliday = await prisma.holiday.findFirst({
        where: {
          date: todayDateStr,
          type: 'HOLIDAY'
        }
      });

      if (todayHoliday) {
        // Official Holiday rule: No tasks are assigned on official holidays!
        lastSyncedDateStr = todayDateStr;
        return;
      }

      const todayDayIdx = new Date().getDay();
      const todayDayCode = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][todayDayIdx];

      const expiredRecurringTasks = await prisma.task.findMany({
        where: {
          frequency: { in: ['DAILY', 'WEEKLY', 'MONTHLY'] },
          updatedAt: { lt: todayMidnight },
          status: { not: 'ASSIGNED' }
        },
        select: {
          id: true,
          frequency: true,
          description: true,
          dueDate: true
        }
      });

      if (expiredRecurringTasks.length === 0) {
        lastSyncedDateStr = todayDateStr;
        return;
      }

      const updates: Prisma.PrismaPromise<unknown>[] = [];

      for (const rTask of expiredRecurringTasks) {
        if (rTask.dueDate) {
          const taskEndStr = format(new Date(rTask.dueDate), 'yyyy-MM-dd');
          if (todayDateStr > taskEndStr) {
            // Task recurrence was stopped before today
            continue;
          }
        }

        if (rTask.frequency === 'DAILY') {
          if (todayDayIdx === 0) {
            // Sunday is an off day: Daily tasks do not assign on Sundays
            continue;
          }
        }

        if (rTask.frequency === 'WEEKLY') {
          const match = rTask.description?.match(/WEEK_DAYS:([^|]+)/);
          const scheduledDays = match ? match[1].split(',').map(s => s.trim().toUpperCase()) : [];
          if (scheduledDays.length > 0 && !scheduledDays.includes(todayDayCode)) {
            // Today is not one of the selected weekly recurrence days
            continue;
          }
        }

        if (rTask.frequency === 'MONTHLY') {
          const startMatch = rTask.description?.match(/MONTH_START_DAY:(\d+)/) || rTask.description?.match(/MONTH_DAY:(\d+)/);
          const endMatch = rTask.description?.match(/MONTH_END_DAY:(\d+)/);
          const startDay = startMatch ? parseInt(startMatch[1], 10) : 1;
          const endDay = endMatch ? parseInt(endMatch[1], 10) : startDay;
          const minDay = Math.min(startDay, endDay);
          const maxDay = Math.max(startDay, endDay);
          const todayDateNum = new Date().getDate();
          if (todayDateNum < minDay || todayDateNum > maxDay) {
            // Today is outside the monthly recurrence window (e.g. Day 25 to 30)
            continue;
          }
        }

        const cleanDesc = (rTask.description || '')
          .replace(/\s*\|\s*([A-Za-z_]+_)?ACHIEVED(_[A-Za-z]+)?:\d+/gi, '')
          .replace(/\s*\|\s*IS_ACHIEVED_SAVED:(true|false)/gi, '')
          .trim();

        updates.push(
          prisma.task.update({
            where: { id: rTask.id },
            data: {
              status: 'ASSIGNED',
              startedAt: null,
              completedAt: null,
              timeSpent: 0,
              completionRemark: null,
              description: cleanDesc
            }
          })
        );
      }

      if (updates.length > 0) {
        await prisma.$transaction(updates);
      }

      lastSyncedDateStr = todayDateStr;
    } catch (err) {
      console.error('Error in syncDailyTasksForToday:', err);
    } finally {
      syncPromise = null;
    }
  })();

  return syncPromise;
}
