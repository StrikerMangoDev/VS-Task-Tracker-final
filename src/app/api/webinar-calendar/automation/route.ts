import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCachedUser, getSession } from '@/lib/auth/jwt';
import {
  addAutomationChecklistItem,
  createAutomationChecklist,
  deleteAutomationChecklist,
  deleteAutomationChecklistItem,
  listAutomationChecklists,
  resetAutomationChecklist,
  resolveUserWebinarPermission,
  syncScheduledWebinarOwnerEmails,
  toggleAutomationChecklistItem,
  updateAutomationChecklistTaskOwners,
} from '@/lib/webinar-calendar';

export const dynamic = 'force-dynamic';

const taskOwnerSchema = z.object({
  type: z.enum(['USER', 'EMAIL']),
  userId: z.string().trim().min(1).nullable().optional(),
  name: z.string().trim().max(140).nullable().optional(),
  email: z.string().trim().email('Invalid task owner email address').max(180),
});

const createChecklistSchema = z.object({
  action: z.literal('CREATE_CHECKLIST'),
  title: z.string().trim().min(1, 'Checklist title is required').max(180),
  targetDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date (YYYY-MM-DD) is required'),
  scheduledTime: z
    .string()
    .trim()
    .regex(/^(\d{2}:\d{2})?$/, 'Valid time (HH:mm) is required')
    .nullable()
    .optional(),
  taskOwners: z.array(taskOwnerSchema).max(50).optional(),
  items: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(220),
        isDefault: z.boolean().optional(),
        isCompleted: z.boolean().optional(),
      })
    )
    .max(50)
    .optional(),
});

const updateTaskOwnersSchema = z.object({
  action: z.literal('UPDATE_TASK_OWNERS'),
  checklistId: z.string().trim().min(1),
  taskOwners: z.array(taskOwnerSchema).max(50),
});

const addItemSchema = z.object({
  action: z.literal('ADD_ITEM'),
  checklistId: z.string().trim().min(1),
  label: z.string().trim().min(1, 'Checklist item text is required').max(220),
});

const toggleItemSchema = z.object({
  action: z.literal('TOGGLE_ITEM'),
  itemId: z.string().trim().min(1),
  isCompleted: z.boolean(),
});

const resetChecklistSchema = z.object({
  action: z.literal('RESET_CHECKLIST'),
  checklistId: z.string().trim().min(1),
});

async function requireAutomationAccess(mode: 'VIEW' | 'TICK' | 'EDIT') {
  const session = await getSession();
  if (!session) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  const perm = await resolveUserWebinarPermission(session.userId);
  if (perm.accessLevel === 'NONE' || !perm.allowedSections.includes('AUTOMATION')) {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: Your department does not have Automation Checklist access' },
        { status: 403 }
      ),
    };
  }
  if (mode === 'TICK' && !perm.canTickAutomation) {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: Only Automation department or Edit-access users can tick checklist items' },
        { status: 403 }
      ),
    };
  }
  if (mode === 'EDIT' && perm.accessLevel !== 'EDIT') {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: View-only access cannot modify Automation Checklist' },
        { status: 403 }
      ),
    };
  }
  return { session, perm };
}

