import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/db/prisma';
import { encodeChecklistIntoDesc, type TaskChecklistItem } from '@/lib/task-checklist';
import { getIstDateString } from '@/lib/date/ist';
import { sendWebPushToUsers } from '@/lib/web-push';
import {
  isDeliverableWorkEmail,
  isMicrosoftGraphConfigured,
  sendWebinarOwnerOutlookEmail,
} from '@/lib/microsoft-graph';

export const WEBINAR_ACCESS_LEVELS = ['NONE', 'VIEW', 'EDIT'] as const;
export type WebinarAccessLevel = (typeof WEBINAR_ACCESS_LEVELS)[number];

export const WEBINAR_SECTIONS = ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'] as const;
export type WebinarSection = (typeof WEBINAR_SECTIONS)[number];

export const WEBINAR_ACCESS_SCOPES = ['WEBINAR', 'ADVANCE_CLASS', 'BOTH'] as const;
export type WebinarAccessScope = (typeof WEBINAR_ACCESS_SCOPES)[number];

export const DEFAULT_AUTOMATION_CHECKLIST_ITEMS: readonly string[] = [
  'Landing page next webinar Date update',
  'Payment link (97/99) date update',
  'Whatsapp group update in landing page',
];

export interface WebinarUserPermission {
  accessLevel: WebinarAccessLevel;
  allowedScope: WebinarAccessScope;
  allowedSections: WebinarSection[];
  isAutomationDepartment: boolean;
  canTickAutomation: boolean;
}

