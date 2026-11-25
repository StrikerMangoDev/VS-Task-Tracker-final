import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { signToken, setSession } from '@/lib/auth/jwt';

export async function POST(request: Request) {
  // SECURITY: Only allow quick-login in development mode
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  try {
    const body = await request.json();
    const { email } = body;

    const user = await prisma.user.findUnique({
      where: { email },
      include: { role: true }
    });

    if (!user || user.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Invalid credentials or inactive user' }, { status: 401 });
    }

    // Bypass password check for Quick Login (DEV ONLY)
    const token = signToken({
      userId: user.id,
      role: user.role.name,
      departmentId: user.departmentId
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
