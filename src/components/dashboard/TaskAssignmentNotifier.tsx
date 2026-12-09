'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, BellRing, Briefcase, Mail, MessageSquare, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTheme } from '@/lib/theme';

const subscribeNoop = () => () => { };

type AlertKind = 'TASK' | 'MAIL' | 'CHAT';

interface PortalAlertItem {
  id: string;
  kind?: AlertKind;
  title: string;
  message: string;
  senderName: string | null;
  tag?: string;
  createdAt: string;
}

interface TaskAssignmentNotifierProps {
  userId: string;
  userRole: string;
}

const POLL_INTERVAL_MS = 12_000;
const INITIAL_WINDOW_MS = 10 * 60_000;
const MAX_SEEN_IDS = 200;

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function playAlertChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 659.25, start: 0, dur: 0.14 },
      { freq: 880.0, start: 0.11, dur: 0.24 },
    ];
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.11, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur);
    }
  } catch {
    // Ignore Web Audio blocks before first user gesture
  }
}

function formatAlertSummary(alert: PortalAlertItem): string {
  if (alert.kind === 'CHAT') {
    return alert.message.slice(0, 140);
  }
  const lines = alert.message
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (alert.kind === 'MAIL') {
    const preview = lines[0]?.slice(0, 120) || 'New internal mail received.';
    return alert.senderName ? `From ${alert.senderName}: ${preview}` : preview;
  }
  const dueLine = lines.find((l) => l.startsWith('Due:'));
  const timelineLine = lines.find((l) => l.startsWith('Timeline:'));
  const parts = [
    alert.senderName ? `By ${alert.senderName}` : null,
    timelineLine ? timelineLine.replace('Timeline:', '').trim() : null,
    dueLine || null,
  ].filter(Boolean);
  return parts.join(' • ') || lines[0] || 'Open Daily Work Portal to view task details.';
}