export interface AutomationChecklistItemRecord {
  id: string;
  checklistId: string;
  label: string;
  isDefault: boolean;
  isCompleted: boolean;
  checkedById: string | null;
  checkedByName: string | null;
  checkedAt: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface AutomationChecklistRecord {
  id: string;
  title: string;
  targetDate: string | null;
  scheduledTime: string;
  webinarEventId: string | null;
  taskOwners: WebinarTaskOwner[];
  mailSendMode: WebinarMailSendMode;
  mailScheduleDate: string | null;
  mailScheduleTime: string | null;
  mailSenderEmail: string | null;
  mailSenderName: string | null;
  mailSentAt: string | null;
  mailLastError: string | null;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  items: AutomationChecklistItemRecord[];
}

export const WEBINAR_EVENT_TYPES = ['WEBINAR', 'ADVANCE_CLASS'] as const;
export type WebinarEventType = (typeof WEBINAR_EVENT_TYPES)[number];

export const WEBINAR_EVENT_STATUSES = ['SCHEDULED', 'LIVE', 'COMPLETED', 'CANCELLED'] as const;
export type WebinarEventStatus = (typeof WEBINAR_EVENT_STATUSES)[number];

export const WEBINAR_MAIL_SEND_MODES = ['IMMEDIATE', 'SCHEDULED', 'NONE'] as const;
export type WebinarMailSendMode = (typeof WEBINAR_MAIL_SEND_MODES)[number];

export interface WebinarTaskOwner {
  type: 'USER' | 'EMAIL';
  userId?: string | null;
  name?: string | null;
  email: string;
}

export const WEBINAR_GLOBAL_ADMIN_ROLES = new Set([
  'ADMIN',
  'SUPER_ADMIN',
  'SUPERADMIN',
  'CEO',
]);

export interface WebinarCalendarEventRecord {
  id: string;
  eventType: WebinarEventType;
  title: string;
  eventDate: string;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  trainerName: string | null;
  status: WebinarEventStatus;
  meetingLink: string | null;
  recordingLink: string | null;
  leadSource: string | null;
  notes: string | null;
  taskOwners: WebinarTaskOwner[];
  mailSendMode: WebinarMailSendMode;
  mailScheduleDate: string | null;
  mailScheduleTime: string | null;
  mailSenderEmail: string | null;
  mailSenderName: string | null;
  mailSentAt: string | null;
  mailLastError: string | null;
  departmentId: string | null;
  createdById: string;
  createdByName: string;
  updatedById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebinarAccessRule {
  departmentId: string;
  accessLevel: WebinarAccessLevel;
  allowedScope: WebinarAccessScope;
  allowedSections: WebinarSection[];
}

export function parseAllowedSections(raw: string | null | undefined): WebinarSection[] {
  const value = (raw || '').trim().toUpperCase();
  if (!value || value === 'BOTH') return ['WEBINAR', 'ADVANCE_CLASS'];
  if (value === 'ALL') return ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'];

  const set = new Set<WebinarSection>();
  for (const token of value.split(',').map((s) => s.trim())) {
    if (token === 'BOTH') {
      set.add('WEBINAR');
      set.add('ADVANCE_CLASS');
    } else if (token === 'ALL') {
      set.add('WEBINAR');
      set.add('ADVANCE_CLASS');
      set.add('AUTOMATION');
    } else if ((WEBINAR_SECTIONS as readonly string[]).includes(token)) {
      set.add(token as WebinarSection);
    }
  }
  return set.size > 0 ? WEBINAR_SECTIONS.filter((s) => set.has(s)) : ['WEBINAR', 'ADVANCE_CLASS'];
}

export function serializeAllowedSections(sections: readonly WebinarSection[]): string {
  const unique = WEBINAR_SECTIONS.filter((s) => sections.includes(s));
  if (unique.length === 0) return 'BOTH';
  return unique.join(',');
}

export function sectionsToLegacyScope(sections: readonly WebinarSection[]): WebinarAccessScope {
  const hasWeb = sections.includes('WEBINAR');
  const hasAdv = sections.includes('ADVANCE_CLASS');
  if (hasWeb && hasAdv) return 'BOTH';
  if (hasAdv) return 'ADVANCE_CLASS';
  if (hasWeb) return 'WEBINAR';
  return 'BOTH';
}

let ensureTablesPromise: Promise<void> | null = null;
let tablesReady = false;

/**
 * Ensures WebinarCalendarAccess and WebinarCalendarEvent tables exist without requiring
 * separate production Prisma schema migrations.
 */
export async function ensureWebinarCalendarTables(): Promise<void> {
  if (tablesReady) return;
  if (!ensureTablesPromise) {
    ensureTablesPromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "WebinarCalendarAccess" (
          "departmentId" TEXT PRIMARY KEY,
          "accessLevel" TEXT NOT NULL DEFAULT 'NONE',
          "allowedScope" TEXT NOT NULL DEFAULT 'BOTH',
          "updatedById" TEXT,
          "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarAccess" ADD COLUMN IF NOT EXISTS "allowedScope" TEXT NOT NULL DEFAULT 'BOTH'
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "WebinarCalendarEvent" (
          "id" TEXT PRIMARY KEY,
          "eventType" TEXT NOT NULL,
          "title" TEXT NOT NULL,
          "eventDate" TEXT NOT NULL,
          "endDate" TEXT,
          "startTime" TEXT,
          "endTime" TEXT,
          "trainerName" TEXT,
          "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
          "meetingLink" TEXT,
          "recordingLink" TEXT,
          "notes" TEXT,
          "departmentId" TEXT,
          "createdById" TEXT NOT NULL,
          "createdByName" TEXT NOT NULL,
          "updatedById" TEXT,
          "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarEvent" ADD COLUMN IF NOT EXISTS "endDate" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarEvent" ADD COLUMN IF NOT EXISTS "recordingLink" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarEvent" ADD COLUMN IF NOT EXISTS "leadSource" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarEvent" ADD COLUMN IF NOT EXISTS "taskOwners" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarEvent" ADD COLUMN IF NOT EXISTS "mailSendMode" TEXT NOT NULL DEFAULT 'IMMEDIATE'
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarEvent" ADD COLUMN IF NOT EXISTS "mailScheduleDate" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarEvent" ADD COLUMN IF NOT EXISTS "mailScheduleTime" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarEvent" ADD COLUMN IF NOT EXISTS "mailSenderEmail" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarEvent" ADD COLUMN IF NOT EXISTS "mailSenderName" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarEvent" ADD COLUMN IF NOT EXISTS "mailSentAt" TIMESTAMPTZ
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarCalendarEvent" ADD COLUMN IF NOT EXISTS "mailLastError" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "WebinarCalendarEvent_eventDate_idx"
        ON "WebinarCalendarEvent" ("eventDate" ASC)
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "WebinarAutomationChecklist" (
          "id" TEXT PRIMARY KEY,
          "title" TEXT NOT NULL,
          "targetDate" TEXT,
          "scheduledTime" TEXT NOT NULL DEFAULT '14:00',
          "webinarEventId" TEXT,
          "createdById" TEXT NOT NULL,
          "createdByName" TEXT NOT NULL,
          "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarAutomationChecklist" ADD COLUMN IF NOT EXISTS "scheduledTime" TEXT NOT NULL DEFAULT '14:00'
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarAutomationChecklist" ADD COLUMN IF NOT EXISTS "webinarEventId" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarAutomationChecklist" ADD COLUMN IF NOT EXISTS "linkedTaskId" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarAutomationChecklist" ADD COLUMN IF NOT EXISTS "taskOwners" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarAutomationChecklist" ADD COLUMN IF NOT EXISTS "mailSendMode" TEXT NOT NULL DEFAULT 'NONE'
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarAutomationChecklist" ADD COLUMN IF NOT EXISTS "mailScheduleDate" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarAutomationChecklist" ADD COLUMN IF NOT EXISTS "mailScheduleTime" TEXT DEFAULT '11:00'
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarAutomationChecklist" ADD COLUMN IF NOT EXISTS "mailSenderEmail" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarAutomationChecklist" ADD COLUMN IF NOT EXISTS "mailSenderName" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarAutomationChecklist" ADD COLUMN IF NOT EXISTS "mailSentAt" TIMESTAMPTZ
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "WebinarAutomationChecklist" ADD COLUMN IF NOT EXISTS "mailLastError" TEXT
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "WebinarAutomationChecklistItem" (
          "id" TEXT PRIMARY KEY,
          "checklistId" TEXT NOT NULL,
          "label" TEXT NOT NULL,
          "isDefault" BOOLEAN NOT NULL DEFAULT false,
          "isCompleted" BOOLEAN NOT NULL DEFAULT false,
          "checkedById" TEXT,
          "checkedByName" TEXT,
          "checkedAt" TIMESTAMPTZ,
          "sortOrder" INTEGER NOT NULL DEFAULT 0,
          "createdById" TEXT,
          "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "WebinarAutomationChecklistItem_checklist_idx"
        ON "WebinarAutomationChecklistItem" ("checklistId", "sortOrder" ASC)
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "WebinarCalendarUnseen" (
          "userId" TEXT NOT NULL,
          "entityType" TEXT NOT NULL,
          "entityId" TEXT NOT NULL,
          "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY ("userId", "entityId")
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "WebinarCalendarUnseen_user_idx"
        ON "WebinarCalendarUnseen" ("userId", "createdAt" DESC)
      `);
      tablesReady = true;
    })().catch((err) => {
      ensureTablesPromise = null;
      throw err;
    });
  }
  await ensureTablesPromise;
}

export function isWebinarGlobalAdmin(role?: string | null): boolean {
  return Boolean(role && WEBINAR_GLOBAL_ADMIN_ROLES.has(role.toUpperCase()));
}

function accessRank(level: string | null | undefined): number {
  if (level === 'EDIT') return 2;
  if (level === 'VIEW') return 1;
  return 0;
}

export function isEventTypeAllowedForSections(
  eventType: WebinarEventType,
  sections: readonly WebinarSection[]
): boolean {
  return sections.includes(eventType);
}

/**
 * Resolves effective Webinar & Advance Class Calendar access level and allowed sections:
 * - Global Admins (ADMIN, SUPER_ADMIN, CEO) always receive EDIT + all 3 sections.
 * - Other users inherit highest level (EDIT > VIEW > NONE) and union of granted sections.
 */
export async function resolveUserWebinarPermission(userId: string): Promise<WebinarUserPermission> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      status: true,
      departmentId: true,
      role: { select: { name: true } },
      department: {
        select: {
          id: true,
          name: true,
          parentId: true,
          parent: { select: { id: true, name: true } },
        },
      },
      managedDepartments: {
        select: {
          departmentId: true,
          department: { select: { id: true, name: true, parentId: true } },
        },
      },
    },
  });

  if (!user || user.status !== 'ACTIVE') {
    return {
      accessLevel: 'NONE',
      allowedScope: 'BOTH',
      allowedSections: [],
      isAutomationDepartment: false,
      canTickAutomation: false,
    };
  }
  if (isWebinarGlobalAdmin(user.role?.name)) {
    await ensureWebinarCalendarTables().catch(() => {});
    return {
      accessLevel: 'EDIT',
      allowedScope: 'BOTH',
      allowedSections: ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'],
      isAutomationDepartment: false,
      canTickAutomation: true,
    };
  }

  await ensureWebinarCalendarTables();

  const deptNames = [
    user.department?.name,
    user.department?.parent?.name,
    ...(user.managedDepartments || []).map((md) => md.department?.name),
  ].filter(Boolean) as string[];
  const isAutomationDepartment = deptNames.some((n) => n.toLowerCase().includes('automation'));

  const deptIds = new Set<string>();
  if (user.departmentId) deptIds.add(user.departmentId);
  if (user.department?.parentId) deptIds.add(user.department.parentId);
  for (const md of user.managedDepartments || []) {
    if (md.departmentId) deptIds.add(md.departmentId);
    if (md.department?.parentId) deptIds.add(md.department.parentId);
  }

  if (deptIds.size === 0) {
    return {
      accessLevel: 'NONE',
      allowedScope: 'BOTH',
      allowedSections: [],
      isAutomationDepartment,
      canTickAutomation: false,
    };
  }

  const rows = await prisma.$queryRawUnsafe<
    Array<{ accessLevel: string; allowedScope: string | null }>
  >(
    `SELECT "accessLevel", "allowedScope" FROM "WebinarCalendarAccess" WHERE "departmentId" = ANY($1::text[])`,
    Array.from(deptIds)
  );

  let bestLevel: WebinarAccessLevel = 'NONE';
  const grantedSections = new Set<WebinarSection>();

  for (const row of rows) {
    if (accessRank(row.accessLevel) > accessRank(bestLevel)) {
      bestLevel = row.accessLevel === 'EDIT' ? 'EDIT' : row.accessLevel === 'VIEW' ? 'VIEW' : 'NONE';
    }
    if (row.accessLevel === 'VIEW' || row.accessLevel === 'EDIT') {
      for (const sec of parseAllowedSections(row.allowedScope)) {
        grantedSections.add(sec);
      }
    }
  }

  if (bestLevel === 'NONE' || grantedSections.size === 0) {
    return {
      accessLevel: 'NONE',
      allowedScope: 'BOTH',
      allowedSections: [],
      isAutomationDepartment,
      canTickAutomation: false,
    };
  }

  const allowedSections = WEBINAR_SECTIONS.filter((s) => grantedSections.has(s));
  const hasAutomationSection = allowedSections.includes('AUTOMATION');
  const canTickAutomation =
    hasAutomationSection &&
    (bestLevel === 'EDIT' || (bestLevel === 'VIEW' && isAutomationDepartment));

  return {
    accessLevel: bestLevel,
    allowedScope: sectionsToLegacyScope(allowedSections),
    allowedSections,
    isAutomationDepartment,
    canTickAutomation,
  };
}

export async function resolveUserWebinarAccess(userId: string): Promise<WebinarAccessLevel> {
  const perm = await resolveUserWebinarPermission(userId);
  return perm.accessLevel;
}

/**
 * Returns all ACTIVE user IDs who currently have access to the given calendar section.
 */
async function getWebinarSectionRecipientIds(
  section: WebinarSection,
  excludeUserId?: string | null
): Promise<string[]> {
  await ensureWebinarCalendarTables();

  const [rules, users] = await Promise.all([
    prisma.$queryRawUnsafe<Array<{ departmentId: string; accessLevel: string; allowedScope: string | null }>>(
      `SELECT "departmentId", "accessLevel", "allowedScope" FROM "WebinarCalendarAccess"`
    ),
    prisma.user.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true,
        departmentId: true,
        role: { select: { name: true } },
        department: { select: { id: true, parentId: true } },
        managedDepartments: {
          select: {
            departmentId: true,
            department: { select: { id: true, parentId: true } },
          },
        },
      },
    }),
  ]);

  const ruleMap = new Map(rules.map((r) => [r.departmentId, r]));
  const eligible: string[] = [];

  for (const u of users) {
    if (excludeUserId && u.id === excludeUserId) continue;

    if (isWebinarGlobalAdmin(u.role?.name)) {
      eligible.push(u.id);
      continue;
    }

    const deptIds = new Set<string>();
    if (u.departmentId) deptIds.add(u.departmentId);
    if (u.department?.parentId) deptIds.add(u.department.parentId);
    for (const md of u.managedDepartments || []) {
      if (md.departmentId) deptIds.add(md.departmentId);
      if (md.department?.parentId) deptIds.add(md.department.parentId);
    }

    let bestRank = 0;
    const sections = new Set<WebinarSection>();
    for (const did of deptIds) {
      const r = ruleMap.get(did);
      if (!r) continue;
      const rk = accessRank(r.accessLevel);
      if (rk > bestRank) bestRank = rk;
      if (rk > 0) {
        for (const sec of parseAllowedSections(r.allowedScope)) {
          sections.add(sec);
        }
      }
    }

    if (bestRank > 0 && sections.has(section)) {
      eligible.push(u.id);
    }
  }

  return eligible;
}

async function dispatchWebinarCalendarNotifications(params: {
  section: WebinarSection;
  entityId: string;
  title: string;
  body: string;
  addedById?: string | null;
}): Promise<void> {
  try {
    const recipients = await getWebinarSectionRecipientIds(params.section, params.addedById);
    if (recipients.length === 0) return;

    await prisma.$executeRawUnsafe(
      `INSERT INTO "WebinarCalendarUnseen" ("userId", "entityType", "entityId", "createdAt")
       SELECT uid, $2, $3, NOW()
       FROM UNNEST($1::text[]) AS uid
       ON CONFLICT ("userId", "entityId") DO NOTHING`,
      recipients,
      params.section,
      params.entityId
    );

    await sendWebPushToUsers(recipients, {
      title: params.title,
      body: params.body,
      url: '/webinar-calendar',
      tag: `mtt-webinar-${params.entityId}`,
    });
  } catch (err) {
    console.error('Failed to dispatch webinar calendar notifications:', err);
  }
}

export async function listUserUnseenWebinarIds(
  userId: string
): Promise<{ entityIds: string[]; count: number }> {
  await ensureWebinarCalendarTables();
  const perm = await resolveUserWebinarPermission(userId);
  if (perm.accessLevel === 'NONE' || perm.allowedSections.length === 0) {
    return { entityIds: [], count: 0 };
  }

  const rows = await prisma.$queryRawUnsafe<Array<{ entityId: string; entityType: string }>>(
    `SELECT u."entityId", u."entityType"
     FROM "WebinarCalendarUnseen" u
     WHERE u."userId" = $1
       AND u."entityType" = ANY($2::text[])
       AND (
         (u."entityType" IN ('WEBINAR', 'ADVANCE_CLASS') AND EXISTS (
           SELECT 1 FROM "WebinarCalendarEvent" e WHERE e."id" = u."entityId"
         ))
         OR
         (u."entityType" = 'AUTOMATION' AND EXISTS (
           SELECT 1 FROM "WebinarAutomationChecklist" c WHERE c."id" = u."entityId"
         ))
       )
     ORDER BY u."createdAt" DESC`,
    userId,
    perm.allowedSections
  );

  const entityIds = rows.map((r) => r.entityId);
  return { entityIds, count: entityIds.length };
}

export async function markWebinarEntitySeen(
  userId: string,
  entityId: string
): Promise<{ entityIds: string[]; count: number }> {
  await ensureWebinarCalendarTables();
  await prisma.$executeRawUnsafe(
    `DELETE FROM "WebinarCalendarUnseen" WHERE "userId" = $1 AND "entityId" = $2`,
    userId,
    entityId
  );
  return listUserUnseenWebinarIds(userId);
}

export async function listRecentUnseenWebinarAlerts(userId: string, since: Date) {
  await ensureWebinarCalendarTables();
  const perm = await resolveUserWebinarPermission(userId);
  if (perm.accessLevel === 'NONE' || perm.allowedSections.length === 0) {
    return [];
  }

  const rows = await prisma.$queryRawUnsafe<
    Array<{
      entityId: string;
      entityType: string;
      createdAt: Date;
      eventTitle: string | null;
      eventDate: string | null;
      eventStartTime: string | null;
      eventCreator: string | null;
      checklistTitle: string | null;
      checklistDate: string | null;
      checklistTime: string | null;
      checklistCreator: string | null;
    }>
  >(
    `SELECT
       u."entityId",
       u."entityType",
       u."createdAt",
       e."title" AS "eventTitle",
       e."eventDate" AS "eventDate",
       e."startTime" AS "eventStartTime",
       e."createdByName" AS "eventCreator",
       c."title" AS "checklistTitle",
       c."targetDate" AS "checklistDate",
       c."scheduledTime" AS "checklistTime",
       c."createdByName" AS "checklistCreator"
     FROM "WebinarCalendarUnseen" u
     LEFT JOIN "WebinarCalendarEvent" e ON e."id" = u."entityId"
     LEFT JOIN "WebinarAutomationChecklist" c ON c."id" = u."entityId"
     WHERE u."userId" = $1
       AND u."createdAt" >= $2
       AND u."entityType" = ANY($3::text[])
       AND (e."id" IS NOT NULL OR c."id" IS NOT NULL)
     ORDER BY u."createdAt" DESC
     LIMIT 15`,
    userId,
    since,
    perm.allowedSections
  );

  return rows.map((r) => {
    if (r.entityType === 'AUTOMATION') {
      const dateStr = r.checklistDate || 'Scheduled';
      const timeStr = r.checklistTime || '14:00';
      return {
        id: `webinar-${r.entityId}`,
        kind: 'WEBINAR' as const,
        title: `New Automation Checklist: ${r.checklistTitle || 'Automation'}`,
        message: `Date: ${dateStr} (${timeStr}) • Added by ${r.checklistCreator || 'Admin'}`,
        senderName: r.checklistCreator || 'System',
        tag: `mtt-webinar-${r.entityId}`,
        createdAt: r.createdAt,
      };
    }

    const label = r.entityType === 'ADVANCE_CLASS' ? 'Advance Class' : 'Webinar';
    const datePart = r.eventDate ? `Date: ${r.eventDate}` : '';
    const timePart = r.eventStartTime ? `(${r.eventStartTime})` : '';
    return {
      id: `webinar-${r.entityId}`,
      kind: 'WEBINAR' as const,
      title: `New ${label}: ${r.eventTitle || label}`,
      message: `${[datePart, timePart].filter(Boolean).join(' ')} • Added by ${r.eventCreator || 'Admin'}`.trim(),
      senderName: r.eventCreator || 'Admin',
      tag: `mtt-webinar-${r.entityId}`,
      createdAt: r.createdAt,
    };
  });
}

export async function listWebinarAccessRules(): Promise<WebinarAccessRule[]> {
  await ensureWebinarCalendarTables();
  const rows = await prisma.$queryRawUnsafe<
    Array<{ departmentId: string; accessLevel: string; allowedScope: string | null }>
  >(
    `SELECT "departmentId", "accessLevel", "allowedScope" FROM "WebinarCalendarAccess"`
  );
  return rows.map((r) => {
    const allowedSections = parseAllowedSections(r.allowedScope);
    return {
      departmentId: r.departmentId,
      accessLevel: r.accessLevel === 'EDIT' ? 'EDIT' : r.accessLevel === 'VIEW' ? 'VIEW' : 'NONE',
      allowedScope: sectionsToLegacyScope(allowedSections),
      allowedSections,
    };
  });
}

export async function saveWebinarAccessRules(
  rules: Array<{
    departmentId: string;
    accessLevel: WebinarAccessLevel;
    allowedScope?: WebinarAccessScope;
    allowedSections?: WebinarSection[];
  }>,
  updatedById: string
): Promise<void> {
  await ensureWebinarCalendarTables();
  const validIds = new Set(
    (await prisma.department.findMany({ select: { id: true } })).map((d) => d.id)
  );

  for (const rule of rules) {
    if (!validIds.has(rule.departmentId)) continue;
    const level: WebinarAccessLevel = WEBINAR_ACCESS_LEVELS.includes(rule.accessLevel)
      ? rule.accessLevel
      : 'NONE';

    const resolvedSections =
      Array.isArray(rule.allowedSections) && rule.allowedSections.length > 0
        ? rule.allowedSections
        : parseAllowedSections(rule.allowedScope);
    const serializedScope = serializeAllowedSections(resolvedSections);

    await prisma.$executeRawUnsafe(
      `INSERT INTO "WebinarCalendarAccess" ("departmentId", "accessLevel", "allowedScope", "updatedById", "updatedAt")
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT ("departmentId") DO UPDATE SET
         "accessLevel" = EXCLUDED."accessLevel",
         "allowedScope" = EXCLUDED."allowedScope",
         "updatedById" = EXCLUDED."updatedById",
         "updatedAt" = NOW()`,
      rule.departmentId,
      level,
      serializedScope,
      updatedById
    );
  }
}

function parseTaskOwnersJson(raw: string | null | undefined): WebinarTaskOwner[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: WebinarTaskOwner[] = [];
    for (const item of parsed) {
      const email = typeof item?.email === 'string' ? item.email.trim() : '';
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
      const key = email.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({
        type: item?.type === 'USER' ? 'USER' : 'EMAIL',
        userId: typeof item?.userId === 'string' ? item.userId : null,
        name: typeof item?.name === 'string' && item.name.trim() ? item.name.trim() : null,
        email,
      });
    }
    return result;
  } catch {
    return [];
  }
}

function normalizeMailSendMode(raw: string | null | undefined): WebinarMailSendMode {
  const val = (raw || '').trim().toUpperCase();
  if (val === 'SCHEDULED' || val === 'NONE' || val === 'IMMEDIATE') return val;
  return 'IMMEDIATE';
}

function formatEventDateForEmail(ev: { eventType: WebinarEventType; eventDate: string; endDate: string | null }): string {
  if (ev.eventType === 'WEBINAR' && ev.endDate && ev.endDate > ev.eventDate) {
    return `${ev.eventDate} to ${ev.endDate} (3 Days)`;
  }
  return ev.eventDate;
}

function formatEventTimeForEmail(startTime: string | null, endTime: string | null): string {
  if (!startTime && !endTime) return 'Time TBA';
  if (startTime && endTime) return `${startTime} – ${endTime}`;
  return startTime || endTime || 'Time TBA';
}

function resolveWebinarPortalUrl(): string {
  const base =
    process.env.APP_BASE_URL?.trim() ||
    'https://ehroyg4sornspjktkmrelsol5a.apigateway.ap-mumbai-1.oci.customer-oci.com';
  return `${base.replace(/\/+$/, '')}/webinar-calendar`;
}

async function deliverWebinarOwnerMailForEvent(ev: WebinarCalendarEventRecord): Promise<void> {
  if (!ev.taskOwners || ev.taskOwners.length === 0) return;

  const fallbackEmail = process.env.HR_REMINDER_EMAIL?.trim() || 'hr@mangotreetechnology.com';
  const senderEmail =
    ev.mailSenderEmail && isDeliverableWorkEmail(ev.mailSenderEmail)
      ? ev.mailSenderEmail.trim()
      : ev.mailSenderEmail?.trim() || fallbackEmail;
  const senderName = ev.mailSenderName?.trim() || ev.createdByName || 'Portal Admin';

  const result = await sendWebinarOwnerOutlookEmail({
    senderEmail,
    fallbackSenderEmail: fallbackEmail,
    senderName,
    recipientEmails: ev.taskOwners.map((o) => o.email),
    ownerLabels: ev.taskOwners.map((o) => (o.name ? `${o.name} (${o.email})` : o.email)),
    eventType: ev.eventType,
    title: ev.title,
    dateLabel: formatEventDateForEmail(ev),
    timeLabel: formatEventTimeForEmail(ev.startTime, ev.endTime),
    leadSource: ev.leadSource,
    hostOrTrainer: ev.trainerName,
    meetingLink: ev.meetingLink,
    recordingLink: ev.recordingLink,
    notes: ev.notes,
    portalUrl: resolveWebinarPortalUrl(),
  });

  if (result.sent) {
    await prisma.$executeRawUnsafe(
      `UPDATE "WebinarCalendarEvent"
       SET "mailSentAt" = NOW(), "mailLastError" = NULL
       WHERE "id" = $1`,
      ev.id
    );
  } else {
    await prisma.$executeRawUnsafe(
      `UPDATE "WebinarCalendarEvent"
       SET "mailLastError" = $2
       WHERE "id" = $1`,
      ev.id,
      result.error || 'Failed to send mail'
    );
  }
}

let scheduledMailSyncInFlight: Promise<number> | null = null;
let lastScheduledMailCheckMs = 0;

/**
 * Triggers Outlook emails ONLY for scheduled Webinar/Advance Class events whose exact scheduled
 * IST date matches TODAY (`mailScheduleDate === todayIst`) and whose scheduled IST time has arrived.
 * Never triggers early (future date) or on later days (past date).
 */
export async function syncScheduledWebinarOwnerEmails(options?: { force?: boolean }): Promise<number> {
  const nowMs = Date.now();
  if (!options?.force && nowMs - lastScheduledMailCheckMs < 10_000) {
    return 0;
  }
  if (!options?.force && scheduledMailSyncInFlight) {
    return scheduledMailSyncInFlight;
  }

  const run = async (): Promise<number> => {
    try {
      await ensureWebinarCalendarTables();
      if (!isMicrosoftGraphConfigured()) {
        return 0;
      }

      const nowIst = new Date(Date.now() + 330 * 60_000);
      const todayIst = nowIst.toISOString().slice(0, 10);
      const nowIstHHmm = nowIst.toISOString().slice(11, 16);

      const { claimedEvents, claimedAutomations } = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('webinar_owner_scheduled_mail_sync'))`;

        const dueRows = await tx.$queryRawUnsafe<
          Array<{
            id: string;
            eventType: string;
            title: string;
            eventDate: string;
            endDate: string | null;
            startTime: string | null;
            endTime: string | null;
            trainerName: string | null;
            status: string;
            meetingLink: string | null;
            recordingLink: string | null;
            leadSource: string | null;
            notes: string | null;
            taskOwners: string | null;
            mailSendMode: string | null;
            mailScheduleDate: string | null;
            mailScheduleTime: string | null;
            mailSenderEmail: string | null;
            mailSenderName: string | null;
            mailSentAt: Date | null;
            mailLastError: string | null;
            departmentId: string | null;
            createdById: string;
            createdByName: string;
            updatedById: string | null;
            createdAt: Date;
            updatedAt: Date;
          }>
        >(
          `SELECT "id", "eventType", "title", "eventDate", "endDate", "startTime", "endTime",
                  "trainerName", "status", "meetingLink", "recordingLink", "leadSource", "notes",
                  "taskOwners", "mailSendMode", "mailScheduleDate", "mailScheduleTime",
                  "mailSenderEmail", "mailSenderName", "mailSentAt", "mailLastError",
                  "departmentId", "createdById", "createdByName", "updatedById", "createdAt", "updatedAt"
           FROM "WebinarCalendarEvent"
           WHERE "mailSendMode" = 'SCHEDULED'
             AND "mailSentAt" IS NULL
             AND "mailScheduleDate" = $1
             AND COALESCE(NULLIF("mailScheduleTime", ''), '09:00') <= $2`,
          todayIst,
          nowIstHHmm
        );

        const validRows = dueRows.filter((r) => parseTaskOwnersJson(r.taskOwners).length > 0);
        if (validRows.length > 0) {
          await tx.$executeRawUnsafe(
            `UPDATE "WebinarCalendarEvent"
             SET "mailSentAt" = NOW(), "mailLastError" = NULL
             WHERE "id" = ANY($1::text[])`,
            validRows.map((r) => r.id)
          );
        }

        const dueAutoRows = await tx.$queryRawUnsafe<
          Array<{
            id: string;
            title: string;
            targetDate: string | null;
            scheduledTime: string | null;
            taskOwners: string | null;
            mailSendMode: string | null;
            mailScheduleDate: string | null;
            mailScheduleTime: string | null;
            mailSenderEmail: string | null;
            mailSenderName: string | null;
            createdByName: string;
          }>
        >(
          `SELECT "id", "title", "targetDate", "scheduledTime",
                  "taskOwners", "mailSendMode", "mailScheduleDate", "mailScheduleTime",
                  "mailSenderEmail", "mailSenderName", "createdByName"
           FROM "WebinarAutomationChecklist"
           WHERE "mailSendMode" = 'SCHEDULED'
             AND "mailSentAt" IS NULL
             AND "mailScheduleDate" = $1
             AND COALESCE(NULLIF("mailScheduleTime", ''), '11:00') <= $2`,
          todayIst,
          nowIstHHmm
        );

        const validAutoRows = dueAutoRows.filter((r) => parseTaskOwnersJson(r.taskOwners).length > 0);
        if (validAutoRows.length > 0) {
          await tx.$executeRawUnsafe(
            `UPDATE "WebinarAutomationChecklist"
             SET "mailSentAt" = NOW(), "mailLastError" = NULL
             WHERE "id" = ANY($1::text[])`,
            validAutoRows.map((r) => r.id)
          );
        }

        return { claimedEvents: validRows, claimedAutomations: validAutoRows };
      });

      let sentCount = 0;
      const fallbackEmail = process.env.HR_REMINDER_EMAIL?.trim() || 'hr@mangotreetechnology.com';

      for (const r of claimedEvents) {
        const owners = parseTaskOwnersJson(r.taskOwners);
        const senderEmail =
          r.mailSenderEmail && isDeliverableWorkEmail(r.mailSenderEmail)
            ? r.mailSenderEmail.trim()
            : r.mailSenderEmail?.trim() || fallbackEmail;
        const senderName = r.mailSenderName?.trim() || r.createdByName || 'Portal Admin';

        const res = await sendWebinarOwnerOutlookEmail({
          senderEmail,
          fallbackSenderEmail: fallbackEmail,
          senderName,
          recipientEmails: owners.map((o) => o.email),
          ownerLabels: owners.map((o) => (o.name ? `${o.name} (${o.email})` : o.email)),
          eventType: r.eventType === 'ADVANCE_CLASS' ? 'ADVANCE_CLASS' : 'WEBINAR',
          title: r.title,
          dateLabel: formatEventDateForEmail({
            eventType: r.eventType === 'ADVANCE_CLASS' ? 'ADVANCE_CLASS' : 'WEBINAR',
            eventDate: r.eventDate,
            endDate: r.endDate || null,
          }),
          timeLabel: formatEventTimeForEmail(r.startTime, r.endTime),
          leadSource: r.leadSource || null,
          hostOrTrainer: r.trainerName,
          meetingLink: r.meetingLink,
          recordingLink: r.recordingLink || null,
          notes: r.notes,
          portalUrl: resolveWebinarPortalUrl(),
        });

        if (res.sent) {
          sentCount += 1;
        } else {
          await prisma.$executeRawUnsafe(
            `UPDATE "WebinarCalendarEvent" SET "mailLastError" = $2 WHERE "id" = $1`,
            r.id,
            res.error || 'Scheduled mail dispatch failed'
          );
        }
      }

      if (claimedAutomations.length > 0) {
        const autoItemRows = await prisma.$queryRawUnsafe<
          Array<{ checklistId: string; label: string }>
        >(
          `SELECT "checklistId", "label"
           FROM "WebinarAutomationChecklistItem"
           WHERE "checklistId" = ANY($1::text[])
           ORDER BY "sortOrder" ASC, "createdAt" ASC`,
          claimedAutomations.map((a) => a.id)
        );
        const itemsByAuto = new Map<string, string[]>();
        for (const item of autoItemRows) {
          const list = itemsByAuto.get(item.checklistId) || [];
          list.push(item.label);
          itemsByAuto.set(item.checklistId, list);
        }

        for (const a of claimedAutomations) {
          const owners = parseTaskOwnersJson(a.taskOwners);
          const senderEmail =
            a.mailSenderEmail && isDeliverableWorkEmail(a.mailSenderEmail)
              ? a.mailSenderEmail.trim()
              : a.mailSenderEmail?.trim() || fallbackEmail;
          const senderName = a.mailSenderName?.trim() || a.createdByName || 'Portal Admin';

          const res = await sendWebinarOwnerOutlookEmail({
            senderEmail,
            fallbackSenderEmail: fallbackEmail,
            senderName,
            recipientEmails: owners.map((o) => o.email),
            ownerLabels: owners.map((o) => (o.name ? `${o.name} (${o.email})` : o.email)),
            eventType: 'AUTOMATION',
            title: a.title,
            dateLabel: a.targetDate || todayIst,
            timeLabel: formatEventTimeForEmail(a.scheduledTime || '14:00', null),
            checklistItems: itemsByAuto.get(a.id) || [],
            portalUrl: resolveWebinarPortalUrl(),
          });

          if (res.sent) {
            sentCount += 1;
          } else {
            await prisma.$executeRawUnsafe(
              `UPDATE "WebinarAutomationChecklist" SET "mailLastError" = $2 WHERE "id" = $1`,
              a.id,
              res.error || 'Scheduled mail dispatch failed'
            );
          }
        }
      }

      lastScheduledMailCheckMs = Date.now();
      return sentCount;
    } catch (err) {
      console.error('Error syncing scheduled webinar owner emails:', err);
      return 0;
    } finally {
      scheduledMailSyncInFlight = null;
    }
  };

  scheduledMailSyncInFlight = run();
  return scheduledMailSyncInFlight;
}

export async function listWebinarEvents(
  sections: readonly WebinarSection[] = ['WEBINAR', 'ADVANCE_CLASS']
): Promise<WebinarCalendarEventRecord[]> {
  await ensureWebinarCalendarTables();
  const allowedEventTypes = sections.filter(
    (s): s is WebinarEventType => s === 'WEBINAR' || s === 'ADVANCE_CLASS'
  );
  if (allowedEventTypes.length === 0) return [];

  const filterClause =
    allowedEventTypes.length === 1
      ? `WHERE "eventType" = '${allowedEventTypes[0]}'`
      : '';

  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      eventType: string;
      title: string;
      eventDate: string;
      endDate: string | null;
      startTime: string | null;
      endTime: string | null;
      trainerName: string | null;
      status: string;
      meetingLink: string | null;
      recordingLink: string | null;
      leadSource: string | null;
      notes: string | null;
      taskOwners: string | null;
      mailSendMode: string | null;
      mailScheduleDate: string | null;
      mailScheduleTime: string | null;
      mailSenderEmail: string | null;
      mailSenderName: string | null;
      mailSentAt: Date | null;
      mailLastError: string | null;
      departmentId: string | null;
      createdById: string;
      createdByName: string;
      updatedById: string | null;
      createdAt: Date;
      updatedAt: Date;
    }>
  >(
    `SELECT "id", "eventType", "title", "eventDate", "endDate", "startTime", "endTime",
            "trainerName", "status", "meetingLink", "recordingLink", "leadSource", "notes",
            "taskOwners", "mailSendMode", "mailScheduleDate", "mailScheduleTime",
            "mailSenderEmail", "mailSenderName", "mailSentAt", "mailLastError",
            "departmentId", "createdById", "createdByName", "updatedById", "createdAt", "updatedAt"
     FROM "WebinarCalendarEvent"
     ${filterClause}
     ORDER BY "eventDate" ASC, COALESCE("startTime", '99:99') ASC, "createdAt" DESC`
  );

  return rows.map((r) => ({
    id: r.id,
    eventType: r.eventType === 'ADVANCE_CLASS' ? 'ADVANCE_CLASS' : 'WEBINAR',
    title: r.title,
    eventDate: r.eventDate,
    endDate: r.endDate || null,
    startTime: r.startTime,
    endTime: r.endTime,
    trainerName: r.trainerName,
    status: WEBINAR_EVENT_STATUSES.includes(r.status as WebinarEventStatus)
      ? (r.status as WebinarEventStatus)
      : 'SCHEDULED',
    meetingLink: r.meetingLink,
    recordingLink: r.recordingLink || null,
    leadSource: r.leadSource || null,
    notes: r.notes,
    taskOwners: parseTaskOwnersJson(r.taskOwners),
    mailSendMode: normalizeMailSendMode(r.mailSendMode),
    mailScheduleDate: r.mailScheduleDate || null,
    mailScheduleTime: r.mailScheduleTime || null,
    mailSenderEmail: r.mailSenderEmail || null,
    mailSenderName: r.mailSenderName || null,
    mailSentAt: r.mailSentAt ? new Date(r.mailSentAt).toISOString() : null,
    mailLastError: r.mailLastError || null,
    departmentId: r.departmentId,
    createdById: r.createdById,
    createdByName: r.createdByName,
    updatedById: r.updatedById,
    createdAt: new Date(r.createdAt).toISOString(),
    updatedAt: new Date(r.updatedAt).toISOString(),
  }));
}

export async function createWebinarEvent(input: {
  eventType: WebinarEventType;
  title: string;
  eventDate: string;
  endDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  trainerName?: string | null;
  status?: WebinarEventStatus;
  meetingLink?: string | null;
  recordingLink?: string | null;
  leadSource?: string | null;
  notes?: string | null;
  taskOwners?: WebinarTaskOwner[];
  mailSendMode?: WebinarMailSendMode;
  mailScheduleDate?: string | null;
  mailScheduleTime?: string | null;
  mailSenderEmail?: string | null;
  mailSenderName?: string | null;
  departmentId?: string | null;
  createdById: string;
  createdByName: string;
}): Promise<WebinarCalendarEventRecord> {
  await ensureWebinarCalendarTables();
  const id = randomUUID();
  const status = input.status || 'SCHEDULED';
  const cleanOwners = parseTaskOwnersJson(JSON.stringify(input.taskOwners || []));
  const mailSendMode: WebinarMailSendMode =
    cleanOwners.length === 0 ? 'NONE' : normalizeMailSendMode(input.mailSendMode);

  await prisma.$executeRawUnsafe(
    `INSERT INTO "WebinarCalendarEvent" (
       "id", "eventType", "title", "eventDate", "endDate", "startTime", "endTime",
       "trainerName", "status", "meetingLink", "recordingLink", "leadSource", "notes",
       "taskOwners", "mailSendMode", "mailScheduleDate", "mailScheduleTime",
       "mailSenderEmail", "mailSenderName",
       "departmentId", "createdById", "createdByName", "updatedById", "createdAt", "updatedAt"
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $21, NOW(), NOW())`,
    id,
    input.eventType,
    input.title,
    input.eventDate,
    input.endDate || null,
    input.startTime || null,
    input.endTime || null,
    input.trainerName || null,
    status,
    input.meetingLink || null,
    input.recordingLink || null,
    input.leadSource || null,
    input.notes || null,
    JSON.stringify(cleanOwners),
    mailSendMode,
    mailSendMode === 'SCHEDULED' ? input.mailScheduleDate || null : null,
    mailSendMode === 'SCHEDULED' ? input.mailScheduleTime || '09:00' : null,
    input.mailSenderEmail || null,
    input.mailSenderName || input.createdByName || null,
    input.departmentId || null,
    input.createdById,
    input.createdByName
  );

  let all = await listWebinarEvents();
  let created = all.find((e) => e.id === id);
  if (!created) throw new Error('Failed to load created calendar event');

  if (created.eventType === 'WEBINAR') {
    await syncAutomationForWebinar(created);
  }

  if (cleanOwners.length > 0) {
    if (mailSendMode === 'IMMEDIATE') {
      await deliverWebinarOwnerMailForEvent(created);
      all = await listWebinarEvents();
      created = all.find((e) => e.id === id) || created;
    } else if (mailSendMode === 'SCHEDULED') {
      await syncScheduledWebinarOwnerEmails({ force: true });
      all = await listWebinarEvents();
      created = all.find((e) => e.id === id) || created;
    }
  }

  const label = created.eventType === 'ADVANCE_CLASS' ? 'Advance Class' : 'Webinar';
  await dispatchWebinarCalendarNotifications({
    section: created.eventType,
    entityId: created.id,
    title: `New ${label}: ${created.title}`,
    body: `${created.eventDate}${created.startTime ? ` • ${created.startTime}` : ''} • Added by ${created.createdByName}`,
    addedById: created.createdById,
  });

  return created;
}

export async function updateWebinarEvent(
  id: string,
  input: {
    eventType: WebinarEventType;
    title: string;
    eventDate: string;
    endDate?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    trainerName?: string | null;
    status: WebinarEventStatus;
    meetingLink?: string | null;
    recordingLink?: string | null;
    leadSource?: string | null;
    notes?: string | null;
    taskOwners?: WebinarTaskOwner[];
    mailSendMode?: WebinarMailSendMode;
    mailScheduleDate?: string | null;
    mailScheduleTime?: string | null;
    mailSenderEmail?: string | null;
    mailSenderName?: string | null;
    resendMail?: boolean;
    updatedById: string;
  }
): Promise<WebinarCalendarEventRecord | null> {
  await ensureWebinarCalendarTables();
  const prevRows = await prisma.$queryRawUnsafe<
    Array<{
      taskOwners: string | null;
      mailSendMode: string | null;
      mailScheduleDate: string | null;
      mailScheduleTime: string | null;
      mailSentAt: Date | null;
      mailSenderEmail: string | null;
      mailSenderName: string | null;
    }>
  >(
    `SELECT "taskOwners", "mailSendMode", "mailScheduleDate", "mailScheduleTime", "mailSentAt", "mailSenderEmail", "mailSenderName"
     FROM "WebinarCalendarEvent"
     WHERE "id" = $1`,
    id
  );
  if (prevRows.length === 0) return null;
  const prev = prevRows[0];

  const cleanOwners =
    input.taskOwners !== undefined
      ? parseTaskOwnersJson(JSON.stringify(input.taskOwners))
      : parseTaskOwnersJson(prev.taskOwners);
  const mailSendMode: WebinarMailSendMode =
    cleanOwners.length === 0
      ? 'NONE'
      : input.mailSendMode !== undefined
        ? normalizeMailSendMode(input.mailSendMode)
        : normalizeMailSendMode(prev.mailSendMode);
  const nextScheduleDate = mailSendMode === 'SCHEDULED' ? (input.mailScheduleDate ?? prev.mailScheduleDate ?? null) : null;
  const nextScheduleTime = mailSendMode === 'SCHEDULED' ? (input.mailScheduleTime ?? prev.mailScheduleTime ?? '09:00') : null;

  const prevOwnersKey = JSON.stringify(parseTaskOwnersJson(prev.taskOwners).map((o) => o.email.toLowerCase()).sort());
  const nextOwnersKey = JSON.stringify(cleanOwners.map((o) => o.email.toLowerCase()).sort());
  const scheduleChanged =
    mailSendMode !== normalizeMailSendMode(prev.mailSendMode) ||
    (mailSendMode === 'SCHEDULED' &&
      (nextScheduleDate !== (prev.mailScheduleDate || null) ||
        nextScheduleTime !== (prev.mailScheduleTime || '09:00')));
  const shouldResetSent =
    Boolean(input.resendMail) ||
    scheduleChanged ||
    (prevOwnersKey !== nextOwnersKey && (!prev.mailSentAt || mailSendMode === 'IMMEDIATE' || mailSendMode === 'SCHEDULED'));

  const count = await prisma.$executeRawUnsafe(
    `UPDATE "WebinarCalendarEvent"
     SET "eventType" = $2,
         "title" = $3,
         "eventDate" = $4,
         "endDate" = $5,
         "startTime" = $6,
         "endTime" = $7,
         "trainerName" = $8,
         "status" = $9,
         "meetingLink" = $10,
         "recordingLink" = $11,
         "leadSource" = $12,
         "notes" = $13,
         "taskOwners" = $14,
         "mailSendMode" = $15,
         "mailScheduleDate" = $16,
         "mailScheduleTime" = $17,
         "mailSenderEmail" = COALESCE($18, "mailSenderEmail"),
         "mailSenderName" = COALESCE($19, "mailSenderName"),
         "mailSentAt" = CASE WHEN $20 THEN NULL ELSE "mailSentAt" END,
         "mailLastError" = CASE WHEN $20 THEN NULL ELSE "mailLastError" END,
         "updatedById" = $21,
         "updatedAt" = NOW()
     WHERE "id" = $1`,
    id,
    input.eventType,
    input.title,
    input.eventDate,
    input.endDate || null,
    input.startTime || null,
    input.endTime || null,
    input.trainerName || null,
    input.status,
    input.meetingLink || null,
    input.recordingLink || null,
    input.leadSource || null,
    input.notes || null,
    JSON.stringify(cleanOwners),
    mailSendMode,
    nextScheduleDate,
    nextScheduleTime,
    input.mailSenderEmail || null,
    input.mailSenderName || null,
    shouldResetSent,
    input.updatedById
  );

  if (!count) return null;
  let all = await listWebinarEvents();
  let updated = all.find((e) => e.id === id) || null;
  if (updated) {
    if (updated.eventType === 'WEBINAR') {
      await syncAutomationForWebinar(updated);
    } else {
      await deleteAutomationForWebinar(updated.id);
    }

    if (cleanOwners.length > 0 && !updated.mailSentAt) {
      if (mailSendMode === 'IMMEDIATE') {
        await deliverWebinarOwnerMailForEvent(updated);
        all = await listWebinarEvents();
        updated = all.find((e) => e.id === id) || updated;
      } else if (mailSendMode === 'SCHEDULED') {
        await syncScheduledWebinarOwnerEmails({ force: true });
        all = await listWebinarEvents();
        updated = all.find((e) => e.id === id) || updated;
      }
    }
  }
  return updated;
}

export async function deleteWebinarEvent(id: string): Promise<boolean> {
  await ensureWebinarCalendarTables();
  await deleteAutomationForWebinar(id);
  await prisma.$executeRawUnsafe(
    `DELETE FROM "WebinarCalendarUnseen" WHERE "entityId" = $1`,
    id
  );
  const count = await prisma.$executeRawUnsafe(
    `DELETE FROM "WebinarCalendarEvent" WHERE "id" = $1`,
    id
  );
  return Number(count) > 0;
}

async function insertChecklistRow(input: {
  title: string;
  targetDate?: string | null;
  scheduledTime?: string | null;
  webinarEventId?: string | null;
  taskOwners?: WebinarTaskOwner[];
  mailSenderEmail?: string | null;
  mailSenderName?: string | null;
  createdById: string;
  createdByName: string;
  items?: Array<{ label: string; isDefault?: boolean; isCompleted?: boolean }>;
}): Promise<string> {
  const checklistId = randomUUID();
  const timeStr = input.scheduledTime?.trim() || '14:00';
  const cleanOwners = parseTaskOwnersJson(JSON.stringify(input.taskOwners || []));
  const targetDate = input.targetDate || null;
  const hasScheduledMail = cleanOwners.length > 0 && Boolean(targetDate);
  const mailSendMode: WebinarMailSendMode = hasScheduledMail ? 'SCHEDULED' : 'NONE';

  await prisma.$executeRawUnsafe(
    `INSERT INTO "WebinarAutomationChecklist" (
       "id", "title", "targetDate", "scheduledTime", "webinarEventId",
       "taskOwners", "mailSendMode", "mailScheduleDate", "mailScheduleTime",
       "mailSenderEmail", "mailSenderName",
       "createdById", "createdByName", "createdAt", "updatedAt"
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())`,
    checklistId,
    input.title,
    targetDate,
    timeStr,
    input.webinarEventId || null,
    JSON.stringify(cleanOwners),
    mailSendMode,
    hasScheduledMail ? targetDate : null,
    '11:00',
    input.mailSenderEmail || null,
    input.mailSenderName || input.createdByName || null,
    input.createdById,
    input.createdByName
  );

  const itemsToInsert =
    Array.isArray(input.items) && input.items.length > 0
      ? input.items
      : DEFAULT_AUTOMATION_CHECKLIST_ITEMS.map((label) => ({
          label,
          isDefault: true,
          isCompleted: false,
        }));

  for (let i = 0; i < itemsToInsert.length; i++) {
    const item = itemsToInsert[i];
    const completed = Boolean(item.isCompleted);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "WebinarAutomationChecklistItem" (
         "id", "checklistId", "label", "isDefault", "isCompleted",
         "checkedById", "checkedByName", "checkedAt",
         "sortOrder", "createdById", "createdAt"
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $5 THEN NOW() ELSE NULL END, $8, $9, NOW())`,
      randomUUID(),
      checklistId,
      item.label,
      item.isDefault ?? false,
      completed,
      completed ? input.createdById : null,
      completed ? input.createdByName : null,
      i + 1,
      input.createdById
    );
  }

  return checklistId;
}

async function resolveAutomationManager() {
  const autoDepts = await prisma.department.findMany({
    where: { isActive: true, name: { contains: 'automation', mode: 'insensitive' } },
    select: { id: true, name: true, parentId: true },
  });
  if (autoDepts.length === 0) return null;

  const autoDeptIds = new Set(autoDepts.map((d) => d.id));
  const subDepts = await prisma.department.findMany({
    where: { isActive: true, parentId: { in: Array.from(autoDeptIds) } },
    select: { id: true },
  });
  for (const s of subDepts) autoDeptIds.add(s.id);

  const primaryDept = autoDepts.find((d) => !d.parentId) || autoDepts[0];
  const deptIdList = Array.from(autoDeptIds);

  const candidates = await prisma.user.findMany({
    where: {
      status: 'ACTIVE',
      role: { name: { in: ['DEPARTMENT_MANAGER', 'MANAGER', 'SUPER_MANAGER'] } },
      OR: [
        { departmentId: { in: deptIdList } },
        { managedDepartments: { some: { departmentId: { in: deptIdList } } } },
      ],
    },
    select: {
      id: true,
      name: true,
      departmentId: true,
      role: { select: { name: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  if (candidates.length === 0) return null;
  const manager =
    candidates.find((c) => c.role.name === 'DEPARTMENT_MANAGER') ||
    candidates.find((c) => c.role.name === 'MANAGER') ||
    candidates[0];

  return {
    managerId: manager.id,
    departmentId:
      manager.departmentId && autoDeptIds.has(manager.departmentId)
        ? manager.departmentId
        : primaryDept.id,
  };
}

export async function syncAutomationChecklistToManagerTask(checklistId: string): Promise<void> {
  try {
    await ensureWebinarCalendarTables();
    const clRows = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        title: string;
        targetDate: string | null;
        scheduledTime: string | null;
        linkedTaskId: string | null;
        createdById: string;
      }>
    >(
      `SELECT "id", "title", "targetDate", "scheduledTime", "linkedTaskId", "createdById"
       FROM "WebinarAutomationChecklist"
       WHERE "id" = $1`,
      checklistId
    );
    const cl = clRows[0];
    if (!cl) return;

    const itemRows = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        label: string;
        isCompleted: boolean;
        checkedById: string | null;
        checkedByName: string | null;
        checkedAt: Date | null;
      }>
    >(
      `SELECT "id", "label", "isCompleted", "checkedById", "checkedByName", "checkedAt"
       FROM "WebinarAutomationChecklistItem"
       WHERE "checklistId" = $1
       ORDER BY "sortOrder" ASC, "createdAt" ASC`,
      cl.id
    );

    const taskItems: TaskChecklistItem[] = itemRows.map((it) => ({
      id: it.id,
      text: it.label,
      completed: Boolean(it.isCompleted),
      ...(it.checkedById ? { completedById: it.checkedById } : {}),
      ...(it.checkedByName ? { completedByName: it.checkedByName } : {}),
      ...(it.checkedAt ? { completedAt: new Date(it.checkedAt).toISOString() } : {}),
    }));

    const dateStr = cl.targetDate || getIstDateString();
    const rawTime = (cl.scheduledTime || '14:00').trim();
    const hhmm = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : '14:00';
    const startDate = new Date(`${dateStr}T${hhmm}:00+05:30`);
    let dueDate = new Date(`${dateStr}T15:00:00+05:30`);
    if (hhmm >= '15:00') {
      const plusOneHour = new Date(startDate.getTime() + 60 * 60 * 1000);
      const endOfDay = new Date(`${dateStr}T23:59:00+05:30`);
      dueDate = plusOneHour <= endOfDay ? plusOneHour : endOfDay;
    }

    const baseDesc = `TYPE:Workflow Setup | NAME:${cl.title} | ASSIGNED_BY:System (Webinar Calendar) | START_DATE:${startDate.toISOString()} | TIMELINE:CUSTOM | WEBINAR_AUTOMATION_CHECKLIST:${cl.id} | Automation checklist auto-assigned for ${cl.title}.`;
    const fullDesc = encodeChecklistIntoDesc(baseDesc, taskItems);

    const existingTask = cl.linkedTaskId
      ? await prisma.task.findUnique({ where: { id: cl.linkedTaskId }, select: { id: true, status: true, completedAt: true } })
      : await prisma.task.findFirst({
          where: { description: { contains: `WEBINAR_AUTOMATION_CHECKLIST:${cl.id}` } },
          select: { id: true, status: true, completedAt: true },
        });

    const mgr = await resolveAutomationManager();
    const allItemsCompleted = taskItems.length > 0 && taskItems.every((it) => Boolean(it.completed));

    if (existingTask) {
      await prisma.task.update({
        where: { id: existingTask.id },
        data: {
          title: cl.title,
          description: fullDesc,
          startDate,
          dueDate,
          isPinned: true,
          ...(allItemsCompleted
            ? { status: 'COMPLETED', completedAt: existingTask.completedAt || new Date(), startedAt: null }
            : existingTask.status === 'COMPLETED'
              ? { status: 'ASSIGNED', completedAt: null }
              : {}),
          ...(mgr ? { assignedToId: mgr.managerId, departmentId: mgr.departmentId } : {}),
        },
      });
      if (cl.linkedTaskId !== existingTask.id) {
        await prisma.$executeRawUnsafe(
          `UPDATE "WebinarAutomationChecklist" SET "linkedTaskId" = $2 WHERE "id" = $1`,
          cl.id,
          existingTask.id
        );
      }
      return;
    }

    if (!mgr) return;

    const validCreator =
      cl.createdById && cl.createdById !== 'SYSTEM'
        ? await prisma.user.findUnique({ where: { id: cl.createdById }, select: { id: true } })
        : null;

    const createdTask = await prisma.task.create({
      data: {
        title: cl.title,
        description: fullDesc,
        priority: 'HIGH',
        status: 'ASSIGNED',
        frequency: 'ONE_TIME',
        startDate,
        dueDate,
        isPinned: true,
        isSystem: false,
        departmentId: mgr.departmentId,
        assignedToId: mgr.managerId,
        createdById: validCreator?.id || mgr.managerId,
      },
      select: { id: true },
    });

    await prisma.$executeRawUnsafe(
      `UPDATE "WebinarAutomationChecklist" SET "linkedTaskId" = $2 WHERE "id" = $1`,
      cl.id,
      createdTask.id
    );
  } catch (err) {
    console.error('Failed to sync automation checklist to manager task:', err);
  }
}

async function deleteLinkedManagerTask(checklistId: string): Promise<void> {
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ linkedTaskId: string | null }>>(
      `SELECT "linkedTaskId" FROM "WebinarAutomationChecklist" WHERE "id" = $1`,
      checklistId
    );
    const linkedTaskId = rows[0]?.linkedTaskId;
    if (linkedTaskId) {
      await prisma.task.deleteMany({ where: { id: linkedTaskId } });
    } else {
      await prisma.task.deleteMany({
        where: { description: { contains: `WEBINAR_AUTOMATION_CHECKLIST:${checklistId}` } },
      });
    }
  } catch (err) {
    console.error('Failed to delete linked manager task:', err);
  }
}

/**
 * Syncs checklist edits/ticks performed inside Department Tasks back to the Calendar's
 * WebinarAutomationChecklistItem table.
 */
export async function syncTaskChecklistBackToAutomation(
  taskDescription: string | null | undefined,
  taskItems: TaskChecklistItem[]
): Promise<void> {
  const match = (taskDescription || '').match(/WEBINAR_AUTOMATION_CHECKLIST:([^\s|]+)/);
  if (!match) return;
  const checklistId = match[1].trim();
  if (!checklistId) return;

  try {
    await ensureWebinarCalendarTables();
    const existingRows = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT "id" FROM "WebinarAutomationChecklistItem" WHERE "checklistId" = $1`,
      checklistId
    );
    const existingIds = new Set(existingRows.map((r) => r.id));

    const keepIds = taskItems.map((it) => it.id).filter(Boolean);
    if (keepIds.length > 0) {
      await prisma.$executeRawUnsafe(
        `DELETE FROM "WebinarAutomationChecklistItem"
         WHERE "checklistId" = $1 AND NOT ("id" = ANY($2::text[]))`,
        checklistId,
        keepIds
      );
    } else {
      await prisma.$executeRawUnsafe(
        `DELETE FROM "WebinarAutomationChecklistItem" WHERE "checklistId" = $1`,
        checklistId
      );
    }

    for (let i = 0; i < taskItems.length; i++) {
      const it = taskItems[i];
      if (existingIds.has(it.id)) {
        await prisma.$executeRawUnsafe(
          `UPDATE "WebinarAutomationChecklistItem"
           SET "label" = $2,
               "isCompleted" = $3,
               "checkedById" = $4,
               "checkedByName" = $5,
               "checkedAt" = $6,
               "sortOrder" = $7
           WHERE "id" = $1`,
          it.id,
          it.text?.trim() || 'Checklist Item',
          Boolean(it.completed),
          it.completed ? it.completedById || null : null,
          it.completed ? it.completedByName || null : null,
          it.completed && it.completedAt ? new Date(it.completedAt) : null,
          i + 1
        );
      } else if (it.text?.trim()) {
        await prisma.$executeRawUnsafe(
          `INSERT INTO "WebinarAutomationChecklistItem" (
             "id", "checklistId", "label", "isDefault", "isCompleted",
             "checkedById", "checkedByName", "checkedAt", "sortOrder", "createdAt"
           ) VALUES ($1, $2, $3, false, $4, $5, $6, $7, $8, NOW())
           ON CONFLICT ("id") DO NOTHING`,
          it.id,
          checklistId,
          it.text.trim(),
          Boolean(it.completed),
          it.completed ? it.completedById || null : null,
          it.completed ? it.completedByName || null : null,
          it.completed && it.completedAt ? new Date(it.completedAt) : null,
          i + 1
        );
      }
    }
  } catch (err) {
    console.error('Failed to sync task checklist back to automation calendar:', err);
  }
}

async function syncAutomationForWebinar(webinar: {
  id: string;
  title: string;
  eventDate: string;
  createdById: string;
  createdByName: string;
}): Promise<void> {
  const existing = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
    `SELECT "id" FROM "WebinarAutomationChecklist" WHERE "webinarEventId" = $1`,
    webinar.id
  );
  const autoTitle = `${webinar.title} Automation`;

