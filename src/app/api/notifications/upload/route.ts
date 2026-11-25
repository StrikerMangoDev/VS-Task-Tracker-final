import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/jwt';
import { writeFile } from 'fs/promises';
import { join } from 'path';
import { existsSync, mkdirSync } from 'fs';

const ALLOWED_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'];
const ALLOWED_DOC_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'zip', 'rar'];
const ALLOWED_EXTENSIONS = [...ALLOWED_IMAGE_EXTENSIONS, ...ALLOWED_DOC_EXTENSIONS];
const MAX_FILE_SIZE = 150 * 1024 * 1024; // 150MB

export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File;
    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'File size exceeds 150MB limit' }, { status: 400 });
    }

    const nameParts = file.name.split('.');
    const ext = nameParts.length > 1 ? nameParts.pop()!.toLowerCase() : '';
    if (!ext || !ALLOWED_EXTENSIONS.includes(ext)) {
      return NextResponse.json({ 
        error: 'Unsupported file type. Allowed: Images (JPG, PNG, WebP, GIF, SVG) and Documents (PDF, Word, Excel, PPT, TXT, CSV, ZIP).' 
      }, { status: 400 });
    }

    const isImage = ALLOWED_IMAGE_EXTENSIONS.includes(ext);
    const fileType = isImage ? 'image' : 'document';

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    let fileUrl: string;
    const isVercel = !!process.env.VERCEL;

    if (isVercel) {
      fileUrl = `data:${file.type || 'application/octet-stream'};base64,${buffer.toString('base64')}`;
    } else {
      try {
        const uploadsDir = join(process.cwd(), 'public/uploads/mail');
        if (!existsSync(uploadsDir)) {
          mkdirSync(uploadsDir, { recursive: true });
        }

        // Clean original name (letters, numbers, underscores, dashes)
        const baseName = nameParts.join('.').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
        const filename = `${Date.now()}-${session.userId.slice(0, 8)}-${baseName || 'file'}.${ext}`;
        const filepath = join(uploadsDir, filename);

        await writeFile(filepath, buffer);
        fileUrl = `/uploads/mail/${filename}`;
      } catch (fsErr) {
        console.warn('Mail local file write failed, falling back to data URL:', fsErr);
        fileUrl = `data:${file.type || 'application/octet-stream'};base64,${buffer.toString('base64')}`;
      }
    }

    return NextResponse.json({
      fileUrl,
      fileName: file.name,
      fileType,
      fileSize: file.size
    });
  } catch (error) {
    console.error('Mail file upload error:', error);
    return NextResponse.json({ error: 'Failed to upload attachment' }, { status: 500 });
  }
}
