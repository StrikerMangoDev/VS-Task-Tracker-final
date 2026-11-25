import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { prisma } from '@/lib/db/prisma';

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
      include: { role: true, department: true }
    });
  } catch (err: any) {
    if (err?.code === 'P2024' || err?.message?.includes('Timed out fetching a new connection')) {
      await new Promise(r => setTimeout(r, 400));
      return await prisma.user.findUnique({
        where: { id: userId },
        include: { role: true, department: true }
      });
    }
    throw err;
  }
});

export interface TokenPayload {
  userId: string;
  role: string;
  departmentId?: string | null;
}

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '1d' });
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, getJwtSecret()) as TokenPayload;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<TokenPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  if (!token) return null;
  
  return verifyToken(token);
}

export async function setSession(token: string) {
  const cookieStore = await cookies();
  cookieStore.set('auth_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 // 1 day
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete('auth_token');
}
