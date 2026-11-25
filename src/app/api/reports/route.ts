import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const reportCreateSchema = z.object({
  reportDate: z.string().min(1, 'Report date is required'),
  entries: z.array(z.object({
    moduleId: z.string().min(1),
    fieldValues: z.any()
  })).min(1, 'At least one entry is required'),
  status: z.enum(['DRAFT', 'SUBMITTED'])
});

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.departmentId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { reportDate, entries, status } = reportCreateSchema.parse(body);

    // Check if report already exists for today
    const existing = await prisma.dailyReport.findFirst({
      where: {
        userId: session.userId,
        reportDate: new Date(reportDate)
      }
    });

    if (existing) {
      return NextResponse.json({ error: 'Report already exists for this date' }, { status: 400 });
    }

    const report = await prisma.dailyReport.create({
      data: {
        reportDate: new Date(reportDate),
        departmentId: session.departmentId,
        userId: session.userId,
        status: status,
        entries: {
          create: entries.map((entry: any) => ({
            moduleId: entry.moduleId,
            fieldValues: JSON.stringify(entry.fieldValues)
          }))
        }
      },
      include: {
        entries: true
      }
    });

    // Create version history entry
    await prisma.reportVersion.create({
      data: {
        reportId: report.id,
        versionNum: 1,
        changedBy: session.userId,
        changeReason: 'Initial creation',
        status: status,
        dataSnapshot: JSON.stringify(entries)
      }
    });

    return NextResponse.json({ success: true, reportId: report.id });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Invalid input data' }, { status: 400 });
    }
    console.error('Report submission error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // PERFORMANCE: Add pagination
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)));
    const skip = (page - 1) * limit;

    const [reports, total] = await Promise.all([
      prisma.dailyReport.findMany({
        where: {
          userId: session.userId,
        },
        include: {
          department: true,
        },
        orderBy: {
          reportDate: 'desc'
        },
        take: limit,
        skip: skip
      }),
      prisma.dailyReport.count({
        where: { userId: session.userId }
      })
    ]);

    return NextResponse.json({
      reports,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
