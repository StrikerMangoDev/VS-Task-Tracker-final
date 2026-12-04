import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyToken } from './lib/auth/jwt';

export function proxy(request: NextRequest) {
  if (request.method === 'GET' && request.nextUrl.pathname === '/api/cron/keep-alive') {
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
    const payload = verifyToken(token);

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
      if (['CEO', 'ADMIN', 'SUPER_ADMIN', 'DATA_ANALYST'].includes(payload.role)) {
        return NextResponse.redirect(new URL('/admin/departments', request.url));
      }
      return NextResponse.redirect(new URL('/departments/my', request.url));
    }
    
    // Basic RBAC for routes
    const path = request.nextUrl.pathname;
    if (path.startsWith('/ceo')) {
      return NextResponse.redirect(new URL('/admin/departments', request.url));
    }

    if (path.startsWith('/admin') && !['ADMIN', 'SUPER_ADMIN', 'CEO', 'DATA_ANALYST'].includes(payload.role)) {
      return NextResponse.redirect(new URL('/departments/my', request.url));
    }
    
    if (path.startsWith('/verification')) {
      return NextResponse.redirect(new URL('/admin/departments', request.url));
    }

    if (path.startsWith('/dashboard') && !['DEPARTMENT_MANAGER', 'TL', 'ADMIN', 'SUPER_ADMIN', 'TEAM_MEMBER', 'CEO'].includes(payload.role)) {
      return NextResponse.redirect(new URL('/login', request.url));
    }

    if (path.startsWith('/tasks')) {
      return NextResponse.redirect(new URL('/departments/my', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/(?:chat/upload|notifications/upload|user/avatar|department-hub/upload)$).*)',
  ]
};
