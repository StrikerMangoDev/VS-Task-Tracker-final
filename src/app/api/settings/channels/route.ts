import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { z } from 'zod';

const channelCreateSchema = z.object({
  name: z.string().min(1, 'Channel name is required').max(100),
  platform: z.string().max(50).optional().nullable(),
  description: z.string().max(500).optional().nullable(),
  moduleId: z.string().uuid('Invalid module ID').optional().nullable(),
  departmentId: z.string().uuid('Invalid department ID').optional().nullable(),
});

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const departmentId = searchParams.get('departmentId');
    const moduleId = searchParams.get('moduleId');

    const where: any = {};
    if (departmentId) where.departmentId = departmentId;
    if (moduleId) where.moduleId = moduleId;

    const channels = await prisma.channel.findMany({ where });
    return NextResponse.json({ channels });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch channels' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'ADMIN', 'SUPER_ADMIN', 'CEO'].includes(session.role)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const validated = channelCreateSchema.parse(body);

    const targetDeptId = validated.departmentId || session.departmentId;
    let targetModuleId = validated.moduleId;

    if (!targetModuleId && targetDeptId) {
      if (validated.platform === 'FOR_CLIENT') {
        const seoMod = (await prisma.module.findFirst({
          where: { departmentId: targetDeptId, name: { contains: 'SEO' }, isActive: true }
        })) || (await prisma.module.findFirst({
          where: { departmentId: targetDeptId, isActive: true }
        }));
        if (seoMod) targetModuleId = seoMod.id;
      }

      if (!targetModuleId) {
        // Find or auto-create module for Brand / Podcast if not existing
        let moduleObj = await prisma.module.findFirst({
          where: {
            departmentId: targetDeptId,
            name: { contains: 'Brand' }
          }
        });
        if (!moduleObj) {
          moduleObj = await prisma.module.create({
            data: {
              name: 'Brand',
              departmentId: targetDeptId,
              isActive: true
            }
          });
        }
        targetModuleId = moduleObj.id;
      }
    }

    if (!targetModuleId) {
      return NextResponse.json({ error: 'Module ID is required' }, { status: 400 });
    }

    const channel = await prisma.channel.create({
      data: {
        name: validated.name,
        platform: validated.platform || null,
        description: validated.description || null,
        moduleId: targetModuleId,
        departmentId: targetDeptId
      }
    });

    return NextResponse.json({ channel }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Invalid input' }, { status: 400 });
    }
    console.error("Error creating channel:", error);
    return NextResponse.json({ error: 'Failed to create channel' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await getSession();
    if (!session || !['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'ADMIN', 'SUPER_ADMIN', 'CEO'].includes(session.role)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const channelUpdateSchema = z.object({
      id: z.string().uuid('Invalid ID'),
      name: z.string().min(1, 'Name is required').max(100),
      description: z.string().max(500).optional().nullable(),
    });
    const validated = channelUpdateSchema.parse(body);

    const channel = await prisma.channel.update({
      where: { id: validated.id },
      data: {
        name: validated.name,
        description: validated.description || null,
      }
    });

    return NextResponse.json({ channel });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Invalid input' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Failed to update channel' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getSession();
    if (!session || !['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'ADMIN', 'SUPER_ADMIN', 'CEO'].includes(session.role)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Missing ID' }, { status: 400 });

    await prisma.channel.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Failed to delete item' }, { status: 500 });
  }
}
