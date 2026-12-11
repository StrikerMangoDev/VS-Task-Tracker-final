import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/auth/jwt';
import { prisma, withDbRetry } from '@/lib/db/prisma';
import { ensureHrDepartment } from '@/lib/departments/hr';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';
import {
  listDepartmentTaskTypeConfigs,
  resetDepartmentTaskTypes,
  saveDepartmentTaskTypes,
} from '@/lib/task-types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const GLOBAL_ADMIN_ROLES = new Set([
  'ADMIN',
  'SUPER_ADMIN',
  'SUPERADMIN',
  'CEO',
  'DATA_ANALYST',
]);

const MANAGER_ROLES = new Set([
  'SUPER_MANAGER',
  'DEPARTMENT_MANAGER',
  'MANAGER',
]);

async function getAccessibleRootDepartments(userId: string, sessionRole: string) {
  await ensureHrDepartment();

  const currentUser = await withDbRetry(() =>
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        departmentId: true,
        department: { select: { id: true, parentId: true } },
        role: { select: { name: true } },
      },
    })
  );

  const roleUpper = (currentUser?.role?.name || sessionRole || '').toUpperCase();
  const isGlobalAdmin = GLOBAL_ADMIN_ROLES.has(roleUpper);
  const isDeptManager = MANAGER_ROLES.has(roleUpper);

  if (!isGlobalAdmin && !isDeptManager) {
    return { allowed: false as const, isGlobalAdmin: false, userName: currentUser?.name || null, departments: [] };
  }

  const allRootDepts = await withDbRetry(() =>
    prisma.department.findMany({
      where: { isActive: true, parentId: null },
      select: {
        id: true,
        name: true,
        subDepartments: {
          where: { isActive: true },
          select: { id: true },
        },
      },
      orderBy: { name: 'asc' },
    })
  );

  if (isGlobalAdmin) {
    return {
      allowed: true as const,
      isGlobalAdmin: true,
      userName: currentUser?.name || null,
      departments: allRootDepts.map((d) => ({ id: d.id, name: d.name })),
    };
  }

  if (roleUpper === 'SUPER_MANAGER') {
    const scope = await resolveExpandedUserDepartmentIds(userId);
    const allowedSet = new Set([...scope.rootDepartmentIds, ...scope.allDepartmentIds]);
    const scoped = allRootDepts.filter(
      (d) => allowedSet.has(d.id) || d.subDepartments.some((sub) => allowedSet.has(sub.id))
    );
    return {
      allowed: true as const,
      isGlobalAdmin: false,
      userName: currentUser?.name || null,
      departments: scoped.map((d) => ({ id: d.id, name: d.name })),
    };
  }

  // DEPARTMENT_MANAGER / MANAGER: scope to their own root department
  const userRootId = currentUser?.department?.parentId || currentUser?.departmentId || null;
  const scoped = userRootId
    ? allRootDepts.filter(
        (d) => d.id === userRootId || d.subDepartments.some((sub) => sub.id === currentUser?.departmentId)
      )
    : [];

  return {
    allowed: true as const,
    isGlobalAdmin: false,
    userName: currentUser?.name || null,
    departments: scoped.map((d) => ({ id: d.id, name: d.name })),
  };
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const access = await getAccessibleRootDepartments(session.userId, session.role);
    if (!access.allowed) {
      return NextResponse.json(
        { error: 'Forbidden: Only admins and department managers can configure task types.' },
        { status: 403 }
      );
    }

    const configs = await listDepartmentTaskTypeConfigs(access.departments);
    return NextResponse.json({
      departments: configs,
      isGlobalAdmin: access.isGlobalAdmin,
    });
  } catch (error) {
    console.error('Error fetching department task types:', error);
    return NextResponse.json({ error: 'Failed to load task types' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const access = await getAccessibleRootDepartments(session.userId, session.role);
    if (!access.allowed) {
      return NextResponse.json(
        { error: 'Forbidden: Only admins and department managers can update task types.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const departmentId = typeof body?.departmentId === 'string' ? body.departmentId.trim() : '';
    const taskTypes = Array.isArray(body?.taskTypes) ? body.taskTypes : null;

    if (!departmentId || !taskTypes) {
      return NextResponse.json(
        { error: 'departmentId and taskTypes array are required.' },
        { status: 400 }
      );
    }

    const targetDept = access.departments.find((d) => d.id === departmentId);
    if (!targetDept) {
      return NextResponse.json(
        { error: 'Forbidden: You do not have access to configure task types for this department.' },
        { status: 403 }
      );
    }

    const config = await saveDepartmentTaskTypes({
      departmentId: targetDept.id,
      departmentName: targetDept.name,
      taskTypes,
      updatedById: session.userId,
      updatedByName: access.userName,
    });

    try {
      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');
      revalidatePath('/settings');
    } catch {}

    return NextResponse.json({ config });
  } catch (error) {
    console.error('Error saving department task types:', error);
    return NextResponse.json({ error: 'Failed to save task types' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const access = await getAccessibleRootDepartments(session.userId, session.role);
    if (!access.allowed) {
      return NextResponse.json(
        { error: 'Forbidden: Only admins and department managers can reset task types.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const departmentId = searchParams.get('departmentId')?.trim() || '';
    const targetDept = access.departments.find((d) => d.id === departmentId);

    if (!targetDept) {
      return NextResponse.json(
        { error: 'Forbidden: You do not have access to this department.' },
        { status: 403 }
      );
    }

    const config = await resetDepartmentTaskTypes({
      departmentId: targetDept.id,
      departmentName: targetDept.name,
    });

    try {
      revalidatePath('/admin/departments');
      revalidatePath('/departments/my');
      revalidatePath('/settings');
    } catch {}

    return NextResponse.json({ config });
  } catch (error) {
    console.error('Error resetting department task types:', error);
    return NextResponse.json({ error: 'Failed to reset task types' }, { status: 500 });
  }
}
