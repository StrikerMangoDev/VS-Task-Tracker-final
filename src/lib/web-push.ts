import { sendNotification, setVapidDetails } from 'web-push';
import { prisma, withDbRetry } from '@/lib/db/prisma';

export interface WebPushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  icon?: string;
}

let vapidConfigured = false;

export function isWebPushConfigured(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  return Boolean(publicKey && privateKey);
}

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@company.com';
  if (!publicKey || !privateKey) {
    return false;
  }
  setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

/**
 * Dispatches Web Push notifications to all active browser subscriptions for the given user IDs.
 * Automatically prunes expired (404/410) subscriptions and never throws into callers.
 */
export async function sendWebPushToUsers(
  userIds: string[],
  payload: WebPushPayload
): Promise<number> {
  try {
    const uniqueUserIds = Array.from(new Set(userIds.filter(Boolean)));
    if (uniqueUserIds.length === 0 || !ensureVapidConfigured()) {
      return 0;
    }

    const subscriptions = await withDbRetry(() =>
      prisma.pushSubscription.findMany({
        where: { userId: { in: uniqueUserIds } },
        select: { endpoint: true, p256dh: true, auth: true },
      })
    );

    if (subscriptions.length === 0) {
      return 0;
    }

    const serializedPayload = JSON.stringify({
      icon: '/mango-tree-v3.png',
      ...payload,
    });

    const expiredEndpoints: string[] = [];
    let sentCount = 0;

    await Promise.allSettled(
      subscriptions.map(async (sub) => {
        try {
          await sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            serializedPayload,
            { TTL: 3600 }
          );
          sentCount += 1;
        } catch (err: unknown) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            expiredEndpoints.push(sub.endpoint);
          }
        }
      })
    );

    if (expiredEndpoints.length > 0) {
      await prisma.pushSubscription
        .deleteMany({
          where: { endpoint: { in: expiredEndpoints } },
        })
        .catch(() => {});
    }

    return sentCount;
  } catch (err) {
    console.error('Web Push dispatch error:', err);
    return 0;
  }
}
