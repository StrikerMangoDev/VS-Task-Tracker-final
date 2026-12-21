import { prisma } from '@/lib/db/prisma';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_IP_EMAIL = 5;
const MAX_ATTEMPTS_PER_EMAIL = 10;

let ensureTablePromise: Promise<void> | null = null;
let tableReady = false;

async function ensureLoginAttemptTable(): Promise<void> {
  if (tableReady) return;
  if (!ensureTablePromise) {
    ensureTablePromise = prisma
      .$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "AuthLoginAttempt" (
          "key" TEXT PRIMARY KEY,
          "count" INTEGER NOT NULL DEFAULT 0,
          "windowStart" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          "lockedUntil" TIMESTAMPTZ
        )
      `)
      .then(() => {
        tableReady = true;
      })
      .catch((err) => {
        ensureTablePromise = null;
        throw err;
      });
  }
  await ensureTablePromise;
}

function buildKeys(ip: string, email: string): Array<{ key: string; limit: number }> {
  const normalizedIp = (ip || 'unknown').trim().slice(0, 120);
  const normalizedEmail = email.trim().toLowerCase().slice(0, 200);
  return [
    { key: `ip_email:${normalizedIp}:${normalizedEmail}`, limit: MAX_ATTEMPTS_PER_IP_EMAIL },
    { key: `email:${normalizedEmail}`, limit: MAX_ATTEMPTS_PER_EMAIL },
  ];
}

export async function isLoginRateLimited(ip: string, email: string): Promise<boolean> {
  try {
    await ensureLoginAttemptTable();
    const keys = buildKeys(ip, email).map((k) => k.key);
    const now = new Date();

    const rows = await prisma.$queryRawUnsafe<Array<{ key: string; lockedUntil: Date | null }>>(
      `SELECT "key", "lockedUntil" FROM "AuthLoginAttempt" WHERE "key" = ANY($1::text[])`,
      keys
    );

    return rows.some((row) => row.lockedUntil && new Date(row.lockedUntil) > now);
  } catch (err) {
    console.error('Login rate limit check error:', err);
    return false;
  }
}

export async function recordFailedLoginAttempt(ip: string, email: string): Promise<{ locked: boolean }> {
  try {
    await ensureLoginAttemptTable();
    const entries = buildKeys(ip, email);
    const now = new Date();
    const cutoff = new Date(now.getTime() - WINDOW_MS);
    const lockUntil = new Date(now.getTime() + WINDOW_MS);
    let locked = false;

    for (const { key, limit } of entries) {
      const existing = await prisma.$queryRawUnsafe<Array<{ count: number; windowStart: Date }>>(
        `SELECT "count", "windowStart" FROM "AuthLoginAttempt" WHERE "key" = $1`,
        key
      );

      const current = existing[0];
      const inWindow = current && new Date(current.windowStart) > cutoff;
      const nextCount = inWindow ? Number(current.count) + 1 : 1;
      const nextWindowStart = inWindow ? new Date(current.windowStart) : now;
      const nextLockedUntil = nextCount >= limit ? lockUntil : null;
      if (nextLockedUntil) locked = true;

      await prisma.$executeRawUnsafe(
        `INSERT INTO "AuthLoginAttempt" ("key", "count", "windowStart", "lockedUntil")
         VALUES ($1, $2, $3, $4)
         ON CONFLICT ("key") DO UPDATE SET
           "count" = EXCLUDED."count",
           "windowStart" = EXCLUDED."windowStart",
           "lockedUntil" = EXCLUDED."lockedUntil"`,
        key,
        nextCount,
        nextWindowStart,
        nextLockedUntil
      );
    }

    return { locked };
  } catch (err) {
    console.error('Record failed login attempt error:', err);
    return { locked: false };
  }
}

export async function clearLoginAttempts(ip: string, email: string): Promise<void> {
  try {
    await ensureLoginAttemptTable();
    const keys = buildKeys(ip, email).map((k) => k.key);
    await prisma.$executeRawUnsafe(
      `DELETE FROM "AuthLoginAttempt" WHERE "key" = ANY($1::text[])`,
      keys
    );
  } catch (err) {
    console.error('Clear login attempts error:', err);
  }
}

export async function clearLoginAttemptsByEmail(email: string): Promise<void> {
  try {
    await ensureLoginAttemptTable();
    const normalizedEmail = email.trim().toLowerCase().slice(0, 200);
    await prisma.$executeRawUnsafe(
      `DELETE FROM "AuthLoginAttempt" WHERE "key" = $1 OR "key" LIKE $2`,
      `email:${normalizedEmail}`,
      `ip_email:%:${normalizedEmail}`
    );
  } catch (err) {
    console.error('Clear login attempts by email error:', err);
  }
}
