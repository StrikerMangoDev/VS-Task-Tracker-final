'use server';

import { prisma } from '@/lib/db/prisma';
import { invalidateUsersCache } from '@/lib/db/cache';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { getSession } from '@/lib/auth/jwt';

// Helper to require Manager, Admin or CEO role in server actions
async function requireManagerOrAdmin() {
  const session = await getSession();
  if (!session) {
    throw new Error('Unauthorized: Authentication required');
  }
  const allowedRoles = ['ADMIN', 'CEO', 'DEPARTMENT_MANAGER'];
  if (!allowedRoles.includes(session.role)) {
    throw new Error('Unauthorized: Manager or Admin access required');
  }
  return session;
}

export async function createUser(data: { 
  name: string; 
  email: string; 
  phone?: string; 
  dateOfBirth?: string | null;
  birthdayAvatarUrl?: string | null;
  password?: string; 
  roleId: string; 
  departmentId?: string;
  managerId?: string | null;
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

    if (!data.password || data.password.length < 6) {
      return { success: false, error: 'Password is required and must be at least 6 characters' };
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    if (session.role === 'DEPARTMENT_MANAGER') {
      const targetRole = await prisma.role.findUnique({ where: { id: data.roleId } });
      if (!targetRole || (targetRole.name !== 'TEAM_MEMBER' && targetRole.name !== 'TL')) {
        return { success: false, error: 'Department Managers can only create Team Members or Team Leads.' };
      }
    }

    const roleObj = await prisma.role.findUnique({ where: { id: data.roleId } });
    const isGlobalRole = ['ADMIN', 'CEO', 'DATA_ANALYST'].includes(roleObj?.name || '');

    const targetDeptId = (session.role === 'DEPARTMENT_MANAGER' && (!data.departmentId || data.departmentId === 'unassigned'))
      ? session.departmentId
      : (data.departmentId || session.departmentId || null);

    if (!isGlobalRole && !targetDeptId) {
      return { success: false, error: 'Department is required for this role.' };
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
        status: 'ACTIVE'
      }
    });

    revalidatePath('/settings');
    return { success: true, user };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateUserStatus(userId: string, newStatus: string) {
  try {
    await requireManagerOrAdmin();

    const validStatuses = ['ACTIVE', 'INACTIVE', 'SUSPENDED'];
    if (!validStatuses.includes(newStatus)) {
      return { success: false, error: 'Invalid status value' };
    }

    await prisma.user.update({
      where: { id: userId },
      data: { status: newStatus }
    });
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

    await prisma.user.delete({
      where: { id: userId }
    });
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
  departmentId?: string;
  password?: string;
  managerId?: string | null;
}) {
  try {
    const session = await requireManagerOrAdmin();

    const existingUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { role: true }
    });

    if (!existingUser) {
      return { success: false, error: 'User not found' };
    }

    if (session.role === 'DEPARTMENT_MANAGER') {
      // If role is being changed to a different role, Department Managers can only assign Team Members or Team Leads
      // If the user already has this role (e.g. Sujit is already DEPARTMENT_MANAGER), allow the update
      if (existingUser.roleId !== data.roleId) {
        const targetRole = await prisma.role.findUnique({ where: { id: data.roleId } });
        if (!targetRole || (targetRole.name !== 'TEAM_MEMBER' && targetRole.name !== 'TL')) {
          return { success: false, error: 'Department Managers can only assign Team Members or Team Leads.' };
        }
      }
    }

    const targetDeptId = (data.departmentId && data.departmentId !== 'unassigned') 
      ? data.departmentId 
      : (existingUser.departmentId || null);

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
      if (data.password.length < 6) {
        return { success: false, error: 'Password must be at least 6 characters' };
      }
      updateData.passwordHash = await bcrypt.hash(data.password, 10);
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: updateData
    });

    invalidateUsersCache();
    revalidatePath('/settings');
    revalidatePath('/attendance');
    return { success: true, user };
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

    if (!data.newPassword || data.newPassword.length < 6) {
      return { success: false, error: 'New password must be at least 6 characters long.' };
    }

    if (data.newPassword !== data.confirmPassword) {
      return { success: false, error: 'New password and confirm password do not match.' };
    }

    if (data.oldPassword === data.newPassword) {
      return { success: false, error: 'New password cannot be the same as your old password.' };
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId }
    });

    if (!user) {
      return { success: false, error: 'User not found.' };
    }

    const isOldValid = await bcrypt.compare(data.oldPassword, user.passwordHash);
    if (!isOldValid) {
      return { success: false, error: 'Current password is incorrect. Please try again.' };
    }

    const passwordHash = await bcrypt.hash(data.newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash }
    });

    revalidatePath('/settings');
    return { success: true, message: 'Password has been changed successfully!' };
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to change password.' };
  }
}


