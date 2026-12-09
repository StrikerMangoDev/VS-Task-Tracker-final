import { randomUUID } from 'crypto';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { sendWebPushToUsers } from '@/lib/web-push';
import {
  isDeliverableWorkEmail,
  isMicrosoftGraphConfigured,
  sendTaskAssignedOutlookEmail,
} from '@/lib/microsoft-graph';
import { getOutlookMailTemplate, renderMailTemplateString } from '@/lib/outlook-mail-templates';

export const TASK_ASSIGNED_TITLE_PREFIX = 'New Task Assigned:';

export interface TaskAssignmentNotificationItem {
  taskId: string;
  taskTitle: string;
  assigneeId: string | null | undefined;
  departmentId?: string | null;
  departmentName?: string | null;
  timelineType?: string | null;
  startDate?: Date | string | null;
  dueDate?: Date | string | null;
  description?: string | null;
}

function resolvePortalBaseUrl(): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  return 'https://ehroyg4sornspjktkmrelsol5a.apigateway.ap-mumbai-1.oci.customer-oci.com';
}

function formatIstDateTime(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const dateObj = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dateObj.getTime())) return null;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dateObj);
}

function extractReadableNote(description: string | null | undefined): string | null {
  if (!description) return null;
  const descMatch = description.match(/DESC:([^|]+)/);
  if (descMatch?.[1]?.trim()) {
    return descMatch[1].trim();
  }
  const parts = description.split('|').map((p) => p.trim()).filter(Boolean);
  const trailing = parts.find(
    (p) =>
      !/^(FOR|BRAND|TYPE|NAME|ASSIGNED_BY|START_DATE|TIMELINE|WEEK_DAYS|MONTH_START_DAY|MONTH_END_DAY|MONTH_DAY|TASK_GROUP|CHECKLIST_DATA|DESC|TARGET|SHORT_TARGET|LONG_TARGET|POST_TARGET|CAROUSEL_TARGET|THUMBNAIL_TARGET|BANNER_TARGET|MODULE|CHANNEL|STOPPED_FROM|REPLACED_BY|REPLACED_TASK|PAUSED_BY_BREAK):/.test(
        p
      )
  );
  return trailing || null;
}

/**
 * Persists unread Notification rows for assignees when a task is assigned or reassigned.
 * Uses the `New Task Assigned:` prefix so both Mail Inbox and background desktop alerters pick it up.
 */
