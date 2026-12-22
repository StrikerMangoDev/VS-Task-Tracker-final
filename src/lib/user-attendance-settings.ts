import { prisma } from '@/lib/db/prisma';

export interface UserAttendanceSettings {
  autoBreakEnabled: boolean;
  checkInRequired: boolean;
}

export const DEFAULT_USER_ATTENDANCE_SETTINGS: UserAttendanceSettings = {
  autoBreakEnabled: true,
  checkInRequired: true,
};

let ensureTablePromise: Promise<void> | null = null;
let tableReady = false;

/**
 * Ensures UserAttendanceSetting table exists without requiring manual production schema migrations.
 */
export async function ensureUserAttendanceSettingsTable(): Promise<void> {
  if (tableReady) return;
  if (!ensureTablePromise) {
    ensureTablePromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "UserAttendanceSetting" (
          "userId" TEXT PRIMARY KEY,
          "autoBreakEnabled" BOOLEAN NOT NULL DEFAULT true,
          "checkInRequired" BOOLEAN NOT NULL DEFAULT true,
          "updatedById" TEXT,
          "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      tableReady = true;
    })().catch((err) => {
      ensureTablePromise = null;
      throw err;
    });
  }
  await ensureTablePromise;
}

export async function getUserAttendanceSettings(userId: string): Promise<UserAttendanceSettings> {
  if (!userId) return { ...DEFAULT_USER_ATTENDANCE_SETTINGS };
  await ensureUserAttendanceSettingsTable();

  const rows = await prisma.$queryRawUnsafe<
    Array<{ autoBreakEnabled: boolean; checkInRequired: boolean }>
  >(
    `SELECT "autoBreakEnabled", "checkInRequired"
     FROM "UserAttendanceSetting"
     WHERE "userId" = $1`,
    userId
  );

  if (rows.length === 0) {
    return { ...DEFAULT_USER_ATTENDANCE_SETTINGS };
  }

  return {
    autoBreakEnabled: Boolean(rows[0].autoBreakEnabled),
    checkInRequired: Boolean(rows[0].checkInRequired),
  };
}

export async function listUserAttendanceSettingsMap(
  userIds?: string[]
): Promise<Map<string, UserAttendanceSettings>> {
  await ensureUserAttendanceSettingsTable();

  const rows =
    userIds && userIds.length > 0
      ? await prisma.$queryRawUnsafe<
          Array<{ userId: string; autoBreakEnabled: boolean; checkInRequired: boolean }>
        >(
          `SELECT "userId", "autoBreakEnabled", "checkInRequired"
           FROM "UserAttendanceSetting"
           WHERE "userId" = ANY($1::text[])`,
          userIds
        )
      : await prisma.$queryRawUnsafe<
          Array<{ userId: string; autoBreakEnabled: boolean; checkInRequired: boolean }>
        >(
          `SELECT "userId", "autoBreakEnabled", "checkInRequired"
           FROM "UserAttendanceSetting"`
        );

  const map = new Map<string, UserAttendanceSettings>();
  for (const r of rows) {
    map.set(r.userId, {
      autoBreakEnabled: Boolean(r.autoBreakEnabled),
      checkInRequired: Boolean(r.checkInRequired),
    });
  }
  return map;
}

export async function upsertUserAttendanceSettings(
  userId: string,
  input: {
    autoBreakEnabled?: boolean;
    checkInRequired?: boolean;
    updatedById?: string | null;
  }
): Promise<UserAttendanceSettings> {
  await ensureUserAttendanceSettingsTable();
  const current = await getUserAttendanceSettings(userId);
  const autoBreakEnabled =
    typeof input.autoBreakEnabled === 'boolean'
      ? input.autoBreakEnabled
      : current.autoBreakEnabled;
  const checkInRequired =
    typeof input.checkInRequired === 'boolean'
      ? input.checkInRequired
      : current.checkInRequired;

  await prisma.$executeRawUnsafe(
    `INSERT INTO "UserAttendanceSetting" ("userId", "autoBreakEnabled", "checkInRequired", "updatedById", "updatedAt")
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT ("userId") DO UPDATE SET
       "autoBreakEnabled" = $2,
       "checkInRequired" = $3,
       "updatedById" = $4,
       "updatedAt" = NOW()`,
    userId,
    autoBreakEnabled,
    checkInRequired,
    input.updatedById || null
  );

  return { autoBreakEnabled, checkInRequired };
}

export async function deleteUserAttendanceSettings(userId: string): Promise<void> {
  await ensureUserAttendanceSettingsTable();
  await prisma.$executeRawUnsafe(
    `DELETE FROM "UserAttendanceSetting" WHERE "userId" = $1`,
    userId
  );
}
