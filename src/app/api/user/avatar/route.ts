import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getUploadSession, uploadErrorResponse } from '@/lib/upload-response';
import { receiveUpload } from '@/lib/uploads';

export async function POST(request: Request) {
  const session = await getUploadSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized: Please log in' }, { status: 401 });
  }

  try {
    const upload = await receiveUpload(request, 'avatars');
    try {
      await prisma.user.update({
        where: { id: session.userId },
        data: { avatarUrl: upload.fileUrl },
      });
    } catch (error) {
      await upload.discard().catch(cleanupError => console.error('Could not remove failed avatar upload:', cleanupError));
      throw error;
    }
    return NextResponse.json({ success: true, avatarUrl: upload.fileUrl });
  } catch (error) {
    return uploadErrorResponse(error);
  }
}

export async function DELETE() {
  try {
    const session = await getUploadSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await prisma.user.update({
      where: { id: session.userId },
      data: { avatarUrl: null }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error removing avatar:', error);
    return NextResponse.json({ error: 'Failed to remove avatar' }, { status: 500 });
  }
}
