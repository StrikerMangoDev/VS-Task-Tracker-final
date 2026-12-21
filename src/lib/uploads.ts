import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { extname, isAbsolute, join } from 'node:path';
import { Readable, Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { BlobServiceClient, type ContainerClient } from '@azure/storage-blob';
import Busboy from 'busboy';

export type UploadFolder = 'avatars' | 'chat' | 'mail' | 'department-hub';

const MiB = 1024 * 1024;
const imageTypes: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  webp: 'image/webp', gif: 'image/gif',
};

function validateImageMagicBytes(extension: string, header: Buffer): boolean {
  switch (extension.toLowerCase()) {
    case 'jpg':
    case 'jpeg':
      return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    case 'png':
      return (
        header.length >= 8 &&
        header[0] === 0x89 &&
        header[1] === 0x50 &&
        header[2] === 0x4e &&
        header[3] === 0x47 &&
        header[4] === 0x0d &&
        header[5] === 0x0a &&
        header[6] === 0x1a &&
        header[7] === 0x0a
      );
    case 'gif': {
      const sig = header.subarray(0, 6).toString('ascii');
      return sig === 'GIF87a' || sig === 'GIF89a';
    }
    case 'webp':
      return (
        header.length >= 12 &&
        header.subarray(0, 4).toString('ascii') === 'RIFF' &&
        header.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    default:
      return false;
  }
}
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

const ensuredContainers = new Map<string, Promise<ContainerClient>>();

export function isAzureBlobConfigured(): boolean {
  return Boolean(process.env.AZURE_STORAGE_CONNECTION_STRING?.trim());
}

export function getAzureContainerName(): string {
  return process.env.AZURE_STORAGE_CONTAINER?.trim() || 'vs-tracker-uploads';
}

function getAzureContainerClient(): ContainerClient {
  const connStr = process.env.AZURE_STORAGE_CONNECTION_STRING?.trim() || '';
  if (!connStr) {
    throw new UploadError(503, 'Azure Blob Storage connection string is not configured');
  }
  const containerName = getAzureContainerName();
  const serviceClient = BlobServiceClient.fromConnectionString(connStr);
  return serviceClient.getContainerClient(containerName);
}

async function ensureAzureContainerClient(): Promise<ContainerClient> {
  const connStr = process.env.AZURE_STORAGE_CONNECTION_STRING?.trim() || '';
  const containerName = getAzureContainerName();
  const cacheKey = `${connStr}::${containerName}`;
  let pending = ensuredContainers.get(cacheKey);
  if (!pending) {
    const client = getAzureContainerClient();
    pending = client
      .createIfNotExists()
      .then(() => client)
      .catch((err) => {
        ensuredContainers.delete(cacheKey);
        throw err;
      });
    ensuredContainers.set(cacheKey, pending);
  }
  return pending;
}

function azureBlobKey(folder: UploadFolder, name: string): string {
  return `${folder}/${name}`;
}

async function streamToBuffer(readable: NodeJS.ReadableStream): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const chunk of readable) {
    parts.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(parts);
}

export async function readAzureUploadedBlob(
  folder: UploadFolder,
  name: string
): Promise<{ buffer: Buffer; contentType: string | null } | null> {
  if (!isAzureBlobConfigured()) return null;
  try {
    const container = getAzureContainerClient();
    const blockBlob = container.getBlockBlobClient(azureBlobKey(folder, name));
    const download = await blockBlob.download(0);
    if (!download.readableStreamBody) return null;
    const buffer = await streamToBuffer(download.readableStreamBody);
    return {
      buffer,
      contentType: download.contentType || null,
    };
  } catch (err: unknown) {
    const statusCode = (err as { statusCode?: number; code?: string })?.statusCode;
    const code = (err as { code?: string })?.code;
    if (statusCode === 404 || code === 'BlobNotFound' || code === 'ContainerNotFound') {
      return null;
    }
    throw err;
  }
}

export async function deleteStoredUpload(folder: UploadFolder, name: string): Promise<void> {
  if (!name || name.includes('/') || name.includes('..')) return;
  if (isAzureBlobConfigured()) {
    try {
      const container = getAzureContainerClient();
      await container.getBlockBlobClient(azureBlobKey(folder, name)).deleteIfExists();
    } catch (err) {
      console.error('Azure Blob delete error:', err);
    }
  }
  try {
    await rm(uploadPath(folder, name), { force: true });
  } catch {
    // Ignore when UPLOAD_DIR is not configured on cloud environments
  }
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
  const useAzure = isAzureBlobConfigured();
  const isVercel = Boolean(process.env.VERCEL);
  const useMemoryBuffer = useAzure || isVercel;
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

  if (!useMemoryBuffer) await mkdir(uploadPath(folder, ''), { recursive: true, mode: 0o700 });
  const received: { name?: string; key?: string; extension?: string; bytes: number; headChunks: Buffer[]; headBytes: number; error?: Error } = {
    bytes: 0,
    headChunks: [],
    headBytes: 0,
  };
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
      ? Boolean(type) && (info.mimeType === type || info.mimeType === 'application/octet-stream')
      : Boolean(type) || documentExtensions.has(extension);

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
    received.extension = extension;
    file.on('data', (chunk: Buffer) => {
      received.bytes += chunk.length;
      if (received.headBytes < 16) {
        const needed = 16 - received.headBytes;
        const slice = chunk.subarray(0, needed);
        received.headChunks.push(slice);
        received.headBytes += slice.length;
      }
    });
    file.on('limit', () => { received.error = tooLarge; });

    let target: Writable;
    if (useMemoryBuffer) {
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
    if (mimeType && received.extension) {
      const header = Buffer.concat(received.headChunks);
      if (!validateImageMagicBytes(received.extension, header)) {
        throw new UploadError(400, 'File content does not match the image format');
      }
    }
    let savedPath: string | undefined;
    let uploadedToAzure = false;
    let fileUrl: string;
    if (temporaryPath) {
      savedPath = uploadPath(folder, received.key);
      await rename(temporaryPath, savedPath);
      temporaryPath = undefined;
      fileUrl = `/uploads/${folder}/${received.key}`;
    } else if (useAzure) {
      const dataBuffer = Buffer.concat(chunks);
      const container = await ensureAzureContainerClient();
      const blockBlob = container.getBlockBlobClient(azureBlobKey(folder, received.key));
      await blockBlob.uploadData(dataBuffer, {
        blobHTTPHeaders: {
          blobContentType: mimeType || 'application/octet-stream',
        },
      });
      uploadedToAzure = true;
      fileUrl = `/uploads/${folder}/${received.key}`;
    } else {
      const data = Buffer.concat(chunks).toString('base64');
      fileUrl = `data:${mimeType || 'application/octet-stream'};base64,${data}`;
    }

    const uploadedKey = received.key;
    return {
      fileUrl,
      fileName: received.name,
      fileType: mimeType ? 'image' : 'document',
      fileSize: received.bytes,
      discard: () => {
        if (uploadedToAzure) return deleteStoredUpload(folder, uploadedKey);
        return savedPath ? rm(savedPath, { force: true }) : Promise.resolve();
      },
    };
  } finally {
    await writing;
    if (temporaryPath) await rm(temporaryPath, { force: true });
  }
}
