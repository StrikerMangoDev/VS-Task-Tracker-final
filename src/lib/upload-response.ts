import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/jwt';
import { receiveUpload, UploadError } from '@/lib/uploads';

export async function getUploadSession() {
  const session = await getSession();
  return typeof session?.userId === 'string' && session.userId.startsWith('MTT-') ? session : null;
}

export function uploadErrorResponse(error: unknown) {
  if (error instanceof UploadError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error('Upload storage failed:', error);
  return NextResponse.json({ error: 'Upload storage failed' }, { status: 500 });
}

export async function uploadAttachment(request: Request, folder: 'chat' | 'mail') {
  if (!(await getUploadSession())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { fileUrl, fileName, fileType, fileSize } = await receiveUpload(request, folder);
    return NextResponse.json({ fileUrl, fileName, fileType, fileSize });
  } catch (error) {
    return uploadErrorResponse(error);
  }
}
