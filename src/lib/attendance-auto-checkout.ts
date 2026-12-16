import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import {
  getIstDateString,
  getIstAutoCheckoutMs,
  sanitizeBreaksForDate,
  sumNonWorkingBreakSeconds,
  isMeetingBreakType,
  type BreakLikeEntry,
} from '@/lib/date/ist';

export interface AutoCheckoutSyncScope {
  date?: string;
  monthPrefix?: string;
  gteDate?: string;
  lteDate?: string;
  userId?: string;
  userIds?: string[];
}

/**
 * Automatically closes open attendance records whose date is in the past (or today at/after
 * 07:10 PM IST) and still have `checkOutTime === null`, persisting `checkOutTime`, closed
 * break intervals, and final `status` (`PRESENT` if >= 6.5h working time, otherwise `HALF_DAY`).
 */
export async function syncAutoCheckouts(scope?: AutoCheckoutSyncScope): Promise<number> {
  const todayStr = getIstDateString();
  const nowMs = Date.now();
  const todayAutoMs = getIstAutoCheckoutMs(todayStr);

  if (scope?.date) {
    if (scope.date > todayStr || (scope.date === todayStr && nowMs < todayAutoMs)) {
      return 0;
    }
  }

  const andFilters: Prisma.AttendanceWhereInput[] = [
    { checkInTime: { not: null } },
    { checkOutTime: null },
    { status: { not: 'ABSENT' } },
    nowMs >= todayAutoMs ? { date: { lte: todayStr } } : { date: { lt: todayStr } },
  ];

  if (scope?.date) {
    andFilters.push({ date: scope.date });
  }
  if (scope?.monthPrefix) {
    andFilters.push({ date: { startsWith: scope.monthPrefix } });
  }
  if (scope?.gteDate) {
    andFilters.push({ date: { gte: scope.gteDate } });
  }
  if (scope?.lteDate) {
    andFilters.push({ date: { lte: scope.lteDate } });
  }
  if (scope?.userId) {
    andFilters.push({ userId: scope.userId });
  } else if (Array.isArray(scope?.userIds) && scope.userIds.length > 0) {
    andFilters.push({ userId: { in: scope.userIds } });
  }

  const staleRecords = await prisma.attendance.findMany({
    where: { AND: andFilters },
    select: {
      id: true,
      date: true,
      status: true,
      checkInTime: true,
      currentBreakType: true,
      currentBreakStart: true,
      breaks: true,
    },
  });

  if (staleRecords.length === 0) return 0;

  let updatedCount = 0;
  for (const rec of staleRecords) {
    if (!rec.checkInTime) continue;
    const cTime = new Date(rec.checkInTime);
    if (Number.isNaN(cTime.getTime())) continue;

    const autoOutMs = Math.max(cTime.getTime(), getIstAutoCheckoutMs(rec.date));
    const coTime = new Date(autoOutMs);

    const rawBreaks = Array.isArray(rec.breaks) ? (rec.breaks as BreakLikeEntry[]) : [];
    const allBreaks: BreakLikeEntry[] = [...sanitizeBreaksForDate(rawBreaks, rec.date)];

    if (rec.currentBreakStart) {
      const openStartMs = new Date(rec.currentBreakStart).getTime();
      if (!Number.isNaN(openStartMs) && getIstDateString(new Date(openStartMs)) === rec.date) {
        const cappedEndMs = Math.max(openStartMs, coTime.getTime());
        const durSec = Math.max(0, Math.floor((cappedEndMs - openStartMs) / 1000));
        const openType = rec.currentBreakType || 'Break';
        allBreaks.push({
          type: openType,
          startTime: openStartMs,
          endTime: cappedEndMs,
          durationSeconds: durSec,
          ...(isMeetingBreakType(openType) ? { countsAsWorkingTime: true } : {}),
        });
      }
    }

    const totalBreaksSec = sumNonWorkingBreakSeconds(allBreaks);
    const workingSec = Math.max(
      0,
      Math.floor((coTime.getTime() - cTime.getTime()) / 1000) - totalBreaksSec
    );
    const finalStatus =
      rec.status === 'HALF_DAY' ? 'HALF_DAY' : workingSec >= 6.5 * 3600 ? 'PRESENT' : 'HALF_DAY';

    const result = await prisma.attendance.updateMany({
      where: { id: rec.id, checkOutTime: null },
      data: {
        checkOutTime: coTime,
        status: finalStatus,
        breaks: allBreaks as unknown as Prisma.InputJsonValue,
        currentBreakType: null,
        currentBreakStart: null,
      },
    });
    updatedCount += result.count;
  }

  return updatedCount;
}
