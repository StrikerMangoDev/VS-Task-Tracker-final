import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { format } from 'date-fns';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isManagerOrAdmin = ['ADMIN', 'CEO', 'SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'TL'].includes(session.role);
    if (!isManagerOrAdmin) {
      return NextResponse.json({ error: 'Only managers and admins can perform bulk attendance updates' }, { status: 403 });
    }

    const body = await request.json();
    const { date, records } = body;

    if (!date || !Array.isArray(records) || records.length === 0) {
      return NextResponse.json({ error: 'Date and valid records array are required' }, { status: 400 });
    }

    const todayStr = format(new Date(), 'yyyy-MM-dd');

    const isPast = date < todayStr;
    const isFuture = date > todayStr;
    const defaultPastIn = new Date(`${date}T04:30:00.000Z`); // 10:00 AM IST
    const defaultPastOut = new Date(`${date}T13:40:00.000Z`); // 07:10 PM IST
    const defaultPastBreaks = [
      {
        type: 'Lunch Break',
        startTime: new Date(`${date}T08:00:00.000Z`).getTime(),
        endTime: new Date(`${date}T08:30:00.000Z`).getTime(),
        durationSeconds: 1800
      }
    ];

    const upsertPromises: Prisma.PrismaPromise<unknown>[] = [];

    for (const item of records) {
      const { userId, status, note } = item;
      if (!userId || !status) continue;
      if (!['PRESENT', 'HALF_DAY', 'ABSENT'].includes(status)) continue;

      // RULE 2: Future date cannot be marked Present
      if (isFuture && status === 'PRESENT') {
        continue; // skip or ignore present for future
      }

      const now = new Date();
      const inTime = status === 'PRESENT' ? (isPast ? defaultPastIn : now) : null;
      const outTime = (status === 'PRESENT' && isPast) ? defaultPastOut : null;
      const breaksData = (status === 'PRESENT' && isPast) ? defaultPastBreaks : [];

      upsertPromises.push(
        prisma.attendance.upsert({
          where: {
            userId_date: {
              userId,
              date
            }
          },
          create: {
            userId,
            date,
            status,
            checkInTime: inTime,
            checkOutTime: outTime,
            breaks: breaksData,
            markedById: session.userId,
            note: note || (isPast ? 'Past date regularized by admin' : null)
          },
          update: {
            status,
            ...(status === 'PRESENT' ? { checkInTime: inTime, checkOutTime: outTime, breaks: breaksData } : {}),
            markedById: session.userId,
            note: note || (isPast ? 'Past date regularized by admin' : null)
          }
        })
      );
    }

    const results = await withDbRetry(() => prisma.$transaction(upsertPromises));

    revalidatePath('/attendance');
    revalidatePath('/admin/departments');
    revalidatePath('/departments/my');

    return NextResponse.json({ 
      success: true, 
      count: results.length,
      message: `Successfully updated attendance for ${results.length} members.` 
    });
  } catch (error: any) {
    console.error('Error in bulk attendance update:', error);
    return NextResponse.json({ error: 'Failed to update team attendance' }, { status: 500 });
  }
}
