import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getSession } from '@/lib/auth/jwt';
import {
  listUserUnseenWebinarIds,
  markWebinarEntitySeen,
} from '@/lib/webinar-calendar';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const markSeenSchema = z.object({
  entityId: z.string().trim().min(1),
});

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await listUserUnseenWebinarIds(session.userId);
    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
    });
  } catch (err) {
    console.error('Error loading unseen webinar calendar count:', err);
    return NextResponse.json({ error: 'Failed to load unseen count' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = markSeenSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'entityId is required' }, { status: 400 });
    }

    const result = await markWebinarEntitySeen(session.userId, parsed.data.entityId);
    try {
      revalidatePath('/webinar-calendar');
    } catch {}
    return NextResponse.json(result);
  } catch (err) {
    console.error('Error marking webinar calendar item seen:', err);
    return NextResponse.json({ error: 'Failed to mark seen' }, { status: 500 });
  }
}
