import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { computeSessionVersion, signToken, setSession } from '@/lib/auth/jwt';

export async function POST(request: Request) {
  // SECURITY: Only allow quick-login in development mode
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  try {
    const body = await request.json();
    const normalizedEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    const user = normalizedEmail
      ? await prisma.user.findFirst({
          where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
          include: { role: true }
        })
      : null;

    if (!user || user.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Invalid credentials or inactive user' }, { status: 401 });
    }

    // Bypass password check for Quick Login (DEV ONLY)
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
    console.error('Quick Login error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
