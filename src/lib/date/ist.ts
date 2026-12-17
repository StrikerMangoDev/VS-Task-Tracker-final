/**
 * Shared IST (Asia/Kolkata) calendar date helpers for both client and server.
 * Prevents browser or host OS timezone differences from misclassifying today's check-in as past or future.
 */
export function getIstDateString(date: Date = new Date()): string {
  const valid = Number.isNaN(date.getTime()) ? new Date() : date;
  return new Date(valid.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/**
 * Shifts a YYYY-MM-DD calendar date string by deltaDays without relying on host ICU locale formatting.
 */
export function shiftIstDateString(dateStr: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!match) {
    return shiftIstDateString(getIstDateString(), deltaDays);
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const utcDate = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return utcDate.toISOString().slice(0, 10);
}

/**
 * Returns whole calendar days between two YYYY-MM-DD strings (`targetDateStr - baseDateStr`).
 */
export function getCalendarDayDiff(targetDateStr: string, baseDateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDateStr) || !/^\d{4}-\d{2}-\d{2}$/.test(baseDateStr)) {
    return null;
  }
  const targetMs = Date.parse(`${targetDateStr}T00:00:00Z`);
  const baseMs = Date.parse(`${baseDateStr}T00:00:00Z`);
  if (Number.isNaN(targetMs) || Number.isNaN(baseMs)) {
    return null;
  }
  return Math.round((targetMs - baseMs) / 86_400_000);
}

/**
 * Returns the UTC timestamp (ms) corresponding to 07:10 PM IST on the given YYYY-MM-DD date.
 */
export function getIstAutoCheckoutMs(dateStr: string): number {
  return new Date(`${dateStr}T19:10:00+05:30`).getTime();
}

function parseTimestamp(dateVal: number | string | Date | null | undefined): Date | null {
  if (dateVal === null || dateVal === undefined || dateVal === '') return null;
  if (dateVal instanceof Date) {
    return Number.isNaN(dateVal.getTime()) ? null : dateVal;
  }
  if (typeof dateVal === 'number') {
    const d = new Date(dateVal);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof dateVal === 'string') {
    const trimmed = dateVal.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isNaN(num)) {
      const d = new Date(num);
      if (!Number.isNaN(d.getTime())) return d;
    }
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Formats a timestamp strictly in IST (Asia/Kolkata), ensuring SSR and client render identical times.
 */
export function formatIstTime(
  dateVal: number | string | Date | null | undefined,
  includeSeconds = false
): string {
  const d = parseTimestamp(dateVal);
  if (!d) return '--:--';

  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hour12: true,
  })
    .format(d)
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
}

/**
 * Formats a full IST display date like "09 December 2026".
 */
export function formatIstLongDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/**
 * Filters a break array so only breaks whose startTime falls on `dateStr` (YYYY-MM-DD in IST) remain.
 * Prevents stale breaks carried over from a previous day's open tab from appearing on today's attendance.
 */
export function sanitizeBreaksForDate<T extends { startTime?: number | string | Date | null }>(
  breaks: T[] | null | undefined,
  dateStr: string | null | undefined
): T[] {
  if (!Array.isArray(breaks) || breaks.length === 0) return [];
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return breaks;

  return breaks.filter((b) => {
    const startDate = parseTimestamp(b?.startTime);
    if (!startDate) return false;
    return getIstDateString(startDate) === dateStr;
  });
}

export interface BreakLikeEntry {
  type?: string | null;
  startTime?: number | string | Date | null;
  endTime?: number | string | Date | null;
  durationSeconds?: number | null;
  mom?: string | null;
  countsAsWorkingTime?: boolean | null;
  isCheckoutGap?: boolean | null;
}

export function isCheckoutGapBreak(entry: BreakLikeEntry | null | undefined): boolean {
  if (!entry) return false;
  if (entry.isCheckoutGap === true) return true;
  return (entry.type || '').trim().toLowerCase() === 'check-out pause';
}

export function isMeetingBreakType(type: string | null | undefined, countsAsWorkingTime?: boolean | null): boolean {
  if (countsAsWorkingTime === true) return true;
  if (!type) return false;
  return type.trim().toLowerCase() === 'meeting';
}

/**
 * Sums break seconds that deduct from working hours (excludes Meeting breaks,
 * which count toward active working hours).
 */
export function sumNonWorkingBreakSeconds(breaks: BreakLikeEntry[] | null | undefined): number {
  if (!Array.isArray(breaks) || breaks.length === 0) return 0;
  return breaks.reduce((acc, b) => {
    if (isMeetingBreakType(b?.type, b?.countsAsWorkingTime)) return acc;
    return acc + Math.max(0, Number(b?.durationSeconds) || 0);
  }, 0);
}

export function sumMeetingBreakSeconds(breaks: BreakLikeEntry[] | null | undefined): number {
  if (!Array.isArray(breaks) || breaks.length === 0) return 0;
  return breaks.reduce((acc, b) => {
    if (!isMeetingBreakType(b?.type, b?.countsAsWorkingTime)) return acc;
    return acc + Math.max(0, Number(b?.durationSeconds) || 0);
  }, 0);
}
