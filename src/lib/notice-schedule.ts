export interface NoticeScheduleFields {
  isActive: boolean;
  startsAt?: string | Date | null;
  endsAt?: string | Date | null;
  dailyStartTime?: string | null;
  dailyEndTime?: string | null;
}

export type NoticeLiveStatus = 'PAUSED' | 'UPCOMING' | 'EXPIRED' | 'OUTSIDE_WINDOW' | 'LIVE';

/**
 * Returns the current IST (Asia/Kolkata) 24-hour "HH:mm" string (e.g. "09:30", "18:45").
 */
export function getIstTimeHhMm(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const hour = parts.find((p) => p.type === 'hour')?.value || '00';
  const minute = parts.find((p) => p.type === 'minute')?.value || '00';
  return `${hour === '24' ? '00' : hour}:${minute}`;
}

/**
 * Evaluates a Notice's schedule status in IST at `now`.
 */
export function getNoticeScheduleStatus(
  notice: NoticeScheduleFields,
  now: Date = new Date()
): NoticeLiveStatus {
  if (!notice.isActive) {
    return 'PAUSED';
  }

  const nowMs = now.getTime();
  if (notice.startsAt) {
    const startMs = new Date(notice.startsAt).getTime();
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      return 'UPCOMING';
    }
  }

  if (notice.endsAt) {
    const endMs = new Date(notice.endsAt).getTime();
    if (!Number.isNaN(endMs) && nowMs > endMs) {
      return 'EXPIRED';
    }
  }

  const startHhMm = notice.dailyStartTime?.trim() || null;
  const endHhMm = notice.dailyEndTime?.trim() || null;
  if (startHhMm || endHhMm) {
    const currentHhMm = getIstTimeHhMm(now);
    if (startHhMm && endHhMm) {
      const inside =
        startHhMm <= endHhMm
          ? currentHhMm >= startHhMm && currentHhMm <= endHhMm
          : currentHhMm >= startHhMm || currentHhMm <= endHhMm;
      if (!inside) return 'OUTSIDE_WINDOW';
    } else if (startHhMm && currentHhMm < startHhMm) {
      return 'OUTSIDE_WINDOW';
    } else if (endHhMm && currentHhMm > endHhMm) {
      return 'OUTSIDE_WINDOW';
    }
  }

  return 'LIVE';
}

export function isNoticeLiveNow(
  notice: NoticeScheduleFields,
  now: Date = new Date()
): boolean {
  return getNoticeScheduleStatus(notice, now) === 'LIVE';
}

/**
 * Formats an ISO timestamp into IST "YYYY-MM-DDTHH:mm" for HTML datetime-local inputs.
 */
export function formatIstDateTimeInput(value: string | Date | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const hh = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hh}:${get('minute')}`;
}

/**
 * Converts a datetime-local string ("YYYY-MM-DDTHH:mm") interpreted in IST (+05:30)
 * into an ISO UTC timestamp string, or null if empty.
 */
export function istInputToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.length === 16 ? `${trimmed}:00+05:30` : trimmed;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function formatIstDisplayDateTime(value: string | Date | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatHhMm12h(hhmm: string | null | undefined): string {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${period}`;
}
