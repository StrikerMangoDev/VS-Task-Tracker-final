import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { syncPendingCheckInMailForToday } from '@/lib/attendance-alerts';
import { syncAutoCheckouts } from '@/lib/attendance-auto-checkout';
import {
  getIstDateString,
  getCalendarDayDiff,
  getIstAutoCheckoutMs,
  sanitizeBreaksForDate,
  sumNonWorkingBreakSeconds,
  isMeetingBreakType,
  formatIstTime,
  formatIstLongDate,
} from '@/lib/date/ist';
import { sendMeetingMomOutlookEmail, isDeliverableWorkEmail, type GraphMailResult } from '@/lib/microsoft-graph';
import { getOutlookMailTemplate, renderMailTemplateString } from '@/lib/outlook-mail-templates';
import { isValidCoordinatePair } from '@/lib/location';
import { reverseGeocodeLocation } from '@/lib/server-location';
import { getUserAttendanceSettings } from '@/lib/user-attendance-settings';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const LIVE_PORTAL_ACTIONS = new Set(['CHECK_IN', 'CHECK_OUT', 'START_BREAK', 'END_BREAK']);

function isTransientDbError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = (err as { message?: string })?.message || '';
  return (
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P1008' ||
    code === 'P1017' ||
    code === 'P2024' ||
    msg.includes("Can't reach database server") ||
    msg.includes('Timed out fetching a new connection') ||
    msg.includes('Connection terminated') ||
    msg.includes('Engine is not yet connected')
  );
}

function getTaskCutoffTime(startedAt: Date): Date {
  const cutoff = new Date(startedAt);
  if (startedAt.getHours() > 19 || (startedAt.getHours() === 19 && startedAt.getMinutes() >= 15)) {
    cutoff.setDate(cutoff.getDate() + 1);
  }
  cutoff.setHours(19, 15, 0, 0);
  return cutoff;
}

const PAUSED_BY_BREAK_TAG = 'PAUSED_BY_BREAK:1';

function stripBreakPausedTag(desc: string | null | undefined): string {
  return (desc || '')
    .replace(/\s*\|\s*PAUSED_BY_BREAK:1/g, '')
    .replace(/PAUSED_BY_BREAK:1\s*\|\s*/g, '')
    .replace(/PAUSED_BY_BREAK:1/g, '')
    .trim();
}

function appendBreakPausedTag(desc: string | null | undefined): string {
  const clean = stripBreakPausedTag(desc);
  return clean ? `${clean} | ${PAUSED_BY_BREAK_TAG}` : PAUSED_BY_BREAK_TAG;
}

async function withDbRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientDbError(err) || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 250 * attempt));
    }
  }
  throw lastErr;
}

