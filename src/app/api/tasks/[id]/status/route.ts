import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { recordTaskHistory } from '@/lib/task-history';
import { isPermanentSalesTodayReportTask } from '@/lib/sales-today-report';
import { isWebinarCalendarTask } from '@/lib/webinar-task-helpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function stripBreakPausedTag(desc: string | null | undefined): string {
  return (desc || '')
    .replace(/\s*\|\s*PAUSED_BY_BREAK:1/g, '')
    .replace(/PAUSED_BY_BREAK:1\s*\|\s*/g, '')
    .replace(/PAUSED_BY_BREAK:1/g, '')
    .trim();
}

function getCutoffTime(startedAt: Date): Date {
  const cutoff = new Date(startedAt);
  if (startedAt.getHours() > 19 || (startedAt.getHours() === 19 && startedAt.getMinutes() >= 15)) {
    cutoff.setDate(cutoff.getDate() + 1);
  }
  cutoff.setHours(19, 15, 0, 0);
  return cutoff;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { 
      action, remark, callAchieved, amountAchieved, achieved, changes,
      shortAchieved, longAchieved, postAchieved, carouselAchieved, bannerAchieved, thumbnailAchieved
    } = body;
    const { id: taskId } = await params;

    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (!task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    const isAssignee = task.assignedToId === session.userId;
    if (!isAssignee) {
      return NextResponse.json({ 
        error: 'Forbidden: Only the assigned team member can start, pause, complete, or fill achievements/remarks for this task.' 
      }, { status: 403 });
    }

    const currentUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { name: true, role: { select: { name: true } } }
    });
    const userName = currentUser?.name || 'User';
    const userRole = currentUser?.role?.name || session.role;

    const isSalesTodayReport = isPermanentSalesTodayReportTask(task);
    const isWebinarCalTask = isWebinarCalendarTask(task);

    if (action === 'SAVE_ACHIEVED') {
      const currentDesc = task.description || '';
      
      const cleanDesc = currentDesc
        .replace(/\s*\|\s*ACHIEVED:\d+/g, '')
        .replace(/\s*\|\s*ACHIEVED_CALL:\d+/g, '')
        .replace(/\s*\|\s*ACHIEVED_AMOUNT:\d+/g, '')
        .replace(/\s*\|\s*SHORT_ACHIEVED:\d+/g, '')
        .replace(/\s*\|\s*LONG_ACHIEVED:\d+/g, '')
        .replace(/\s*\|\s*POST_ACHIEVED:\d+/g, '')
        .replace(/\s*\|\s*CAROUSEL_ACHIEVED:\d+/g, '')
        .replace(/\s*\|\s*BANNER_ACHIEVED:\d+/g, '')
        .replace(/\s*\|\s*THUMBNAIL_ACHIEVED:\d+/g, '')
        .replace(/\s*\|\s*CHANGES:\d+/g, '')
        .replace(/\s*\|\s*IS_ACHIEVED_SAVED:(true|false)/g, '');

      const sVal = parseInt(shortAchieved as any, 10);
      const lVal = parseInt(longAchieved as any, 10);
      const pVal = parseInt(postAchieved as any, 10);
      const cVal = parseInt(carouselAchieved as any, 10);
      const thVal = parseInt(thumbnailAchieved as any, 10);
      const bVal = parseInt(bannerAchieved as any, 10);
      const changesParsed =
        changes !== undefined && changes !== null && changes !== ''
          ? Math.max(0, parseInt(String(changes), 10))
          : NaN;

      let calcTotal = achieved;
      if (calcTotal === undefined || calcTotal === null || calcTotal === '') {
        if (!isNaN(sVal) || !isNaN(lVal)) {
          calcTotal = (isNaN(sVal) ? 0 : sVal) + (isNaN(lVal) ? 0 : lVal);
        } else if (!isNaN(pVal) || !isNaN(cVal) || !isNaN(thVal) || !isNaN(bVal)) {
          calcTotal = (isNaN(pVal) ? 0 : pVal) + (isNaN(cVal) ? 0 : cVal) + (isNaN(thVal) ? 0 : thVal) + (isNaN(bVal) ? 0 : bVal);
        }
      }

      const achVal = parseInt((calcTotal ?? callAchieved) as any, 10);
      const callVal =
        callAchieved !== undefined && callAchieved !== null && callAchieved !== ''
          ? parseInt(callAchieved as any, 10)
          : NaN;
      const amtVal = parseInt(amountAchieved as any, 10);

      const achTag = !isNaN(achVal) ? ` | ACHIEVED:${achVal}` : '';
      const callTag = !isNaN(callVal) ? ` | ACHIEVED_CALL:${callVal}` : '';
      const amtTag = !isNaN(amtVal) ? ` | ACHIEVED_AMOUNT:${amtVal}` : '';
      const sTag = !isNaN(sVal) ? ` | SHORT_ACHIEVED:${sVal}` : '';
      const lTag = !isNaN(lVal) ? ` | LONG_ACHIEVED:${lVal}` : '';
      const pTag = !isNaN(pVal) ? ` | POST_ACHIEVED:${pVal}` : '';
      const cTag = !isNaN(cVal) ? ` | CAROUSEL_ACHIEVED:${cVal}` : '';
      const thTag = !isNaN(thVal) ? ` | THUMBNAIL_ACHIEVED:${thVal}` : '';
      const bTag = !isNaN(bVal) ? ` | BANNER_ACHIEVED:${bVal}` : '';
      const changesTag = !isNaN(changesParsed) ? ` | CHANGES:${changesParsed}` : '';
      const savedTag = ` | IS_ACHIEVED_SAVED:true`;

      const updated = await withDbRetry(() =>
        prisma.task.update({
          where: { id: taskId },
          data: {
            description: `${cleanDesc}${achTag}${callTag}${amtTag}${sTag}${lTag}${pTag}${cTag}${thTag}${bTag}${changesTag}${savedTag}`,
            completionRemark: remark !== undefined ? (remark || null) : (task.completionRemark || null),
            ...(isSalesTodayReport && task.status !== 'COMPLETED' && task.status !== 'VERIFIED'
              ? {
                  status: 'COMPLETED',
                  completedAt: task.completedAt || new Date(),
                  startedAt: null,
                }
              : {}),
          }
        })
      );

      await recordTaskHistory({
        taskId,
        taskTitle: task.title,
        departmentId: task.departmentId,
        userId: session.userId,
        userName,
        userRole,
        action: 'ACHIEVED_UPDATED',
        details: isSalesTodayReport
          ? `Sales Today Report saved by ${userName} (Calls: ${!isNaN(callVal) ? callVal : 0}, Amount: ₹${!isNaN(amtVal) ? amtVal.toLocaleString('en-IN') : 0})`
          : `Achieved count/metrics saved by ${userName}`
      });

      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');
      revalidatePath('/settings');

      return NextResponse.json({ success: true, task: updated });
    }
    else if (isSalesTodayReport && (action === 'START' || action === 'PAUSE' || action === 'COMPLETE')) {
      return NextResponse.json(
        { error: 'Timer start/stop is disabled for the permanent "Today Report" task. Please fill Call Reached, Amount Reached & Remark and click Save.' },
        { status: 400 }
      );
    }
    else if (isWebinarCalTask && (action === 'START' || action === 'PAUSE' || action === 'COMPLETE')) {
      return NextResponse.json(
        { error: 'Timer start/stop is not needed for System (Webinar Calendar) tasks. Complete the checklist items directly.' },
        { status: 400 }
      );
    }
    else if (action === 'START') {
      if (task.status === 'IN_PROGRESS') {
        return NextResponse.json({ success: true, task });
      }

      const updated = await withDbRetry(() =>
        prisma.task.update({
          where: { id: taskId },
          data: {
            status: 'IN_PROGRESS',
            startedAt: new Date(),
            description: stripBreakPausedTag(task.description)
          }
        })
      );

      await recordTaskHistory({
        taskId,
        taskTitle: task.title,
        departmentId: task.departmentId,
        userId: session.userId,
        userName,
        userRole,
        action: 'STATUS_CHANGED',
        fieldName: 'status',
        oldValue: task.status,
        newValue: 'IN_PROGRESS',
        details: `Task started by ${userName}`
      });

      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');

      return NextResponse.json({ success: true, task: updated });
    } 
    else if (action === 'PAUSE') {
      if (task.status === 'PAUSED') {
        return NextResponse.json({ success: true, task });
      }

      let extraTime = 0;
      if (task.startedAt) {
        const started = new Date(task.startedAt);
        const cutoff = getCutoffTime(started);
        const effectiveEnd = new Date() > cutoff ? cutoff : new Date();
        extraTime = Math.max(0, Math.floor((effectiveEnd.getTime() - started.getTime()) / 1000));
      }
      
      const updated = await withDbRetry(() =>
        prisma.task.update({
          where: { id: taskId },
          data: {
            status: 'PAUSED',
            startedAt: null,
            timeSpent: (task.timeSpent || 0) + extraTime,
            description: stripBreakPausedTag(task.description)
          }
        })
      );

      await recordTaskHistory({
        taskId,
        taskTitle: task.title,
        departmentId: task.departmentId,
        userId: session.userId,
        userName,
        userRole,
        action: 'STATUS_CHANGED',
        fieldName: 'status',
        oldValue: task.status,
        newValue: 'PAUSED',
        details: `Task paused by ${userName}`
      });

      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');

      return NextResponse.json({ success: true, task: updated });
    }
    else if (action === 'COMPLETE') {
      if (task.status === 'COMPLETED') {
        return NextResponse.json({ success: true, task });
      }
      let extraTime = 0;
      if (task.startedAt) {
        const started = new Date(task.startedAt);
        const cutoff = getCutoffTime(started);
        const effectiveEnd = new Date() > cutoff ? cutoff : new Date();
        extraTime = Math.max(0, Math.floor((effectiveEnd.getTime() - started.getTime()) / 1000));
      }
      
      const updated = await withDbRetry(() =>
        prisma.task.update({
          where: { id: taskId },
          data: {
            status: 'COMPLETED',
            completedAt: new Date(),
            startedAt: null,
            timeSpent: (task.timeSpent || 0) + extraTime,
            completionRemark: remark || task.completionRemark || null,
            description: stripBreakPausedTag(task.description)
          }
        })
      );

      await recordTaskHistory({
        taskId,
        taskTitle: task.title,
        departmentId: task.departmentId,
        userId: session.userId,
        userName,
        userRole,
        action: 'STATUS_CHANGED',
        fieldName: 'status',
        oldValue: task.status,
        newValue: 'COMPLETED',
        details: `Task marked Completed by ${userName}${remark ? ` (Remark: "${remark}")` : ''}`
      });

      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');

      return NextResponse.json({ success: true, task: updated });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('Error updating task status:', error);
    return NextResponse.json({ error: 'Failed to update task' }, { status: 500 });
  }
}
