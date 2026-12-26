'use server';

import { prisma } from '@/lib/db/prisma';
import { invalidateUsersCache } from '@/lib/db/cache';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { computeSessionVersion, getSession, setSession, signToken, type TokenPayload } from '@/lib/auth/jwt';
import { validateStrongPassword } from '@/lib/auth/password-policy';
import { clearLoginAttemptsByEmail } from '@/lib/auth/login-rate-limit';
import {
  deleteUserAttendanceSettings,
  getUserAttendanceSettings,
  upsertUserAttendanceSettings,
} from '@/lib/user-attendance-settings';

const GLOBAL_ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO']);
const MANAGER_ASSIGNABLE_ROLES = new Set(['TEAM_MEMBER', 'TL']);

// Helper to require Manager, Super Manager, Admin or CEO role in server actions
async function requireManagerOrAdmin() {
  const session = await getSession();
  if (!session) {
    throw new Error('Unauthorized: Authentication required');
  }
  const allowedRoles = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'SUPER_MANAGER', 'DEPARTMENT_MANAGER'];
  if (!allowedRoles.includes(session.role)) {
    throw new Error('Unauthorized: Manager or Admin access required');
  }
  return session;
}

async function getManagerAllowedDepartmentIds(session: TokenPayload): Promise<Set<string>> {
  const allowed = new Set<string>();
  if (session.departmentId) {
    allowed.add(session.departmentId);
  }
  if (session.role === 'SUPER_MANAGER') {
    const managed = await prisma.userDepartment.findMany({
      where: { userId: session.userId },
      select: { departmentId: true },
    });
    for (const row of managed) {
      if (row.departmentId) allowed.add(row.departmentId);
    }
  }
  return allowed;
}

async function isDepartmentWithinScope(departmentId: string | null | undefined, allowedDeptIds: Set<string>): Promise<boolean> {
  if (!departmentId) return false;
  if (allowedDeptIds.has(departmentId)) return true;
  const dept = await prisma.department.findUnique({
    where: { id: departmentId },
    select: { parentId: true },
  });
  return Boolean(dept?.parentId && allowedDeptIds.has(dept.parentId));
}

async function assertManagerCanMutateTarget(
  session: TokenPayload,
  targetUser: {
    id: string;
    role: { name: string } | null;
    departmentId: string | null;
    department?: { id: string; parentId: string | null } | null;
  }
): Promise<string | null> {
  if (GLOBAL_ADMIN_ROLES.has(session.role)) {
    return null;
  }
  const targetRoleName = targetUser.role?.name || '';
  if (!MANAGER_ASSIGNABLE_ROLES.has(targetRoleName)) {
    return 'Managers can only manage Team Members or Team Leads.';
  }
  const allowedDeptIds = await getManagerAllowedDepartmentIds(session);
  const inScope =
    (targetUser.departmentId && allowedDeptIds.has(targetUser.departmentId)) ||
    (targetUser.department?.parentId && allowedDeptIds.has(targetUser.department.parentId));
  if (!inScope) {
    return 'Unauthorized: You can only manage users in your assigned department(s).';
  }
  return null;
}