export async function notifyUsersOfTaskAssignment(params: {
  items: TaskAssignmentNotificationItem[];
  assignerId: string;
  assignerName: string;
  isReassignment?: boolean;
}): Promise<number> {
  const { items, assignerId, assignerName, isReassignment = false } = params;

  const targetItems = items.filter(
    (item): item is TaskAssignmentNotificationItem & { assigneeId: string } =>
      Boolean(item.assigneeId && item.assigneeId !== assignerId)
  );

  if (targetItems.length === 0) {
    return 0;
  }

  const uniqueAssigneeIds = Array.from(new Set(targetItems.map((i) => i.assigneeId)));
  const uniqueDeptIds = Array.from(
    new Set(targetItems.map((i) => i.departmentId).filter((id): id is string => Boolean(id)))
  );

  const [assigner, recipients, depts] = await withDbRetry(() =>
    Promise.all([
      prisma.user.findUnique({
        where: { id: assignerId },
        select: { id: true, name: true, email: true },
      }),
      prisma.user.findMany({
        where: { id: { in: uniqueAssigneeIds }, status: 'ACTIVE' },
        select: {
          id: true,
          name: true,
          email: true,
          role: { select: { name: true } },
          department: { select: { name: true } },
        },
      }),
      uniqueDeptIds.length > 0
        ? prisma.department.findMany({
            where: { id: { in: uniqueDeptIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ])
  );
  const recipientMap = new Map(recipients.map((r) => [r.id, r]));
  const deptNameMap = new Map(depts.map((d) => [d.id, d.name]));
  const resolvedAssignerName = assigner?.name || assignerName || 'Manager';
  const resolvedAssignerEmail = assigner?.email?.trim() || '';

  const rows = targetItems
    .filter((item) => recipientMap.has(item.assigneeId))
    .map((item) => {
      const cleanTitle = (item.taskTitle || 'Untitled Task').trim();
      const title = `${TASK_ASSIGNED_TITLE_PREFIX} ${cleanTitle}`.slice(0, 200);
      const timeline = (item.timelineType || 'TASK').toUpperCase();
      const startStr = formatIstDateTime(item.startDate);
      const dueStr = formatIstDateTime(item.dueDate);
      const note = extractReadableNote(item.description);
      const recipientInfo = recipientMap.get(item.assigneeId)!;
      const recipientName = recipientInfo.name || 'Team Member';
      const departmentName =
        item.departmentName ||
        (item.departmentId ? deptNameMap.get(item.departmentId) : undefined) ||
        recipientInfo.department?.name ||
        'General';
      const batchId = randomUUID();

      const detailLines = [
        isReassignment
          ? `A task has been reassigned to you by ${resolvedAssignerName}.`
          : `You have been assigned a new task by ${resolvedAssignerName}.`,
        '',
        `Task: ${cleanTitle}`,
        `Assigned By: ${resolvedAssignerName}`,
        `Department: ${departmentName}`,
        `Timeline: ${timeline}`,
        startStr ? `Start: ${startStr}` : null,
        `Due: ${dueStr || 'No Fixed Due Date'}`,
        note ? `Details: ${note}` : null,
        '',
        'Open your Department Tasks / Team Report in Daily Work Portal to start tracking.',
      ].filter((line): line is string => line !== null);

      const pushBody = [
        `By ${resolvedAssignerName}`,
        timeline,
        dueStr ? `Due: ${dueStr}` : null,
      ]
        .filter(Boolean)
        .join(' • ');

      const roleName = recipientInfo.role?.name || '';
      const targetUrl = ['ADMIN', 'CEO', 'SUPER_ADMIN', 'SUPERADMIN', 'DATA_ANALYST', 'SUPER_MANAGER'].includes(roleName)
        ? '/admin/departments'
        : '/departments/my';

      return {
        row: {
          userId: item.assigneeId,
          senderId: assignerId,
          senderName: resolvedAssignerName,
          recipientName,
          toList: recipientName,
          batchId,
          title,
          message: detailLines.join('\n').slice(0, 4900),
        },
        push: {
          userId: item.assigneeId,
          payload: {
            title,
            body: pushBody,
            url: targetUrl,
            tag: `mtt-task-${item.taskId}-${item.assigneeId}`,
          },
        },
        outlook: {
          recipientEmail: recipientInfo.email,
          recipientName,
          taskName: cleanTitle,
          departmentName,
          timeline,
          startDateFormatted: startStr || 'Immediate',
          dueDateFormatted: dueStr || 'No Fixed Due Date',
          details: note,
          targetUrl,
        },
      };
    });

  if (rows.length === 0) {
    return 0;
  }

  await withDbRetry(() =>
    prisma.notification.createMany({
      data: rows.map((r) => r.row),
    })
  );

  await Promise.allSettled(
    rows.map((r) => sendWebPushToUsers([r.push.userId], r.push.payload))
  );

  if (isMicrosoftGraphConfigured()) {
    try {
      const tmpl = await getOutlookMailTemplate('TASK_ASSIGNED');
      if (tmpl.isEnabled) {
        const senderEmail =
          tmpl.fromMode === 'ASSIGNER' && isDeliverableWorkEmail(resolvedAssignerEmail)
            ? resolvedAssignerEmail
            : tmpl.fromEmail;
        const baseUrl = resolvePortalBaseUrl();

        const emailPayloads = rows
          .filter((r) => isDeliverableWorkEmail(r.outlook.recipientEmail))
          .map((r) => {
            const portalUrl = `${baseUrl}${r.outlook.targetUrl}`;
            const vars = {
              '{{User Name}}': r.outlook.recipientName,
              '{{Assigned By}}': resolvedAssignerName,
              '{{Assigned By Email}}': resolvedAssignerEmail || senderEmail,
              '{{Task Name}}': r.outlook.taskName,
              '{{Department}}': r.outlook.departmentName,
              '{{Timeline}}': r.outlook.timeline,
              '{{Start Date}}': r.outlook.startDateFormatted,
              '{{Due Date}}': r.outlook.dueDateFormatted,
              '{{Details}}': r.outlook.details ? `Details: ${r.outlook.details}` : '',
              '{{Portal Link}}': portalUrl,
            };

            return {
              senderEmail,
              fallbackSenderEmail: tmpl.fromEmail,
              assignerName: resolvedAssignerName,
              assignerEmail: resolvedAssignerEmail || senderEmail,
              recipientEmail: r.outlook.recipientEmail,
              recipientName: r.outlook.recipientName,
              extraToEmails: tmpl.toEmails,
              ccEmails: tmpl.ccEmails,
              taskName: r.outlook.taskName,
              departmentName: r.outlook.departmentName,
              timeline: r.outlook.timeline,
              startDateFormatted: r.outlook.startDateFormatted,
              dueDateFormatted: r.outlook.dueDateFormatted,
              details: r.outlook.details,
              portalUrl,
              isReassignment,
              subjectOverride: renderMailTemplateString(tmpl.subject, vars),
              bodyTextOverride: renderMailTemplateString(tmpl.bodyTemplate, vars),
            };
          });

        if (emailPayloads.length > 0) {
          await Promise.allSettled(emailPayloads.map((payload) => sendTaskAssignedOutlookEmail(payload)));
        }
      }
    } catch (mailErr) {
      console.error('Task assignment Outlook email error:', mailErr);
    }
  }

  return rows.length;
}
