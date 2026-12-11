import { Prisma } from '@prisma/client';
import { prisma, withDbRetry } from '@/lib/db/prisma';

export interface DepartmentTaskTypeConfigView {
  departmentId: string;
  departmentName: string;
  taskTypes: string[];
  defaultTaskTypes: string[];
  isCustomized: boolean;
  updatedByName: string | null;
  updatedAt: string | null;
}

interface RawDepartmentTaskTypeRow {
  departmentId: string;
  taskTypes: string[];
  updatedById?: string | null;
  updatedByName: string | null;
  updatedAt: Date;
}

const DEFAULT_SEO_TYPES = [
  'On-Page SEO',
  'Off-Page SEO',
  'Technical SEO',
  'Keyword Research',
  'Backlink Creation',
  'Site Audit & Fixing',
  'Content Optimization',
  'Competitor Analysis',
  'Google Search Console',
  'Local SEO',
  'Web Design',
  'General Task',
];

const DEFAULT_ECOMMERCE_TYPES = [
  'Product Listing',
  'Order Processing',
  'Inventory Management',
  'Catalog Management',
  'Customer Support',
  'Listing Optimization',
  'Promotion & Discounts',
  'Return / Replacement',
  'General Task',
];

const DEFAULT_DATA_ANALYST_TYPES = [
  'Data Analysis',
  'Report Verification',
  'Daily Work Report',
  'Data Audit',
  'Dashboard Monitoring',
  'Performance Report',
  'Ad-hoc Analysis',
  'General Task',
];

const DEFAULT_AUTOMATION_TYPES = [
  'Workflow Setup',
  'API Integration',
  'Testing',
  'Bug Fixing',
  'Maintenance',
  'General Task',
];

const DEFAULT_MARKETING_TYPES = [
  'Campaign Planning',
  'Ad Campaign',
  'Lead Generation',
  'Email Marketing',
  'Analytics',
  'General Task',
];

const DEFAULT_HR_TYPES = [
  'Recruitment / Hiring',
  'Onboarding',
  'Attendance & Leave',
  'Payroll & Compliance',
  'Employee Engagement',
  'Policy & Documentation',
  'General Task',
];

const DEFAULT_CONTENT_TYPES = [
  'Content Writing',
  'Blog Post',
  'Script Writing',
  'Copywriting',
  'Proofreading',
  'Research',
  'General Task',
];

const DEFAULT_SALES_TYPES = [
  'Sales Calling',
  'Follow-up',
  'Client Pitch',
  'Lead Closing',
  'Payment Recovery',
  'Calling',
  'Meeting / Discussion',
  'Incentive',
  'Data Preparing',
  'Urgent Support',
  'General Task',
];

const DEFAULT_SOCIAL_MEDIA_TYPES = [
  'Posting',
  'Post & Creative',
  'Graphic Design',
  'Carousel',
  'Video Editing',
  'Thumbnail',
  'Banner',
  'Long Video',
  'Short Video',
  'Content Writing',
  'Community Post',
  'Podcast Episode',
  'Audio Editing',
  'Brand Video',
  'Photo Shoot',
  'Brand Strategy',
  'General Task',
];

const DEFAULT_GENERIC_TYPES = [
  'General Task',
  'Project Work',
  'Discussion / Meeting',
  'Documentation',
  'Review',
];

