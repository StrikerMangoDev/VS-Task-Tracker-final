import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { extname, isAbsolute, join } from 'node:path';
import { Readable, Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import Busboy from 'busboy';

export type UploadFolder = 'avatars' | 'chat' | 'mail' | 'department-hub';

const MiB = 1024 * 1024;
const imageTypes: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml',
};
const documentExtensions = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'zip', 'rar']);

export class UploadError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function isUploadFolder(folder: string): folder is UploadFolder {
  return folder === 'avatars' || folder === 'chat' || folder === 'mail' || folder === 'department-hub';
}

export function uploadPath(folder: UploadFolder, name: string) {
  const root = process.env.UPLOAD_DIR || (process.env.NODE_ENV === 'production' ? '' : join(process.cwd(), '.uploads'));
  if (!isAbsolute(root)) {
    throw new UploadError(503, 'Persistent upload storage is unavailable');
  }
  return join(root, folder, name);
}

export function uploadContentType(name: string) {
  const extension = extname(name).slice(1);
  return Object.hasOwn(imageTypes, extension) ? imageTypes[extension] : null;
}

function limitBody(maxBytes: number) {
  let bytes = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        callback(new UploadError(413, 'Upload request is too large'));
      } else {
        callback(null, chunk);
      }
    },
  });
}

export async function receiveUpload(request: Request, folder: UploadFolder) {
  const isVercel = Boolean(process.env.VERCEL);
  const limitMiB = isVercel ? 3 : folder === 'avatars' ? 50 : 150;
  const maxFileBytes = limitMiB * MiB;
  const maxBodyBytes = maxFileBytes + MiB;
  const tooLarge = new UploadError(413, `File exceeds the ${limitMiB} MiB limit`);
  const invalidForm = new UploadError(400, 'Upload one file in the file field');
  const contentType = request.headers.get('content-type');

  if (Number(request.headers.get('content-length')) > maxBodyBytes) throw tooLarge;
  if (!request.body || !contentType?.toLowerCase().startsWith('multipart/form-data;')) throw invalidForm;

  let parser: ReturnType<typeof Busboy>;
  try {
    parser = Busboy({
      headers: { 'content-type': contentType },
      limits: { files: 1, fields: 0, parts: 2, fileSize: maxFileBytes + 1 },
    });
  } catch {
    throw invalidForm;
  }

  if (!isVercel) await mkdir(uploadPath(folder, ''), { recursive: true, mode: 0o700 });
  const received: { name?: string; key?: string; bytes: number; error?: Error } = { bytes: 0 };
  const chunks: Buffer[] = [];
  let temporaryPath: string | undefined;
  let writing: Promise<void> | undefined;

  parser.on('filesLimit', () => { received.error ??= invalidForm; });
  parser.on('fieldsLimit', () => { received.error ??= invalidForm; });
  parser.on('partsLimit', () => { received.error ??= invalidForm; });
  parser.on('file', (field, file, info) => {
    const name = info.filename || '';
    const extension = extname(name).slice(1).toLowerCase();
    const type = uploadContentType(name.toLowerCase());
    const allowed = folder === 'avatars'
      ? type && type !== 'image/svg+xml' && (info.mimeType === type || info.mimeType === 'application/octet-stream')
      : type || documentExtensions.has(extension);

    if (field !== 'file' || !allowed) {
      received.error ??= field !== 'file' ? invalidForm : new UploadError(400, 'Unsupported file type');
      file.on('error', () => {});
      file.resume();
      return;
    }

    const baseName = name.slice(0, -(extension.length + 1)).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const key = `${randomUUID()}-${baseName || 'file'}.${extension}`;
    received.name = name;
    received.key = key;
    file.on('data', (chunk: Buffer) => { received.bytes += chunk.length; });
    file.on('limit', () => { received.error = tooLarge; });

    let target: Writable;
    if (isVercel) {
      target = new Writable({
        write(chunk: Buffer, _encoding, callback) {
          chunks.push(chunk);
          callback();
        },
      });
    } else {
      temporaryPath = uploadPath(folder, `${key}.part`);
      target = createWriteStream(temporaryPath, { flags: 'wx', mode: 0o600 });
    }
    writing = pipeline(file, target).catch((error: Error) => {
      received.error ??= error;
      parser.destroy(error);
    });
  });

  try {
    try {
      const body = Readable.fromWeb(request.body as NodeReadableStream<Uint8Array>);
      await pipeline(body, limitBody(maxBodyBytes), parser, { signal: request.signal });
    } catch (error) {
      if (error instanceof UploadError || (error instanceof Error && 'code' in error)) throw error;
      throw invalidForm;
    }
    await writing;
    if (received.error) throw received.error;
    if (!received.name || !received.key || !received.bytes) throw invalidForm;

    const mimeType = uploadContentType(received.key);
    let savedPath: string | undefined;
    let fileUrl: string;
    if (temporaryPath) {
      savedPath = uploadPath(folder, received.key);
      await rename(temporaryPath, savedPath);
      temporaryPath = undefined;
      fileUrl = `/uploads/${folder}/${received.key}`;
    } else {
      const data = Buffer.concat(chunks).toString('base64');
      fileUrl = `data:${mimeType || 'application/octet-stream'};base64,${data}`;
    }

    return {
      fileUrl,
      fileName: received.name,
      fileType: mimeType ? 'image' : 'document',
      fileSize: received.bytes,
      discard: () => savedPath ? rm(savedPath, { force: true }) : Promise.resolve(),
    };
  } finally {
    await writing;
    if (temporaryPath) await rm(temporaryPath, { force: true });
  }
}
