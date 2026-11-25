import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';
import { writeFile } from 'fs/promises';
import { join } from 'path';
import { existsSync, mkdirSync } from 'fs';

// SECURITY: Allowlisted file types for avatar uploads
const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ error: 'Unauthorized: Please log in' }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File;
    if (!file) {
      return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
    }

    // SECURITY: Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'File too large. Maximum size is 50MB.' }, { status: 400 });
    }

    // SECURITY: Validate MIME type
    if (file.type && !ALLOWED_MIME_TYPES.includes(file.type)) {
      return NextResponse.json({ error: 'Invalid file type. Allowed: JPG, PNG, WebP, GIF.' }, { status: 400 });
    }

    // SECURITY: Validate and sanitize file extension
    const nameParts = (file.name || 'avatar.jpg').split('.');
    const ext = nameParts.length > 1 ? nameParts.pop()!.toLowerCase() : 'jpg';
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return NextResponse.json({ error: 'Invalid file extension. Allowed: jpg, jpeg, png, webp, gif.' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    let avatarUrl: string;

    // On Vercel or in serverless environments, the local filesystem is strictly read-only.
    // Store as Base64 Data URL directly in the PostgreSQL database, or try filesystem on local dev.
    const isVercel = !!process.env.VERCEL;

    if (isVercel) {
      const mime = file.type || 'image/jpeg';
      avatarUrl = `data:${mime};base64,${buffer.toString('base64')}`;
    } else {
      try {
        const uploadsDir = join(process.cwd(), 'public/uploads/avatars');
        if (!existsSync(uploadsDir)) {
          mkdirSync(uploadsDir, { recursive: true });
        }

        const filename = `${session.userId}-${Date.now()}.${ext}`;
        const filepath = join(uploadsDir, filename);

        await writeFile(filepath, buffer);
        avatarUrl = `/uploads/avatars/${filename}`;
      } catch (fsErr) {
        console.warn('Local filesystem write failed, using Base64 Data URL fallback:', fsErr);
        const mime = file.type || 'image/jpeg';
        avatarUrl = `data:${mime};base64,${buffer.toString('base64')}`;
      }
    }

    await prisma.user.update({
      where: { id: session.userId },
      data: { avatarUrl }
    });

    return NextResponse.json({ success: true, avatarUrl });
  } catch (error: any) {
    console.error('Error uploading avatar:', error);
    return NextResponse.json({ error: error.message || 'Failed to upload avatar' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await prisma.user.update({
      where: { id: session.userId },
      data: { avatarUrl: null }
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error removing avatar:', error);
    return NextResponse.json({ error: error.message || 'Failed to remove avatar' }, { status: 500 });
  }
}
