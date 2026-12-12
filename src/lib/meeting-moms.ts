import type { BreakLikeEntry } from './date/ist';

export interface AttendanceRowWithUser {
  id: string;
  date: string;
  breaks: unknown;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
    departmentId?: string | null;
    role?: { name?: string | null } | null;
    department?: {
      id: string;
      name: string;
      parentId?: string | null;
      parent?: { id: string; name: string } | null;
    } | null;
    manager?: {
      id: string;
      name: string;
      email: string;
    } | null;
  };
}

export interface MeetingMomEntry {
  id: string;
  attendanceId: string;
  date: string;
  userId: string;
  userName: string;
  userEmail: string;
  userAvatarUrl: string | null;
  userRole: string;
  departmentId: string | null;
  departmentName: string;
  rootDepartmentId: string | null;
  rootDepartmentName: string;
  managerName: string | null;
  managerEmail: string | null;
  startTime: number;
  endTime: number | null;
  durationSeconds: number;
  mom: string;
  countsAsWorkingTime: boolean;
}

function toEpochMs(val: number | string | Date | null | undefined, fallbackDate: string): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val.getTime();
  if (typeof val === 'string' && val.trim()) {
    const num = Number(val);
    if (!Number.isNaN(num) && num > 0) return num;
    const parsed = new Date(val).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }
  const fallback = new Date(`${fallbackDate}T00:00:00+05:30`).getTime();
  return Number.isNaN(fallback) ? 0 : fallback;
}

export interface MeetingMomExtractionHelpers {
  isMeetingBreakType: (type: string | null | undefined, countsAsWorkingTime?: boolean | null) => boolean;
  sanitizeBreaksForDate: <T extends { startTime?: number | string | Date | null }>(
    breaks: T[] | null | undefined,
    dateStr: string | null | undefined
  ) => T[];
}

/**
 * Extracts and normalizes Meeting MOM entries stored inside Attendance.breaks,
 * sorted newest first by meeting start timestamp (then attendance date).
 */
export function extractMeetingMomEntries(
  rows: AttendanceRowWithUser[],
  helpers?: MeetingMomExtractionHelpers
): MeetingMomEntry[] {
  const checkIsMeeting =
    helpers?.isMeetingBreakType ??
    ((type?: string | null, counts?: boolean | null) =>
      counts === true || (typeof type === 'string' && type.trim().toLowerCase() === 'meeting'));
  const filterBreaksForDate =
    helpers?.sanitizeBreaksForDate ?? (<T,>(breaks: T[] | null | undefined) => (Array.isArray(breaks) ? breaks : []));

  const entries: MeetingMomEntry[] = [];

  for (const row of rows) {
    const rawBreaks = Array.isArray(row.breaks) ? (row.breaks as BreakLikeEntry[]) : [];
    if (rawBreaks.length === 0) continue;

    const validBreaks = filterBreaksForDate(rawBreaks, row.date);
    const dept = row.user.department;
    const rootDeptId = dept?.parent?.id || dept?.id || null;
    const rootDeptName = dept?.parent?.name || dept?.name || 'General';
    const leafDeptName = dept?.name || 'General';

    validBreaks.forEach((b, idx) => {
      if (!checkIsMeeting(b?.type, b?.countsAsWorkingTime)) return;
      const trimmedMom = typeof b?.mom === 'string' ? b.mom.trim() : '';
      if (!trimmedMom) return;

      const startMs = toEpochMs(b.startTime, row.date);
      const endMs = b.endTime ? toEpochMs(b.endTime, row.date) : null;
      const durationSeconds = Math.max(0, Number(b.durationSeconds) || 0);

      entries.push({
        id: `${row.id}_${idx}_${startMs}`,
        attendanceId: row.id,
        date: row.date,
        userId: row.user.id,
        userName: row.user.name,
        userEmail: row.user.email,
        userAvatarUrl: row.user.avatarUrl ?? null,
        userRole: row.user.role?.name || 'USER',
        departmentId: dept?.id ?? row.user.departmentId ?? null,
        departmentName: leafDeptName,
        rootDepartmentId: rootDeptId,
        rootDepartmentName: rootDeptName,
        managerName: row.user.manager?.name ?? null,
        managerEmail: row.user.manager?.email ?? null,
        startTime: startMs,
        endTime: endMs,
        durationSeconds,
        mom: trimmedMom,
        countsAsWorkingTime: b.countsAsWorkingTime !== false,
      });
    });
  }

  entries.sort((a, b) => {
    if (b.startTime !== a.startTime) return b.startTime - a.startTime;
    return b.date.localeCompare(a.date);
  });

  return entries;
}