  if (existing.length > 0) {
    await prisma.$executeRawUnsafe(
      `UPDATE "WebinarAutomationChecklist"
       SET "title" = $2,
           "targetDate" = $3,
           "scheduledTime" = '14:00',
           "mailScheduleDate" = CASE
             WHEN "mailSendMode" = 'SCHEDULED' AND "mailSentAt" IS NULL THEN $3
             ELSE "mailScheduleDate"
           END,
           "mailScheduleTime" = '11:00',
           "updatedAt" = NOW()
       WHERE "webinarEventId" = $1`,
      webinar.id,
      autoTitle,
      webinar.eventDate
    );
    await syncAutomationChecklistToManagerTask(existing[0].id);
  } else {
    const newId = await insertChecklistRow({
      title: autoTitle,
      targetDate: webinar.eventDate,
      scheduledTime: '14:00',
      webinarEventId: webinar.id,
      createdById: webinar.createdById,
      createdByName: webinar.createdByName,
    });
    await syncAutomationChecklistToManagerTask(newId);
    await dispatchWebinarCalendarNotifications({
      section: 'AUTOMATION',
      entityId: newId,
      title: `New Automation Checklist: ${autoTitle}`,
      body: `${webinar.eventDate} • 02:00 PM • Added by ${webinar.createdByName}`,
      addedById: webinar.createdById,
    });
  }
}

async function deleteAutomationForWebinar(webinarEventId: string): Promise<void> {
  const linked = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
    `SELECT "id" FROM "WebinarAutomationChecklist" WHERE "webinarEventId" = $1`,
    webinarEventId
  );
  for (const row of linked) {
    await deleteLinkedManagerTask(row.id);
    await prisma.$executeRawUnsafe(
      `DELETE FROM "WebinarCalendarUnseen" WHERE "entityId" = $1`,
      row.id
    );
    await prisma.$executeRawUnsafe(
      `DELETE FROM "WebinarAutomationChecklistItem" WHERE "checklistId" = $1`,
      row.id
    );
  }
  if (linked.length > 0) {
    await prisma.$executeRawUnsafe(
      `DELETE FROM "WebinarAutomationChecklist" WHERE "webinarEventId" = $1`,
      webinarEventId
    );
  }
}

