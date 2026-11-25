import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    const user = await prisma.user.findUnique({
      where: { id },
      select: { avatarUrl: true }
    });

    if (!user || !user.avatarUrl) {
      return new NextResponse(null, { status: 404 });
    }

    // If already stored as a local file path, redirect or serve
    if (!user.avatarUrl.startsWith('data:')) {
      return NextResponse.redirect(new URL(user.avatarUrl, request.url));
    }

    // Parse Data URL: data:image/jpeg;base64,....
    const matches = user.avatarUrl.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
    if (!matches) {
      return new NextResponse(null, { status: 400 });
    }

    const contentType = matches[1];
    const base64Data = matches[2];
    const buffer = Buffer.from(base64Data, 'base64');

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': buffer.length.toString(),
        // Aggressive browser and CDN caching: 24hr fresh, 7 days stale-while-revalidate
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800, immutable',
      },
    });
  } catch (error) {
    console.error('Error fetching cached avatar:', error);
    return new NextResponse(null, { status: 500 });
  }
}