export function getDefaultTaskTypesForDepartment(departmentName: string): string[] {
  const lower = (departmentName || '').toLowerCase().trim();
  if (lower.includes('content')) return [...DEFAULT_CONTENT_TYPES];
  if (lower.includes('commerce') || lower.includes('e-com')) return [...DEFAULT_ECOMMERCE_TYPES];
  if (lower.includes('seo')) return [...DEFAULT_SEO_TYPES];
  if (lower.includes('analyst') || lower.includes('analytic') || lower.includes('data')) {
    return [...DEFAULT_DATA_ANALYST_TYPES];
  }
  if (lower.includes('automation')) return [...DEFAULT_AUTOMATION_TYPES];
  if (lower.includes('market')) return [...DEFAULT_MARKETING_TYPES];
  if (lower === 'hr' || lower.includes('human resource')) return [...DEFAULT_HR_TYPES];
  if (lower.includes('sales') || lower.includes('recovery')) return [...DEFAULT_SALES_TYPES];
  if (lower.includes('social')) return [...DEFAULT_SOCIAL_MEDIA_TYPES];
  return [...DEFAULT_GENERIC_TYPES];
}

export function normalizeTaskTypeList(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of values) {
    if (typeof item !== 'string') continue;
    const cleaned = item.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (lower === 'custom') continue; // 'Custom' is always appended as the free-text fallback option
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(cleaned);
  }
  return result;
}

function isMissingTableError(error: unknown): boolean {
  const err = error as { code?: string; message?: string };
  return (
    err?.code === 'P2021' ||
    err?.code === '42P01' ||
    Boolean(err?.message?.includes('does not exist'))
  );
}

