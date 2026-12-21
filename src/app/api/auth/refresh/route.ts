import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  computeSessionVersion,
  getAuthCookieOptions,
  getCachedUser,
  signToken,
  verifyTokenWithMeta,
} from '@/lib/auth/jwt';

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload = verifyTokenWithMeta(token);
    if (!payload || !payload.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await getCachedUser(payload.userId);
    if (!user || user.status !== 'ACTIVE') {
      const response = NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      response.cookies.delete('auth_token');
      return response;
    }

    const expectedSv = computeSessionVersion(user);
    if (payload.sv && payload.sv !== expectedSv) {
      const response = NextResponse.json({ error: 'Session expired' }, { status: 401 });
      response.cookies.delete('auth_token');
      return response;
    }

    const isHttps =
      new URL(request.url).protocol === 'https:' ||
      request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https' ||
      process.env.NODE_ENV === 'production';

    const freshToken = signToken({
      userId: user.id,
      role: user.role.name,
      departmentId: user.departmentId ?? null,
      sv: expectedSv,
    });

    const response = NextResponse.json({ success: true });
    response.cookies.set('auth_token', freshToken, getAuthCookieOptions(isHttps));
    return response;
  } catch {
    return NextResponse.json({ error: 'Failed to refresh session' }, { status: 500 });
  }
}
