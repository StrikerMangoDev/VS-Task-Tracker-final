import { NextResponse } from 'next/server';
import { computeSessionVersion, getSession, setSession, signToken } from '@/lib/auth/jwt';
import { validateStrongPassword } from '@/lib/auth/password-policy';
import { clearLoginAttemptsByEmail } from '@/lib/auth/login-rate-limit';
import { prisma } from '@/lib/db/prisma';
import bcrypt from 'bcryptjs';
import { z } from 'zod';

const changePasswordSchema = z.object({
  oldPassword: z.string().min(1, 'Please enter your current password'),
  newPassword: z.string().min(1, 'Please enter your new password'),
  confirmPassword: z.string().min(1, 'Please confirm your new password'),
});

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ error: 'Unauthorized: Please log in again.' }, { status: 401 });
    }

    const body = await request.json();
    const result = changePasswordSchema.safeParse(body);
    if (!result.success) {
      const issue = result.error.issues[0]?.message || 'Invalid input data';
      return NextResponse.json({ error: issue }, { status: 400 });
    }

    const { oldPassword, newPassword, confirmPassword } = result.data;

    const strengthError = validateStrongPassword(newPassword);
    if (strengthError) {
      return NextResponse.json({ error: strengthError }, { status: 400 });
    }

    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: 'New password and confirm password do not match.' }, { status: 400 });
    }

    if (oldPassword === newPassword) {
      return NextResponse.json({ error: 'New password cannot be the same as your old password.' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      include: { role: true },
    });

    if (!user || user.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }

    const isOldValid = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!isOldValid) {
      return NextResponse.json({ error: 'Current password is incorrect. Please try again.' }, { status: 400 });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
      include: { role: true },
    });

    await clearLoginAttemptsByEmail(user.email);
    const refreshedToken = signToken({
      userId: updated.id,
      role: updated.role.name,
      departmentId: updated.departmentId,
      sv: computeSessionVersion(updated),
    });
    await setSession(refreshedToken);

    return NextResponse.json({ success: true, message: 'Password changed successfully!' });
  } catch (error: any) {
    console.error('Change password error:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

