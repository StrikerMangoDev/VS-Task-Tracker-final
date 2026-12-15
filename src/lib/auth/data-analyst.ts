const ADMIN_ACCESS_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO']);

/**
 * Checks whether a department name corresponds to the Data Analyst department.
 */
export function isDataAnalystDepartment(departmentName?: string | null): boolean {
  const norm = (departmentName || '').trim().toLowerCase();
  return norm === 'data analyst' || norm.includes('data analyst');
}

/**
 * Grants Data Analyst features (such as 2-Page PDF report download and Copy Today's Report)
 * to users with the DATA_ANALYST role OR an Admin-level role assigned to the Data Analyst department.
 */
export function hasDataAnalystAccess(
  roleName?: string | null,
  departmentName?: string | null
): boolean {
  const role = (roleName || '').trim().toUpperCase();
  if (role === 'DATA_ANALYST') return true;
  return ADMIN_ACCESS_ROLES.has(role) && isDataAnalystDepartment(departmentName);
}
