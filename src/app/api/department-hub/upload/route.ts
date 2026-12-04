import { NextResponse } from 'next/server';
import { extname } from 'node:path';
import { getUploadSession, uploadErrorResponse } from '@/lib/upload-response';
import { receiveUpload } from '@/lib/uploads';
import { isHubAdminRole } from '@/lib/department-hub';

export async function POST(request: Request) {
  const session = await getUploadSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized: Please log in' }, { status: 401 });
  }

  if (!isHubAdminRole(session.role)) {
    return NextResponse.json(
      { error: 'Forbidden: Only Admin can upload Department Hub documents' },
      { status: 403 }
    );
  }

  try {
    const upload = await receiveUpload(request, 'department-hub');
    const fileExt = extname(upload.fileName).slice(1).toLowerCase() || 'file';

    return NextResponse.json({
      success: true,
      fileUrl: upload.fileUrl,
      fileName: upload.fileName,
      fileSize: upload.fileSize,
      fileExt,
    });
  } catch (error) {
    return uploadErrorResponse(error);
  }
}