export async function createAutomationChecklist(input: {
  title: string;
  targetDate?: string | null;
  scheduledTime?: string | null;
  taskOwners?: WebinarTaskOwner[];
  mailSenderEmail?: string | null;
  mailSenderName?: string | null;
  createdById: string;
  createdByName: string;
  items?: Array<{ label: string; isDefault?: boolean; isCompleted?: boolean }>;
}): Promise<AutomationChecklistRecord> {
  await ensureWebinarCalendarTables();
  const cleanOwners = parseTaskOwnersJson(JSON.stringify(input.taskOwners || []));
  const checklistId = await insertChecklistRow({
    title: input.title,
    targetDate: input.targetDate || null,
    scheduledTime: input.scheduledTime || '14:00',
    webinarEventId: null,
    taskOwners: cleanOwners,
    mailSenderEmail: input.mailSenderEmail || null,
    mailSenderName: input.mailSenderName || input.createdByName,
    createdById: input.createdById,
    createdByName: input.createdByName,
    items: input.items,
  });

  await syncAutomationChecklistToManagerTask(checklistId);

  if (cleanOwners.length > 0 && input.targetDate) {
    await syncScheduledWebinarOwnerEmails({ force: true });
  }

  const all = await listAutomationChecklists();
  const created = all.find((c) => c.id === checklistId);
  if (!created) throw new Error('Failed to load created checklist');

  await dispatchWebinarCalendarNotifications({
    section: 'AUTOMATION',
    entityId: created.id,
    title: `New Automation Checklist: ${created.title}`,
    body: `${created.targetDate || 'Scheduled'} • ${created.scheduledTime || '14:00'} • Added by ${created.createdByName}`,
    addedById: created.createdById,
  });

  return created;
}

