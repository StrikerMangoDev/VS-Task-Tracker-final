import { NextResponse } from 'next/server';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import bcrypt from 'bcryptjs';
import { computeSessionVersion, signToken, setSession } from '@/lib/auth/jwt';
import {
  clearLoginAttempts,
  isLoginRateLimited,
  recordFailedLoginAttempt,
} from '@/lib/auth/login-rate-limit';
import { z } from 'zod';

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1)
});

function extractClientIp(request: Request): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    'unknown'
  );
}

export async function POST(request: Request) {
  try {
    const ip = extractClientIp(request);
    const body = await request.json();
    const { email, password } = loginSchema.parse(body);

    if (await isLoginRateLimited(ip, email)) {
      return NextResponse.json(
        { error: 'Too many login attempts. Please try again in 15 minutes.' },
        { status: 429 }
      );
    }

    const user = await withDbRetry(() =>
      prisma.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
        include: { role: true }
      })
    );

    if (!user || user.status !== 'ACTIVE') {
      const { locked } = await recordFailedLoginAttempt(ip, email);
      if (locked) {
        return NextResponse.json(
          { error: 'Too many login attempts. Please try again in 15 minutes.' },
          { status: 429 }
        );
      }
      return NextResponse.json({ error: 'Invalid credentials or inactive user' }, { status: 401 });
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
      const { locked } = await recordFailedLoginAttempt(ip, email);
      if (locked) {
        return NextResponse.json(
          { error: 'Too many login attempts. Please try again in 15 minutes.' },
          { status: 429 }
        );
      }
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    await clearLoginAttempts(ip, email);

    const token = signToken({
      userId: user.id,
      role: user.role.name,
      departmentId: user.departmentId,
      sv: computeSessionVersion(user),
    });

    await setSession(token);

    return NextResponse.json({
      message: 'Login successful',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role.name,
        departmentId: user.departmentId
      }
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data' }, { status: 400 });
    }
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