export default function TaskAssignmentNotifier({ userId, userRole }: TaskAssignmentNotifierProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { isSimple } = useTheme();
  const [toasts, setToasts] = useState<PortalAlertItem[]>([]);
  const [permissionOverride, setPermissionOverride] = useState<NotificationPermission | null>(null);
  const [promptDismissed, setPromptDismissed] = useState(false);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const isFetchingRef = useRef(false);
  const hasBootstrappedRef = useRef(false);
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const tasksPath = ['ADMIN', 'CEO', 'SUPER_ADMIN', 'SUPERADMIN', 'DATA_ANALYST', 'SUPER_MANAGER'].includes(userRole)
    ? '/admin/departments'
    : '/departments/my';
  const storageKey = `mtt_seen_portal_alerts_${userId}`;
  const promptDismissKey = `mtt_notif_prompt_dismissed_${userId}`;

  const detectedPermission = useSyncExternalStore<NotificationPermission | 'unsupported'>(
    subscribeNoop,
    () => ('Notification' in window ? window.Notification.permission : 'unsupported'),
    () => 'unsupported'
  );
  const sessionDismissed = useSyncExternalStore(
    subscribeNoop,
    () => {
      try {
        return sessionStorage.getItem(promptDismissKey) === '1';
      } catch {
        return false;
      }
    },
    () => true
  );
  const permission = permissionOverride ?? detectedPermission;
  const isPromptHidden = promptDismissed || sessionDismissed;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) {
          seenIdsRef.current = new Set(parsed);
          hasBootstrappedRef.current = true;
        }
      }
    } catch { }
  }, [storageKey]);

  const ensureWebPushSubscribed = useCallback(async () => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window) ||
      !('Notification' in window)
    ) {
      return;
    }
    if (window.Notification.permission !== 'granted') return;

    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      const existing = await registration.pushManager.getSubscription();
      let sub = existing;

      if (!sub) {
        let publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || '';
        if (!publicKey) {
          const cfgRes = await fetch('/api/notifications/push-subscription', { cache: 'no-store' });
          if (cfgRes.ok) {
            const cfg = (await cfgRes.json()) as { publicKey?: string | null };
            publicKey = cfg.publicKey?.trim() || '';
          }
        }
        if (!publicKey) return;
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      const jsonSub = sub.toJSON();
      if (jsonSub.endpoint && jsonSub.keys?.p256dh && jsonSub.keys?.auth) {
        await fetch('/api/notifications/push-subscription', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: jsonSub.endpoint,
            keys: {
              p256dh: jsonSub.keys.p256dh,
              auth: jsonSub.keys.auth,
            },
          }),
        });
      }
    } catch {
      // Gracefully fall back to Web Worker + browser Notification polling while tab is open
    }
  }, []);

  useEffect(() => {
    if (permission === 'granted') {
      ensureWebPushSubscribed();
    } else if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => { });
    }
  }, [permission, ensureWebPushSubscribed]);

  const persistSeenIds = useCallback(() => {
    try {
      const latest = Array.from(seenIdsRef.current).slice(-MAX_SEEN_IDS);
      seenIdsRef.current = new Set(latest);
      localStorage.setItem(storageKey, JSON.stringify(latest));
    } catch { }
  }, [storageKey]);

  const getAlertRoute = useCallback(
    (alert: PortalAlertItem) => {
      if (alert.kind === 'CHAT') return '/chat';
      if (alert.kind === 'MAIL') return '/notifications';
      return tasksPath;
    },
    [tasksPath]
  );

  const triggerDesktopNotification = useCallback(
    (alert: PortalAlertItem) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (window.Notification.permission !== 'granted') return;
      try {
        const summary = formatAlertSummary(alert);
        const targetRoute = getAlertRoute(alert);
        const notif = new window.Notification(alert.title, {
          body: summary,
          icon: '/mango-tree-v3.png',
          badge: '/mango-tree-v3.png',
          tag: alert.tag || `mtt-alert-${alert.id}`,
          requireInteraction: true,
        });
        notif.onclick = () => {
          try {
            window.focus();
          } catch { }
          notif.close();
          router.push(targetRoute);
        };
      } catch {
        // Ignore OS/browser notification restrictions
      }
    },
    [getAlertRoute, router]
  );

  const checkPortalAlerts = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    try {
      const res = await fetch('/api/notifications/task-alerts', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        alerts?: PortalAlertItem[];
        chatAlerts?: PortalAlertItem[];
      };
      const mailAndTaskAlerts = Array.isArray(data.alerts) ? data.alerts : [];
      const chatAlerts = Array.isArray(data.chatAlerts) ? data.chatAlerts : [];
      const combined = [...mailAndTaskAlerts, ...chatAlerts];

      if (combined.length === 0) {
        hasBootstrappedRef.current = true;
        return;
      }

      const nowMs = Date.now();
      const unseen = combined.filter((a) => !seenIdsRef.current.has(a.id));
      if (unseen.length === 0) return;

      const isVisible = typeof document !== 'undefined' && !document.hidden;
      const currentPath = pathnameRef.current;

      const freshUnseen = !hasBootstrappedRef.current
        ? unseen.filter((a) => nowMs - new Date(a.createdAt).getTime() <= INITIAL_WINDOW_MS)
        : unseen;

      for (const a of unseen) {
        seenIdsRef.current.add(a.id);
      }
      hasBootstrappedRef.current = true;
      persistSeenIds();

      // Suppress redundant chat popup while actively focused on /chat (ChatClient already chimes),
      // and skip Mail popup while actively reading /notifications.
      const toNotify = freshUnseen.filter((a) => {
        if (isVisible && a.kind === 'CHAT' && currentPath === '/chat') return false;
        if (isVisible && a.kind === 'MAIL' && currentPath === '/notifications') return false;
        return true;
      });

      if (freshUnseen.some((a) => a.kind === 'TASK' || a.kind === 'MAIL')) {
        window.dispatchEvent(new Event('notifications-updated'));
      }
      if (freshUnseen.some((a) => a.kind === 'CHAT')) {
        window.dispatchEvent(new Event('chat-updated'));
      }

      if (toNotify.length === 0) return;

      playAlertChime();

      setToasts((prev) => {
        const merged = [...toNotify, ...prev];
        const unique = merged.filter(
          (item, idx, arr) => arr.findIndex((x) => x.id === item.id) === idx
        );
        return unique.slice(0, 3);
      });

      for (const alert of toNotify) {
        triggerDesktopNotification(alert);
      }
    } catch {
      // Ignore transient network errors during background poll
    } finally {
      isFetchingRef.current = false;
    }
  }, [persistSeenIds, triggerDesktopNotification]);

  // Web Worker timer prevents browser throttling when tab is hidden or minimized
  useEffect(() => {
    checkPortalAlerts();

    let worker: Worker | null = null;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;

    try {
      const workerCode = `
        const id = setInterval(() => postMessage('tick'), ${POLL_INTERVAL_MS});
        self.onmessage = (e) => { if (e.data === 'stop') clearInterval(id); };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      worker = new Worker(blobUrl);
      worker.onmessage = () => {
        checkPortalAlerts();
      };
      URL.revokeObjectURL(blobUrl);
    } catch {
      fallbackTimer = setInterval(checkPortalAlerts, POLL_INTERVAL_MS);
    }

    const handleVisibilityOrFocus = () => {
      if (!document.hidden) {
        checkPortalAlerts();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      if (worker) {
        worker.postMessage('stop');
        worker.terminate();
      }
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
      }
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [checkPortalAlerts]);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setTimeout(() => {
      setToasts((prev) => prev.slice(0, -1));
    }, 15_000);
    return () => clearTimeout(timer);
  }, [toasts]);

  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await window.Notification.requestPermission();
      setPermissionOverride(result);
      if (result === 'granted') {
        playAlertChime();
        await ensureWebPushSubscribed();
      }
    } catch { }
  };

  const handleDismissPrompt = () => {
    setPromptDismissed(true);
    try {
      sessionStorage.setItem(promptDismissKey, '1');
    } catch { }
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const openRoute = (id: string, target: string) => {
    dismissToast(id);
    router.push(target);
  };

  return (
    <>
      {/* In-App Floating Task / Chat / Mail Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed top-20 right-4 z-[80] flex flex-col gap-2.5 w-80 sm:w-96 max-w-[calc(100vw-2rem)]">
          {toasts.map((toast) => {
            const isChat = toast.kind === 'CHAT';
            const isMail = toast.kind === 'MAIL';
            const badgeText = isChat ? 'New Chat Message' : isMail ? 'New Mail' : 'New Task Assigned';
            const headingText = isChat
              ? toast.title
              : isMail
                ? toast.title
                : toast.title.replace(/^New Task Assigned:\s*/i, '');
            const primaryTarget = getAlertRoute(toast);
            const primaryLabel = isChat ? 'Open Chat' : isMail ? 'Open Mail' : 'View Task';

            return (
              <div
                key={toast.id}
                className={cn(
                  'rounded-2xl p-4 shadow-2xl border transition-all animate-in fade-in slide-in-from-right-4 duration-300',
                  isSimple
                    ? 'bg-white border-amber-300 text-gray-900'
                    : 'bg-white/95 backdrop-blur-xl border-amber-300/80 text-gray-900'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        'h-8 w-8 rounded-xl flex items-center justify-center shrink-0',
                        isChat
                          ? 'bg-emerald-100 text-emerald-700'
                          : isMail
                            ? 'bg-indigo-100 text-indigo-700'
                            : 'bg-amber-100 text-amber-700'
                      )}
                    >
                      {isChat ? (
                        <MessageSquare className="h-4 w-4 animate-pulse" />
                      ) : isMail ? (
                        <Mail className="h-4 w-4 animate-pulse" />
                      ) : (
                        <BellRing className="h-4 w-4 animate-pulse" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-black uppercase tracking-wider text-amber-700">
                        {badgeText}
                      </div>
                      <div className="text-sm font-black text-gray-950 truncate">{headingText}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissToast(toast.id)}
                    className="text-gray-400 hover:text-gray-700 p-1 rounded-lg cursor-pointer shrink-0"
                    aria-label="Dismiss alert"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <p className="text-xs font-semibold text-gray-700 mt-2 leading-relaxed line-clamp-2">
                  {formatAlertSummary(toast)}
                </p>

                <div className="flex items-center gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => openRoute(toast.id, primaryTarget)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    {isChat ? (
                      <MessageSquare className="h-3.5 w-3.5" />
                    ) : isMail ? (
                      <Mail className="h-3.5 w-3.5" />
                    ) : (
                      <Briefcase className="h-3.5 w-3.5" />
                    )}
                    <span>{primaryLabel}</span>
                  </button>
                  {!isMail && !isChat && (
                    <button
                      type="button"
                      onClick={() => openRoute(toast.id, '/notifications')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold cursor-pointer transition-colors"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>Mail</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* One-time Desktop & Closed-Tab Push Permission Pill */}
      {permission === 'default' && !isPromptHidden && (
        <div className="fixed bottom-4 left-4 z-[70] max-w-sm rounded-2xl border border-amber-300/80 bg-white/95 backdrop-blur-xl px-4 py-3 shadow-xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="h-8 w-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Bell className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-black text-gray-900 leading-tight">
              Enable Desktop Alerts
            </p>
            <p className="text-[11px] font-medium text-gray-600 leading-snug mt-0.5">
              Get pop-ups for new Tasks, Chat &amp; Mail even when Tracker is minimized or closed.
            </p>
          </div>
          <button
            type="button"
            onClick={handleEnableNotifications}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
          >
            Allow
          </button>
          <button
            type="button"
            onClick={handleDismissPrompt}
            className="text-gray-400 hover:text-gray-700 p-1 rounded-lg shrink-0 cursor-pointer"
            aria-label="Dismiss notification permission prompt"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
