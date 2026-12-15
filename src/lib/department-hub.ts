export const HUB_ADMIN_ROLES = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO'] as const;

export const HUB_RESOURCE_TYPES = ['DOCUMENT', 'VIDEO_LINK'] as const;
export type HubResourceType = (typeof HUB_RESOURCE_TYPES)[number];

export const HUB_CATEGORIES = [
  { value: 'KPI_KRA', label: 'KPI / KRA' },
  { value: 'TRAINING_DOC', label: 'Training Document' },
  { value: 'TRAINING_VIDEO', label: 'Training Video' },
  { value: 'SCRIPT', label: 'Script' },
  { value: 'SOP_GUIDELINE', label: 'SOP / Guideline' },
  { value: 'OTHER', label: 'Other Document' },
] as const;

export type HubCategory = (typeof HUB_CATEGORIES)[number]['value'];

export const HUB_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  HUB_CATEGORIES.map((c) => [c.value, c.label])
);

const VALID_CATEGORY_SET = new Set<string>(HUB_CATEGORIES.map((c) => c.value));

/**
 * Parses a single or comma-separated `category` column value into distinct category codes.
 */
export function parseHubCategories(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const tokens = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const unique = Array.from(new Set(tokens));
  const ordered = HUB_CATEGORIES.map((c) => c.value as string).filter((v) => unique.includes(v));
  const extras = unique.filter((v) => !VALID_CATEGORY_SET.has(v));
  return [...ordered, ...extras];
}

/**
 * Serializes selected category codes into a canonical comma-separated string.
 */
export function serializeHubCategories(categories: string[]): string {
  const unique = Array.from(
    new Set(categories.map((c) => c.trim()).filter((c) => VALID_CATEGORY_SET.has(c)))
  );
  const ordered = HUB_CATEGORIES.map((c) => c.value as string).filter((v) => unique.includes(v));
  return ordered.join(',');
}

export function isHubAdminRole(role?: string | null): boolean {
  if (!role) return false;
  return (HUB_ADMIN_ROLES as readonly string[]).includes(role.toUpperCase());
}

/**
 * Resolves which Department IDs a non-admin user is permitted to see in Department Hub:
 * - Their own assigned departmentId
 * - If assigned to a sub-department, also its parent departmentId (parent-level resources apply to the whole dept)
 * - If they are a DEPARTMENT_MANAGER / MANAGER directly assigned to a parent department, also its direct sub-departments
 * Sibling sub-departments and unrelated departments remain strictly hidden.
 */
export function resolveAllowedHubDepartmentIds(user: {
  role?: { name?: string | null } | null;
  departmentId?: string | null;
  department?: {
    id?: string;
    parentId?: string | null;
    subDepartments?: Array<{ id: string }>;
  } | null;
  managedDepartments?: Array<{
    departmentId?: string;
    department?: {
      id?: string;
      parentId?: string | null;
      subDepartments?: Array<{ id: string }>;
    } | null;
  }>;
}): string[] {
  const ids = new Set<string>();
  if (user.departmentId) {
    ids.add(user.departmentId);
  }
  if (user.department?.parentId) {
    ids.add(user.department.parentId);
  }
  const roleName = (user.role?.name || '').toUpperCase();
  if (
    (roleName === 'DEPARTMENT_MANAGER' || roleName === 'MANAGER' || roleName === 'SUPER_MANAGER') &&
    Array.isArray(user.department?.subDepartments)
  ) {
    for (const sub of user.department.subDepartments) {
      ids.add(sub.id);
    }
  }
  if (roleName === 'SUPER_MANAGER' && Array.isArray(user.managedDepartments)) {
    for (const md of user.managedDepartments) {
      if (md.departmentId) ids.add(md.departmentId);
      if (md.department?.id) ids.add(md.department.id);
      if (md.department?.parentId) ids.add(md.department.parentId);
      if (Array.isArray(md.department?.subDepartments)) {
        for (const sub of md.department.subDepartments) {
          ids.add(sub.id);
        }
      }
    }
  }
  return Array.from(ids);
}

/**
 * Extracts an embeddable iframe URL for common video platforms (YouTube, Vimeo, Loom, Google Drive),
 * returning null if the link should simply open externally in a new tab.
 */
export function getEmbeddableVideoUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();

    if (host.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}`;
      if (parsed.pathname.startsWith('/shorts/')) {
        const id = parsed.pathname.split('/')[2];
        if (id) return `https://www.youtube.com/embed/${id}`;
      }
      if (parsed.pathname.startsWith('/embed/')) return rawUrl;
    }

    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      if (id) return `https://www.youtube.com/embed/${id}`;
    }

    if (host.includes('vimeo.com')) {
      const match = parsed.pathname.match(/\/(\d+)/);
      if (match?.[1]) return `https://player.vimeo.com/video/${match[1]}`;
    }

    if (host.includes('loom.com') && parsed.pathname.includes('/share/')) {
      const id = parsed.pathname.split('/share/')[1]?.split('/')[0];
      if (id) return `https://www.loom.com/embed/${id}`;
    }

    if (host.includes('drive.google.com') && parsed.pathname.includes('/file/d/')) {
      const match = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      if (match?.[1]) return `https://drive.google.com/file/d/${match[1]}/preview`;
    }

    return null;
  } catch {
    return null;
  }
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
