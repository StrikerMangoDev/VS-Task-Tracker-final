import { createHmac } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { prisma } from '@/lib/db/prisma';

export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const SESSION_REFRESH_AFTER_SECONDS = 60 * 60 * 12; // Slide/refresh token if older than 12 hours

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret?.trim()) {
    throw new Error('JWT_SECRET is required');
  }
  return secret;
}

export const getCachedUser = cache(async (userId: string) => {
  try {
    return await prisma.user.findUnique({
      where: { id: userId },
      include: {
        role: true,
        department: true,
        managedDepartments: {
          include: { department: { select: { id: true, name: true, parentId: true } } },
        },
      }
    });
  } catch (err: any) {
    if (err?.code === 'P2024' || err?.message?.includes('Timed out fetching a new connection')) {
      await new Promise(r => setTimeout(r, 400));
      return await prisma.user.findUnique({
        where: { id: userId },
        include: {
          role: true,
          department: true,
          managedDepartments: {
            include: { department: { select: { id: true, name: true, parentId: true } } },
          },
        }
      });
    }
    throw err;
  }
});

export interface TokenPayload {
  userId: string;
  role: string;
  departmentId?: string | null;
  sv?: string;
}

export interface VerifiedTokenPayload extends TokenPayload {
  iat?: number;
  exp?: number;
}

/**
 * Computes a deterministic session version hash from security-sensitive user fields.
 * Changing password, role, or account status automatically invalidates issued tokens.
 */
export function computeSessionVersion(user: {
  passwordHash: string;
  roleId: string;
  status: string;
}): string {
  return createHmac('sha256', getJwtSecret())
    .update(`${user.passwordHash}|${user.roleId}|${user.status}`)
    .digest('hex')
    .slice(0, 16);
}

export function getAuthCookieOptions(secureOverride?: boolean) {
  return {
    httpOnly: true,
    secure: secureOverride ?? (process.env.NODE_ENV === 'production'),
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export function signToken(payload: TokenPayload): string {
  return jwt.sign(
    {
      userId: payload.userId,
      role: payload.role,
      departmentId: payload.departmentId ?? null,
      ...(payload.sv ? { sv: payload.sv } : {}),
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

export function verifyTokenWithMeta(token: string): VerifiedTokenPayload | null {
  try {
    return jwt.verify(token, getJwtSecret()) as VerifiedTokenPayload;
  } catch {
    return null;
  }
}

export function verifyToken(token: string): TokenPayload | null {
  return verifyTokenWithMeta(token);
}

export function shouldRefreshToken(payload: VerifiedTokenPayload): boolean {
  if (!payload.iat) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  return nowSec - payload.iat >= SESSION_REFRESH_AFTER_SECONDS;
}

export async function getSession(): Promise<TokenPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  if (!token) return null;

  const payload = verifyToken(token);
  if (!payload || !payload.userId) return null;

  try {
    const user = await getCachedUser(payload.userId);
    if (!user || user.status !== 'ACTIVE') {
      return null;
    }

    const expectedSv = computeSessionVersion(user);
    if (payload.sv && payload.sv !== expectedSv) {
      return null;
    }

    return {
      userId: user.id,
      role: user.role.name,
      departmentId: user.departmentId,
      sv: payload.sv,
    };
  } catch (err) {
    console.error('Session verification error:', err);
    return null;
  }
}

export async function setSession(token: string) {
  const cookieStore = await cookies();
  cookieStore.set('auth_token', token, getAuthCookieOptions());
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete('auth_token');
}
