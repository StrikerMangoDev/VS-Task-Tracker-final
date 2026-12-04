import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { isNoticeLiveNow } from '@/lib/notice-schedule';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NOTICE_ADMIN_ROLES = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO'];

const hhMmSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:MM format')
  .nullable()
  .or(z.literal(''))
  .optional();

const dateTimeStringSchema = z
  .string()
  .trim()
  .refine((val) => !val || !Number.isNaN(new Date(val).getTime()), 'Invalid date/time')
  .nullable()
  .or(z.literal(''))
  .optional();

const createNoticeSchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(1, 'Notice message cannot be empty')
      .max(500, 'Notice is too long (max 500 characters)'),
    isActive: z.boolean().optional().default(true),
    startsAt: dateTimeStringSchema,
    endsAt: dateTimeStringSchema,
    dailyStartTime: hhMmSchema,
    dailyEndTime: hhMmSchema,
  })
  .superRefine((val, ctx) => {
    if (val.startsAt && val.endsAt) {
      const s = new Date(val.startsAt).getTime();
      const e = new Date(val.endsAt).getTime();
      if (e <= s) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'End date & time must be after Start date & time',
          path: ['endsAt'],
        });
      }
    }
    const hasStart = Boolean(val.dailyStartTime?.trim());
    const hasEnd = Boolean(val.dailyEndTime?.trim());
    if (hasStart !== hasEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please provide both From Time and To Time for the daily time window',
        path: [hasStart ? 'dailyEndTime' : 'dailyStartTime'],
      });
    }
  });

const updateNoticeSchema = z
  .object({
    id: z.string().min(1, 'Notice ID is required'),
    message: z.string().trim().min(1, 'Notice message cannot be empty').max(500).optional(),
    isActive: z.boolean().optional(),
    startsAt: dateTimeStringSchema,
    endsAt: dateTimeStringSchema,
    dailyStartTime: hhMmSchema,
    dailyEndTime: hhMmSchema,
  })
  .superRefine((val, ctx) => {
    if (val.startsAt && val.endsAt) {
      const s = new Date(val.startsAt).getTime();
      const e = new Date(val.endsAt).getTime();
      if (e <= s) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'End date & time must be after Start date & time',
          path: ['endsAt'],
        });
      }
    }
  });

function isNoticeAdmin(role: string): boolean {
  return NOTICE_ADMIN_ROLES.includes(role.toUpperCase());
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const includeAll = searchParams.get('all') === 'true' && isNoticeAdmin(session.role);

    const rawNotices = await withDbRetry(() =>
      prisma.notice.findMany({
        where: includeAll ? {} : { isActive: true },
        orderBy: { createdAt: 'desc' },
        take: includeAll ? 100 : 50,
      })
    );

    const now = new Date();
    const notices = includeAll
      ? rawNotices
      : rawNotices.filter((n) => isNoticeLiveNow(n, now)).slice(0, 20);

    return NextResponse.json(
      { notices },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
    );
  } catch (error) {
    console.error('Error fetching notices:', error);
    return NextResponse.json({ error: 'Failed to fetch notices' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isNoticeAdmin(session.role)) {
      return NextResponse.json({ error: 'Forbidden: Only Admin can publish notices' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = createNoticeSchema.parse(body);

    const user = await withDbRetry(() =>
      prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } })
    );

    const notice = await withDbRetry(() =>
      prisma.notice.create({
        data: {
          message: parsed.message,
          isActive: parsed.isActive,
          startsAt: parsed.startsAt ? new Date(parsed.startsAt) : null,
          endsAt: parsed.endsAt ? new Date(parsed.endsAt) : null,
          dailyStartTime: parsed.dailyStartTime?.trim() || null,
          dailyEndTime: parsed.dailyEndTime?.trim() || null,
          createdById: session.userId,
          createdByName: user?.name || 'Admin',
        },
      })
    );

    return NextResponse.json({ notice }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Invalid notice data' }, { status: 400 });
    }
    console.error('Error creating notice:', error);
    return NextResponse.json({ error: 'Failed to create notice' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isNoticeAdmin(session.role)) {
      return NextResponse.json({ error: 'Forbidden: Only Admin can update notices' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = updateNoticeSchema.parse(body);

    const existing = await withDbRetry(() =>
      prisma.notice.findUnique({ where: { id: parsed.id } })
    );
    if (!existing) {
      return NextResponse.json({ error: 'Notice not found' }, { status: 404 });
    }

    const nextStartsAt =
      parsed.startsAt !== undefined ? (parsed.startsAt ? new Date(parsed.startsAt) : null) : existing.startsAt;
    const nextEndsAt =
      parsed.endsAt !== undefined ? (parsed.endsAt ? new Date(parsed.endsAt) : null) : existing.endsAt;

    if (nextStartsAt && nextEndsAt && nextEndsAt.getTime() <= nextStartsAt.getTime()) {
      return NextResponse.json(
        { error: 'End date & time must be after Start date & time' },
        { status: 400 }
      );
    }

    const nextDailyStart =
      parsed.dailyStartTime !== undefined
        ? parsed.dailyStartTime?.trim() || null
        : existing.dailyStartTime;
    const nextDailyEnd =
      parsed.dailyEndTime !== undefined
        ? parsed.dailyEndTime?.trim() || null
        : existing.dailyEndTime;

    if (Boolean(nextDailyStart) !== Boolean(nextDailyEnd)) {
      return NextResponse.json(
        { error: 'Please provide both From Time and To Time for the daily time window' },
        { status: 400 }
      );
    }

    const data: {
      message?: string;
      isActive?: boolean;
      startsAt?: Date | null;
      endsAt?: Date | null;
      dailyStartTime?: string | null;
      dailyEndTime?: string | null;
    } = {};

    if (parsed.message !== undefined) data.message = parsed.message;
    if (parsed.isActive !== undefined) data.isActive = parsed.isActive;
    if (parsed.startsAt !== undefined) data.startsAt = nextStartsAt;
    if (parsed.endsAt !== undefined) data.endsAt = nextEndsAt;
    if (parsed.dailyStartTime !== undefined) data.dailyStartTime = nextDailyStart;
    if (parsed.dailyEndTime !== undefined) data.dailyEndTime = nextDailyEnd;

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    const notice = await withDbRetry(() =>
      prisma.notice.update({
        where: { id: parsed.id },
        data,
      })
    );

    return NextResponse.json({ notice });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Invalid notice update' }, { status: 400 });
    }
    console.error('Error updating notice:', error);
    return NextResponse.json({ error: 'Failed to update notice' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isNoticeAdmin(session.role)) {
      return NextResponse.json({ error: 'Forbidden: Only Admin can delete notices' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    let id = searchParams.get('id');
    if (!id) {
      const body = (await request.json().catch(() => ({}))) as { id?: string };
      id = body.id || null;
    }
    if (!id) {
      return NextResponse.json({ error: 'Notice ID is required' }, { status: 400 });
    }

    await withDbRetry(() =>
      prisma.notice.delete({
        where: { id },
      })
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting notice:', error);
    return NextResponse.json({ error: 'Failed to delete notice' }, { status: 500 });
  }
}
