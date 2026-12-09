import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { getAzureContainerName, isAzureBlobConfigured, receiveUpload } from '../src/lib/uploads.ts';

const originalDir = process.env.UPLOAD_DIR;
const originalVercel = process.env.VERCEL;
const originalAzureConn = process.env.AZURE_STORAGE_CONNECTION_STRING;
const originalAzureContainer = process.env.AZURE_STORAGE_CONTAINER;
const MiB = 1024 * 1024;
let directory;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'tracker-upload-'));
  process.env.UPLOAD_DIR = directory;
  delete process.env.VERCEL;
  delete process.env.AZURE_STORAGE_CONNECTION_STRING;
  delete process.env.AZURE_STORAGE_CONTAINER;
});

after(async () => {
  if (originalDir === undefined) delete process.env.UPLOAD_DIR;
  else process.env.UPLOAD_DIR = originalDir;
  if (originalVercel === undefined) delete process.env.VERCEL;
  else process.env.VERCEL = originalVercel;
  if (originalAzureConn === undefined) delete process.env.AZURE_STORAGE_CONNECTION_STRING;
  else process.env.AZURE_STORAGE_CONNECTION_STRING = originalAzureConn;
  if (originalAzureContainer === undefined) delete process.env.AZURE_STORAGE_CONTAINER;
  else process.env.AZURE_STORAGE_CONTAINER = originalAzureContainer;
  if (directory) await rm(directory, { recursive: true, force: true });
});

function request(form) {
  return new Request('http://localhost/api/chat/upload', { method: 'POST', body: form });
}

function fileForm(size) {
  const form = new FormData();
  form.append('file', new Blob([Buffer.alloc(size, 97)]), 'sample.txt');
  return form;
}

test('streams bytes to persistent storage under the existing upload URL prefix', async () => {
  const result = await receiveUpload(request(fileForm(12)), 'chat');
  assert.match(result.fileUrl, /^\/uploads\/chat\/[0-9a-f-]+-sample\.txt$/);
  assert.equal(result.fileName, 'sample.txt');
  assert.equal(result.fileType, 'document');
  assert.equal(result.fileSize, 12);
  assert.equal(await readFile(join(directory, 'chat', result.fileUrl.split('/').pop()), 'utf8'), 'aaaaaaaaaaaa');
  await result.discard();
  assert.deepEqual(await readdir(join(directory, 'chat')), []);
});

test('discards a partially written file when multipart data is incomplete', async () => {
  const body = '--boundary\r\nContent-Disposition: form-data; name="file"; filename="partial.txt"\r\n\r\npartial';
  const partial = new Request('http://localhost/api/notifications/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'multipart/form-data; boundary=boundary' },
    body,
  });
  await assert.rejects(receiveUpload(partial, 'mail'), { status: 400 });
  assert.deepEqual(await readdir(join(directory, 'mail')), []);
});

test('rejects a second file and removes the draft from storage', async () => {
  const form = fileForm(8);
  form.append('file', new Blob(['extra']), 'extra.txt');
  await assert.rejects(receiveUpload(request(form), 'mail'), { status: 400 });
  assert.deepEqual(await readdir(join(directory, 'mail')), []);
});

test('keeps Vercel responses below the platform limit', async () => {
  process.env.VERCEL = '1';
  try {
    const result = await receiveUpload(request(fileForm(3 * MiB)), 'chat');
    assert.equal(result.fileSize, 3 * MiB);
    assert.ok(Buffer.byteLength(JSON.stringify({ fileUrl: result.fileUrl })) < 4_500_000);
    await assert.rejects(receiveUpload(request(fileForm(3 * MiB + 1)), 'chat'), { status: 413 });
  } finally {
    delete process.env.VERCEL;
  }
});

test('detects Azure Blob configuration and default container cleanly', () => {
  assert.equal(isAzureBlobConfigured(), false);
  assert.equal(getAzureContainerName(), 'vs-tracker-uploads');

  process.env.AZURE_STORAGE_CONNECTION_STRING = 'DefaultEndpointsProtocol=https;AccountName=demo;AccountKey=abc==;EndpointSuffix=core.windows.net';
  process.env.AZURE_STORAGE_CONTAINER = 'custom-hub';
  try {
    assert.equal(isAzureBlobConfigured(), true);
    assert.equal(getAzureContainerName(), 'custom-hub');
  } finally {
    delete process.env.AZURE_STORAGE_CONNECTION_STRING;
    delete process.env.AZURE_STORAGE_CONTAINER;
  }
});
