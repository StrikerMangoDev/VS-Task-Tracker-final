import { prisma, withDbRetry } from '@/lib/db/prisma';

const SENDER_NAME = 'VS_TASK_TRACER MANAGMENT';
const CHECKIN_DEADLINE_HOUR = 10;
const CHECKIN_DEADLINE_MINUTE = 30;

let lastCheckedIstDate: string | null = null;
let inFlightPromise: Promise<AttendanceAlertResult> | null = null;

export interface AttendanceAlertResult {
  sent: boolean;
  reason: string;
  reportDate?: string;
  pendingCount?: number;
  recipientsCount?: number;
}

function getIstParts(date: Date = new Date()): {
  isoDate: string;
  ddMmYyyy: string;
  dayOfWeek: number;
  minutesSinceMidnight: number;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get('year') || '1970';
  const month = map.get('month') || '01';
  const day = map.get('day') || '01';
  const hour = parseInt(map.get('hour') || '0', 10) % 24;
  const minute = parseInt(map.get('minute') || '0', 10);
  const weekdayStr = (map.get('weekday') || '').toLowerCase();
  const weekdayMap: Record<string, number> = {
    sun: 0,
    mon: 1,
    tue: 2,
    wed: 3,
    thu: 4,
    fri: 5,
    sat: 6,
  };

  return {
    isoDate: `${year}-${month}-${day}`,
    ddMmYyyy: `${day}-${month}-${year}`,
    dayOfWeek: weekdayMap[weekdayStr.slice(0, 3)] ?? 1,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

export function formatPendingCheckInMessage(
  pendingEmployees: Array<{ name: string; departmentName: string }>,
  ddMmYyyy: string
): string {
  const nameColWidth = Math.max(
    'Employee Name'.length,
    ...pendingEmployees.map((e) => e.name.length)
  );
  const deptColWidth = Math.max(
    'Department'.length,
    ...pendingEmployees.map((e) => e.departmentName.length)
  );

  const headerLine = `${'S. No.'.padEnd(7)} | ${'Employee Name'.padEnd(nameColWidth)} | ${'Department'.padEnd(deptColWidth)}`;
  const dividerLine = `${'-'.repeat(7)}-|-${'-'.repeat(nameColWidth)}-|-${'-'.repeat(deptColWidth)}`;
  const rows = pendingEmployees.map(
    (emp, idx) =>
      `${String(idx + 1).padEnd(7)} | ${emp.name.padEnd(nameColWidth)} | ${emp.departmentName.padEnd(deptColWidth)}`
  );

  return [
    'Dear Admin,',
    '',
    'This is an automated attendance notification.',
    '',
    'Please find below the list of employees who have not completed their check-in in the attendance management software by 10:30 AM today.',
    '',
    'Employees Pending Check-In:',
    '',
    headerLine,
    dividerLine,
    ...rows,
    '',
    `Report Date: ${ddMmYyyy}`,
    'Check-In Deadline: 10:30 AM',
    '',
    'Note: This report is intended for Admin only. Kindly review the pending check-in records and take the necessary action.',
    '',
    'Regards,',
    'VS_TASK_TRACER MANAGMENT',
  ].join('\n');
}

/**
 * Sends a once-per-day automated Mail notification to all Admins after 10:30 AM IST
 * listing active employees who have not yet completed Check-In today.
 */
export async function syncPendingCheckInMailForToday(options?: {
  force?: boolean;
}): Promise<AttendanceAlertResult> {
  const force = Boolean(options?.force);
  const ist = getIstParts();
  const deadlineMinutes = CHECKIN_DEADLINE_HOUR * 60 + CHECKIN_DEADLINE_MINUTE;

  if (!force) {
    if (ist.dayOfWeek === 0) {
      return { sent: false, reason: 'sunday_off', reportDate: ist.ddMmYyyy };
    }
    if (ist.minutesSinceMidnight < deadlineMinutes) {
      return { sent: false, reason: 'before_1030_ist', reportDate: ist.ddMmYyyy };
    }
    if (lastCheckedIstDate === ist.isoDate) {
      return { sent: false, reason: 'already_checked_today', reportDate: ist.ddMmYyyy };
    }
  }

  if (!force && inFlightPromise) {
    return inFlightPromise;
  }

  const run = async (): Promise<AttendanceAlertResult> => {
    try {
      const reportTitle = `Pending Check-In Report (${ist.ddMmYyyy})`;

      return await withDbRetry(() =>
        prisma.$transaction(async (tx) => {
          // Serialize concurrent triggers across workers/instances for the same IST date
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pending_checkin_${ist.isoDate}`}))`;

          if (!force) {
            const holiday = await tx.holiday.findFirst({
              where: { date: ist.isoDate, type: 'HOLIDAY' },
              select: { id: true },
            });
            if (holiday) {
              lastCheckedIstDate = ist.isoDate;
              return { sent: false, reason: 'official_holiday', reportDate: ist.ddMmYyyy };
            }

            const alreadySent = await tx.notification.findFirst({
              where: { title: reportTitle, senderName: SENDER_NAME },
              select: { id: true },
            });
            if (alreadySent) {
              lastCheckedIstDate = ist.isoDate;
              return { sent: false, reason: 'already_sent_today', reportDate: ist.ddMmYyyy };
            }
          }

          const [activeUsers, checkedInRecords] = await Promise.all([
            tx.user.findMany({
              where: { status: 'ACTIVE' },
              select: {
                id: true,
                name: true,
                role: { select: { name: true } },
                department: { select: { name: true } },
              },
              orderBy: [{ department: { name: 'asc' } }, { name: 'asc' }],
            }),
            tx.attendance.findMany({
              where: {
                date: ist.isoDate,
                checkInTime: { not: null },
                status: { not: 'ABSENT' },
              },
              select: { userId: true },
            }),
          ]);

          const adminUsers = activeUsers.filter((u) =>
            ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN'].includes(u.role.name)
          );
          if (adminUsers.length === 0) {
            lastCheckedIstDate = ist.isoDate;
            return { sent: false, reason: 'no_admin_recipients', reportDate: ist.ddMmYyyy };
          }

          const checkedInUserIds = new Set(checkedInRecords.map((a) => a.userId));
          const pendingEmployees = activeUsers
            .filter((u) => !checkedInUserIds.has(u.id))
            .map((u) => ({
              name: u.name,
              departmentName: u.department?.name || 'General',
            }));

          if (pendingEmployees.length === 0) {
            lastCheckedIstDate = ist.isoDate;
            return { sent: false, reason: 'all_checked_in', reportDate: ist.ddMmYyyy, pendingCount: 0 };
          }

          const messageBody = formatPendingCheckInMessage(pendingEmployees, ist.ddMmYyyy);
          const batchId = crypto.randomUUID();

          await tx.notification.createMany({
            data: adminUsers.map((admin) => ({
              userId: admin.id,
              senderId: null,
              senderName: SENDER_NAME,
              recipientName: 'Admin',
              toList: adminUsers.map((a) => a.name).join(', '),
              ccList: null,
              isCc: false,
              batchId,
              threadId: batchId,
              parentId: null,
              title: reportTitle,
              message: messageBody,
              isRead: false,
              isStarred: false,
            })),
          });

          lastCheckedIstDate = ist.isoDate;
          return {
            sent: true,
            reason: 'sent_to_admins',
            reportDate: ist.ddMmYyyy,
            pendingCount: pendingEmployees.length,
            recipientsCount: adminUsers.length,
          };
        })
      );
    } catch (err) {
      console.error('Error in syncPendingCheckInMailForToday:', err);
      return { sent: false, reason: 'error', reportDate: ist.ddMmYyyy };
    } finally {
      inFlightPromise = null;
    }
  };

  if (force) {
    return run();
  }

  inFlightPromise = run();
  return inFlightPromise;
}