export async function GET() {
  try {
    const auth = await requireAutomationAccess('VIEW');
    if ('error' in auth) return auth.error;

    await syncScheduledWebinarOwnerEmails();
    const checklists = await listAutomationChecklists();
    return NextResponse.json({
      checklists,
      accessLevel: auth.perm.accessLevel,
      canTickAutomation: auth.perm.canTickAutomation,
    });
  } catch (err) {
    console.error('Error loading automation checklists:', err);
    return NextResponse.json({ error: 'Failed to load automation checklists' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAutomationAccess('EDIT');
    if ('error' in auth) return auth.error;

    const body = await request.json();

    if (body?.action === 'CREATE_CHECKLIST') {
      const parsed = createChecklistSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid checklist payload' },
          { status: 400 }
        );
      }
      const taskOwners = (parsed.data.taskOwners || []).map((o) => ({
        type: o.type,
        userId: o.userId ?? null,
        name: o.name ?? null,
        email: o.email,
      }));
      if (taskOwners.length > 0) {
        const todayIst = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
        if (parsed.data.targetDate < todayIst) {
          return NextResponse.json(
            { error: 'Automation date cannot be in the past when scheduling Task Owner Outlook mail.' },
            { status: 400 }
          );
        }
      }
      const user = await getCachedUser(auth.session.userId);
      const checklist = await createAutomationChecklist({
        title: parsed.data.title,
        targetDate: parsed.data.targetDate,
        scheduledTime: parsed.data.scheduledTime || '14:00',
        taskOwners,
        mailSenderEmail: user?.email || null,
        mailSenderName: user?.name || 'Admin',
        createdById: auth.session.userId,
        createdByName: user?.name || 'Admin',
        items: parsed.data.items,
      });
      revalidatePath('/webinar-calendar');
      return NextResponse.json({ success: true, checklist });
    }

    if (body?.action === 'ADD_ITEM') {
      const parsed = addItemSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid item payload' },
          { status: 400 }
        );
      }
      const item = await addAutomationChecklistItem(
        parsed.data.checklistId,
        parsed.data.label,
        auth.session.userId
      );
      if (!item) {
        return NextResponse.json({ error: 'Checklist not found' }, { status: 404 });
      }
      revalidatePath('/webinar-calendar');
      return NextResponse.json({ success: true, item });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    console.error('Error in POST /api/webinar-calendar/automation:', err);
    return NextResponse.json({ error: 'Failed to save automation item' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();

    if (body?.action === 'TOGGLE_ITEM') {
      const auth = await requireAutomationAccess('TICK');
      if ('error' in auth) return auth.error;

      const parsed = toggleItemSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid toggle payload' },
          { status: 400 }
        );
      }
      const user = await getCachedUser(auth.session.userId);
      const item = await toggleAutomationChecklistItem(
        parsed.data.itemId,
        parsed.data.isCompleted,
        auth.session.userId,
        user?.name || 'User'
      );
      if (!item) {
        return NextResponse.json({ error: 'Checklist item not found' }, { status: 404 });
      }
      revalidatePath('/webinar-calendar');
      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');
      return NextResponse.json({ success: true, item });
    }

    if (body?.action === 'RESET_CHECKLIST') {
      const auth = await requireAutomationAccess('EDIT');
      if ('error' in auth) return auth.error;

      const parsed = resetChecklistSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid reset payload' },
          { status: 400 }
        );
      }
      const ok = await resetAutomationChecklist(parsed.data.checklistId);
      if (!ok) {
        return NextResponse.json({ error: 'Checklist not found' }, { status: 404 });
      }
      revalidatePath('/webinar-calendar');
      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');
      return NextResponse.json({ success: true });
    }

    if (body?.action === 'UPDATE_TASK_OWNERS') {
      const auth = await requireAutomationAccess('EDIT');
      if ('error' in auth) return auth.error;

      const parsed = updateTaskOwnersSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid task owners payload' },
          { status: 400 }
        );
      }
      const user = await getCachedUser(auth.session.userId);
      const checklist = await updateAutomationChecklistTaskOwners({
        checklistId: parsed.data.checklistId,
        taskOwners: parsed.data.taskOwners.map((o) => ({
          type: o.type,
          userId: o.userId ?? null,
          name: o.name ?? null,
          email: o.email,
        })),
        mailSenderEmail: user?.email || null,
        mailSenderName: user?.name || 'Admin',
      });
      if (!checklist) {
        return NextResponse.json({ error: 'Checklist not found' }, { status: 404 });
      }
      revalidatePath('/webinar-calendar');
      return NextResponse.json({ success: true, checklist });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    console.error('Error in PATCH /api/webinar-calendar/automation:', err);
    return NextResponse.json({ error: 'Failed to update automation checklist' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAutomationAccess('EDIT');
    if ('error' in auth) return auth.error;

    const url = new URL(request.url);
    const itemId = url.searchParams.get('itemId')?.trim();
    const checklistId = url.searchParams.get('checklistId')?.trim();

    if (itemId) {
      const ok = await deleteAutomationChecklistItem(itemId);
      if (!ok) return NextResponse.json({ error: 'Checklist item not found' }, { status: 404 });
      revalidatePath('/webinar-calendar');
      return NextResponse.json({ success: true });
    }

    if (checklistId) {
      const ok = await deleteAutomationChecklist(checklistId);
      if (!ok) return NextResponse.json({ error: 'Checklist not found' }, { status: 404 });
      revalidatePath('/webinar-calendar');
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'itemId or checklistId is required' }, { status: 400 });
  } catch (err) {
    console.error('Error in DELETE /api/webinar-calendar/automation:', err);
    return NextResponse.json({ error: 'Failed to delete automation item' }, { status: 500 });
  }
}
