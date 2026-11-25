import { uploadAttachment } from '@/lib/upload-response';

export const maxDuration = 120;

export function POST(request: Request) {
  return uploadAttachment(request, 'chat');
}
