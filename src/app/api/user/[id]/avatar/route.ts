import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return new NextResponse(null, { status: 401 });
    }

    const { id } = await context.params;

    const user = await prisma.user.findUnique({
      where: { id },
      select: { avatarUrl: true }
    });

    if (!user || !user.avatarUrl) {
      return new NextResponse(null, { status: 404 });
    }

    // If stored as a local path, only redirect to safe relative paths (prevent open redirects)
    if (!user.avatarUrl.startsWith('data:')) {
      if (!user.avatarUrl.startsWith('/') || user.avatarUrl.startsWith('//')) {
        return new NextResponse(null, { status: 404 });
      }
      return NextResponse.redirect(new URL(user.avatarUrl, request.url));
    }

    // Parse Data URL: data:image/jpeg;base64,....
    const matches = user.avatarUrl.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
    if (!matches) {
      return new NextResponse(null, { status: 400 });
    }

    const contentType = matches[1].toLowerCase();
    // Never serve active SVG scripts inline via avatar endpoint
    if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') {
      return new NextResponse(null, { status: 415 });
    }

    const base64Data = matches[2];
    const buffer = Buffer.from(base64Data, 'base64');

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': buffer.length.toString(),
        'Cache-Control': 'private, max-age=300, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Error fetching cached avatar:', error);
    return new NextResponse(null, { status: 500 });
  }
}
