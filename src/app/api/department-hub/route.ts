import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import {
  HUB_CATEGORIES,
  HUB_RESOURCE_TYPES,
  isHubAdminRole,
  resolveAllowedHubDepartmentIds,
  serializeHubCategories,
} from '@/lib/department-hub';

export const dynamic = 'force-dynamic';

const categoryValues = HUB_CATEGORIES.map((c) => c.value) as [string, ...string[]];

const createResourceSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(180),
    description: z.string().trim().max(1000).nullable().optional(),
    resourceType: z.enum(HUB_RESOURCE_TYPES),
    category: z.enum(categoryValues).optional(),
    categories: z.array(z.enum(categoryValues)).max(20).optional(),
    departmentId: z.string().trim().min(1).optional(),
    departmentIds: z.array(z.string().trim().min(1)).max(100).optional(),
    fileUrl: z.string().trim().max(15_000_000).nullable().optional(),
    fileName: z.string().trim().max(260).nullable().optional(),
    fileSize: z.number().int().nonnegative().nullable().optional(),
    fileExt: z.string().trim().max(16).nullable().optional(),
    videoUrl: z
      .string()
      .trim()
      .url('Please enter a valid http(s) video URL')
      .refine((u) => /^https?:\/\//i.test(u), 'Video URL must start with http:// or https://')
      .nullable()
      .optional(),
  })
  .superRefine((val, ctx) => {
    const selectedCategories = [
      ...(val.categories || []),
      ...(val.category ? [val.category] : []),
    ].filter(Boolean);
    if (selectedCategories.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please select at least one Document Type',
        path: ['categories'],
      });
    }
    const deptIds = [
      ...(val.departmentIds || []),
      ...(val.departmentId ? [val.departmentId] : []),
    ].filter(Boolean);
    if (deptIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please select at least one target department',
        path: ['departmentIds'],
      });
    }
    if (val.resourceType === 'DOCUMENT' && (!val.fileUrl || !val.fileName)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please upload a document file before saving',
        path: ['fileUrl'],
      });
    }
    if (val.resourceType === 'VIDEO_LINK' && !val.videoUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please enter a valid video link URL',
        path: ['videoUrl'],
      });
    }
  });

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        status: true,
        departmentId: true,
        role: { select: { name: true } },
        department: {
          select: {
            id: true,
            name: true,
            parentId: true,
            subDepartments: { select: { id: true } },
          },
        },
        managedDepartments: {
          select: {
            departmentId: true,
            department: {
              select: {
                id: true,
                parentId: true,
                subDepartments: { select: { id: true } },
              },
            },
          },
        },
      },
    });

    if (!user || user.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(request.url);
    const filterDeptId = url.searchParams.get('departmentId')?.trim();
    const filterCategory = url.searchParams.get('category')?.trim();
    const filterType = url.searchParams.get('resourceType')?.trim();
    const search = url.searchParams.get('q')?.trim();

    const isAdmin = isHubAdminRole(user.role?.name);

    const where: Record<string, unknown> = {};

    if (isAdmin) {
      if (filterDeptId && filterDeptId !== 'ALL') {
        where.departmentId = filterDeptId;
      }
    } else {
      const allowedDeptIds = resolveAllowedHubDepartmentIds(user);
      if (allowedDeptIds.length === 0) {
        return NextResponse.json({ resources: [], isAdmin: false });
      }
      if (filterDeptId && filterDeptId !== 'ALL') {
        if (!allowedDeptIds.includes(filterDeptId)) {
          return NextResponse.json({ resources: [], isAdmin: false });
        }
        where.departmentId = filterDeptId;
      } else {
        where.departmentId = { in: allowedDeptIds };
      }
    }

    if (filterCategory && filterCategory !== 'ALL') {
      where.category = { contains: filterCategory };
    }

    if (filterType && filterType !== 'ALL') {
      where.resourceType = filterType;
    }

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { fileName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const resources = await prisma.departmentHubResource.findMany({
      where,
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
      orderBy: [{ createdAt: 'desc' }],
    });

    return NextResponse.json(
      { resources, isAdmin },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Error fetching department hub resources:', error);
    return NextResponse.json({ error: 'Failed to load Knowledge Hub resources' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isHubAdminRole(session.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Only Admin can add Knowledge Hub resources' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = createResourceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid resource details' },
        { status: 400 }
      );
    }

    const uniqueDeptIds = Array.from(
      new Set([
        ...(parsed.data.departmentIds || []),
        ...(parsed.data.departmentId ? [parsed.data.departmentId] : []),
      ].filter(Boolean))
    );

    const foundDepts = await prisma.department.findMany({
      where: { id: { in: uniqueDeptIds } },
      select: { id: true },
    });
    if (foundDepts.length !== uniqueDeptIds.length) {
      return NextResponse.json({ error: 'One or more selected departments do not exist' }, { status: 404 });
    }

    const serializedCategory = serializeHubCategories([
      ...(parsed.data.categories || []),
      ...(parsed.data.category ? [parsed.data.category] : []),
    ]);
    if (!serializedCategory) {
      return NextResponse.json({ error: 'Please select at least one Document Type' }, { status: 400 });
    }

    const resources = await prisma.$transaction(
      uniqueDeptIds.map((deptId) =>
        prisma.departmentHubResource.create({
          data: {
            title: parsed.data.title,
            description: parsed.data.description || null,
            resourceType: parsed.data.resourceType,
            category: serializedCategory,
            departmentId: deptId,
            fileUrl: parsed.data.resourceType === 'DOCUMENT' ? parsed.data.fileUrl || null : null,
            fileName: parsed.data.resourceType === 'DOCUMENT' ? parsed.data.fileName || null : null,
            fileSize: parsed.data.resourceType === 'DOCUMENT' ? parsed.data.fileSize ?? null : null,
            fileExt: parsed.data.resourceType === 'DOCUMENT' ? parsed.data.fileExt || null : null,
            videoUrl: parsed.data.resourceType === 'VIDEO_LINK' ? parsed.data.videoUrl || null : null,
            createdById: session.userId,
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
        })
      )
    );

    revalidatePath('/department-hub');
    return NextResponse.json(
      { success: true, resource: resources[0], resources },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating department hub resource:', error);
    return NextResponse.json({ error: 'Failed to create resource' }, { status: 500 });
  }
}
