import { NextResponse } from 'next/server';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { getIstDateString } from '@/lib/date/ist';
import {
  SALES_TODAY_REPORT_TAG,
  ensureSalesTodayReportTasksForToday,
  parseSalesTodayReportMetrics,
} from '@/lib/sales-today-report';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Checks whether the currently authenticated user has a pending permanent Sales "Today Report"
 * task for today (IST) and whether the 06:45 PM IST mandatory prompt window has started.
 */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureSalesTodayReportTasksForToday().catch(() => {});

    const todayDateStr = getIstDateString();
    const promptAtMs = new Date(`${todayDateStr}T18:45:00+05:30`).getTime();
    const nowMs = Date.now();
    const isMandatoryTime = nowMs >= promptAtMs;
    const msUntilPrompt = Math.max(0, promptAtMs - nowMs);

    const todayTask = await withDbRetry(() =>
      prisma.task.findFirst({
        where: {
          assignedToId: session.userId,
          description: {
            contains: SALES_TODAY_REPORT_TAG,
          },
          AND: [
            {
              description: {
                contains: `OCCURRENCE_DATE:${todayDateStr}`,
              },
            },
          ],
        },
        select: {
          id: true,
          title: true,
          status: true,
          description: true,
          completionRemark: true,
          createdAt: true,
        },
      })
    );

    if (!todayTask) {
      return NextResponse.json(
        {
          hasTask: false,
          pending: false,
          isMandatoryTime,
          todayDate: todayDateStr,
          msUntilPrompt,
          task: null,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const metrics = parseSalesTodayReportMetrics(todayTask);
    const isCompleted = todayTask.status === 'COMPLETED' || todayTask.status === 'VERIFIED';
    const pending = !metrics.isSaved && !isCompleted;

    return NextResponse.json(
      {
        hasTask: true,
        pending,
        isMandatoryTime,
        todayDate: todayDateStr,
        msUntilPrompt: pending ? msUntilPrompt : 0,
        task: pending
          ? {
              id: todayTask.id,
              title: todayTask.title,
              status: todayTask.status,
              callReached: metrics.callReached,
              amountReached: metrics.amountReached,
              remark: metrics.remark,
            }
          : null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Error checking pending Sales Today Report:', error);
    return NextResponse.json(
      { error: 'Failed to check pending Sales Today Report' },
      { status: 500 }
    );
  }
}
