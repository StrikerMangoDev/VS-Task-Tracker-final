import { prisma, withDbRetry } from '@/lib/db/prisma';
import {
  isDeliverableWorkEmail,
  isMicrosoftGraphConfigured,
  sendCheckInReminderOutlookEmail,
} from '@/lib/microsoft-graph';
import { getOutlookMailTemplate, renderMailTemplateString } from '@/lib/outlook-mail-templates';

const SENDER_NAME = 'VS_TASK_TRACER MANAGMENT';
const CHECKIN_DEADLINE_HOUR = 10;
const CHECKIN_DEADLINE_MINUTE = 30;
const OUTLOOK_REMINDER_ACTION = 'OUTLOOK_CHECKIN_REMINDER';
const DEFAULT_HR_SENDER = 'hr@mangotreetechnology.com';

let lastCheckedIstDate: string | null = null;
let inFlightPromise: Promise<AttendanceAlertResult> | null = null;
let lastOutlookCheckedIstDate: string | null = null;
let inFlightOutlookPromise: Promise<OutlookCheckInReminderResult> | null = null;

export interface AttendanceAlertResult {
  sent: boolean;
  reason: string;
  reportDate?: string;
  pendingCount?: number;
  recipientsCount?: number;
  outlookSentCount?: number;
  outlookReason?: string;
}