async function ensureDepartmentTaskTypeTableExists(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "DepartmentTaskType" (
      "departmentId" TEXT NOT NULL,
      "taskTypes" TEXT[] DEFAULT ARRAY[]::TEXT[],
      "updatedById" TEXT,
      "updatedByName" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "DepartmentTaskType_pkey" PRIMARY KEY ("departmentId")
    );
  `);
}

function getDelegate() {
  const client = prisma as unknown as {
    departmentTaskType?: typeof prisma.departmentTaskType;
  };
  return client.departmentTaskType;
}

async function findAllTaskTypeRows(departmentIds: string[]): Promise<RawDepartmentTaskTypeRow[]> {
  if (departmentIds.length === 0) return [];
  const delegate = getDelegate();

  const runQuery = async (): Promise<RawDepartmentTaskTypeRow[]> => {
    if (delegate?.findMany) {
      return delegate.findMany({
        where: { departmentId: { in: departmentIds } },
      });
    }
    return prisma.$queryRaw<RawDepartmentTaskTypeRow[]>`
      SELECT "departmentId", "taskTypes", "updatedByName", "updatedAt"
      FROM "DepartmentTaskType"
      WHERE "departmentId" IN (${Prisma.join(departmentIds)})
    `;
  };

  try {
    return await withDbRetry(runQuery);
  } catch (error) {
    if (isMissingTableError(error)) {
      await ensureDepartmentTaskTypeTableExists();
      return withDbRetry(runQuery);
    }
    throw error;
  }
}

export async function listDepartmentTaskTypeConfigs(
  departments: Array<{ id: string; name: string }>
): Promise<DepartmentTaskTypeConfigView[]> {
  const rows = await findAllTaskTypeRows(departments.map((d) => d.id));
  const rowMap = new Map(rows.map((r) => [r.departmentId, r]));

  return departments.map((dept) => {
    const defaults = getDefaultTaskTypesForDepartment(dept.name);
    const saved = rowMap.get(dept.id);
    if (!saved) {
      return {
        departmentId: dept.id,
        departmentName: dept.name,
        taskTypes: defaults,
        defaultTaskTypes: defaults,
        isCustomized: false,
        updatedByName: null,
        updatedAt: null,
      };
    }

    return {
      departmentId: dept.id,
      departmentName: dept.name,
      taskTypes: normalizeTaskTypeList(saved.taskTypes),
      defaultTaskTypes: defaults,
      isCustomized: true,
      updatedByName: saved.updatedByName ?? null,
      updatedAt: saved.updatedAt ? new Date(saved.updatedAt).toISOString() : null,
    };
  });
}

export async function resolveDepartmentTaskTypeMap(
  departments: Array<{ id: string; name: string }>
): Promise<Record<string, { taskTypes: string[]; isCustomized: boolean }>> {
  const list = await listDepartmentTaskTypeConfigs(departments);
  const map: Record<string, { taskTypes: string[]; isCustomized: boolean }> = {};
  for (const item of list) {
    map[item.departmentId] = {
      taskTypes: item.taskTypes,
      isCustomized: item.isCustomized,
    };
  }
  return map;
}

export async function saveDepartmentTaskTypes(params: {
  departmentId: string;
  departmentName: string;
  taskTypes: string[];
  updatedById?: string | null;
  updatedByName?: string | null;
}): Promise<DepartmentTaskTypeConfigView> {
  const normalized = normalizeTaskTypeList(params.taskTypes);
  const delegate = getDelegate();

  const upsertFn = async (): Promise<RawDepartmentTaskTypeRow> => {
    if (delegate?.upsert) {
      return delegate.upsert({
        where: { departmentId: params.departmentId },
        update: {
          taskTypes: normalized,
          updatedById: params.updatedById ?? null,
          updatedByName: params.updatedByName ?? null,
        },
        create: {
          departmentId: params.departmentId,
          taskTypes: normalized,
          updatedById: params.updatedById ?? null,
          updatedByName: params.updatedByName ?? null,
        },
      });
    }

    const rows = await prisma.$queryRaw<RawDepartmentTaskTypeRow[]>`
      INSERT INTO "DepartmentTaskType" ("departmentId", "taskTypes", "updatedById", "updatedByName", "createdAt", "updatedAt")
      VALUES (
        ${params.departmentId},
        ${normalized}::text[],
        ${params.updatedById ?? null},
        ${params.updatedByName ?? null},
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
      )
      ON CONFLICT ("departmentId")
      DO UPDATE SET
        "taskTypes" = EXCLUDED."taskTypes",
        "updatedById" = EXCLUDED."updatedById",
        "updatedByName" = EXCLUDED."updatedByName",
        "updatedAt" = CURRENT_TIMESTAMP
      RETURNING "departmentId", "taskTypes", "updatedByName", "updatedAt"
    `;
    return rows[0];
  };

  let saved: RawDepartmentTaskTypeRow;
  try {
    saved = await withDbRetry(upsertFn);
  } catch (error) {
    if (isMissingTableError(error)) {
      await ensureDepartmentTaskTypeTableExists();
      saved = await withDbRetry(upsertFn);
    } else {
      throw error;
    }
  }

  return {
    departmentId: params.departmentId,
    departmentName: params.departmentName,
    taskTypes: normalizeTaskTypeList(saved.taskTypes),
    defaultTaskTypes: getDefaultTaskTypesForDepartment(params.departmentName),
    isCustomized: true,
    updatedByName: saved.updatedByName ?? null,
    updatedAt: saved.updatedAt ? new Date(saved.updatedAt).toISOString() : null,
  };
}

export async function resetDepartmentTaskTypes(params: {
  departmentId: string;
  departmentName: string;
}): Promise<DepartmentTaskTypeConfigView> {
  const delegate = getDelegate();
  const deleteFn = async () => {
    if (delegate?.deleteMany) {
      await delegate.deleteMany({
        where: { departmentId: params.departmentId },
      });
      return;
    }
    await prisma.$executeRaw`
      DELETE FROM "DepartmentTaskType"
      WHERE "departmentId" = ${params.departmentId}
    `;
  };

  try {
    await withDbRetry(deleteFn);
  } catch (error) {
    if (isMissingTableError(error)) {
      await ensureDepartmentTaskTypeTableExists();
    } else {
      throw error;
    }
  }

  const defaults = getDefaultTaskTypesForDepartment(params.departmentName);
  return {
    departmentId: params.departmentId,
    departmentName: params.departmentName,
    taskTypes: defaults,
    defaultTaskTypes: defaults,
    isCustomized: false,
    updatedByName: null,
    updatedAt: null,
  };
}
