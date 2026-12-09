import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { recordTaskHistory } from '@/lib/task-history';
import { format } from 'date-fns';
import {
  isDeliverableWorkEmail,
  isMicrosoftGraphConfigured,
  sendTaskBlockerOutlookEmail,
} from '@/lib/microsoft-graph';
import { getOutlookMailTemplate, renderMailTemplateString } from '@/lib/outlook-mail-templates';

export interface TaskBlocker {
  id: string;
  type: 'BLOCKER' | 'DEPENDENCY';
  taggedUserId: string;
  taggedUserName: string;
  taggedUserEmail?: string | null;
  taggedUserRole?: string;
  taggedUserDepartment?: string;
  taggedUserAvatar?: string | null;
  isExternal?: boolean;
  reason: string;
  status: 'OPEN' | 'RESOLVED';
  createdAt: string;
  createdById: string;
  createdByName: string;
  resolvedAt?: string | null;
  resolvedById?: string | null;
  resolvedByName?: string | null;
}

function resolvePortalTasksUrl(): string {
  const configured = process.env.APP_BASE_URL?.trim();
  const base = configured || 'https://ehroyg4sornspjktkmrelsol5a.apigateway.ap-mumbai-1.oci.customer-oci.com';
  return `${base.replace(/\/+$/, '')}/admin/departments`;
}

async function dispatchBlockerOutlookEmail(params: {
  reporterName: string;
  reporterEmail?: string | null;
  recipientName: string;
  recipientEmail?: string | null;
  classification: string;
  isResolved?: boolean;
  taskName: string;
  departmentName: string;
  assignedToName: string;
  dueDateFormatted: string;
  reason: string;
}) {
  if (!isMicrosoftGraphConfigured()) return;
  try {
    const tmpl = await getOutlookMailTemplate('TASK_BLOCKER');
    if (!tmpl.isEnabled) return;

    const reporterEmail = params.reporterEmail?.trim() || '';
    const senderEmail =
      (tmpl.fromMode === 'REPORTER' || tmpl.fromMode === 'ASSIGNER') && isDeliverableWorkEmail(reporterEmail)
        ? reporterEmail
        : tmpl.fromEmail;

    const primaryRecipient = params.recipientEmail?.trim() || '';
    const deliverableTarget = isDeliverableWorkEmail(primaryRecipient) ? primaryRecipient : '';
    const recipientToUse = deliverableTarget || tmpl.toEmails[0] || '';
    if (!recipientToUse) return;

    const portalUrl = resolvePortalTasksUrl();
    const vars = {
      '{{Tagged Name}}': params.recipientName,
      '{{Tagged Email}}': primaryRecipient || recipientToUse,
      '{{Reported By}}': params.reporterName,
      '{{Reported By Email}}': reporterEmail || senderEmail,
      '{{Classification}}': params.isResolved ? `${params.classification} RESOLVED` : params.classification,
      '{{Task Name}}': params.taskName,
      '{{Department}}': params.departmentName,
      '{{Assigned To}}': params.assignedToName,
      '{{Due Date}}': params.dueDateFormatted,
      '{{Reason}}': params.reason,
      '{{Portal Link}}': portalUrl,
    };

    const renderedSubject = renderMailTemplateString(tmpl.subject, vars);
    const renderedBody = params.isResolved
      ? undefined
      : renderMailTemplateString(tmpl.bodyTemplate, vars);

    await sendTaskBlockerOutlookEmail({
      senderEmail,
      fallbackSenderEmail: tmpl.fromEmail,
      reporterName: params.reporterName,
      reporterEmail: reporterEmail || senderEmail,
      recipientEmail: recipientToUse,
      recipientName: params.recipientName,
      extraToEmails: deliverableTarget ? tmpl.toEmails : tmpl.toEmails.slice(1),
      ccEmails: tmpl.ccEmails,
      classification: params.classification,
      isResolved: params.isResolved,
      taskName: params.taskName,
      departmentName: params.departmentName,
      assignedToName: params.assignedToName,
      dueDateFormatted: params.dueDateFormatted,
      reason: params.reason,
      portalUrl,
      subjectOverride: params.isResolved ? `[RESOLVED] ${renderedSubject}` : renderedSubject,
      bodyTextOverride: renderedBody,
    });
  } catch (err) {
    console.error('Task blocker Outlook email dispatch error:', err);
  }
}

