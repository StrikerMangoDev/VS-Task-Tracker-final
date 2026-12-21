import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  getAuthCookieOptions,
  shouldRefreshToken,
  signToken,
  verifyTokenWithMeta,
} from './lib/auth/jwt';

function attachRefreshedCookie(
  request: NextRequest,
  response: NextResponse,
  payload: ReturnType<typeof verifyTokenWithMeta>
) {
  if (!payload || !shouldRefreshToken(payload)) {
    return response;
  }
  const isHttps =
    request.nextUrl.protocol === 'https:' ||
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https' ||
    process.env.NODE_ENV === 'production';

  const freshToken = signToken({
    userId: payload.userId,
    role: payload.role,
    departmentId: payload.departmentId ?? null,
    ...(payload.sv ? { sv: payload.sv } : {}),
  });
  response.cookies.set('auth_token', freshToken, getAuthCookieOptions(isHttps));
  return response;
}

export function proxy(request: NextRequest) {
  if (request.method === 'GET' && request.nextUrl.pathname === '/api/cron/keep-alive') {
    return NextResponse.next();
  }
  if (request.method === 'GET' && request.nextUrl.pathname === '/api/leave-requests/respond') {
    return NextResponse.next();
  }

  const token = request.cookies.get('auth_token')?.value;
  const isAuthPage = request.nextUrl.pathname.startsWith('/login');
  const isAuthApi = request.nextUrl.pathname.startsWith('/api/auth/login');
  const isStaticAsset = /\.(?:png|jpg|jpeg|gif|webp|svg|ico|js|webmanifest)$/i.test(request.nextUrl.pathname);

  if (isStaticAsset) {
    return NextResponse.next();
  }

  if (!token && !isAuthPage && !isAuthApi) {
    if (request.nextUrl.pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  if (token) {
    // SECURITY: Properly verify the JWT signature instead of just decoding the payload
    const payload = verifyTokenWithMeta(token);

    if (!payload || !payload.userId || !payload.userId.startsWith('MTT-')) {
      // Token is invalid, expired, or has obsolete ID
      if (isAuthPage) {
        const response = NextResponse.next();
        response.cookies.delete('auth_token');
        return response;
      }
      if (request.nextUrl.pathname.startsWith('/api/')) {
        const response = NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        response.cookies.delete('auth_token');
        return response;
      }
      const response = NextResponse.redirect(new URL('/login', request.url));
      response.cookies.delete('auth_token');
      return response;
    }

    if (isAuthPage) {
      if (request.nextUrl.searchParams.get('logout') === 'true') {
        const response = NextResponse.next();
        response.cookies.delete('auth_token');
        return response;
      }
      if (['CEO', 'ADMIN', 'SUPER_ADMIN', 'DATA_ANALYST', 'SUPER_MANAGER'].includes(payload.role)) {
        return attachRefreshedCookie(
          request,
          NextResponse.redirect(new URL('/admin/departments', request.url)),
          payload
        );
      }
      return attachRefreshedCookie(
        request,
        NextResponse.redirect(new URL('/departments/my', request.url)),
        payload
      );
    }

    // Basic RBAC for routes
    const path = request.nextUrl.pathname;
    if (path.startsWith('/ceo')) {
      return attachRefreshedCookie(
        request,
        NextResponse.redirect(new URL('/admin/departments', request.url)),
        payload
      );
    }

    if (path.startsWith('/admin') && !['ADMIN', 'SUPER_ADMIN', 'CEO', 'DATA_ANALYST', 'SUPER_MANAGER'].includes(payload.role)) {
      return attachRefreshedCookie(
        request,
        NextResponse.redirect(new URL('/departments/my', request.url)),
        payload
      );
    }

    if (path.startsWith('/verification')) {
      return attachRefreshedCookie(
        request,
        NextResponse.redirect(new URL('/admin/departments', request.url)),
        payload
      );
    }

    if (path.startsWith('/dashboard') && !['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'TL', 'ADMIN', 'SUPER_ADMIN', 'TEAM_MEMBER', 'CEO'].includes(payload.role)) {
      return NextResponse.redirect(new URL('/login', request.url));
    }

    if (path.startsWith('/tasks')) {
      return attachRefreshedCookie(
        request,
        NextResponse.redirect(new URL('/departments/my', request.url)),
        payload
      );
    }

    return attachRefreshedCookie(request, NextResponse.next(), payload);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/(?:chat/upload|notifications/upload|user/avatar|department-hub/upload)$).*)',
  ]
};
