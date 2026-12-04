import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';

const profileSchema = z.object({
  name: z.string().trim().min(1, 'Full Name is required').max(120).optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  dateOfBirth: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of Birth must be YYYY-MM-DD')
    .nullable()
    .or(z.literal(''))
    .optional(),
});

export async function PATCH(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = profileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid profile data' },
        { status: 400 }
      );
    }

    const updateData: {
      name?: string;
      phone?: string | null;
      dateOfBirth?: string | null;
    } = {};

    if (parsed.data.name !== undefined) {
      updateData.name = parsed.data.name;
    }
    if (parsed.data.phone !== undefined) {
      updateData.phone = parsed.data.phone ? parsed.data.phone : null;
    }
    if (parsed.data.dateOfBirth !== undefined) {
      updateData.dateOfBirth = parsed.data.dateOfBirth ? parsed.data.dateOfBirth : null;
    }

    const updatedUser = await prisma.user.update({
      where: { id: session.userId },
      data: updateData,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        avatarUrl: true,
        birthdayAvatarUrl: true,
        dateOfBirth: true,
      },
    });

    revalidatePath('/settings');
    return NextResponse.json({ success: true, user: updatedUser });
  } catch (error) {
    console.error('Error updating user profile:', error);
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
  }
}
