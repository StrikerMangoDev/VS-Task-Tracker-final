import { prisma, withDbRetry } from '@/lib/db/prisma';
import {
  isDeliverableWorkEmail,
  isMicrosoftGraphConfigured,
  sendOverdueTaskOutlookEmail,
} from '@/lib/microsoft-graph';
import { getOutlookMailTemplate, renderMailTemplateString } from '@/lib/outlook-mail-templates';

const OUTLOOK_DUE_TASK_ACTION = 'OUTLOOK_DUE_TASK_REMINDER';
const DEFAULT_HR_SENDER = 'hr@mangotreetechnology.com';
const CHECK_INTERVAL_MS = 2 * 60 * 1000;
const RECENT_DUE_LOOKBACK_MS = 48 * 60 * 60 * 1000;

let lastCheckedAtMs = 0;
let inFlightPromise: Promise<OverdueTaskAlertResult> | null = null;

export interface OverdueTaskAlertResult {
  sentCount: number;
  failedCount: number;
  reason: string;
}

function formatDueDateIst(dueDate: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dueDate);
}

function formatTaskStatusLabel(status: string): string {
  return status.replace(/_/g, ' ').trim() || 'PENDING';
}

function resolvePortalTasksUrl(): string {
  const base =
    process.env.APP_BASE_URL?.trim() ||
    'https://ehroyg4sornspjktkmrelsol5a.apigateway.ap-mumbai-1.oci.customer-oci.com';
  return `${base.replace(/\/+$/, '')}/admin/departments`;
}

/**
 * Checks for assigned one-time tasks whose due date has passed while still pending/incomplete,
 * and sends a once-per-deadline Outlook email from hr@mangotreetechnology.com with Garvit in CC.
 */
