import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { getUploadSession, uploadErrorResponse } from '@/lib/upload-response';
import { isAzureBlobConfigured, isUploadFolder, readAzureUploadedBlob, uploadContentType, uploadPath } from '@/lib/uploads';

export async function GET(request: Request, { params }: { params: Promise<{ folder: string; name: string }> }) {
  if (!(await getUploadSession())) return new Response(null, { status: 401 });

  const { folder, name } = await params;
  if (!isUploadFolder(folder) || !/^[a-zA-Z0-9_-]{1,160}\.[a-zA-Z0-9]{1,5}$/.test(name)) {
    return new Response(null, { status: 404 });
  }

  try {
    const lowerName = name.toLowerCase();
    const url = new URL(request.url);
    const wantsInlinePdf = url.searchParams.get('inline') === '1' && lowerName.endsWith('.pdf');
    const contentType = wantsInlinePdf ? 'application/pdf' : uploadContentType(lowerName);

    if (isAzureBlobConfigured()) {
      const blobData = await readAzureUploadedBlob(folder, name);
      if (blobData) {
        const resolvedContentType = contentType || blobData.contentType || 'application/octet-stream';
        return new Response(new Uint8Array(blobData.buffer), {
          headers: {
            'Cache-Control': 'private, no-store',
            'Content-Disposition': contentType ? 'inline' : 'attachment',
            'Content-Length': blobData.buffer.byteLength.toString(),
            'Content-Security-Policy': "sandbox; default-src 'none'",
            'Content-Type': resolvedContentType,
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }
    }

    const path = uploadPath(folder, name);
    const file = await stat(path);
    if (!file.isFile()) return new Response(null, { status: 404 });

    const body = await openAsBlob(path);
    return new Response(body, {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': contentType ? 'inline' : 'attachment',
        'Content-Length': body.size.toString(),
        'Content-Security-Policy': "sandbox; default-src 'none'",
        'Content-Type': contentType || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response(null, { status: 404 });
    return uploadErrorResponse(error);
  }
}
