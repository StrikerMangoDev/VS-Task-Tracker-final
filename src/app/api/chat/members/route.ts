import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';

async function getRelatedDepartmentInfo(departmentId: string | null) {
  if (!departmentId) {
    return { rootDepartmentId: null, relatedDepartmentIds: [] };
  }

  const dept = await prisma.department.findUnique({
    where: { id: departmentId },
    include: {
      parent: {
        include: { subDepartments: true }
      },
      subDepartments: true
    }
  });

  if (!dept) {
    return { rootDepartmentId: departmentId, relatedDepartmentIds: [departmentId] };
  }

  if (dept.parentId) {
    // Sub-department (e.g. Editing, Graphics)
    const rootDepartmentId = dept.parentId;
    const siblingIds = dept.parent?.subDepartments?.map(s => s.id) || [];
    const relatedDepartmentIds = Array.from(new Set([dept.parentId, dept.id, ...siblingIds]));
    return { rootDepartmentId, relatedDepartmentIds };
  } else {
    // Parent/Root department (e.g. Social Media)
    const rootDepartmentId = dept.id;
    const subIds = dept.subDepartments?.map(s => s.id) || [];
    const relatedDepartmentIds = Array.from(new Set([dept.id, ...subIds]));
    return { rootDepartmentId, relatedDepartmentIds };
  }
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const group = searchParams.get('group') || 'team';

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      include: { role: true }
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    let members: Array<{ id: string; name: string; role: { name: string }; department?: { name: string } | null }> = [];

    if (group === 'team') {
      let teamMemberFilter: any = {};
      if (['ADMIN', 'CEO'].includes(user.role.name)) {
        teamMemberFilter = { status: 'ACTIVE' };
      } else if (user.role.name === 'SUPER_MANAGER') {
        const scope = await resolveExpandedUserDepartmentIds(user.id);
        teamMemberFilter = scope.allDepartmentIds.length > 0
          ? {
              OR: [
                { departmentId: { in: scope.allDepartmentIds } },
                { managedDepartments: { some: { departmentId: { in: scope.allDepartmentIds } } } },
              ],
              status: 'ACTIVE',
            }
          : { status: 'ACTIVE' };
      } else if (user.departmentId) {
        const { relatedDepartmentIds } = await getRelatedDepartmentInfo(user.departmentId);
        teamMemberFilter = { 
          departmentId: { in: relatedDepartmentIds },
          status: 'ACTIVE'
        };
      } else {
        teamMemberFilter = { status: 'ACTIVE' };
      }

      members = await prisma.user.findMany({
        where: teamMemberFilter,
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          role: { select: { name: true } },
          department: { select: { name: true } }
        },
        orderBy: { name: 'asc' }
      });
    } else if (group === 'management') {
      const allowedRoles = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'DATA_ANALYST', 'ADMIN', 'CEO'];
      if (!allowedRoles.includes(user.role.name)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      members = await prisma.user.findMany({
        where: {
          role: {
            name: { in: allowedRoles }
          },
          status: 'ACTIVE'
        },
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          role: { select: { name: true } },
          department: { select: { name: true } }
        },
        orderBy: { name: 'asc' }
      });
    }

    return NextResponse.json({ members });
  } catch (error) {
    console.error('Error fetching chat members:', error);
    return NextResponse.json({ error: 'Failed to fetch members' }, { status: 500 });
  }
}