export interface OutlookCheckInReminderResult {
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  reason: string;
  reportDate: string;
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

function resolvePortalAttendanceUrl(): string {
  const base =
    process.env.APP_BASE_URL?.trim() ||
    'https://ehroyg4sornspjktkmrelsol5a.apigateway.ap-mumbai-1.oci.customer-oci.com';
  return `${base.replace(/\/+$/, '')}/attendance`;
}

/**
 * Sends a once-per-day Outlook reminder email from hr@mangotreetechnology.com
 * after 10:30 AM IST to active employees who have not yet checked in today.
 */
export async function syncPendingCheckInOutlookRemindersForToday(options?: {
  force?: boolean;
  targetEmails?: string[];
}): Promise<OutlookCheckInReminderResult> {
  const force = Boolean(options?.force);
  const targetEmailSet =
    options?.targetEmails && options.targetEmails.length > 0
      ? new Set(options.targetEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
      : null;

  const ist = getIstParts();
  const deadlineMinutes = CHECKIN_DEADLINE_HOUR * 60 + CHECKIN_DEADLINE_MINUTE;

  if (!force) {
    if (ist.dayOfWeek === 0) {
      return { sentCount: 0, skippedCount: 0, failedCount: 0, reason: 'sunday_off', reportDate: ist.ddMmYyyy };
    }
    if (ist.minutesSinceMidnight < deadlineMinutes) {
      return { sentCount: 0, skippedCount: 0, failedCount: 0, reason: 'before_1030_ist', reportDate: ist.ddMmYyyy };
    }
    if (lastOutlookCheckedIstDate === ist.isoDate) {
      return { sentCount: 0, skippedCount: 0, failedCount: 0, reason: 'already_checked_today', reportDate: ist.ddMmYyyy };
    }
  }

  if (!isMicrosoftGraphConfigured()) {
    return { sentCount: 0, skippedCount: 0, failedCount: 0, reason: 'graph_not_configured', reportDate: ist.ddMmYyyy };
  }

  if (!force && inFlightOutlookPromise) {
    return inFlightOutlookPromise;
  }

  const run = async (): Promise<OutlookCheckInReminderResult> => {
    try {
      const tmpl = await getOutlookMailTemplate('CHECKIN_REMINDER');
      if (!tmpl.isEnabled && !force) {
        return { sentCount: 0, skippedCount: 0, failedCount: 0, reason: 'disabled_in_settings', reportDate: ist.ddMmYyyy };
      }
      const senderEmail = process.env.HR_REMINDER_EMAIL?.trim() || tmpl.fromEmail || DEFAULT_HR_SENDER;
      const portalUrl = resolvePortalAttendanceUrl();

      // Step 1: Under advisory lock, claim users who haven't checked in & haven't been reminded today
      const claimed = await withDbRetry(() =>
        prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pending_checkin_outlook_${ist.isoDate}`}))`;

          if (!force) {
            const holiday = await tx.holiday.findFirst({
              where: { date: ist.isoDate, type: 'HOLIDAY' },
              select: { id: true },
            });
            if (holiday) {
              lastOutlookCheckedIstDate = ist.isoDate;
              return { skipReason: 'official_holiday' as const, targets: [] as Array<{ auditLogId: string; userId: string; name: string; email: string }> };
            }
          }

          const [activeUsers, checkedInRecords, approvedLeaves, existingLogs] = await Promise.all([
            tx.user.findMany({
              where: { status: 'ACTIVE' },
              select: { id: true, name: true, email: true },
            }),
            tx.attendance.findMany({
              where: {
                date: ist.isoDate,
                OR: [{ checkInTime: { not: null } }, { status: { in: ['PRESENT', 'HALF_DAY'] } }],
              },
              select: { userId: true },
            }),
            tx.leaveRequest.findMany({
              where: {
                date: ist.isoDate,
                status: 'APPROVED',
                leaveType: 'ABSENT',
              },
              select: { userId: true },
            }),
            tx.auditLog.findMany({
              where: {
                action: OUTLOOK_REMINDER_ACTION,
                recordId: ist.isoDate,
              },
              select: { userId: true },
            }),
          ]);

          const checkedInIds = new Set(checkedInRecords.map((a) => a.userId));
          const approvedLeaveIds = new Set(approvedLeaves.map((l) => l.userId));
          const remindedIds = new Set(existingLogs.map((l) => l.userId).filter(Boolean));

          const candidates = activeUsers.filter((u) => {
            if (checkedInIds.has(u.id)) return false;
            if (approvedLeaveIds.has(u.id)) return false;
            if (!force && remindedIds.has(u.id)) return false;
            if (!isDeliverableWorkEmail(u.email, senderEmail)) return false;
            if (targetEmailSet && !targetEmailSet.has(u.email.trim().toLowerCase())) return false;
            return true;
          });

          const claimedTargets: Array<{ auditLogId: string; userId: string; name: string; email: string }> = [];
          for (const u of candidates) {
            const log = await tx.auditLog.create({
              data: {
                userId: u.id,
                action: OUTLOOK_REMINDER_ACTION,
                recordId: ist.isoDate,
                newValue: u.email,
              },
              select: { id: true },
            });
            claimedTargets.push({
              auditLogId: log.id,
              userId: u.id,
              name: u.name,
              email: u.email.trim(),
            });
          }

          return { skipReason: null, targets: claimedTargets };
        })
      );

      if (claimed.skipReason) {
        return {
          sentCount: 0,
          skippedCount: 0,
          failedCount: 0,
          reason: claimed.skipReason,
          reportDate: ist.ddMmYyyy,
        };
      }

      if (claimed.targets.length === 0) {
        if (!targetEmailSet) {
          lastOutlookCheckedIstDate = ist.isoDate;
        }
        return {
          sentCount: 0,
          skippedCount: 0,
          failedCount: 0,
          reason: 'no_pending_outlook_recipients',
          reportDate: ist.ddMmYyyy,
        };
      }

      // Step 2: Send Outlook mails in small batches outside DB lock; release claim row on failure so next run retries
      let sentCount = 0;
      let failedCount = 0;
      const BATCH_SIZE = 4;

      for (let i = 0; i < claimed.targets.length; i += BATCH_SIZE) {
        const chunk = claimed.targets.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          chunk.map(async (target) => {
            const vars = {
              '{{User Name}}': target.name,
              '{{Portal Link}}': portalUrl,
            };
            const res = await sendCheckInReminderOutlookEmail({
              senderEmail,
              recipientEmail: target.email,
              recipientName: target.name,
              extraToEmails: tmpl.toEmails,
              ccEmails: tmpl.ccEmails,
              portalUrl,
              subjectOverride: renderMailTemplateString(tmpl.subject, vars),
              bodyTextOverride: renderMailTemplateString(tmpl.bodyTemplate, vars),
            });
            return { target, res };
          })
        );

        for (const { target, res } of results) {
          if (res.sent) {
            sentCount++;
          } else {
            failedCount++;
            console.error(`Check-in reminder mail failed for ${target.email}:`, res.error);
            await prisma.auditLog.deleteMany({ where: { id: target.auditLogId } }).catch(() => {});
          }
        }
      }

      if (failedCount === 0 && !targetEmailSet) {
        lastOutlookCheckedIstDate = ist.isoDate;
      }

      return {
        sentCount,
        skippedCount: 0,
        failedCount,
        reason: sentCount > 0 ? 'outlook_reminders_sent' : 'outlook_reminders_failed',
        reportDate: ist.ddMmYyyy,
      };
    } catch (err) {
      console.error('Error in syncPendingCheckInOutlookRemindersForToday:', err);
      return {
        sentCount: 0,
        skippedCount: 0,
        failedCount: 0,
        reason: 'error',
        reportDate: ist.ddMmYyyy,
      };
    } finally {
      inFlightOutlookPromise = null;
    }
  };

  if (force || targetEmailSet) {
    return run();
  }

  inFlightOutlookPromise = run();
  return inFlightOutlookPromise;
}

/**
 * Sends a once-per-day automated Mail notification to all Admins after 10:30 AM IST
 * listing active employees who have not yet completed Check-In today,
 * and triggers individual Outlook reminders from hr@mangotreetechnology.com.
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
    if (lastCheckedIstDate === ist.isoDate && lastOutlookCheckedIstDate === ist.isoDate) {
      return { sent: false, reason: 'already_checked_today', reportDate: ist.ddMmYyyy };
    }
  }

  if (!force && inFlightPromise) {
    return inFlightPromise;
  }

  const run = async (): Promise<AttendanceAlertResult> => {
    try {
      const reportTitle = `Pending Check-In Report (${ist.ddMmYyyy})`;

      let adminResult: AttendanceAlertResult;
      if (!force && lastCheckedIstDate === ist.isoDate) {
        adminResult = { sent: false, reason: 'already_checked_today', reportDate: ist.ddMmYyyy };
      } else {
        adminResult = await withDbRetry(() =>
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
      }

      // Send individual Outlook reminders from hr@mangotreetechnology.com independently
      const outlookResult = await syncPendingCheckInOutlookRemindersForToday({ force });

      return {
        ...adminResult,
        outlookSentCount: outlookResult.sentCount,
        outlookReason: outlookResult.reason,
      };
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
