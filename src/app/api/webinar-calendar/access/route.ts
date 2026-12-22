import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getSession } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';
import {
  isWebinarGlobalAdmin,
  listWebinarAccessRules,
  saveWebinarAccessRules,
  WEBINAR_ACCESS_LEVELS,
  WEBINAR_ACCESS_SCOPES,
  WEBINAR_SECTIONS,
} from '@/lib/webinar-calendar';

export const dynamic = 'force-dynamic';

const saveAccessSchema = z.object({
  rules: z.array(
    z.object({
      departmentId: z.string().trim().min(1),
      accessLevel: z.enum(WEBINAR_ACCESS_LEVELS),
      allowedScope: z.enum(WEBINAR_ACCESS_SCOPES).optional(),
      allowedSections: z.array(z.enum(WEBINAR_SECTIONS)).optional(),
    })
  ),
});

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isWebinarGlobalAdmin(session.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const [departments, rules] = await Promise.all([
      prisma.department.findMany({
        where: { isActive: true, parentId: null },
        select: {
          id: true,
          name: true,
          subDepartments: {
            where: { isActive: true },
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          },
        },
        orderBy: { name: 'asc' },
      }),
      listWebinarAccessRules(),
    ]);

    return NextResponse.json({ departments, rules });
  } catch (err) {
    console.error('Error loading webinar calendar access rules:', err);
    return NextResponse.json({ error: 'Failed to load access settings' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isWebinarGlobalAdmin(session.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Only Admin or CEO can update calendar access' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = saveAccessSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid access payload' },
        { status: 400 }
      );
    }

    await saveWebinarAccessRules(parsed.data.rules, session.userId);
    revalidatePath('/settings');
    revalidatePath('/webinar-calendar');

    const rules = await listWebinarAccessRules();
    return NextResponse.json({ success: true, rules });
  } catch (err) {
    console.error('Error saving webinar calendar access rules:', err);
    return NextResponse.json({ error: 'Failed to save access settings' }, { status: 500 });
  }
}