function formatMeetingDurationLabel(durationSeconds: number): string {
  const safeSec = Math.max(0, Math.floor(durationSeconds));
  const hrs = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = safeSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    syncPendingCheckInMailForToday().catch(() => {});

    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month'); // e.g. "2026-10"
    const userId = searchParams.get('userId');
    const date = searchParams.get('date'); // e.g. "2026-10-13"

    const where: any = {};

    if (date) {
      where.date = date;
    } else if (month) {
      where.date = { startsWith: month };
    } else {
      // Default to current IST month if no filter passed, preventing heavy unbounded full table scans
      where.date = { startsWith: getIstDateString().slice(0, 7) };
    }

    // Role-based visibility
    const isManagerOrAdmin = ['ADMIN', 'CEO', 'DATA_ANALYST', 'SUPER_ADMIN', 'SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'TL'].includes(session.role);
    
    if (userId) {
      if (!isManagerOrAdmin && userId !== session.userId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      where.userId = userId;
    } else if (!isManagerOrAdmin) {
      // Regular team member can only query their own
      where.userId = session.userId;
    }

    const targetMonthPrefix = !date ? (month || getIstDateString().slice(0, 7)) : undefined;
    await syncAutoCheckouts({
      date: date || undefined,
      monthPrefix: targetMonthPrefix,
      userId: typeof where.userId === 'string' ? where.userId : undefined,
    }).catch((err) => console.error('Auto-checkout sync failed:', err));

    const findRecords = async () => {
      return prisma.attendance.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: { select: { name: true } },
              department: { select: { id: true, name: true } }
            }
          }
        },
        orderBy: { date: 'asc' }
      });
    };

    const rawRecords = await withDbRetry(findRecords);
    const records = rawRecords.map((r) => ({
      ...r,
      breaks: sanitizeBreaksForDate(
        Array.isArray(r.breaks) ? (r.breaks as Array<{ type?: string; startTime?: number | string | Date; endTime?: number | string | Date; durationSeconds?: number }>) : [],
        r.date
      ),
    }));

    return NextResponse.json(
      { attendances: records, serverDate: getIstDateString() },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
    );
  } catch (error: any) {
    console.error('Error fetching attendance:', error);
    return NextResponse.json({ error: 'Failed to fetch attendance' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    syncPendingCheckInMailForToday().catch(() => {});

    const body = await request.json();
    const { 
      userId, 
      date, 
      status: requestedStatus, 
      note, 
      checkInTime, 
      checkOutTime, 
      checkInLat,
      checkInLng,
      checkInAddress,
      checkOutLat,
      checkOutLng,
      checkOutAddress,
      isAutoCheckout,
      currentBreakType, 
      currentBreakStart, 
      mom,
      breaks,
      action 
    } = body;

    if (!userId || !date) {
      return NextResponse.json({ error: 'userId and date are required' }, { status: 400 });
    }

    // Find existing record (with transient DB retry)
    const existing = await withDbRetry(() =>
      prisma.attendance.findUnique({
        where: { userId_date: { userId, date } }
      })
    );

    const status = requestedStatus || existing?.status || (action === 'CHECK_IN' || checkInTime ? 'PRESENT' : 'ABSENT');

    if (!['PRESENT', 'HALF_DAY', 'ABSENT'].includes(status)) {
      return NextResponse.json({ error: 'Invalid status. Must be PRESENT, HALF_DAY, or ABSENT' }, { status: 400 });
    }

    // Get today's IST date string (YYYY-MM-DD)
    const todayStr = getIstDateString();
    const diffDays = getCalendarDayDiff(date, todayStr);
    if (diffDays === null) {
      return NextResponse.json({ error: 'Invalid date format. Expected YYYY-MM-DD' }, { status: 400 });
    }
    const isLivePortalAction = typeof action === 'string' && LIVE_PORTAL_ACTIONS.has(action);

    // Permissions
    const isManagerOrAdmin = ['ADMIN', 'CEO', 'DATA_ANALYST', 'SUPER_ADMIN', 'SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'TL'].includes(session.role);

    // RULE 1: Past dates can only be regularized/marked by Managers & Admin
    // Never block active workday actions (check-in / break / check-out) due to server/client clock drift.
    if (diffDays < 0 && !isManagerOrAdmin && !(isLivePortalAction && diffDays >= -30)) {
      return NextResponse.json({ 
        error: 'Past attendance cannot be edited by team members. Only managers and admin can regularize past dates.' 
      }, { status: 400 });
    }

    // RULE 2: Future dates can only be marked as ABSENT (Leave) or HALF_DAY (Half Day Leave)
    // Live portal actions (check-in / break / check-out) must not fail when server OS clock lags behind real IST date.
    const maxFutureDaysAllowed = isLivePortalAction ? 30 : 0;
    if (diffDays > maxFutureDaysAllowed && status === 'PRESENT') {
      return NextResponse.json({ 
        error: 'Cannot mark Present for future dates. You can only apply/mark Absent (Leave) or Half Day.' 
      }, { status: 400 });
    }

    // RULE 3: Team member can only mark for themselves. Managers / Admin can mark for anyone.
    if (!isManagerOrAdmin && userId !== session.userId) {
      return NextResponse.json({ 
        error: 'You can only mark your own attendance.' 
      }, { status: 403 });
    }

    const updateData: any = {
      status,
      markedById: session.userId,
      note: note !== undefined ? (note || null) : existing?.note || null
    };

    const createData: any = {
      userId,
      date,
      status,
      markedById: session.userId,
      note: note || null
    };

    const isPast = date < todayStr;
    const defaultPastIn = new Date(`${date}T04:30:00.000Z`); // 10:00 AM IST
    const defaultPastOut = new Date(`${date}T13:40:00.000Z`); // 07:10 PM IST
    const defaultHalfDayOut = new Date(`${date}T08:30:00.000Z`); // 02:00 PM IST
    const defaultPastBreaks = [
      {
        type: 'Lunch Break',
        startTime: new Date(`${date}T08:00:00.000Z`).getTime(),
        endTime: new Date(`${date}T08:30:00.000Z`).getTime(),
        durationSeconds: 1800
      }
    ];

    let completedMeetingInfo: {
      startMs: number;
      endMs: number;
      durationSeconds: number;
      mom: string;
    } | null = null;

    if (action === 'CHECK_OUT') {
      const serverNow = new Date();
      if (isAutoCheckout && !existing?.checkInTime) {
        return NextResponse.json(
          { error: 'Cannot auto check-out without an active check-in for this date.' },
          { status: 400 }
        );
      }

      const parsedOutLat = checkOutLat !== undefined && checkOutLat !== null ? Number(checkOutLat) : null;
      const parsedOutLng = checkOutLng !== undefined && checkOutLng !== null ? Number(checkOutLng) : null;
      const hasValidOutLoc = isValidCoordinatePair(parsedOutLat, parsedOutLng);

      if (!isAutoCheckout && !hasValidOutLoc) {
        return NextResponse.json(
          { error: 'Location access is required to check out. Please allow browser location and try again.' },
          { status: 400 }
        );
      }

      if (hasValidOutLoc) {
        const resolvedOutAddress =
          typeof checkOutAddress === 'string' && checkOutAddress.trim()
            ? checkOutAddress.trim()
            : await reverseGeocodeLocation(parsedOutLat!, parsedOutLng!);
        createData.checkOutLat = parsedOutLat;
        createData.checkOutLng = parsedOutLng;
        createData.checkOutAddress = resolvedOutAddress;
        updateData.checkOutLat = parsedOutLat;
        updateData.checkOutLng = parsedOutLng;
        updateData.checkOutAddress = resolvedOutAddress;
      }

      let cTime: Date;
      if (existing?.checkInTime) {
        cTime = new Date(existing.checkInTime);
      } else if (checkInTime) {
        cTime = new Date(checkInTime);
        createData.checkInTime = cTime;
        updateData.checkInTime = cTime;
      } else {
        cTime = existing?.createdAt ? new Date(existing.createdAt) : serverNow;
        createData.checkInTime = cTime;
        updateData.checkInTime = cTime;
      }

      const coTime = isAutoCheckout
        ? new Date(Math.max(cTime.getTime(), getIstAutoCheckoutMs(date)))
        : serverNow;
      createData.checkOutTime = coTime;
      updateData.checkOutTime = coTime;
      createData.currentBreakType = null;
      updateData.currentBreakType = null;
      createData.currentBreakStart = null;
      updateData.currentBreakStart = null;

      // Authoritative break calculation: start from existing DB breaks and close any open break using coTime
      const rawBreaks: Array<{ type: string; startTime: number; endTime?: number; durationSeconds: number; mom?: string; countsAsWorkingTime?: boolean }> = Array.isArray(existing?.breaks)
        ? [...(existing.breaks as Array<{ type: string; startTime: number; endTime?: number; durationSeconds: number; mom?: string; countsAsWorkingTime?: boolean }>)]
        : (isAutoCheckout && Array.isArray(breaks) ? [...breaks] : []);
      const allBreaks = sanitizeBreaksForDate(rawBreaks, date);

      if (existing?.currentBreakStart) {
        const openStartMs = new Date(existing.currentBreakStart).getTime();
        if (getIstDateString(new Date(openStartMs)) === date) {
          const cappedEndMs = Math.max(openStartMs, coTime.getTime());
          const durSec = Math.max(0, Math.floor((cappedEndMs - openStartMs) / 1000));
          const openType = existing.currentBreakType || 'Break';
          allBreaks.push({
            type: openType,
            startTime: openStartMs,
            endTime: cappedEndMs,
            durationSeconds: durSec,
            ...(isMeetingBreakType(openType) ? { countsAsWorkingTime: true } : {}),
          });
        }
      }

      createData.breaks = allBreaks;
      updateData.breaks = allBreaks;

      // Calculate working time: (checkOut - checkIn) minus non-working breaks (Meeting counts as working time)
      const totalBreaksSec = sumNonWorkingBreakSeconds(allBreaks);
      const workingSec = Math.max(0, Math.floor((coTime.getTime() - cTime.getTime()) / 1000) - totalBreaksSec);

      // 6.5 hours = 6.5 * 3600 = 23400 seconds
      const finalStatus = workingSec >= 6.5 * 3600 ? 'PRESENT' : 'HALF_DAY';
      createData.status = finalStatus;
      updateData.status = finalStatus;
    } else if (action === 'CHECK_IN') {
      const serverNow = new Date();
      const hasActiveCheckIn = Boolean(
        existing?.checkInTime && !existing?.checkOutTime && existing?.status !== 'ABSENT'
      );
      const isReCheckIn = Boolean(
        existing?.checkInTime && existing?.checkOutTime && existing?.status !== 'ABSENT'
      );
      const parsedInLat = checkInLat !== undefined && checkInLat !== null ? Number(checkInLat) : null;
      const parsedInLng = checkInLng !== undefined && checkInLng !== null ? Number(checkInLng) : null;
      const hasValidInLoc = isValidCoordinatePair(parsedInLat, parsedInLng);

      if (!hasActiveCheckIn && !hasValidInLoc) {
        return NextResponse.json(
          { error: 'Location access is required to check in. Please allow browser location and try again.' },
          { status: 400 }
        );
      }

      // Preserve the original morning checkInTime on same-day Re-Check-In so work timer continues from checkout
      const cTime = (hasActiveCheckIn || isReCheckIn) ? new Date(existing!.checkInTime!) : serverNow;
      createData.checkInTime = cTime;
      updateData.checkInTime = cTime;
      createData.status = 'PRESENT';
      updateData.status = 'PRESENT';
      createData.checkOutTime = null;
      updateData.checkOutTime = null; // Clear checkOutTime on re-check-in
      createData.checkOutLat = null;
      updateData.checkOutLat = null;
      createData.checkOutLng = null;
      updateData.checkOutLng = null;
      createData.checkOutAddress = null;
      updateData.checkOutAddress = null;

      if (!hasActiveCheckIn && hasValidInLoc && !existing?.checkInLat) {
        const resolvedInAddress =
          typeof checkInAddress === 'string' && checkInAddress.trim()
            ? checkInAddress.trim()
            : await reverseGeocodeLocation(parsedInLat!, parsedInLng!);
        createData.checkInLat = parsedInLat;
        createData.checkInLng = parsedInLng;
        createData.checkInAddress = resolvedInAddress;
        updateData.checkInLat = parsedInLat;
        updateData.checkInLng = parsedInLng;
        updateData.checkInAddress = resolvedInAddress;
      }

      if (!hasActiveCheckIn) {
        createData.currentBreakType = null;
        updateData.currentBreakType = null;
        createData.currentBreakStart = null;
        updateData.currentBreakStart = null;
        const cleanExistingBreaks: Array<{
          type: string;
          startTime: number;
          endTime?: number;
          durationSeconds?: number;
          mom?: string;
          countsAsWorkingTime?: boolean;
          isCheckoutGap?: boolean;
        }> = existing?.checkInTime && existing.status !== 'ABSENT' && Array.isArray(existing.breaks)
          ? [...sanitizeBreaksForDate(existing.breaks as Array<{ type: string; startTime: number }>, date)]
          : [];

        // Record the exact checked-out interval [prevCheckOut, reCheckIn] so the live timer resumes at the exact checkout seconds
        if (isReCheckIn && existing?.checkOutTime) {
          const prevOutMs = new Date(existing.checkOutTime).getTime();
          const nowMs = serverNow.getTime();
          if (!Number.isNaN(prevOutMs) && prevOutMs >= cTime.getTime() && nowMs > prevOutMs) {
            const prevElapsedSec = Math.max(0, Math.floor((prevOutMs - cTime.getTime()) / 1000));
            const nowElapsedSec = Math.max(0, Math.floor((nowMs - cTime.getTime()) / 1000));
            const gapDurationSec = Math.max(0, nowElapsedSec - prevElapsedSec);
            if (gapDurationSec > 0) {
              cleanExistingBreaks.push({
                type: 'Check-Out Pause',
                startTime: prevOutMs,
                endTime: nowMs,
                durationSeconds: gapDurationSec,
                countsAsWorkingTime: false,
                isCheckoutGap: true,
              });
            }
          }
        }

        createData.breaks = cleanExistingBreaks;
        updateData.breaks = cleanExistingBreaks;
      }
    } else if (action === 'START_BREAK') {
      const requestedTypeLower =
        typeof currentBreakType === 'string' ? currentBreakType.trim().toLowerCase() : '';
      if (requestedTypeLower === 'auto break') {
        const userSettings = await getUserAttendanceSettings(session.userId);
        if (!userSettings.autoBreakEnabled) {
          return NextResponse.json(
            { error: 'Auto Break is disabled for this user.' },
            { status: 403 }
          );
        }
      }
      const serverNow = new Date();
      createData.status = 'PRESENT';
      updateData.status = 'PRESENT';
      if (!existing?.checkInTime) {
        createData.checkInTime = serverNow;
        updateData.checkInTime = serverNow;
      }
      let parsedRequestedBreakStart: Date | null = null;
      if (currentBreakStart) {
        const candidate = new Date(currentBreakStart);
        if (
          !Number.isNaN(candidate.getTime()) &&
          getIstDateString(candidate) === date &&
          candidate.getTime() <= serverNow.getTime()
        ) {
          const refCheckIn = existing?.checkInTime ? new Date(existing.checkInTime).getTime() : 0;
          if (!refCheckIn || candidate.getTime() >= refCheckIn) {
            parsedRequestedBreakStart = candidate;
          }
        }
      }
      const nextBreakType = existing?.currentBreakStart
        ? (existing.currentBreakType || currentBreakType || 'Break')
        : (currentBreakType || 'Break');
      const nextBreakStart = existing?.currentBreakStart
        ? new Date(existing.currentBreakStart)
        : (parsedRequestedBreakStart || serverNow);
      createData.currentBreakType = nextBreakType;
      updateData.currentBreakType = nextBreakType;
      createData.currentBreakStart = nextBreakStart;
      updateData.currentBreakStart = nextBreakStart;
    } else if (action === 'END_BREAK') {
      const serverNow = new Date();
      createData.status = 'PRESENT';
      updateData.status = 'PRESENT';
      if (!existing?.checkInTime) {
        createData.checkInTime = serverNow;
        updateData.checkInTime = serverNow;
      }

      const existingBreakType = typeof existing?.currentBreakType === 'string' ? existing.currentBreakType.trim() : '';
      const requestedBreakType = typeof currentBreakType === 'string' ? currentBreakType.trim() : '';
      const resolvedBreakType =
        requestedBreakType && requestedBreakType.toLowerCase() !== 'auto break'
          ? requestedBreakType
          : (existingBreakType || 'Break');
      const trimmedMom = typeof mom === 'string' ? mom.trim() : '';
      const isMeeting = isMeetingBreakType(resolvedBreakType);
      if (isMeeting && !trimmedMom) {
        return NextResponse.json(
          { error: 'Minutes of Meeting (MOM) is required for a Meeting break.' },
          { status: 400 }
        );
      }

      const rawPrevBreaks: Array<{
        type: string;
        startTime: number;
        endTime?: number;
        durationSeconds: number;
        mom?: string;
        countsAsWorkingTime?: boolean;
      }> = Array.isArray(existing?.breaks)
        ? [...(existing.breaks as Array<{ type: string; startTime: number; endTime?: number; durationSeconds: number; mom?: string; countsAsWorkingTime?: boolean }>)]
        : [];
      const nextBreaks = sanitizeBreaksForDate(rawPrevBreaks, date);

      const activeBreakStart = existing?.currentBreakStart
        ? new Date(existing.currentBreakStart)
        : (currentBreakStart ? new Date(currentBreakStart) : null);

      if (activeBreakStart && !Number.isNaN(activeBreakStart.getTime())) {
        const startMs = activeBreakStart.getTime();
        const endMs = Math.max(startMs, serverNow.getTime());
        const durationSeconds = Math.max(0, Math.floor((endMs - startMs) / 1000));
        const newBreak = {
          type: resolvedBreakType,
          startTime: startMs,
          endTime: endMs,
          durationSeconds,
          ...(isMeeting ? { mom: trimmedMom, countsAsWorkingTime: true } : {}),
        };
        if (sanitizeBreaksForDate([newBreak], date).length > 0) {
          nextBreaks.push(newBreak);
        }
        if (isMeeting) {
          completedMeetingInfo = {
            startMs,
            endMs,
            durationSeconds,
            mom: trimmedMom,
          };
        }
      }

      createData.breaks = nextBreaks;
      updateData.breaks = nextBreaks;
      createData.currentBreakType = null;
      updateData.currentBreakType = null;
      createData.currentBreakStart = null;
      updateData.currentBreakStart = null;
    } else if (requestedStatus === 'ABSENT' && !action) {
      // Explicitly marked absent by manager/admin or user
      createData.status = 'ABSENT';
      updateData.status = 'ABSENT';
      updateData.checkInTime = null;
      updateData.checkOutTime = null;
      updateData.currentBreakType = null;
      updateData.currentBreakStart = null;
      updateData.breaks = [];
    } else if (status === 'PRESENT' && !existing?.checkInTime && !checkInTime) {
      const inTime = isPast ? defaultPastIn : new Date();
      createData.checkInTime = inTime;
      updateData.checkInTime = inTime;
      if (isPast && !existing?.checkOutTime && checkOutTime === undefined) {
        createData.checkOutTime = defaultPastOut;
        updateData.checkOutTime = defaultPastOut;
        if (!existing?.breaks || (Array.isArray(existing.breaks) && existing.breaks.length === 0)) {
          createData.breaks = defaultPastBreaks;
          updateData.breaks = defaultPastBreaks;
        }
      }
    } else if (status === 'HALF_DAY' && !existing?.checkInTime && !checkInTime) {
      const inTime = isPast ? defaultPastIn : new Date();
      createData.checkInTime = inTime;
      updateData.checkInTime = inTime;
      if (isPast && !existing?.checkOutTime && checkOutTime === undefined) {
        createData.checkOutTime = defaultHalfDayOut;
        updateData.checkOutTime = defaultHalfDayOut;
      }
    } else {
      // Direct updates (e.g. from table or bulk sync where action is not specified)
      if (checkInTime !== undefined) {
        const cTime = checkInTime ? new Date(checkInTime) : null;
        createData.checkInTime = cTime;
        updateData.checkInTime = cTime;
      }
      if (checkOutTime !== undefined) {
        const coTime = checkOutTime ? new Date(checkOutTime) : null;
        createData.checkOutTime = coTime;
        updateData.checkOutTime = coTime;
      }
    }

    if (!isLivePortalAction) {
      if (currentBreakType !== undefined) {
        createData.currentBreakType = currentBreakType;
        updateData.currentBreakType = currentBreakType;
      }

      if (currentBreakStart !== undefined) {
        const cbTime = currentBreakStart ? new Date(currentBreakStart) : null;
        createData.currentBreakStart = cbTime;
        updateData.currentBreakStart = cbTime;
      }

      if (breaks !== undefined) {
        createData.breaks = breaks;
        updateData.breaks = breaks;
      }
    }

    // Upsert attendance record and sync break-paused tasks atomically
    const { attendance, updatedTasks } = await withDbRetry(() =>
      prisma.$transaction(async (tx) => {
        const savedAttendance = await tx.attendance.upsert({
          where: {
            userId_date: {
              userId,
              date
            }
          },
          create: createData,
          update: updateData,
          include: {
            user: {
              select: { id: true, name: true, avatarUrl: true }
            }
          }
        });

        const changedTasks: Array<{
          id: string;
          status: string;
          startedAt: Date | null;
          timeSpent: number;
          description: string | null;
        }> = [];

        if (action === 'START_BREAK') {
          const runningTasks = await tx.task.findMany({
            where: {
              assignedToId: userId,
              status: 'IN_PROGRESS'
            },
            select: {
              id: true,
              startedAt: true,
              timeSpent: true,
              description: true
            }
          });

          const now = new Date();
          for (const task of runningTasks) {
            let extraTime = 0;
            if (task.startedAt) {
              const started = new Date(task.startedAt);
              const cutoff = getTaskCutoffTime(started);
              const effectiveEnd = now > cutoff ? cutoff : now;
              extraTime = Math.max(0, Math.floor((effectiveEnd.getTime() - started.getTime()) / 1000));
            }
            const updatedTask = await tx.task.update({
              where: { id: task.id },
              data: {
                status: 'PAUSED',
                startedAt: null,
                timeSpent: (task.timeSpent || 0) + extraTime,
                description: appendBreakPausedTag(task.description)
              },
              select: {
                id: true,
                status: true,
                startedAt: true,
                timeSpent: true,
                description: true
              }
            });
            changedTasks.push(updatedTask);
          }
        } else if (action === 'END_BREAK') {
          const breakPausedTasks = await tx.task.findMany({
            where: {
              assignedToId: userId,
              status: 'PAUSED',
              description: { contains: PAUSED_BY_BREAK_TAG }
            },
            select: {
              id: true,
              description: true
            }
          });

          const now = new Date();
          for (const task of breakPausedTasks) {
            const updatedTask = await tx.task.update({
              where: { id: task.id },
              data: {
                status: 'IN_PROGRESS',
                startedAt: now,
                description: stripBreakPausedTag(task.description)
              },
              select: {
                id: true,
                status: true,
                startedAt: true,
                timeSpent: true,
                description: true
              }
            });
            changedTasks.push(updatedTask);
          }
        } else if (action === 'CHECK_OUT') {
          // Clear break-paused markers on checkout so old tasks don't auto-resume later
          const leftoverBreakPaused = await tx.task.findMany({
            where: {
              assignedToId: userId,
              status: 'PAUSED',
              description: { contains: PAUSED_BY_BREAK_TAG }
            },
            select: {
              id: true,
              description: true
            }
          });

          for (const task of leftoverBreakPaused) {
            const updatedTask = await tx.task.update({
              where: { id: task.id },
              data: {
                description: stripBreakPausedTag(task.description)
              },
              select: {
                id: true,
                status: true,
                startedAt: true,
                timeSpent: true,
                description: true
              }
            });
            changedTasks.push(updatedTask);
          }
        }

        return { attendance: savedAttendance, updatedTasks: changedTasks };
      })
    );

    let meetingMailResult: GraphMailResult | null = null;
    if (completedMeetingInfo) {
      try {
        const [employee, mailConfig] = await Promise.all([
          prisma.user.findUnique({
            where: { id: userId },
            select: {
              name: true,
              email: true,
              department: { select: { name: true } },
              manager: { select: { name: true, email: true } },
            },
          }),
          getOutlookMailTemplate('MEETING_MOM'),
        ]);

        const managerEmail = employee?.manager?.email || '';
        const hasValidManagerEmail = isDeliverableWorkEmail(managerEmail);
        const primaryTo = hasValidManagerEmail ? managerEmail : (mailConfig.toEmails[0] || '');

        if (mailConfig.isEnabled && employee && primaryTo) {
          const meetingDateLabel = formatIstLongDate(new Date(completedMeetingInfo.startMs));
          const meetingTimeRange = `${formatIstTime(new Date(completedMeetingInfo.startMs))} – ${formatIstTime(new Date(completedMeetingInfo.endMs))} IST`;
          const meetingDurationLabel = formatMeetingDurationLabel(completedMeetingInfo.durationSeconds);
          const origin =
            request.headers.get('origin') ||
            process.env.NEXT_PUBLIC_APP_URL ||
            'https://dailyworkportal.mangotreetechnology.com';
          const portalUrl = `${origin.replace(/\/$/, '')}/attendance`;
          const managerName = employee.manager?.name || 'Reporting Manager';
          const deptName = employee.department?.name || 'General';

          const vars: Record<string, string> = {
            '{{User Name}}': employee.name || 'Team Member',
            '{{User Email}}': employee.email || '',
            '{{Department}}': deptName,
            '{{Manager Name}}': managerName,
            '{{Meeting Date}}': meetingDateLabel,
            '{{Meeting Time}}': meetingTimeRange,
            '{{Meeting Duration}}': meetingDurationLabel,
            '{{MOM}}': completedMeetingInfo.mom,
            '{{Portal Link}}': portalUrl,
          };

          const senderEmail =
            mailConfig.fromMode === 'APPLICANT' && isDeliverableWorkEmail(employee.email)
              ? employee.email
              : mailConfig.fromEmail;

          meetingMailResult = await sendMeetingMomOutlookEmail({
            senderEmail,
            fallbackSenderEmail: mailConfig.fromEmail,
            employeeName: employee.name || 'Team Member',
            employeeEmail: employee.email || '',
            departmentName: deptName,
            managerEmail: primaryTo,
            managerName,
            extraToEmails: hasValidManagerEmail ? mailConfig.toEmails : mailConfig.toEmails.slice(1),
            ccEmails: mailConfig.ccEmails,
            meetingDate: meetingDateLabel,
            meetingTimeRange,
            meetingDurationLabel,
            mom: completedMeetingInfo.mom,
            portalUrl,
            subjectOverride: renderMailTemplateString(mailConfig.subject, vars),
            bodyTextOverride: renderMailTemplateString(mailConfig.bodyTemplate, vars),
          });
        } else if (mailConfig.isEnabled && employee && !primaryTo) {
          meetingMailResult = {
            sent: false,
            configured: true,
            error: 'No Reporting Manager email configured for this user.',
          };
        }
      } catch (mailErr) {
        console.error('Error sending Meeting MOM Outlook email:', mailErr);
      }
    }

    revalidatePath('/attendance');
    revalidatePath('/admin/departments');
    revalidatePath('/departments/my');

    return NextResponse.json({ 
      success: true, 
      attendance,
      updatedTasks,
      meetingMailResult,
      message: 'Attendance recorded successfully' 
    });
  } catch (error: any) {
    console.error('Error saving attendance:', error);
    return NextResponse.json({ error: 'Failed to record attendance' }, { status: 500 });
  }
}
