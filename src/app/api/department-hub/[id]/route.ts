import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { deleteStoredUpload } from '@/lib/uploads';
import {
  HUB_CATEGORIES,
  isHubAdminRole,
  serializeHubCategories,
} from '@/lib/department-hub';

const categoryValues = HUB_CATEGORIES.map((c) => c.value) as [string, ...string[]];

const updateResourceSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(180).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  category: z.enum(categoryValues).optional(),
  categories: z.array(z.enum(categoryValues)).min(1, 'Select at least one Document Type').max(20).optional(),
  departmentId: z.string().trim().min(1).optional(),
  videoUrl: z
    .string()
    .trim()
    .url('Please enter a valid http(s) video URL')
    .refine((u) => /^https?:\/\//i.test(u), 'Video URL must start with http:// or https://')
    .nullable()
    .optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isHubAdminRole(session.role)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.departmentHubResource.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Resource not found' }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateResourceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid update data' },
        { status: 400 }
      );
    }

    if (parsed.data.departmentId) {
      const dept = await prisma.department.findUnique({
        where: { id: parsed.data.departmentId },
        select: { id: true },
      });
      if (!dept) {
        return NextResponse.json({ error: 'Selected department does not exist' }, { status: 404 });
      }
    }

    let nextCategory: string | undefined;
    if (parsed.data.categories !== undefined || parsed.data.category !== undefined) {
      nextCategory = serializeHubCategories([
        ...(parsed.data.categories || []),
        ...(parsed.data.category ? [parsed.data.category] : []),
      ]);
      if (!nextCategory) {
        return NextResponse.json({ error: 'Please select at least one Document Type' }, { status: 400 });
      }
    }

    const updated = await prisma.departmentHubResource.update({
      where: { id },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        ...(nextCategory !== undefined ? { category: nextCategory } : {}),
        ...(parsed.data.departmentId !== undefined ? { departmentId: parsed.data.departmentId } : {}),
        ...(parsed.data.videoUrl !== undefined && existing.resourceType === 'VIDEO_LINK'
          ? { videoUrl: parsed.data.videoUrl }
          : {}),
      },
      include: {
        department: {
          select: {
            id: true,
            name: true,
            parentId: true,
            parent: { select: { id: true, name: true } },
          },
        },
        createdBy: {
          select: { id: true, name: true },
        },
      },
    });

    revalidatePath('/department-hub');
    return NextResponse.json({ success: true, resource: updated });
  } catch (error) {
    console.error('Error updating department hub resource:', error);
    return NextResponse.json({ error: 'Failed to update resource' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isHubAdminRole(session.role)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.departmentHubResource.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Resource not found' }, { status: 404 });
    }

    await prisma.departmentHubResource.delete({ where: { id } });

    if (existing.fileUrl?.startsWith('/uploads/department-hub/')) {
      const remainingRefs = await prisma.departmentHubResource.count({
        where: { fileUrl: existing.fileUrl },
      });
      if (remainingRefs === 0) {
        const fileName = existing.fileUrl.replace('/uploads/department-hub/', '');
        if (fileName && !fileName.includes('/')) {
          await deleteStoredUpload('department-hub', fileName).catch(() => {});
        }
      }
    }

    revalidatePath('/department-hub');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting department hub resource:', error);
    return NextResponse.json({ error: 'Failed to delete resource' }, { status: 500 });
  }
}
