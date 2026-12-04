'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, BellRing, Briefcase, Mail, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTheme } from '@/lib/theme';

const subscribeNoop = () => () => {};

interface TaskAlertItem {
  id: string;
  title: string;
  message: string;
  senderName: string | null;
  createdAt: string;
}

interface TaskAssignmentNotifierProps {
  userId: string;
  userRole: string;
}

const POLL_INTERVAL_MS = 12_000;
const INITIAL_WINDOW_MS = 10 * 60_000;
const MAX_SEEN_IDS = 100;

function playTaskAssignedChime() {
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
    // Ignore Web Audio permission/context blocks before user gesture
  }
}

function formatAlertSummary(alert: TaskAlertItem): string {
  const lines = alert.message
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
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
  const { isSimple } = useTheme();
  const [toasts, setToasts] = useState<TaskAlertItem[]>([]);
  const [permissionOverride, setPermissionOverride] = useState<NotificationPermission | null>(null);
  const [promptDismissed, setPromptDismissed] = useState(false);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const isFetchingRef = useRef(false);
  const hasBootstrappedRef = useRef(false);

  const tasksPath = ['ADMIN', 'CEO', 'SUPER_ADMIN', 'SUPERADMIN', 'DATA_ANALYST'].includes(userRole)
    ? '/admin/departments'
    : '/departments/my';
  const storageKey = `mtt_seen_task_alerts_${userId}`;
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
    } catch {}
  }, [storageKey]);

  const persistSeenIds = useCallback(() => {
    try {
      const latest = Array.from(seenIdsRef.current).slice(-MAX_SEEN_IDS);
      seenIdsRef.current = new Set(latest);
      localStorage.setItem(storageKey, JSON.stringify(latest));
    } catch {}
  }, [storageKey]);

  const triggerDesktopNotification = useCallback(
    (alert: TaskAlertItem) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (window.Notification.permission !== 'granted') return;
      try {
        const summary = formatAlertSummary(alert);
        const notif = new window.Notification(alert.title, {
          body: summary,
          icon: '/mango-tree-v3.png',
          badge: '/mango-tree-v3.png',
          tag: `mtt-task-alert-${alert.id}`,
          requireInteraction: true,
        });
        notif.onclick = () => {
          try {
            window.focus();
          } catch {}
          notif.close();
          router.push(tasksPath);
        };
      } catch {
        // Ignore OS/browser notification restrictions
      }
    },
    [router, tasksPath]
  );

  const checkTaskAlerts = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    try {
      const res = await fetch('/api/notifications/task-alerts', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { alerts?: TaskAlertItem[] };
      const alerts = Array.isArray(data.alerts) ? data.alerts : [];
      if (alerts.length === 0) {
        hasBootstrappedRef.current = true;
        return;
      }

      const nowMs = Date.now();
      const unseen = alerts.filter((a) => !seenIdsRef.current.has(a.id));
      if (unseen.length === 0) return;

      // On a brand-new browser session without prior history, avoid flooding old backlog mail;
      // only surface notifications created within the last 10 minutes.
      const toNotify = !hasBootstrappedRef.current
        ? unseen.filter((a) => nowMs - new Date(a.createdAt).getTime() <= INITIAL_WINDOW_MS)
        : unseen;

      for (const a of unseen) {
        seenIdsRef.current.add(a.id);
      }
      hasBootstrappedRef.current = true;
      persistSeenIds();

      if (toNotify.length === 0) return;

      playTaskAssignedChime();
      window.dispatchEvent(new Event('notifications-updated'));

      // Show newest alerts first (cap floating toast stack to 3)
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

  // Web Worker timer prevents Chrome/Edge from throttling background polling when tab is hidden or minimized
  useEffect(() => {
    checkTaskAlerts();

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
        checkTaskAlerts();
      };
      URL.revokeObjectURL(blobUrl);
    } catch {
      fallbackTimer = setInterval(checkTaskAlerts, POLL_INTERVAL_MS);
    }

    const handleVisibilityOrFocus = () => {
      if (!document.hidden) {
        checkTaskAlerts();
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
  }, [checkTaskAlerts]);

  // Auto-hide in-app toast cards after 15 seconds while keeping desktop & Mail inbox intact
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
        playTaskAssignedChime();
      }
    } catch {}
  };

  const handleDismissPrompt = () => {
    setPromptDismissed(true);
    try {
      sessionStorage.setItem(promptDismissKey, '1');
    } catch {}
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
      {/* In-App Floating Task Assignment Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed top-20 right-4 z-[80] flex flex-col gap-2.5 w-80 sm:w-96 max-w-[calc(100vw-2rem)]">
          {toasts.map((toast) => (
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
                <div className="flex items-center gap-2">
                  <span className="h-8 w-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <BellRing className="h-4 w-4 animate-pulse" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-black uppercase tracking-wider text-amber-700">
                      New Task Assigned
                    </div>
                    <div className="text-sm font-black text-gray-950 truncate">
                      {toast.title.replace(/^New Task Assigned:\s*/i, '')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  className="text-gray-400 hover:text-gray-700 p-1 rounded-lg cursor-pointer"
                  aria-label="Dismiss task alert"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-xs font-semibold text-gray-700 mt-2 leading-relaxed">
                {formatAlertSummary(toast)}
              </p>

              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => openRoute(toast.id, tasksPath)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  <Briefcase className="h-3.5 w-3.5" />
                  <span>View Task</span>
                </button>
                <button
                  type="button"
                  onClick={() => openRoute(toast.id, '/notifications')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold cursor-pointer transition-colors"
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>Mail</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* One-time Desktop Notification Permission Pill */}
      {permission === 'default' && !isPromptHidden && (
        <div className="fixed bottom-4 left-4 z-[70] max-w-sm rounded-2xl border border-amber-300/80 bg-white/95 backdrop-blur-xl px-4 py-3 shadow-xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="h-8 w-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Bell className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-black text-gray-900 leading-tight">
              Enable Desktop Task Alerts
            </p>
            <p className="text-[11px] font-medium text-gray-600 leading-snug mt-0.5">
              Get pop-up alerts even when Tracker is in the background.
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
