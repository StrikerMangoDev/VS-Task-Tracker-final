import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { recordTaskHistory } from '@/lib/task-history';
import { format } from 'date-fns';

export interface TaskBlocker {
  id: string;
  type: 'BLOCKER' | 'DEPENDENCY';
  taggedUserId: string;
  taggedUserName: string;
  taggedUserRole?: string;
  taggedUserDepartment?: string;
  taggedUserAvatar?: string | null;
  reason: string;
  status: 'OPEN' | 'RESOLVED';
  createdAt: string;
  createdById: string;
  createdByName: string;
  resolvedAt?: string | null;
  resolvedById?: string | null;
  resolvedByName?: string | null;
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
      select: { id: true, name: true, role: { select: { name: true } } }
    });
    const currentUserName = currentUser?.name || 'User';
    const currentUserRole = currentUser?.role?.name || session.role;

    const body = await request.json();
    const { action = 'ADD', type, taggedUserId, reason, blockerId } = body;

    const currentBlockers = decodeBlockersFromDesc(task.description || '');

    if (action === 'ADD') {
      if (!taggedUserId) {
        return NextResponse.json({ error: 'Please select a team member to tag' }, { status: 400 });
      }
      if (!reason || !reason.trim()) {
        return NextResponse.json({ error: 'Please enter a reason/notes for this blocker/dependency' }, { status: 400 });
      }

      const taggedUser = await prisma.user.findUnique({
        where: { id: taggedUserId },
        select: {
          id: true,
          name: true,
          avatarUrl: true,
          role: { select: { name: true } },
          department: { select: { name: true } }
        }
      });

      if (!taggedUser) {
        return NextResponse.json({ error: 'Tagged user not found' }, { status: 404 });
      }

      const blockerType: 'BLOCKER' | 'DEPENDENCY' = type === 'DEPENDENCY' ? 'DEPENDENCY' : 'BLOCKER';

      const newBlocker: TaskBlocker = {
        id: crypto.randomUUID(),
        type: blockerType,
        taggedUserId: taggedUser.id,
        taggedUserName: taggedUser.name,
        taggedUserRole: taggedUser.role?.name || 'Member',
        taggedUserDepartment: taggedUser.department?.name || 'General',
        taggedUserAvatar: taggedUser.avatarUrl || null,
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

      // Send proper mail format notification to Tagged Member AND Leadership (CEO, Super Admin / Admin, Data Analyst)
      try {
        const leadershipUsers = await prisma.user.findMany({
          where: {
            role: {
              name: { in: ['CEO', 'ADMIN', 'SUPER_ADMIN', 'DATA_ANALYST'] }
            },
            status: 'ACTIVE'
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: { select: { name: true } }
          }
        });

        const batchId = crypto.randomUUID();
        const isBlocker = blockerType === 'BLOCKER';
        const mailTitle = `[${isBlocker ? '🛑 TASK BLOCKER' : '🔗 TASK DEPENDENCY'}] ${task.title}`;
        const dueStr = task.dueDate ? format(new Date(task.dueDate), 'dd MMM yyyy, hh:mm a') : 'No Due Date';
        const nowStr = format(new Date(), 'EEEE, dd MMM yyyy • hh:mm a');
        const deptName = task.department?.name || 'General';
        const assigneeName = task.assignedTo?.name || 'Unassigned';

        const mailBody = isBlocker
          ? `Dear Team,

A new Task Blocker 🛑 has been flagged on the portal by ${currentUserName} (${currentUserRole}).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📌 TASK OVERVIEW
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Task Title: ${task.title}
• Department: ${deptName}
• Assigned To: ${assigneeName}
• Due Date: ${dueStr}
• Priority: ${task.priority || 'HIGH'}
• Current Status: ${task.status}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🚨 BLOCKER DETAILS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Tagged Member: ${taggedUser.name} (${taggedUser.department?.name || 'General'} • ${taggedUser.role?.name || 'Member'})
• Classification: 🛑 BLOCKER (Work cannot proceed until resolved)
• Reported By: ${currentUserName} (${currentUserRole})
• Timestamp: ${nowStr}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
💬 REASON & NOTES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
"${reason.trim()}"

━━━━━━━━━━━━━━━━━━━━━━━━━━━
Action Required:
━━━━━━━━━━━━━━━━━━━━━━━━━━━

${taggedUser.name}, please coordinate with ${currentUserName} and share the required data so that work on this task can continue without further delay.

${currentUserName}, please coordinate with the concerned team member and update the task once the blocker is resolved.


Management is also informed for visibility and follow-up.
Regards,
Vastu Shikhar Team`
          : `Dear Team,

A new Task Dependency 🔗 has been flagged on the portal by ${currentUserName} (${currentUserRole}).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📌 TASK OVERVIEW
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Task Title: ${task.title}
• Department: ${deptName}
• Assigned To: ${assigneeName}
• Due Date: ${dueStr}
• Priority: ${task.priority || 'HIGH'}
• Current Status: ${task.status}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🚨 DEPENDENCY DETAILS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Tagged Member: ${taggedUser.name} (${taggedUser.department?.name || 'General'} • ${taggedUser.role?.name || 'Member'})
• Classification: 🔗 DEPENDENCY (Waiting on input/deliverable/approval)
• Reported By: ${currentUserName} (${currentUserRole})
• Timestamp: ${nowStr}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
💬 REASON & NOTES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
"${reason.trim()}"

━━━━━━━━━━━━━━━━━━━━━━━━━━━
Action Required:
━━━━━━━━━━━━━━━━━━━━━━━━━━━

${taggedUser.name}, please coordinate with ${currentUserName} and share the required data/updates so that work on this task can continue without further delay.

${currentUserName}, please coordinate with the concerned team member and update the task once the dependency is resolved.


Management is also informed for visibility and follow-up.
Regards,
Vastu Shikhar Team`;

        const toList = taggedUser.name;
        const ccList = leadershipUsers
          .filter(u => u.id !== taggedUser.id)
          .map(u => `${u.name} (${formatRoleName(u.role?.name)})`)
          .join(', ');

        const notificationRecords: any[] = [];

        // 1. Primary recipient: Tagged user
        notificationRecords.push({
          userId: taggedUser.id,
          senderId: session.userId,
          senderName: currentUserName,
          recipientName: taggedUser.name,
          toList,
          ccList: ccList || null,
          isCc: false,
          batchId,
          title: mailTitle,
          message: mailBody,
          isRead: false,
          isStarred: false
        });

        // 2. Leadership CC recipients: CEO, Super Admin, Data Analyst
        for (const leader of leadershipUsers) {
          if (leader.id !== taggedUser.id) {
            notificationRecords.push({
              userId: leader.id,
              senderId: session.userId,
              senderName: currentUserName,
              recipientName: leader.name,
              toList,
              ccList: ccList || null,
              isCc: true,
              batchId,
              title: mailTitle,
              message: mailBody,
              isRead: false,
              isStarred: false
            });
          }
        }

        if (notificationRecords.length > 0) {
          await prisma.notification.createMany({ data: notificationRecords });
        }
      } catch (notifErr) {
        console.error('Failed to create blocker mail notifications:', notifErr);
      }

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
        details: `${blockerType === 'BLOCKER' ? 'Blocker' : 'Dependency'} added by ${currentUserName} tagging ${taggedUser.name}. Reason: "${reason.trim()}"`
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

      // Send resolution mail notification to tagged member and leadership (CEO, Super Admin, Data Analyst)
      if (nextStatus === 'RESOLVED') {
        try {
          const leadershipUsers = await prisma.user.findMany({
            where: {
              role: {
                name: { in: ['CEO', 'ADMIN', 'SUPER_ADMIN', 'DATA_ANALYST'] }
              },
              status: 'ACTIVE'
            },
            select: {
              id: true,
              name: true,
              email: true,
              role: { select: { name: true } }
            }
          });

          const isBlocker = target.type === 'BLOCKER';
          const mailTitle = `[${isBlocker ? '✅ BLOCKER RESOLVED' : '✅ DEPENDENCY RESOLVED'}] ${task.title}`;
          const dueStr = task.dueDate ? format(new Date(task.dueDate), 'dd MMM yyyy, hh:mm a') : 'No Due Date';
          const nowStr = format(new Date(), 'EEEE, dd MMM yyyy • hh:mm a');
          const deptName = task.department?.name || 'General';
          const assigneeName = task.assignedTo?.name || 'Unassigned';
          const taggedUserName = target.taggedUserName;

          const mailBody = isBlocker
            ? `Dear Team,

Task Blocker 🛑 has been marked as RESOLVED on the portal by ${currentUserName} (${currentUserRole}). Work on this task can now continue.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📌 TASK OVERVIEW
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Task Title: ${task.title}
• Department: ${deptName}
• Assigned To: ${assigneeName}
• Due Date: ${dueStr}
• Priority: ${task.priority || 'HIGH'}
• Current Status: ${task.status}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
✅ RESOLUTION DETAILS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Previously Blocked By: ${taggedUserName} (${target.taggedUserDepartment || 'General'} • ${target.taggedUserRole || 'Member'})
• Classification: 🛑 BLOCKER (Resolved)
• Resolved By: ${currentUserName} (${currentUserRole})
• Timestamp: ${nowStr}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
💬 ORIGINAL REASON & NOTES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
"${target.reason}"

━━━━━━━━━━━━━━━━━━━━━━━━━━━
Action Required:
━━━━━━━━━━━━━━━━━━━━━━━━━━━

${assigneeName}, please proceed with the task as the blocker has been cleared.


Management is also informed for visibility and follow-up.
Regards,
Vastu Shikhar Team`
            : `Dear Team,

Task Dependency 🔗 has been marked as RESOLVED on the portal by ${currentUserName} (${currentUserRole}). Work on this task can now continue.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📌 TASK OVERVIEW
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Task Title: ${task.title}
• Department: ${deptName}
• Assigned To: ${assigneeName}
• Due Date: ${dueStr}
• Priority: ${task.priority || 'HIGH'}
• Current Status: ${task.status}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
✅ RESOLUTION DETAILS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Previously Dependent On: ${taggedUserName} (${target.taggedUserDepartment || 'General'} • ${target.taggedUserRole || 'Member'})
• Classification: 🔗 DEPENDENCY (Resolved)
• Resolved By: ${currentUserName} (${currentUserRole})
• Timestamp: ${nowStr}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
💬 ORIGINAL REASON & NOTES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
"${target.reason}"

━━━━━━━━━━━━━━━━━━━━━━━━━━━
Action Required:
━━━━━━━━━━━━━━━━━━━━━━━━━━━

${assigneeName}, please proceed with the task as the dependency has been resolved.


Management is also informed for visibility and follow-up.
Regards,
Vastu Shikhar Team`;

          const batchId = crypto.randomUUID();
          const toList = taggedUserName;
          const ccList = leadershipUsers
            .filter(u => u.id !== target.taggedUserId)
            .map(u => `${u.name} (${formatRoleName(u.role?.name)})`)
            .join(', ');

          const notificationRecords: any[] = [];

          // 1. Primary recipient: The tagged member
          notificationRecords.push({
            userId: target.taggedUserId,
            senderId: session.userId,
            senderName: currentUserName,
            recipientName: taggedUserName,
            toList,
            ccList: ccList || null,
            isCc: false,
            batchId,
            title: mailTitle,
            message: mailBody,
            isRead: false,
            isStarred: false
          });

          // 2. Task assignee (if different from tagged user and current user)
          if (task.assignedToId && task.assignedToId !== target.taggedUserId && task.assignedToId !== session.userId) {
            notificationRecords.push({
              userId: task.assignedToId,
              senderId: session.userId,
              senderName: currentUserName,
              recipientName: assigneeName,
              toList,
              ccList: ccList || null,
              isCc: false,
              batchId,
              title: mailTitle,
              message: mailBody,
              isRead: false,
              isStarred: false
            });
          }

          // 3. Leadership CC recipients: CEO, Super Admin, Data Analyst
          for (const leader of leadershipUsers) {
            if (leader.id !== target.taggedUserId && leader.id !== task.assignedToId) {
              notificationRecords.push({
                userId: leader.id,
                senderId: session.userId,
                senderName: currentUserName,
                recipientName: leader.name,
                toList,
                ccList: ccList || null,
                isCc: true,
                batchId,
                title: mailTitle,
                message: mailBody,
                isRead: false,
                isStarred: false
              });
            }
          }

          if (notificationRecords.length > 0) {
            await prisma.notification.createMany({ data: notificationRecords });
          }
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