export async function updateAutomationChecklistTaskOwners(input: {
  checklistId: string;
  taskOwners: WebinarTaskOwner[];
  mailSenderEmail?: string | null;
  mailSenderName?: string | null;
}): Promise<AutomationChecklistRecord | null> {
  await ensureWebinarCalendarTables();
  const existingRows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      targetDate: string | null;
      taskOwners: string | null;
      mailSentAt: Date | null;
      mailSenderEmail: string | null;
      mailSenderName: string | null;
    }>
  >(
    `SELECT "id", "targetDate", "taskOwners", "mailSentAt", "mailSenderEmail", "mailSenderName"
     FROM "WebinarAutomationChecklist"
     WHERE "id" = $1`,
    input.checklistId
  );
  if (existingRows.length === 0) return null;
  const current = existingRows[0];

  const cleanOwners = parseTaskOwnersJson(JSON.stringify(input.taskOwners || []));
  const prevEmails = parseTaskOwnersJson(current.taskOwners).map((o) => o.email.toLowerCase()).sort().join(',');
  const nextEmails = cleanOwners.map((o) => o.email.toLowerCase()).sort().join(',');
  const ownersChanged = prevEmails !== nextEmails;

  if (cleanOwners.length === 0) {
    await prisma.$executeRawUnsafe(
      `UPDATE "WebinarAutomationChecklist"
       SET "taskOwners" = '[]',
           "mailSendMode" = 'NONE',
           "mailScheduleDate" = NULL,
           "mailScheduleTime" = '11:00',
           "mailSentAt" = NULL,
           "mailLastError" = NULL,
           "updatedAt" = NOW()
       WHERE "id" = $1`,
      input.checklistId
    );
  } else {
    const hasDate = Boolean(current.targetDate);
    const shouldResetSent = ownersChanged;
    await prisma.$executeRawUnsafe(
      `UPDATE "WebinarAutomationChecklist"
       SET "taskOwners" = $2,
           "mailSendMode" = $3,
           "mailScheduleDate" = $4,
           "mailScheduleTime" = '11:00',
           "mailSenderEmail" = $5,
           "mailSenderName" = $6,
           "mailSentAt" = CASE WHEN $7 THEN NULL ELSE "mailSentAt" END,
           "mailLastError" = CASE WHEN $7 THEN NULL ELSE "mailLastError" END,
           "updatedAt" = NOW()
       WHERE "id" = $1`,
      input.checklistId,
      JSON.stringify(cleanOwners),
      hasDate ? 'SCHEDULED' : 'NONE',
      hasDate ? current.targetDate : null,
      input.mailSenderEmail || current.mailSenderEmail || null,
      input.mailSenderName || current.mailSenderName || null,
      shouldResetSent
    );

    if (hasDate) {
      await syncScheduledWebinarOwnerEmails({ force: true });
    }
  }

  const all = await listAutomationChecklists();
  return all.find((c) => c.id === input.checklistId) || null;
}

