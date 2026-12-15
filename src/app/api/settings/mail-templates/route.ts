import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSession } from '@/lib/auth/jwt';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import {
  ALL_OUTLOOK_MAIL_KEYS,
  deleteOutlookMailTemplate,
  getAllOutlookMailTemplates,
  resetOutlookMailTemplate,
  toggleOutlookMailTemplateStatus,
  upsertOutlookMailTemplate,
  type OutlookMailTemplateKey,
} from '@/lib/outlook-mail-templates';

export const dynamic = 'force-dynamic';

const ADMIN_ROLES = new Set(['SUPER_ADMIN', 'ADMIN', 'SUPERADMIN', 'CEO']);

async function requireMailAdmin() {
  const session = await getSession();
  if (!session) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  const actor = await withDbRetry(() =>
    prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, email: true, role: { select: { name: true } } },
    })
  );
  const roleName = (actor?.role?.name || session.role || '').toUpperCase();
  if (!ADMIN_ROLES.has(roleName)) {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: Only Admin, Super Admin, or CEO can manage Outlook mail templates' },
        { status: 403 }
      ),
    };
  }
  return { session, actor };
}

const emailSchema = z.string().trim().email('Invalid email format');

const updateTemplateSchema = z.object({
  key: z.enum(['LEAVE_APPLICATION', 'LEAVE_DECISION', 'CHECKIN_REMINDER', 'OVERDUE_TASK', 'TASK_ASSIGNED', 'TASK_BLOCKER', 'POINT_DEDUCTION', 'MEETING_MOM']),
  isEnabled: z.boolean(),
  fromMode: z.enum(['FIXED', 'APPLICANT', 'APPROVER', 'ASSIGNER', 'REPORTER']),
  fromEmail: z.string().trim().email('Valid From email is required'),
  includeManager: z.boolean().optional().default(true),
  toEmails: z.array(emailSchema).max(30),
  ccEmails: z.array(emailSchema).max(30),
  subject: z.string().trim().min(1, 'Subject cannot be empty').max(300),
  bodyTemplate: z.string().trim().min(1, 'Mail body format cannot be empty').max(6000),
});

const toggleStatusSchema = z.object({
  key: z.enum(['LEAVE_APPLICATION', 'LEAVE_DECISION', 'CHECKIN_REMINDER', 'OVERDUE_TASK', 'TASK_ASSIGNED', 'TASK_BLOCKER', 'POINT_DEDUCTION', 'MEETING_MOM']),
  isEnabled: z.boolean(),
});

export async function GET() {
  try {
    const auth = await requireMailAdmin();
    if ('error' in auth && auth.error) return auth.error;

    const all = await getAllOutlookMailTemplates();
    const templates = all.filter((t) => !t.isDeleted);
    const deletedTemplates = all.filter((t) => Boolean(t.isDeleted));
    return NextResponse.json({ templates, deletedTemplates });
  } catch (error) {
    console.error('Error fetching Outlook mail templates:', error);
    return NextResponse.json({ error: 'Failed to load mail templates' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireMailAdmin();
    if ('error' in auth && auth.error) return auth.error;

    const body = await request.json();
    const parsed = toggleStatusSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid status update request' },
        { status: 400 }
      );
    }

    const updated = await toggleOutlookMailTemplateStatus({
      key: parsed.data.key,
      isEnabled: parsed.data.isEnabled,
      updatedById: auth.actor?.id || auth.session.userId,
      updatedByName: auth.actor?.name || 'Admin',
    });

    return NextResponse.json({ template: updated });
  } catch (error) {
    console.error('Error toggling Outlook mail template status:', error);
    return NextResponse.json({ error: 'Failed to update mail status' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireMailAdmin();
    if ('error' in auth && auth.error) return auth.error;

    const body = await request.json();
    const parsed = updateTemplateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid mail template settings' },
        { status: 400 }
      );
    }

    const updated = await upsertOutlookMailTemplate({
      ...parsed.data,
      updatedById: auth.actor?.id || auth.session.userId,
      updatedByName: auth.actor?.name || 'Admin',
    });

    return NextResponse.json({ template: updated });
  } catch (error) {
    console.error('Error updating Outlook mail template:', error);
    return NextResponse.json({ error: 'Failed to save mail template settings' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireMailAdmin();
    if ('error' in auth && auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const keyParam = searchParams.get('key')?.trim() as OutlookMailTemplateKey | undefined;
    const mode = searchParams.get('mode')?.trim() || 'reset';
    if (!keyParam || !ALL_OUTLOOK_MAIL_KEYS.includes(keyParam)) {
      return NextResponse.json({ error: 'Invalid mail template key' }, { status: 400 });
    }

    if (mode === 'delete') {
      const template = await deleteOutlookMailTemplate({
        key: keyParam,
        updatedById: auth.actor?.id || auth.session.userId,
        updatedByName: auth.actor?.name || 'Admin',
      });
      return NextResponse.json({ template, deleted: true });
    }

    const template = await resetOutlookMailTemplate(keyParam);
    return NextResponse.json({ template });
  } catch (error) {
    console.error('Error deleting/resetting Outlook mail template:', error);
    return NextResponse.json({ error: 'Failed to process mail template request' }, { status: 500 });
  }
}
