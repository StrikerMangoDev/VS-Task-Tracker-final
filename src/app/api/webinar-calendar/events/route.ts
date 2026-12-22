import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCachedUser, getSession } from '@/lib/auth/jwt';
import {
  createWebinarEvent,
  deleteWebinarEvent,
  isEventTypeAllowedForSections,
  listAutomationChecklists,
  listWebinarEvents,
  resolveUserWebinarPermission,
  updateWebinarEvent,
  WEBINAR_EVENT_STATUSES,
  WEBINAR_EVENT_TYPES,
} from '@/lib/webinar-calendar';

export const dynamic = 'force-dynamic';

const optionalUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) => !val || /^https?:\/\/.+/i.test(val),
    'Meeting link must start with http:// or https://'
  )
  .nullable()
  .optional();

const eventPayloadSchema = z.object({
  eventType: z.enum(WEBINAR_EVENT_TYPES),
  title: z.string().trim().min(1, 'Title is required').max(180),
  eventDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid start date (YYYY-MM-DD) is required'),
  endDate: z
    .string()
    .trim()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Valid end date (YYYY-MM-DD) is required')
    .nullable()
    .optional(),
  startTime: z
    .string()
    .trim()
    .regex(/^(\d{2}:\d{2})?$/, 'Valid start time (HH:mm) is required')
    .nullable()
    .optional(),
  endTime: z
    .string()
    .trim()
    .regex(/^(\d{2}:\d{2})?$/, 'Valid end time (HH:mm) is required')
    .nullable()
    .optional(),
  trainerName: z.string().trim().max(120).nullable().optional(),
  status: z.enum(WEBINAR_EVENT_STATUSES).default('SCHEDULED'),
  meetingLink: optionalUrlSchema,
  recordingLink: optionalUrlSchema,
  leadSource: z.string().trim().max(220).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const perm = await resolveUserWebinarPermission(session.userId);
    if (perm.accessLevel === 'NONE') {
      return NextResponse.json(
        { error: 'Forbidden: Your department does not have access to this calendar' },
        { status: 403 }
      );
    }

    const events = await listWebinarEvents(perm.allowedSections);
    return NextResponse.json({
      events,
      accessLevel: perm.accessLevel,
      allowedScope: perm.allowedScope,
      allowedSections: perm.allowedSections,
    });
  } catch (err) {
    console.error('Error loading webinar calendar events:', err);
    return NextResponse.json({ error: 'Failed to load calendar events' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const perm = await resolveUserWebinarPermission(session.userId);
    if (perm.accessLevel !== 'EDIT') {
      return NextResponse.json(
        { error: 'Forbidden: View-only access cannot create calendar events' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = eventPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid event data' },
        { status: 400 }
      );
    }

    if (!isEventTypeAllowedForSections(parsed.data.eventType, perm.allowedSections)) {
      return NextResponse.json(
        { error: 'Forbidden: Your department does not have access to this session category' },
        { status: 403 }
      );
    }

    if (parsed.data.endDate && parsed.data.endDate < parsed.data.eventDate) {
      return NextResponse.json(
        { error: 'End date cannot be earlier than start date' },
        { status: 400 }
      );
    }

    const user = await getCachedUser(session.userId);
    const created = await createWebinarEvent({
      ...parsed.data,
      endDate: parsed.data.endDate || null,
      startTime: parsed.data.startTime || null,
      endTime: parsed.data.endTime || null,
      trainerName: parsed.data.trainerName || null,
      meetingLink: parsed.data.meetingLink || null,
      recordingLink: parsed.data.eventType === 'ADVANCE_CLASS' ? parsed.data.recordingLink || null : null,
      leadSource: parsed.data.eventType === 'WEBINAR' ? parsed.data.leadSource || null : null,
      notes: parsed.data.notes || null,
      departmentId: session.departmentId || null,
      createdById: session.userId,
      createdByName: user?.name || 'Admin',
    });

    revalidatePath('/webinar-calendar');
    const automationChecklists = perm.allowedSections.includes('AUTOMATION')
      ? await listAutomationChecklists()
      : undefined;
    return NextResponse.json({ success: true, event: created, automationChecklists });
  } catch (err) {
    console.error('Error creating webinar calendar event:', err);
    return NextResponse.json({ error: 'Failed to create event' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const perm = await resolveUserWebinarPermission(session.userId);
    if (perm.accessLevel !== 'EDIT') {
      return NextResponse.json(
        { error: 'Forbidden: View-only access cannot edit calendar events' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Event ID is required' }, { status: 400 });
    }

    const parsed = eventPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid event data' },
        { status: 400 }
      );
    }

    if (!isEventTypeAllowedForSections(parsed.data.eventType, perm.allowedSections)) {
      return NextResponse.json(
        { error: 'Forbidden: Your department does not have access to this session category' },
        { status: 403 }
      );
    }

    if (parsed.data.endDate && parsed.data.endDate < parsed.data.eventDate) {
      return NextResponse.json(
        { error: 'End date cannot be earlier than start date' },
        { status: 400 }
      );
    }

    const visible = await listWebinarEvents(perm.allowedSections);
    if (!visible.some((e) => e.id === id)) {
      return NextResponse.json(
        { error: 'Forbidden: You cannot modify an event outside your department access scope' },
        { status: 403 }
      );
    }

    const updated = await updateWebinarEvent(id, {
      ...parsed.data,
      endDate: parsed.data.endDate || null,
      startTime: parsed.data.startTime || null,
      endTime: parsed.data.endTime || null,
      trainerName: parsed.data.trainerName || null,
      meetingLink: parsed.data.meetingLink || null,
      recordingLink: parsed.data.eventType === 'ADVANCE_CLASS' ? parsed.data.recordingLink || null : null,
      leadSource: parsed.data.eventType === 'WEBINAR' ? parsed.data.leadSource || null : null,
      notes: parsed.data.notes || null,
      updatedById: session.userId,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    }

    revalidatePath('/webinar-calendar');
    const automationChecklists = perm.allowedSections.includes('AUTOMATION')
      ? await listAutomationChecklists()
      : undefined;
    return NextResponse.json({ success: true, event: updated, automationChecklists });
  } catch (err) {
    console.error('Error updating webinar calendar event:', err);
    return NextResponse.json({ error: 'Failed to update event' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const perm = await resolveUserWebinarPermission(session.userId);
    if (perm.accessLevel !== 'EDIT') {
      return NextResponse.json(
        { error: 'Forbidden: View-only access cannot delete calendar events' },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const id = url.searchParams.get('id')?.trim() || '';
    if (!id) {
      return NextResponse.json({ error: 'Event ID is required' }, { status: 400 });
    }

    const visible = await listWebinarEvents(perm.allowedSections);
    if (!visible.some((e) => e.id === id)) {
      return NextResponse.json(
        { error: 'Forbidden: You cannot delete an event outside your department access scope' },
        { status: 403 }
      );
    }

    const deleted = await deleteWebinarEvent(id);
    if (!deleted) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    }

    revalidatePath('/webinar-calendar');
    const automationChecklists = perm.allowedSections.includes('AUTOMATION')
      ? await listAutomationChecklists()
      : undefined;
    return NextResponse.json({ success: true, automationChecklists });
  } catch (err) {
    console.error('Error deleting webinar calendar event:', err);
    return NextResponse.json({ error: 'Failed to delete event' }, { status: 500 });
  }
}