export async function createUser(data: { 
  name: string; 
  email: string; 
  phone?: string; 
  dateOfBirth?: string | null;
  birthdayAvatarUrl?: string | null;
  password?: string; 
  roleId: string; 
  departmentId?: string | null;
  departmentIds?: string[];
  managerId?: string | null;
  autoBreakEnabled?: boolean;
  checkInRequired?: boolean;
}) {
  try {
    const session = await requireManagerOrAdmin();

    const normalizedEmail = data.email.trim().toLowerCase();
    const existing = await prisma.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: 'insensitive' } }
    });
    if (existing) {
      return { success: false, error: 'User with this email already exists' };
    }

    const passwordError = validateStrongPassword(data.password || '');
    if (passwordError) {
      return { success: false, error: passwordError };
    }

    const passwordHash = await bcrypt.hash(data.password!, 10);

    const roleObj = await prisma.role.findUnique({ where: { id: data.roleId } });
    if (!GLOBAL_ADMIN_ROLES.has(session.role)) {
      if (!roleObj || !MANAGER_ASSIGNABLE_ROLES.has(roleObj.name)) {
        return { success: false, error: 'Managers can only create Team Members or Team Leads.' };
      }
    }

    const isSuperManagerTarget = roleObj?.name === 'SUPER_MANAGER';
    const isGlobalRole = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST'].includes(roleObj?.name || '');
    const isFullSubDeptRole = isGlobalRole || isSuperManagerTarget || roleObj?.name === 'DEPARTMENT_MANAGER' || roleObj?.name === 'MANAGER';

    const cleanDeptIds = Array.from(
      new Set(
        (Array.isArray(data.departmentIds) ? data.departmentIds : [])
          .filter((id) => Boolean(id) && id !== 'unassigned' && id !== 'all')
      )
    );
    if (cleanDeptIds.length === 0 && data.departmentId && data.departmentId !== 'unassigned' && data.departmentId !== 'all') {
      cleanDeptIds.push(data.departmentId);
    }

    const isAllDeptExplicit = data.departmentId === null || data.departmentId === 'all';
    let targetDeptId = isSuperManagerTarget
      ? (cleanDeptIds[0] || null)
      : isGlobalRole
        ? (isAllDeptExplicit || !data.departmentId || data.departmentId === 'unassigned' ? null : data.departmentId)
        : (session.role === 'DEPARTMENT_MANAGER' && (!data.departmentId || data.departmentId === 'unassigned'))
          ? session.departmentId
          : (data.departmentId || session.departmentId || null);

    // Managers, Super Managers, and Admins always receive root department (All sub-departments access)
    if (isFullSubDeptRole && targetDeptId) {
      const deptRow = await prisma.department.findUnique({
        where: { id: targetDeptId },
        select: { id: true, parentId: true },
      });
      if (deptRow?.parentId) {
        targetDeptId = deptRow.parentId;
      }
    }

    if (isSuperManagerTarget && cleanDeptIds.length === 0) {
      return { success: false, error: 'Please select at least 1 department for Super Manager.' };
    }

    if (!isGlobalRole && !targetDeptId) {
      return { success: false, error: 'Department is required for this role.' };
    }

    if (!GLOBAL_ADMIN_ROLES.has(session.role)) {
      const allowedDeptIds = await getManagerAllowedDepartmentIds(session);
      if (!(await isDepartmentWithinScope(targetDeptId, allowedDeptIds))) {
        return { success: false, error: 'Unauthorized: You can only create users in your assigned department(s).' };
      }
    }

    // Auto-generate next MTT-xxx ID
    const existingMttUsers = await prisma.user.findMany({
      select: { id: true },
      where: { id: { startsWith: 'MTT-' } }
    });
    let maxNum = 0;
    for (const u of existingMttUsers) {
      const num = parseInt(u.id.replace('MTT-', ''), 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
    const nextUserId = `MTT-${String(maxNum + 1).padStart(3, '0')}`;

    const user = await prisma.user.create({
      data: {
        id: nextUserId,
        name: data.name,
        email: normalizedEmail,
        phone: data.phone || null,
        dateOfBirth: data.dateOfBirth?.trim() ? data.dateOfBirth.trim() : null,
        birthdayAvatarUrl: data.birthdayAvatarUrl || null,
        passwordHash,
        roleId: data.roleId,
        departmentId: targetDeptId,
        managerId: (data.managerId && data.managerId !== 'unassigned' && data.managerId !== 'none') ? data.managerId : null,
        status: 'ACTIVE',
        ...(isSuperManagerTarget && cleanDeptIds.length > 0
          ? {
              managedDepartments: {
                create: cleanDeptIds.map((departmentId) => ({ departmentId })),
              },
            }
          : {}),
      }
    });

    const canEditAttendanceControls = GLOBAL_ADMIN_ROLES.has(session.role.toUpperCase());
    const savedSettings = await upsertUserAttendanceSettings(user.id, {
      autoBreakEnabled: canEditAttendanceControls ? (data.autoBreakEnabled ?? true) : true,
      checkInRequired: canEditAttendanceControls ? (data.checkInRequired ?? true) : true,
      updatedById: session.userId,
    });

    invalidateUsersCache();
    revalidatePath('/settings');
    revalidatePath('/admin/departments');
    revalidatePath('/attendance');
    revalidatePath('/points');
    return {
      success: true,
      user: {
        ...user,
        autoBreakEnabled: savedSettings.autoBreakEnabled,
        checkInRequired: savedSettings.checkInRequired,
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateUserStatus(userId: string, newStatus: string) {
  try {
    const session = await requireManagerOrAdmin();

    if (userId === session.userId) {
      return { success: false, error: 'Cannot change your own account status' };
    }

    const validStatuses = ['ACTIVE', 'INACTIVE', 'SUSPENDED'];
    if (!validStatuses.includes(newStatus)) {
      return { success: false, error: 'Invalid status value' };
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, department: { select: { id: true, parentId: true } } },
    });
    if (!targetUser) {
      return { success: false, error: 'User not found' };
    }

    const scopeError = await assertManagerCanMutateTarget(session, targetUser);
    if (scopeError) {
      return { success: false, error: scopeError };
    }

    await prisma.user.update({
      where: { id: userId },
      data: { status: newStatus }
    });
    invalidateUsersCache();
    revalidatePath('/settings');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function deleteUser(userId: string) {
  try {
    const session = await requireManagerOrAdmin();

    if (userId === session.userId) {
      return { success: false, error: 'Cannot delete your own account' };
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, department: { select: { id: true, parentId: true } } },
    });
    if (!targetUser) {
      return { success: false, error: 'User not found' };
    }

    const scopeError = await assertManagerCanMutateTarget(session, targetUser);
    if (scopeError) {
      return { success: false, error: scopeError };
    }

    await prisma.user.delete({
      where: { id: userId }
    });
    await deleteUserAttendanceSettings(userId).catch(() => {});
    invalidateUsersCache();
    revalidatePath('/settings');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateUser(userId: string, data: {
  name: string;
  email?: string;
  phone?: string;
  dateOfBirth?: string | null;
  birthdayAvatarUrl?: string | null;
  roleId: string;
  departmentId?: string | null;
  departmentIds?: string[];
  password?: string;
  managerId?: string | null;
  autoBreakEnabled?: boolean;
  checkInRequired?: boolean;
}) {
  try {
    const session = await requireManagerOrAdmin();

    const existingUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, department: { select: { id: true, parentId: true } } }
    });

    if (!existingUser) {
      return { success: false, error: 'User not found' };
    }

    const scopeError = await assertManagerCanMutateTarget(session, existingUser);
    if (scopeError) {
      return { success: false, error: scopeError };
    }

    const targetRole = await prisma.role.findUnique({ where: { id: data.roleId } });
    if (!GLOBAL_ADMIN_ROLES.has(session.role)) {
      if (!targetRole || !MANAGER_ASSIGNABLE_ROLES.has(targetRole.name)) {
        return { success: false, error: 'Managers can only assign Team Members or Team Leads.' };
      }
    }

    const isSuperManagerTarget = targetRole?.name === 'SUPER_MANAGER';
    const isGlobalTarget = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST'].includes(targetRole?.name || '');
    const isFullSubDeptTarget = isGlobalTarget || isSuperManagerTarget || targetRole?.name === 'DEPARTMENT_MANAGER' || targetRole?.name === 'MANAGER';
    const cleanDeptIds = Array.from(
      new Set(
        (Array.isArray(data.departmentIds) ? data.departmentIds : [])
          .filter((id) => Boolean(id) && id !== 'unassigned' && id !== 'all')
      )
    );
    if (cleanDeptIds.length === 0 && data.departmentId && data.departmentId !== 'unassigned' && data.departmentId !== 'all') {
      cleanDeptIds.push(data.departmentId);
    }

    if (isSuperManagerTarget && cleanDeptIds.length === 0) {
      return { success: false, error: 'Please select at least 1 department for Super Manager.' };
    }

    const isAllDeptExplicit = data.departmentId === null || data.departmentId === 'all';
    let targetDeptId = isSuperManagerTarget
      ? (cleanDeptIds[0] || null)
      : isGlobalTarget && isAllDeptExplicit
        ? null
        : (data.departmentId && data.departmentId !== 'unassigned' && data.departmentId !== 'all')
          ? data.departmentId
          : (existingUser.departmentId || null);

    // Managers, Super Managers, and Admins always receive root department (All sub-departments access)
    if (isFullSubDeptTarget && targetDeptId) {
      const deptRow = await prisma.department.findUnique({
        where: { id: targetDeptId },
        select: { id: true, parentId: true },
      });
      if (deptRow?.parentId) {
        targetDeptId = deptRow.parentId;
      }
    }

    if (!isGlobalTarget && !targetDeptId) {
      return { success: false, error: 'Department is required for this role.' };
    }

    if (!GLOBAL_ADMIN_ROLES.has(session.role)) {
      const allowedDeptIds = await getManagerAllowedDepartmentIds(session);
      if (!(await isDepartmentWithinScope(targetDeptId, allowedDeptIds))) {
        return { success: false, error: 'Unauthorized: You cannot move users outside your assigned department(s).' };
      }
    }

    const updateData: any = {
      name: data.name,
      phone: data.phone || null,
      roleId: data.roleId,
      departmentId: targetDeptId,
      managerId: (data.managerId && data.managerId !== 'unassigned' && data.managerId !== 'none') ? data.managerId : null,
    };

    if (data.email !== undefined) {
      const normalizedEmail = data.email.trim().toLowerCase();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return { success: false, error: 'Please enter a valid email address.' };
      }
      if (normalizedEmail !== existingUser.email.toLowerCase()) {
        const duplicate = await prisma.user.findFirst({
          where: {
            id: { not: userId },
            email: { equals: normalizedEmail, mode: 'insensitive' },
          },
          select: { id: true },
        });
        if (duplicate) {
          return { success: false, error: 'Another user with this email already exists' };
        }
      }
      updateData.email = normalizedEmail;
    }

    if (data.dateOfBirth !== undefined) {
      updateData.dateOfBirth = data.dateOfBirth?.trim() ? data.dateOfBirth.trim() : null;
    }

    if (data.birthdayAvatarUrl !== undefined) {
      updateData.birthdayAvatarUrl = data.birthdayAvatarUrl || null;
    }

    if (data.password && data.password.trim()) {
      const passwordError = validateStrongPassword(data.password);
      if (passwordError) {
        return { success: false, error: passwordError };
      }
      updateData.passwordHash = await bcrypt.hash(data.password, 10);
      await clearLoginAttemptsByEmail(updateData.email || existingUser.email);
    }

    const user = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: updateData
      });
      await tx.userDepartment.deleteMany({ where: { userId } });
      if (isSuperManagerTarget && cleanDeptIds.length > 0) {
        await tx.userDepartment.createMany({
          data: cleanDeptIds.map((departmentId) => ({ userId, departmentId })),
          skipDuplicates: true
        });
      }
      return updatedUser;
    });

    const canEditAttendanceControls = GLOBAL_ADMIN_ROLES.has(session.role.toUpperCase());
    const savedSettings = canEditAttendanceControls
      ? await upsertUserAttendanceSettings(userId, {
          autoBreakEnabled: data.autoBreakEnabled,
          checkInRequired: data.checkInRequired,
          updatedById: session.userId,
        })
      : await getUserAttendanceSettings(userId);

    invalidateUsersCache();
    revalidatePath('/settings');
    revalidatePath('/admin/departments');
    revalidatePath('/attendance');
    revalidatePath('/points');
    revalidatePath('/department-hub');
    return {
      success: true,
      user: {
        ...user,
        autoBreakEnabled: savedSettings.autoBreakEnabled,
        checkInRequired: savedSettings.checkInRequired,
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function changeMyPassword(data: {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return { success: false, error: 'Unauthorized: Please log in again.' };
    }

    if (!data.oldPassword) {
      return { success: false, error: 'Please enter your current password.' };
    }

    const passwordError = validateStrongPassword(data.newPassword || '');
    if (passwordError) {
      return { success: false, error: passwordError };
    }

    if (data.newPassword !== data.confirmPassword) {
      return { success: false, error: 'New password and confirm password do not match.' };
    }

    if (data.oldPassword === data.newPassword) {
      return { success: false, error: 'New password cannot be the same as your old password.' };
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      include: { role: true }
    });

    if (!user || user.status !== 'ACTIVE') {
      return { success: false, error: 'User not found.' };
    }

    const isOldValid = await bcrypt.compare(data.oldPassword, user.passwordHash);
    if (!isOldValid) {
      return { success: false, error: 'Current password is incorrect. Please try again.' };
    }

    const passwordHash = await bcrypt.hash(data.newPassword, 10);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
      include: { role: true },
    });

    await clearLoginAttemptsByEmail(user.email);
    const refreshedToken = signToken({
      userId: updated.id,
      role: updated.role.name,
      departmentId: updated.departmentId,
      sv: computeSessionVersion(updated),
    });
    await setSession(refreshedToken);

    revalidatePath('/settings');
    return { success: true, message: 'Password has been changed successfully!' };
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to change password.' };
  }
}