export async function syncOverdueTaskOutlookEmails(options?: {
  force?: boolean;
  taskId?: string;
}): Promise<OverdueTaskAlertResult> {
  const force = Boolean(options?.force);
  const specificTaskId = options?.taskId?.trim() || null;

  if (!isMicrosoftGraphConfigured()) {
    return { sentCount: 0, failedCount: 0, reason: 'graph_not_configured' };
  }

  const nowMs = Date.now();
  if (!force && !specificTaskId && nowMs - lastCheckedAtMs < CHECK_INTERVAL_MS) {
    return { sentCount: 0, failedCount: 0, reason: 'throttled' };
  }

  if (!force && !specificTaskId && inFlightPromise) {
    return inFlightPromise;
  }

  const run = async (): Promise<OverdueTaskAlertResult> => {
    try {
      const tmpl = await getOutlookMailTemplate('OVERDUE_TASK');
      if (!tmpl.isEnabled && !force) {
        return { sentCount: 0, failedCount: 0, reason: 'disabled_in_settings' };
      }
      const senderEmail = process.env.HR_REMINDER_EMAIL?.trim() || tmpl.fromEmail || DEFAULT_HR_SENDER;
      const ccList = tmpl.ccEmails;
      const portalUrl = resolvePortalTasksUrl();
      const now = new Date();
      const lookbackFloor = new Date(now.getTime() - RECENT_DUE_LOOKBACK_MS);

      const claimed = await withDbRetry(() =>
        prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('outlook_due_task_sync'))`;

          const overdueTasks = await tx.task.findMany({
            where: {
              ...(specificTaskId ? { id: specificTaskId } : {}),
              frequency: 'ONE_TIME',
              isSystem: false,
              status: { notIn: ['COMPLETED', 'VERIFIED', 'CANCELLED', 'STOPPED'] },
              dueDate: specificTaskId
                ? { lt: now }
                : { lt: now, gte: lookbackFloor },
              assignedToId: { not: null },
              assignedTo: { is: { status: 'ACTIVE' } },
            },
            select: {
              id: true,
              title: true,
              description: true,
              status: true,
              dueDate: true,
              assignedToId: true,
              assignedTo: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
            },
          });

          const eligible = overdueTasks.filter((task) => {
            if (!task.dueDate || !task.assignedTo) return false;
            const lowerTitle = (task.title || '').toLowerCase();
            if (task.title === 'Team Report' || task.title === 'Daily Meeting' || lowerTitle.includes('meeting')) {
              return false;
            }
            if (task.description?.includes('STOPPED_FROM:')) {
              return false;
            }
            return isDeliverableWorkEmail(task.assignedTo.email, senderEmail);
          });

          if (eligible.length === 0) {
            return [];
          }

          const withKeys = eligible.map((task) => ({
            task,
            dedupKey: `${task.id}:${task.dueDate!.toISOString().slice(0, 16)}`,
          }));

          const existingLogs = force
            ? []
            : await tx.auditLog.findMany({
                where: {
                  action: OUTLOOK_DUE_TASK_ACTION,
                  recordId: { in: withKeys.map((item) => item.dedupKey) },
                },
                select: { recordId: true },
              });

          const alreadySentSet = new Set(existingLogs.map((l) => l.recordId).filter(Boolean));
          const toSend = withKeys.filter((item) => force || !alreadySentSet.has(item.dedupKey));

          const claimedList: Array<{
            auditLogId: string;
            taskName: string;
            dueDateFormatted: string;
            currentStatus: string;
            recipientName: string;
            recipientEmail: string;
          }> = [];

          for (const item of toSend) {
            const assignee = item.task.assignedTo!;
            const log = await tx.auditLog.create({
              data: {
                userId: assignee.id,
                action: OUTLOOK_DUE_TASK_ACTION,
                recordId: item.dedupKey,
                newValue: assignee.email.trim(),
              },
              select: { id: true },
            });
            claimedList.push({
              auditLogId: log.id,
              taskName: item.task.title,
              dueDateFormatted: formatDueDateIst(item.task.dueDate!),
              currentStatus: formatTaskStatusLabel(item.task.status),
              recipientName: assignee.name,
              recipientEmail: assignee.email.trim(),
            });
          }

          return claimedList;
        })
      );

      if (claimed.length === 0) {
        if (!specificTaskId) lastCheckedAtMs = Date.now();
        return { sentCount: 0, failedCount: 0, reason: 'no_overdue_tasks' };
      }

      let sentCount = 0;
      let failedCount = 0;
      const BATCH_SIZE = 4;

      for (let i = 0; i < claimed.length; i += BATCH_SIZE) {
        const chunk = claimed.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          chunk.map(async (target) => {
            const vars = {
              '{{User Name}}': target.recipientName,
              '{{Task Name}}': target.taskName,
              '{{Due Date}}': target.dueDateFormatted,
              '{{Task Status}}': target.currentStatus,
              '{{Portal Link}}': portalUrl,
            };
            const res = await sendOverdueTaskOutlookEmail({
              senderEmail,
              recipientEmail: target.recipientEmail,
              recipientName: target.recipientName,
              extraToEmails: tmpl.toEmails,
              ccEmails: ccList,
              taskName: target.taskName,
              dueDateFormatted: target.dueDateFormatted,
              currentStatus: target.currentStatus,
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
            console.error(`Overdue task email failed for ${target.recipientEmail} (${target.taskName}):`, res.error);
            await prisma.auditLog.deleteMany({ where: { id: target.auditLogId } }).catch(() => {});
          }
        }
      }

      if (failedCount === 0 && !specificTaskId) {
        lastCheckedAtMs = Date.now();
      }

      return {
        sentCount,
        failedCount,
        reason: sentCount > 0 ? 'overdue_task_emails_sent' : 'overdue_task_emails_failed',
      };
    } catch (err) {
      console.error('Error in syncOverdueTaskOutlookEmails:', err);
      return { sentCount: 0, failedCount: 0, reason: 'error' };
    } finally {
      inFlightPromise = null;
    }
  };

  if (force || specificTaskId) {
    return run();
  }

  inFlightPromise = run();
  return inFlightPromise;
}
