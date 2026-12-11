import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { format } from 'date-fns';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const allowedRoles = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'MANAGER', 'TL', 'ADMIN', 'CEO', 'SUPER_ADMIN', 'SUPERADMIN', 'DATA_ANALYST'];
    const isManagerOrAdmin = allowedRoles.includes(session.role);

    if (!isManagerOrAdmin) {
      return NextResponse.json({ error: 'Forbidden: Only managers and admins can view recurring tasks' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const departmentId = searchParams.get('departmentId');
    const includeReplaced = searchParams.get('includeReplaced') === 'true';

    const hasGlobalAccess = ['ADMIN', 'CEO', 'SUPER_ADMIN', 'SUPERADMIN', 'DATA_ANALYST'].includes(session.role);
    const isAdmin = session.role === 'ADMIN' || session.role === 'SUPER_ADMIN';

    const whereClause: any = {
      frequency: { in: ['DAILY', 'WEEKLY', 'MONTHLY'] },
      isSystem: false,
      NOT: [
        { title: { in: ['Daily Meeting', 'Team Report'] } }
      ]
    };

    if (departmentId && departmentId !== 'ALL') {
      whereClause.departmentId = departmentId;
    } else if (!hasGlobalAccess && session.role === 'SUPER_MANAGER') {
      const scope = await resolveExpandedUserDepartmentIds(session.userId);
      if (scope.allDepartmentIds.length > 0) {
        whereClause.departmentId = { in: scope.allDepartmentIds };
      }
    } else if (!hasGlobalAccess && session.departmentId) {
      // Find subdepartments if manager
      const subDepts = await prisma.department.findMany({
        where: { parentId: session.departmentId },
        select: { id: true }
      });
      const allowedDeptIds = [session.departmentId, ...subDepts.map(d => d.id)];
      whereClause.departmentId = { in: allowedDeptIds };
    }

    const rawTasks = await prisma.task.findMany({
      where: whereClause,
      include: {
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true
          }
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        department: {
          select: {
            id: true,
            name: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const recurringTasks = rawTasks.map((t: any) => {
      const desc = t.description || '';
      
      const typeMatch = desc.match(/TYPE:([^|]+)/);
      const nameMatch = desc.match(/NAME:([^|]+)/);
      const assignByMatch = desc.match(/ASSIGNED_BY:([^|]+)/);
      const targetMatch = desc.match(/TARGET:(\d+)/);
      const timelineMatch = desc.match(/TIMELINE:([^|]+)/);
      const weekDaysMatch = desc.match(/WEEK_DAYS:([^|]+)/);
      const monthStartMatch = desc.match(/MONTH_START_DAY:(\d+)/);
      const monthEndMatch = desc.match(/MONTH_END_DAY:(\d+)/);
      const stoppedMatch = desc.match(/STOPPED_FROM:([^|\s]+)/);
      const replacedByMatch = desc.match(/REPLACED_BY:([^|\s]+)/);

      const taskType = typeMatch ? typeMatch[1].trim() : 'Task';
      const taskName = nameMatch ? nameMatch[1].trim() : t.title;
      const assignBy = assignByMatch ? assignByMatch[1].trim() : (t.createdBy?.name || 'Manager');
      const target = targetMatch ? parseInt(targetMatch[1], 10) : 0;
      const timelineType = timelineMatch ? timelineMatch[1].trim() : t.frequency;
      const weekDays = weekDaysMatch ? weekDaysMatch[1].split(',').map((s: string) => s.trim().toUpperCase()) : [];
      const monthStartDay = monthStartMatch ? parseInt(monthStartMatch[1], 10) : 1;
      const monthEndDay = monthEndMatch ? parseInt(monthEndMatch[1], 10) : monthStartDay;
      const stoppedFrom = stoppedMatch ? stoppedMatch[1].trim() : null;
      const replacedBy = replacedByMatch ? replacedByMatch[1].trim() : null;
      const isReplaced = Boolean(replacedBy);

      // Check if task is stopped / inactive
      let isStopped = Boolean(stoppedFrom);
      let effectiveStopDate = stoppedFrom;
      if (t.dueDate) {
        const dueStr = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(t.dueDate));
        if (dueStr < todayStr || isStopped) {
          isStopped = true;
          if (!effectiveStopDate) {
            const nextDay = new Date(t.dueDate);
            nextDay.setDate(nextDay.getDate() + 1);
            effectiveStopDate = format(nextDay, 'yyyy-MM-dd');
          }
        }
      }

      const seriesParentMatch = desc.match(/RECURRING_PARENT:([^|\s]+)/);
      const seriesStartMatch = desc.match(/SERIES_START_DATE:(\d{4}-\d{2}-\d{2})/);
      const occDateMatch = desc.match(/OCCURRENCE_DATE:(\d{4}-\d{2}-\d{2})/);
      const seriesRootId = seriesParentMatch ? seriesParentMatch[1].trim() : t.id;
      const occurrenceDate = occDateMatch ? occDateMatch[1] : (t.startDate ? format(new Date(t.startDate), 'yyyy-MM-dd') : format(new Date(t.createdAt), 'yyyy-MM-dd'));

      return {
        id: t.id,
        seriesRootId,
        occurrenceDate,
        title: t.title,
        taskType,
        taskName,
        assignBy,
        target,
        frequency: timelineType,
        weekDays,
        monthStartDay,
        monthEndDay,
        priority: t.priority,
        status: t.status,
        startDate: seriesStartMatch ? seriesStartMatch[1] : (t.startDate ? format(new Date(t.startDate), 'yyyy-MM-dd') : format(new Date(t.createdAt), 'yyyy-MM-dd')),
        dueDate: t.dueDate ? format(new Date(t.dueDate), 'yyyy-MM-dd') : null,
        createdAt: t.createdAt,
        isStopped,
        stoppedFrom: effectiveStopDate,
        isReplaced,
        replacedBy,
        assignedTo: t.assignedTo,
        createdBy: t.createdBy,
        department: t.department,
        description: t.description
      };
    }).filter((t) => (includeReplaced && isAdmin) || !t.isReplaced);

    // Deduplicate multi-day occurrence rows per recurring series, showing the latest occurrence
    const latestBySeries = new Map<string, (typeof recurringTasks)[number]>();
    for (const item of recurringTasks) {
      const key = item.isReplaced ? `${item.seriesRootId}::replaced::${item.id}` : item.seriesRootId;
      const existing = latestBySeries.get(key);
      if (
        !existing ||
        item.occurrenceDate > existing.occurrenceDate ||
        (item.occurrenceDate === existing.occurrenceDate &&
          new Date(item.createdAt).getTime() > new Date(existing.createdAt).getTime())
      ) {
        latestBySeries.set(key, item);
      }
    }

    return NextResponse.json({ tasks: Array.from(latestBySeries.values()) });
  } catch (error) {
    console.error('Error fetching recurring tasks:', error);
    return NextResponse.json({ error: 'Failed to fetch recurring tasks' }, { status: 500 });
  }
}