export async function listAutomationChecklists(): Promise<AutomationChecklistRecord[]> {
  await ensureWebinarCalendarTables();

  // Remove any legacy unlinked SYSTEM placeholder checklist from older builds
  const systemRows = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
    `SELECT "id" FROM "WebinarAutomationChecklist" WHERE "createdById" = 'SYSTEM' AND "webinarEventId" IS NULL`
  );
  for (const row of systemRows) {
    await deleteLinkedManagerTask(row.id);
    await prisma.$executeRawUnsafe(
      `DELETE FROM "WebinarAutomationChecklistItem" WHERE "checklistId" = $1`,
      row.id
    );
    await prisma.$executeRawUnsafe(
      `DELETE FROM "WebinarAutomationChecklist" WHERE "id" = $1`,
      row.id
    );
  }

  // Ensure every existing WEBINAR has its Day 1 2:00 PM Automation checklist
  const webinars = await prisma.$queryRawUnsafe<
    Array<{ id: string; title: string; eventDate: string; createdById: string; createdByName: string }>
  >(
    `SELECT "id", "title", "eventDate", "createdById", "createdByName"
     FROM "WebinarCalendarEvent"
     WHERE "eventType" = 'WEBINAR'`
  );
  for (const w of webinars) {
    const linked = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT "id" FROM "WebinarAutomationChecklist" WHERE "webinarEventId" = $1`,
      w.id
    );
    if (linked.length === 0) {
      await syncAutomationForWebinar(w);
    }
  }

  const checklists = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      title: string;
      targetDate: string | null;
      scheduledTime: string | null;
      webinarEventId: string | null;
      linkedTaskId: string | null;
      taskOwners: string | null;
      mailSendMode: string | null;
      mailScheduleDate: string | null;
      mailScheduleTime: string | null;
      mailSenderEmail: string | null;
      mailSenderName: string | null;
      mailSentAt: Date | null;
      mailLastError: string | null;
      createdById: string;
      createdByName: string;
      createdAt: Date;
      updatedAt: Date;
    }>
  >(
    `SELECT "id", "title", "targetDate", "scheduledTime", "webinarEventId", "linkedTaskId",
            "taskOwners", "mailSendMode", "mailScheduleDate", "mailScheduleTime",
            "mailSenderEmail", "mailSenderName", "mailSentAt", "mailLastError",
            "createdById", "createdByName", "createdAt", "updatedAt"
     FROM "WebinarAutomationChecklist"
     ORDER BY COALESCE("targetDate", '9999-99-99') ASC, COALESCE("scheduledTime", '14:00') ASC, "createdAt" DESC`
  );

  // Backfill linked task if any checklist doesn't have one yet and an Automation manager exists
  for (const c of checklists) {
    if (!c.linkedTaskId) {
      await syncAutomationChecklistToManagerTask(c.id);
    }
  }

  if (checklists.length === 0) {
    return [];
  }

  const checklistIds = checklists.map((c) => c.id);
  const itemRows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      checklistId: string;
      label: string;
      isDefault: boolean;
      isCompleted: boolean;
      checkedById: string | null;
      checkedByName: string | null;
      checkedAt: Date | null;
      sortOrder: number;
      createdAt: Date;
    }>
  >(
    `SELECT "id", "checklistId", "label", "isDefault", "isCompleted", "checkedById", "checkedByName", "checkedAt", "sortOrder", "createdAt"
     FROM "WebinarAutomationChecklistItem"
     WHERE "checklistId" = ANY($1::text[])
     ORDER BY "sortOrder" ASC, "createdAt" ASC`,
    checklistIds
  );

  const itemsByChecklist = new Map<string, AutomationChecklistItemRecord[]>();
  for (const r of itemRows) {
    const list = itemsByChecklist.get(r.checklistId) || [];
    list.push({
      id: r.id,
      checklistId: r.checklistId,
      label: r.label,
      isDefault: Boolean(r.isDefault),
      isCompleted: Boolean(r.isCompleted),
      checkedById: r.checkedById,
      checkedByName: r.checkedByName,
      checkedAt: r.checkedAt ? new Date(r.checkedAt).toISOString() : null,
      sortOrder: Number(r.sortOrder) || 0,
      createdAt: new Date(r.createdAt).toISOString(),
    });
    itemsByChecklist.set(r.checklistId, list);
  }

  return checklists.map((c) => ({
    id: c.id,
    title: c.title,
    targetDate: c.targetDate,
    scheduledTime: c.scheduledTime || '14:00',
    webinarEventId: c.webinarEventId || null,
    taskOwners: parseTaskOwnersJson(c.taskOwners),
    mailSendMode: c.mailSendMode === 'SCHEDULED' ? 'SCHEDULED' : 'NONE',
    mailScheduleDate: c.mailScheduleDate || null,
    mailScheduleTime: c.mailScheduleTime || '11:00',
    mailSenderEmail: c.mailSenderEmail || null,
    mailSenderName: c.mailSenderName || null,
    mailSentAt: c.mailSentAt ? new Date(c.mailSentAt).toISOString() : null,
    mailLastError: c.mailLastError || null,
    createdById: c.createdById,
    createdByName: c.createdByName,
    createdAt: new Date(c.createdAt).toISOString(),
    updatedAt: new Date(c.updatedAt).toISOString(),
    items: itemsByChecklist.get(c.id) || [],
  }));
}

export async function addAutomationChecklistItem(
  checklistId: string,
  label: string,
  userId: string
): Promise<AutomationChecklistItemRecord | null> {
  await ensureWebinarCalendarTables();
  const exists = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
    `SELECT "id" FROM "WebinarAutomationChecklist" WHERE "id" = $1`,
    checklistId
  );
  if (exists.length === 0) return null;

  const maxOrderRows = await prisma.$queryRawUnsafe<Array<{ maxOrder: number | null }>>(
    `SELECT COALESCE(MAX("sortOrder"), 0) AS "maxOrder" FROM "WebinarAutomationChecklistItem" WHERE "checklistId" = $1`,
    checklistId
  );
  const nextOrder = Number(maxOrderRows[0]?.maxOrder || 0) + 1;
  const itemId = randomUUID();

  await prisma.$executeRawUnsafe(
    `INSERT INTO "WebinarAutomationChecklistItem" (
       "id", "checklistId", "label", "isDefault", "isCompleted", "sortOrder", "createdById", "createdAt"
     ) VALUES ($1, $2, $3, false, false, $4, $5, NOW())`,
    itemId,
    checklistId,
    label,
    nextOrder,
    userId
  );

  await prisma.$executeRawUnsafe(
    `UPDATE "WebinarAutomationChecklist" SET "updatedAt" = NOW() WHERE "id" = $1`,
    checklistId
  );

  await syncAutomationChecklistToManagerTask(checklistId);

  return {
    id: itemId,
    checklistId,
    label,
    isDefault: false,
    isCompleted: false,
    checkedById: null,
    checkedByName: null,
    checkedAt: null,
    sortOrder: nextOrder,
    createdAt: new Date().toISOString(),
  };
}

export async function toggleAutomationChecklistItem(
  itemId: string,
  isCompleted: boolean,
  userId: string,
  userName: string
): Promise<AutomationChecklistItemRecord | null> {
  await ensureWebinarCalendarTables();
  const updated = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      checklistId: string;
      label: string;
      isDefault: boolean;
      isCompleted: boolean;
      checkedById: string | null;
      checkedByName: string | null;
      checkedAt: Date | null;
      sortOrder: number;
      createdAt: Date;
    }>
  >(
    `UPDATE "WebinarAutomationChecklistItem"
     SET "isCompleted" = $2,
         "checkedById" = $3,
         "checkedByName" = $4,
         "checkedAt" = CASE WHEN $2 THEN NOW() ELSE NULL END
     WHERE "id" = $1
     RETURNING "id", "checklistId", "label", "isDefault", "isCompleted", "checkedById", "checkedByName", "checkedAt", "sortOrder", "createdAt"`,
    itemId,
    isCompleted,
    isCompleted ? userId : null,
    isCompleted ? userName : null
  );

  const row = updated[0];
  if (!row) return null;

  await prisma.$executeRawUnsafe(
    `UPDATE "WebinarAutomationChecklist" SET "updatedAt" = NOW() WHERE "id" = $1`,
    row.checklistId
  );

  await syncAutomationChecklistToManagerTask(row.checklistId);

  return {
    id: row.id,
    checklistId: row.checklistId,
    label: row.label,
    isDefault: Boolean(row.isDefault),
    isCompleted: Boolean(row.isCompleted),
    checkedById: row.checkedById,
    checkedByName: row.checkedByName,
    checkedAt: row.checkedAt ? new Date(row.checkedAt).toISOString() : null,
    sortOrder: Number(row.sortOrder) || 0,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function resetAutomationChecklist(checklistId: string): Promise<boolean> {
  await ensureWebinarCalendarTables();
  await prisma.$executeRawUnsafe(
    `UPDATE "WebinarAutomationChecklistItem"
     SET "isCompleted" = false, "checkedById" = NULL, "checkedByName" = NULL, "checkedAt" = NULL
     WHERE "checklistId" = $1`,
    checklistId
  );
  const count = await prisma.$executeRawUnsafe(
    `UPDATE "WebinarAutomationChecklist" SET "updatedAt" = NOW() WHERE "id" = $1`,
    checklistId
  );
  if (Number(count) > 0) {
    await syncAutomationChecklistToManagerTask(checklistId);
  }
  return Number(count) > 0;
}

export async function deleteAutomationChecklistItem(itemId: string): Promise<boolean> {
  await ensureWebinarCalendarTables();
  const rows = await prisma.$queryRawUnsafe<Array<{ checklistId: string }>>(
    `SELECT "checklistId" FROM "WebinarAutomationChecklistItem" WHERE "id" = $1`,
    itemId
  );
  const count = await prisma.$executeRawUnsafe(
    `DELETE FROM "WebinarAutomationChecklistItem" WHERE "id" = $1`,
    itemId
  );
  if (Number(count) > 0 && rows[0]?.checklistId) {
    await syncAutomationChecklistToManagerTask(rows[0].checklistId);
  }
  return Number(count) > 0;
}

export async function deleteAutomationChecklist(checklistId: string): Promise<boolean> {
  await ensureWebinarCalendarTables();
  await deleteLinkedManagerTask(checklistId);
  await prisma.$executeRawUnsafe(
    `DELETE FROM "WebinarCalendarUnseen" WHERE "entityId" = $1`,
    checklistId
  );
  await prisma.$executeRawUnsafe(
    `DELETE FROM "WebinarAutomationChecklistItem" WHERE "checklistId" = $1`,
    checklistId
  );
  const count = await prisma.$executeRawUnsafe(
    `DELETE FROM "WebinarAutomationChecklist" WHERE "id" = $1`,
    checklistId
  );
  return Number(count) > 0;
}
