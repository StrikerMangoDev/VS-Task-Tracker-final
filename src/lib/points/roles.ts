export const GLOBAL_POINT_VIEW_ROLES = [
  'ADMIN',
  'CEO',
  'SUPER_ADMIN',
  'SUPERADMIN',
  'DATA_ANALYST',
] as const;

export const GLOBAL_POINT_ADMIN_ROLES = [
  'ADMIN',
  'CEO',
  'SUPER_ADMIN',
  'SUPERADMIN',
] as const;

export const MANAGER_POINT_VIEW_ROLES = [
  'SUPER_MANAGER',
  'DEPARTMENT_MANAGER',
  'TL',
] as const;

export function isGlobalPointViewRole(role: string): boolean {
  return (GLOBAL_POINT_VIEW_ROLES as readonly string[]).includes(role);
}

export function isGlobalPointAdminRole(role: string): boolean {
  return (GLOBAL_POINT_ADMIN_ROLES as readonly string[]).includes(role);
}

export function isManagerPointViewRole(role: string): boolean {
  return (MANAGER_POINT_VIEW_ROLES as readonly string[]).includes(role);
}
