import { NextResponse } from 'next/server';
import { syncPendingCheckInMailForToday } from '@/lib/attendance-alerts';
import { syncOverdueTaskOutlookEmails } from '@/lib/overdue-task-alerts';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret?.trim()) {
    return NextResponse.json({ error: 'Attendance alert cron is not configured' }, { status: 503 });
  }
  if (request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const force = searchParams.get('force') === '1';
  const [result, overdueTaskResult] = await Promise.all([
    syncPendingCheckInMailForToday({ force }),
    syncOverdueTaskOutlookEmails({ force }),
  ]);
  return NextResponse.json({ success: true, ...result, overdueTaskResult });
}
