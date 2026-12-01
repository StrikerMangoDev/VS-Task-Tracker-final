/**
 * Shared IST (Asia/Kolkata) calendar date helpers for both client and server.
 * Prevents browser or host OS timezone differences from misclassifying today's check-in as past or future.
 */
export function getIstDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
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