function decodeBlockersFromDesc(desc: string = ''): TaskBlocker[] {
  const match = desc.match(/BLOCKERS_DATA:([A-Za-z0-9+/=]+)/);
  if (!match) return [];
  try {
    const jsonStr = Buffer.from(match[1], 'base64').toString('utf-8');
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Failed to parse BLOCKERS_DATA:', err);
    return [];
  }
}

function encodeBlockersIntoDesc(desc: string = '', blockers: TaskBlocker[]): string {
  const cleanDesc = desc.replace(/\s*\|\s*BLOCKERS_DATA:[A-Za-z0-9+/=]+/g, '').replace(/BLOCKERS_DATA:[A-Za-z0-9+/=]+\s*\|\s*/g, '').replace(/BLOCKERS_DATA:[A-Za-z0-9+/=]+/g, '').trim();
  const base64 = Buffer.from(JSON.stringify(blockers), 'utf-8').toString('base64');
  return cleanDesc ? `${cleanDesc} | BLOCKERS_DATA:${base64}` : `BLOCKERS_DATA:${base64}`;
}

function formatRoleName(role?: string): string {
  if (!role) return 'Team Member';
  const mapping: Record<string, string> = {
    'ADMIN': 'Super Admin',
    'SUPER_ADMIN': 'Super Admin',
    'CEO': 'CEO',
    'DATA_ANALYST': 'Data Analyst',
    'SUPER_MANAGER': 'Super Manager',
    'DEPARTMENT_MANAGER': 'Department Manager',
    'TL': 'Team Lead',
    'TEAM_MEMBER': 'Team Member'
  };
  return mapping[role] || role.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function formatStatusName(status?: string): string {
  if (!status) return 'Assigned';
  const mapping: Record<string, string> = {
    'ASSIGNED': 'Assigned',
    'IN_PROGRESS': 'In Progress',
    'UNDER_REVIEW': 'Under Review',
    'COMPLETED': 'Completed',
    'CANCELLED': 'Cancelled'
  };
  return mapping[status] || status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function formatPriorityName(priority?: string): string {
  if (!priority) return 'Medium';
  const p = priority.toUpperCase();
  if (p === 'HIGH') return 'High';
  if (p === 'MEDIUM') return 'Medium';
  if (p === 'LOW') return 'Low';
  if (p === 'URGENT') return 'Urgent';
  return priority.charAt(0).toUpperCase() + priority.slice(1).toLowerCase();
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: taskId } = await params;
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, description: true }
    });

    if (!task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    const blockers = decodeBlockersFromDesc(task.description || '');
    return NextResponse.json({ blockers });
  } catch (error: any) {
    console.error('Error fetching task blockers:', error);
    return NextResponse.json({ error: 'Failed to fetch blockers' }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: taskId } = await params;
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        assignedTo: true,
        department: true
      }
    });

    if (!task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    const currentUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, email: true, role: { select: { name: true } } }
    });
    const currentUserName = currentUser?.name || 'User';
    const currentUserEmail = currentUser?.email || null;
    const currentUserRole = currentUser?.role?.name || session.role;

    const body = await request.json();
    const { action = 'ADD', type, taggedUserId, taggedEmail, reason, blockerId } = body;

    const currentBlockers = decodeBlockersFromDesc(task.description || '');

    if (action === 'ADD') {
      const cleanedCustomEmail = typeof taggedEmail === 'string' ? taggedEmail.trim().toLowerCase() : '';
      if (!taggedUserId && !cleanedCustomEmail) {
        return NextResponse.json({ error: 'Please select a team member or enter a valid email address to tag' }, { status: 400 });
      }
      if (!taggedUserId && cleanedCustomEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedCustomEmail)) {
        return NextResponse.json({ error: 'Please enter a valid email address to tag' }, { status: 400 });
      }
      if (!reason || !reason.trim()) {
        return NextResponse.json({ error: 'Please enter a reason/notes for this blocker/dependency' }, { status: 400 });
      }

      let portalTaggedUser = taggedUserId
        ? await prisma.user.findUnique({
            where: { id: taggedUserId },
            select: {
              id: true,
              name: true,
              email: true,
              avatarUrl: true,
              role: { select: { name: true } },
              department: { select: { name: true } }
            }
          })
        : null;

      if (!portalTaggedUser && !taggedUserId && cleanedCustomEmail) {
        portalTaggedUser = await prisma.user.findFirst({
          where: { email: { equals: cleanedCustomEmail, mode: 'insensitive' }, status: 'ACTIVE' },
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            role: { select: { name: true } },
            department: { select: { name: true } }
          }
        });
      }

      if (taggedUserId && !portalTaggedUser) {
        return NextResponse.json({ error: 'Tagged user not found' }, { status: 404 });
      }

      const isExternalTag = !portalTaggedUser;
      const resolvedTaggedId = portalTaggedUser ? portalTaggedUser.id : `ext:${cleanedCustomEmail}`;
      const resolvedTaggedName = portalTaggedUser ? portalTaggedUser.name : cleanedCustomEmail;
      const resolvedTaggedEmail = portalTaggedUser ? portalTaggedUser.email : cleanedCustomEmail;
      const resolvedTaggedRole = portalTaggedUser ? (portalTaggedUser.role?.name || 'Member') : 'External Email';
      const resolvedTaggedDept = portalTaggedUser ? (portalTaggedUser.department?.name || 'General') : 'Custom Email';

      const blockerType: 'BLOCKER' | 'DEPENDENCY' = type === 'DEPENDENCY' ? 'DEPENDENCY' : 'BLOCKER';

      const newBlocker: TaskBlocker = {
        id: crypto.randomUUID(),
        type: blockerType,
        taggedUserId: resolvedTaggedId,
        taggedUserName: resolvedTaggedName,
        taggedUserEmail: resolvedTaggedEmail,
        taggedUserRole: resolvedTaggedRole,
        taggedUserDepartment: resolvedTaggedDept,
        taggedUserAvatar: portalTaggedUser?.avatarUrl || null,
        isExternal: isExternalTag,
        reason: reason.trim(),
        status: 'OPEN',
        createdAt: new Date().toISOString(),
        createdById: session.userId,
        createdByName: currentUserName
      };

      const updatedBlockers = [newBlocker, ...currentBlockers];
      const newDesc = encodeBlockersIntoDesc(task.description || '', updatedBlockers);

      const updatedTask = await prisma.task.update({
        where: { id: taskId },
        data: { description: newDesc }
      });

      const dueStr = task.dueDate ? format(new Date(task.dueDate), 'dd MMM yyyy, hh:mm a') : 'No Due Date';
      const deptName = task.department?.name || 'General';
      const assigneeName = task.assignedTo?.name || 'Unassigned';

      await dispatchBlockerOutlookEmail({
        reporterName: currentUserName,
        reporterEmail: currentUserEmail,
        recipientName: resolvedTaggedName,
        recipientEmail: resolvedTaggedEmail,
        classification: blockerType === 'BLOCKER' ? 'TASK BLOCKER' : 'TASK DEPENDENCY',
        taskName: task.title,
        departmentName: deptName,
        assignedToName: assigneeName,
        dueDateFormatted: dueStr,
        reason: reason.trim(),
      });

      // Record task history
      await recordTaskHistory({
        taskId,
        taskTitle: task.title,
        departmentId: task.departmentId,
        userId: session.userId,
        userName: currentUserName,
        userRole: currentUserRole,
        action: 'TASK_EDITED',
        fieldName: 'blockers',
        details: `${blockerType === 'BLOCKER' ? 'Blocker' : 'Dependency'} added by ${currentUserName} tagging ${resolvedTaggedName}. Reason: "${reason.trim()}"`
      });

      return NextResponse.json({
        success: true,
        blockers: updatedBlockers,
        task: updatedTask
      });
    }

    if (action === 'TOGGLE_RESOLVE') {
      if (!blockerId) {
        return NextResponse.json({ error: 'blockerId is required' }, { status: 400 });
      }

      const target = currentBlockers.find(b => b.id === blockerId);
      if (!target) {
        return NextResponse.json({ error: 'Blocker not found' }, { status: 404 });
      }

      const nextStatus: 'OPEN' | 'RESOLVED' = target.status === 'OPEN' ? 'RESOLVED' : 'OPEN';
      const updatedBlockers = currentBlockers.map(b => {
        if (b.id !== blockerId) return b;
        return {
          ...b,
          status: nextStatus,
          resolvedAt: nextStatus === 'RESOLVED' ? new Date().toISOString() : null,
          resolvedById: nextStatus === 'RESOLVED' ? session.userId : null,
          resolvedByName: nextStatus === 'RESOLVED' ? currentUserName : null
        };
      });

      const newDesc = encodeBlockersIntoDesc(task.description || '', updatedBlockers);
      const updatedTask = await prisma.task.update({
        where: { id: taskId },
        data: { description: newDesc }
      });

      // Send Outlook resolution mail notification (no internal portal Mail push)
      if (nextStatus === 'RESOLVED') {
        try {
          const dueStr = task.dueDate ? format(new Date(task.dueDate), 'dd MMM yyyy, hh:mm a') : 'No Due Date';
          const deptName = task.department?.name || 'General';
          const assigneeName = task.assignedTo?.name || 'Unassigned';
          const taggedUserName = target.taggedUserName;

          const hasPortalTaggedUser = Boolean(
            target.taggedUserId && !target.isExternal && !target.taggedUserId.startsWith('ext:')
          );

          let resolvedRecipientEmail = target.taggedUserEmail || null;
          if (!resolvedRecipientEmail && hasPortalTaggedUser) {
            const portalUser = await prisma.user.findUnique({
              where: { id: target.taggedUserId },
              select: { email: true }
            });
            resolvedRecipientEmail = portalUser?.email || null;
          }

          await dispatchBlockerOutlookEmail({
            reporterName: currentUserName,
            reporterEmail: currentUserEmail,
            recipientName: taggedUserName,
            recipientEmail: resolvedRecipientEmail,
            classification: target.type === 'BLOCKER' ? 'TASK BLOCKER' : 'TASK DEPENDENCY',
            isResolved: true,
            taskName: task.title,
            departmentName: deptName,
            assignedToName: assigneeName,
            dueDateFormatted: dueStr,
            reason: target.reason,
          });
        } catch (notifErr) {
          console.error('Failed to create blocker resolved mail notifications:', notifErr);
        }
      }

      await recordTaskHistory({
        taskId,
        taskTitle: task.title,
        departmentId: task.departmentId,
        userId: session.userId,
        userName: currentUserName,
        userRole: currentUserRole,
        action: 'TASK_EDITED',
        fieldName: 'blockers',
        details: `${target.type === 'BLOCKER' ? 'Blocker' : 'Dependency'} tagged on ${target.taggedUserName} marked as ${nextStatus} by ${currentUserName}`
      });

      return NextResponse.json({
        success: true,
        blockers: updatedBlockers,
        task: updatedTask
      });
    }

    if (action === 'DELETE') {
      if (!blockerId) {
        return NextResponse.json({ error: 'blockerId is required' }, { status: 400 });
      }

      const target = currentBlockers.find(b => b.id === blockerId);
      const updatedBlockers = currentBlockers.filter(b => b.id !== blockerId);
      const newDesc = encodeBlockersIntoDesc(task.description || '', updatedBlockers);

      const updatedTask = await prisma.task.update({
        where: { id: taskId },
        data: { description: newDesc }
      });

      if (target) {
        await recordTaskHistory({
          taskId,
          taskTitle: task.title,
          departmentId: task.departmentId,
          userId: session.userId,
          userName: currentUserName,
          userRole: currentUserRole,
          action: 'TASK_EDITED',
          fieldName: 'blockers',
          details: `${target.type === 'BLOCKER' ? 'Blocker' : 'Dependency'} tagged on ${target.taggedUserName} removed by ${currentUserName}`
        });
      }

      return NextResponse.json({
        success: true,
        blockers: updatedBlockers,
        task: updatedTask
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Error in task blockers POST:', error);
    return NextResponse.json({ error: error.message || 'Failed to update blockers' }, { status: 500 });
  }
}
