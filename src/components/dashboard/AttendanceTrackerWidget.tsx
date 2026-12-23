'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  LogIn,
  LogOut,
  Coffee,
  Play,
  Clock,
  ChevronDown,
  Utensils,
  Check,
  RotateCcw,
  Calendar,
  Sparkles,
  Loader2,
  MapPin,
  Users,
  AlertCircle,
  CheckCircle2,
  Mail,
  ShieldCheck,
  ShieldAlert,
  Bell
} from 'lucide-react';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import {
  getIstDateString,
  getIstAutoCheckoutMs,
  sanitizeBreaksForDate,
  sumNonWorkingBreakSeconds,
  isMeetingBreakType
} from '@/lib/date/ist';
import { getBrowserLocation } from '@/lib/location';
import MangoCheckInCelebration from './MangoCheckInCelebration';

export type AttendanceStatus = 'IDLE' | 'WORKING' | 'ON_BREAK' | 'CHECKED_OUT';

export interface BreakRecord {
  type: string;
  startTime: number;
  endTime?: number;
  durationSeconds?: number;
  mom?: string;
  countsAsWorkingTime?: boolean;
  isCheckoutGap?: boolean;
}

function normalizeBreakRecords(rawBreaks: unknown, dateStr: string): BreakRecord[] {
  if (!Array.isArray(rawBreaks)) return [];
  const mapped: BreakRecord[] = rawBreaks.map((b: any) => ({
    type: String(b?.type || 'Break'),
    startTime: typeof b?.startTime === 'string' ? new Date(b.startTime).getTime() : Number(b?.startTime),
    endTime: b?.endTime ? (typeof b.endTime === 'string' ? new Date(b.endTime).getTime() : Number(b.endTime)) : undefined,
    durationSeconds: Number(b?.durationSeconds) || 0,
    ...(b?.mom ? { mom: String(b.mom) } : {}),
    ...(b?.countsAsWorkingTime !== undefined ? { countsAsWorkingTime: Boolean(b.countsAsWorkingTime) } : {}),
    ...(b?.isCheckoutGap !== undefined ? { isCheckoutGap: Boolean(b.isCheckoutGap) } : {}),
  }));
  return sanitizeBreaksForDate(mapped, dateStr);
}

export interface AttendanceSession {
  date: string;
  status: AttendanceStatus;
  checkInTime: number | null;
  checkInLat?: number | null;
  checkInLng?: number | null;
  checkInAddress?: string | null;
  checkOutTime: number | null;
  checkOutLat?: number | null;
  checkOutLng?: number | null;
  checkOutAddress?: string | null;
  currentBreak: {
    type: string;
    startTime: number;
    reason?: string;
  } | null;
  breaks: BreakRecord[];
}

interface AttendanceTrackerWidgetProps {
  userId?: string;
  userName?: string;
  userRole?: string;
  userDepartment?: string | null;
  userAvatar?: string | null;
  autoBreakEnabled?: boolean;
  checkInRequired?: boolean;
}

const getStorageKey = (uid?: string) => uid ? `vastu_attendance_live_session_${uid}` : 'vastu_attendance_live_session';
const getBreakReasonStorageKey = (uid?: string) => uid ? `vastu_autobreak_reason_${uid}` : 'vastu_autobreak_reason';
const getPendingAutoBreakStorageKey = (uid?: string) => uid ? `vastu_pending_autobreak_${uid}` : 'vastu_pending_autobreak';

interface PendingAutoBreak {
  date: string;
  checkInTime: number;
  startTime: number;
  reason: string;
}

function readPendingAutoBreak(uid?: string): PendingAutoBreak | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = localStorage.getItem(getPendingAutoBreakStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingAutoBreak>;
    if (
      typeof parsed?.date === 'string' &&
      typeof parsed?.checkInTime === 'number' &&
      typeof parsed?.startTime === 'number' &&
      typeof parsed?.reason === 'string'
    ) {
      return parsed as PendingAutoBreak;
    }
    return null;
  } catch {
    return null;
  }
}

function writePendingAutoBreak(uid: string | undefined, pending: PendingAutoBreak | null) {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const key = getPendingAutoBreakStorageKey(uid);
    if (!pending) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(pending));
    }
  } catch { }
}
const AUTO_BREAK_DELAY_MS = 180_000; // 3 minutes (screen lock / system sleep)
const IDLE_CONFIRM_PROMPT_DELAY_MS = 240_000; // 4 minutes (prompt "Are you working?")
const IDLE_CONFIRM_GRACE_MS = 60_000; // 1 minute response window before Auto Break starts

interface BrowserIdleDetectorInstance extends EventTarget {
  userState?: 'active' | 'idle' | null;
  screenState?: 'locked' | 'unlocked' | null;
  start: (options?: { threshold?: number; signal?: AbortSignal }) => Promise<void>;
}

interface BrowserIdleDetectorConstructor {
  new (): BrowserIdleDetectorInstance;
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const BREAK_OPTIONS = [
  { id: 'lunch', label: 'Lunch Break', icon: Utensils, hint: '30 min' },
  { id: 'short', label: 'Short Break', icon: Clock, hint: '10 min' },
  { id: 'tea', label: 'Tea Break', icon: Coffee, hint: '10 min' },
  { id: 'meeting', label: 'Meeting', icon: Users, hint: 'Working Hrs' },
];

export function AttendanceTrackerWidget({
  userId,
  userName,
  userRole,
  userDepartment,
  userAvatar,
  autoBreakEnabled = true,
  checkInRequired = true,
}: AttendanceTrackerWidgetProps) {
  const { isSimple, isSunrise } = useTheme();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [initialCheckDone, setInitialCheckDone] = useState(false);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [isStartingBreak, setIsStartingBreak] = useState(false);
  const [isResuming, setIsResuming] = useState(false);
  const [sundayDismissed, setSundayDismissed] = useState(false);
  const [modalDismissed, setModalDismissed] = useState(!checkInRequired);

  useEffect(() => {
    if (!checkInRequired) {
      setModalDismissed(true);
    }
  }, [checkInRequired]);
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const [checkOutError, setCheckOutError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  const [showCelebration, setShowCelebration] = useState(false);

  // Auto-break type selector & Meeting MOM state
  const [selectedBreakOption, setSelectedBreakOption] = useState<string>('');
  const [meetingMom, setMeetingMom] = useState<string>('');
  const [breakModalError, setBreakModalError] = useState<string | null>(null);
  const [meetingMailBanner, setMeetingMailBanner] = useState<{ type: 'success' | 'warning'; text: string } | null>(null);
  const [idleSensorStatus, setIdleSensorStatus] = useState<'checking' | 'granted' | 'prompt' | 'denied' | 'unsupported'>('checking');
  const [notificationStatus, setNotificationStatus] = useState<'checking' | 'granted' | 'prompt' | 'denied' | 'unsupported'>('checking');
  const [isEnablingSensor, setIsEnablingSensor] = useState(false);
  const [sensorError, setSensorError] = useState<string | null>(null);
  const [idleConfirmPrompt, setIdleConfirmPrompt] = useState<{
    triggeredAt: number;
    deadlineAt: number;
    backdatedIdleStart: number;
  } | null>(null);
  const [idleConfirmRemainingSec, setIdleConfirmRemainingSec] = useState<number>(Math.ceil(IDLE_CONFIRM_GRACE_MS / 1000));

  const handleCloseCelebration = useCallback(() => {
    setShowCelebration(false);
  }, []);

  const [session, setSession] = useState<AttendanceSession>({
    date: getIstDateString(),
    status: 'IDLE',
    checkInTime: null,
    checkOutTime: null,
    currentBreak: null,
    breaks: [],
  });

  const sessionRef = useRef<AttendanceSession>(session);
  const isCheckingInRef = useRef(false);
  const isBreakActionRef = useRef(false);
  const autoCheckoutInFlightRef = useRef(false);
  const autoBreakTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLoopTickMsRef = useRef<number>(Date.now());
  const lastPerfTickMsRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : Date.now());
  const screenLockedAtRef = useRef<number | null>(null);
  const idleDetectorActiveRef = useRef<boolean>(false);
  const idleAbortRef = useRef<AbortController | null>(null);
  const lastForegroundMouseMoveRef = useRef<number>(Date.now());
  const lastWorkingResumeAtRef = useRef<number>(0);
  const prevIdleUserStateRef = useRef<string | null>(null);
  const wasBackgroundedSinceLastTickRef = useRef<boolean>(false);
  const idleConfirmPromptRef = useRef<{
    triggeredAt: number;
    deadlineAt: number;
    backdatedIdleStart: number;
  } | null>(null);
  const idleConfirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeIdleNotificationRef = useRef<Notification | null>(null);
  const activeAutoBreakNotificationRef = useRef<Notification | null>(null);
  const pendingAutoBreakSyncRef = useRef<boolean>(false);
  const lastPendingSyncAttemptMsRef = useRef<number>(0);
  const flushPendingAutoBreakRef = useRef<(uidOverride?: string) => Promise<boolean>>(async () => false);
  const clearIdleConfirmPromptRef = useRef<() => void>(() => {});
  const openIdleConfirmPromptRef = useRef<(backdatedIdleStart: number) => void>(() => {});
  const showAutoBreakDesktopNotificationRef = useRef<(reasonText: string) => void>(() => {});

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const [workSeconds, setWorkSeconds] = useState(0);
  const [breakSeconds, setBreakSeconds] = useState(0);

  const [breakMenuOpen, setBreakMenuOpen] = useState(false);
  const [confirmCheckOutOpen, setConfirmCheckOutOpen] = useState(false);

  const breakMenuRef = useRef<HTMLDivElement>(null);
  const checkOutRef = useRef<HTMLDivElement>(null);

  // Close popovers on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (breakMenuRef.current && !breakMenuRef.current.contains(event.target as Node)) {
        setBreakMenuOpen(false);
      }
      if (checkOutRef.current && !checkOutRef.current.contains(event.target as Node)) {
        setConfirmCheckOutOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Helper to sync user attendance from DB
  const refreshUserSessionFromDb = async (uid: string, todayDate: string, key: string) => {
    try {
      const pendingBeforeFetch = readPendingAutoBreak(uid);
      if (pendingBeforeFetch) {
        await flushPendingAutoBreakRef.current(uid);
      }

      let activeRes = await fetch(`/api/attendance?date=${todayDate}&userId=${uid}&_t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (activeRes.status === 401) {
        const refreshRes = await fetch('/api/auth/refresh', { method: 'POST' }).catch(() => null);
        if (!refreshRes || !refreshRes.ok) {
          if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
            router.replace('/login');
            router.refresh();
          }
          return;
        }
        activeRes = await fetch(`/api/attendance?date=${todayDate}&userId=${uid}&_t=${Date.now()}`, {
          cache: 'no-store'
        });
        if (!activeRes.ok) return;
      } else if (!activeRes.ok) {
        console.warn(`Failed to verify attendance session from DB (status: ${activeRes.status})`);
        return;
      }
      const data = await activeRes.json();
      if (!data || !Array.isArray(data.attendances)) {
        return;
      }
      const rec = data.attendances[0];

      if (rec && rec.checkInTime && rec.status !== 'ABSENT') {
        const cTime = new Date(rec.checkInTime).getTime();
        let coTime = rec.checkOutTime ? new Date(rec.checkOutTime).getTime() : null;
        let cbStartMs = rec.currentBreakStart ? new Date(rec.currentBreakStart).getTime() : 0;
        let storedReason: string | undefined;
        if (cbStartMs) {
          try {
            const rawReason = localStorage.getItem(getBreakReasonStorageKey(uid));
            if (rawReason) {
              const parsed = JSON.parse(rawReason) as { startTime?: number; reason?: string };
              if (parsed.reason && (!parsed.startTime || Math.abs(parsed.startTime - cbStartMs) < 15_000)) {
                storedReason = parsed.reason;
              }
            }
          } catch { }
          if (!storedReason && sessionRef.current.currentBreak?.reason) {
            storedReason = sessionRef.current.currentBreak.reason;
          }
        }
        let cb = rec.currentBreakType && rec.currentBreakStart ? {
          type: rec.currentBreakType,
          startTime: cbStartMs,
          ...(storedReason ? { reason: storedReason } : {}),
        } : null;
        const brs = normalizeBreakRecords(rec.breaks, todayDate);

        // Preserve locally queued offline auto-break if network flush has not succeeded yet
        const remainingPending = readPendingAutoBreak(uid);
        if (
          remainingPending &&
          remainingPending.date === todayDate &&
          !coTime &&
          !cb &&
          remainingPending.startTime >= cTime
        ) {
          cb = {
            type: 'Auto Break',
            startTime: remainingPending.startTime,
            reason: remainingPending.reason,
          };
        } else if (remainingPending && (coTime || cb || remainingPending.date !== todayDate)) {
          writePendingAutoBreak(uid, null);
        }

        // Auto check-out at 7:10 PM (19:10) IST rule for unstamped records
        const autoCheckoutMs = getIstAutoCheckoutMs(todayDate);
        const now = Date.now();
        const isPastOrExpired = todayDate < getIstDateString() || now >= autoCheckoutMs;

        if (!coTime && isPastOrExpired) {
          coTime = Math.max(cTime, autoCheckoutMs);
          if (cb) {
            const cappedEnd = Math.min(now, coTime);
            const dur = Math.max(0, Math.floor((cappedEnd - cb.startTime) / 1000));
            brs.push({
              type: cb.type,
              startTime: cb.startTime,
              endTime: cappedEnd,
              durationSeconds: dur
            });
            cb = null;
          }
        }

        const dbSession: AttendanceSession = {
          date: todayDate,
          status: coTime ? 'CHECKED_OUT' : cb ? 'ON_BREAK' : 'WORKING',
          checkInTime: cTime,
          checkInLat: rec.checkInLat ?? null,
          checkInLng: rec.checkInLng ?? null,
          checkInAddress: rec.checkInAddress ?? null,
          checkOutTime: coTime,
          checkOutLat: rec.checkOutLat ?? null,
          checkOutLng: rec.checkOutLng ?? null,
          checkOutAddress: rec.checkOutAddress ?? null,
          currentBreak: cb,
          breaks: brs
        };
        sessionRef.current = dbSession;
        setSession(dbSession);
        setCheckInError(null);
        try {
          localStorage.setItem(key, JSON.stringify(dbSession));
        } catch { }
      } else {
        // Do not clobber an in-flight check-in request
        if (isCheckingInRef.current) {
          return;
        }
        const idleSession: AttendanceSession = {
          date: todayDate,
          status: 'IDLE',
          checkInTime: null,
          checkOutTime: null,
          currentBreak: null,
          breaks: [],
        };
        sessionRef.current = idleSession;
        setSession(idleSession);
        setWorkSeconds(0);
        setBreakSeconds(0);
        try {
          localStorage.removeItem(key);
        } catch { }
      }
    } catch (err) {
      console.error('Failed to sync attendance session from DB:', err);
    } finally {
      setInitialCheckDone(true);
    }
  };

  // Load from database and localStorage on mount or when userId changes
  useEffect(() => {
    setMounted(true);
    const todayStr = getIstDateString();
    const storageKey = getStorageKey(userId);

    // Clean up old legacy non-user-scoped key to avoid pollution across different accounts
    try {
      localStorage.removeItem('vastu_attendance_live_session');
    } catch { }

    // 1. Check user-scoped localStorage first for instant hydration
    let localRestored = false;
    try {
      if (userId) {
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const parsed: AttendanceSession = JSON.parse(saved);
          if (parsed.date === todayStr && parsed.status && parsed.status !== 'IDLE') {
            const autoCheckoutMs = getIstAutoCheckoutMs(todayStr);
            if (Date.now() >= autoCheckoutMs && parsed.status !== 'CHECKED_OUT' && parsed.checkInTime) {
              const inTimeMs = Number(parsed.checkInTime);
              parsed.status = 'CHECKED_OUT';
              parsed.checkOutTime = Math.max(inTimeMs, autoCheckoutMs);
              if (parsed.currentBreak) {
                const dur = Math.max(0, Math.floor((parsed.checkOutTime - parsed.currentBreak.startTime) / 1000));
                parsed.breaks = [...(parsed.breaks || []), {
                  type: parsed.currentBreak.type || 'Break',
                  startTime: parsed.currentBreak.startTime,
                  endTime: parsed.checkOutTime,
                  durationSeconds: dur
                }];
                parsed.currentBreak = null;
              }
            }
            setSession(parsed);
            localRestored = true;
            setInitialCheckDone(true);
          } else {
            localStorage.removeItem(storageKey);
          }
        }
      }
    } catch (e) {
      console.error('Error loading localStorage attendance:', e);
    }

    if (!localRestored) {
      setSession({
        date: todayStr,
        status: 'IDLE',
        checkInTime: null,
        checkOutTime: null,
        currentBreak: null,
        breaks: [],
      });
      setWorkSeconds(0);
      setBreakSeconds(0);
    }

    // 2. Fetch from DB to ensure cross-device / fresh sync and strictly verify user state
    if (userId) {
      refreshUserSessionFromDb(userId, todayStr, storageKey);
    } else {
      setInitialCheckDone(true);
    }
  }, [userId]);

  // Listen to remote attendance session updates (same tab & cross-tab via BroadcastChannel)
  useEffect(() => {
    if (!userId) return;

    const handleSessionUpdateEvent = (e: CustomEvent<{ userId?: string }>) => {
      // If this update was explicitly triggered for a different user, ignore it!
      if (e?.detail?.userId && e.detail.userId !== userId) {
        return;
      }

      const todayStr = getIstDateString();
      const storageKey = getStorageKey(userId);
      refreshUserSessionFromDb(userId, todayStr, storageKey);
    };

    window.addEventListener('attendance-session-updated', handleSessionUpdateEvent as EventListener);

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('vastu-attendance-sync');
      channel.onmessage = (event: MessageEvent<{ type?: string; userId?: string }>) => {
        if (event.data?.type === 'ATTENDANCE_UPDATED' && (!event.data.userId || event.data.userId === userId)) {
          const todayStr = getIstDateString();
          const storageKey = getStorageKey(userId);
          refreshUserSessionFromDb(userId, todayStr, storageKey);
        }
      };
    } catch { }

    const handleVisibilitySync = () => {
      if (!document.hidden) {
        const todayStr = getIstDateString();
        const storageKey = getStorageKey(userId);
        refreshUserSessionFromDb(userId, todayStr, storageKey);
      }
    };
    const handleOnlineSync = () => {
      const todayStr = getIstDateString();
      const storageKey = getStorageKey(userId);
      void refreshUserSessionFromDb(userId, todayStr, storageKey);
    };
    document.addEventListener('visibilitychange', handleVisibilitySync);
    window.addEventListener('online', handleOnlineSync);

    const keepAliveTimer = setInterval(() => {
      if (!document.hidden) {
        fetch('/api/auth/refresh', { method: 'POST' }).catch(() => { });
      }
    }, 6 * 60 * 60 * 1000);

    return () => {
      window.removeEventListener('attendance-session-updated', handleSessionUpdateEvent as EventListener);
      document.removeEventListener('visibilitychange', handleVisibilitySync);
      window.removeEventListener('online', handleOnlineSync);
      clearInterval(keepAliveTimer);
      channel?.close();
    };
  }, [userId]);

  // Reset modal selection state whenever break starts/ends
  useEffect(() => {
    if (session.status !== 'ON_BREAK') {
      setSelectedBreakOption('');
      setMeetingMom('');
      setBreakModalError(null);
    } else if (session.currentBreak?.type) {
      const t = session.currentBreak.type;
      if (t.toLowerCase() === 'auto break') {
        setSelectedBreakOption('');
      } else {
        setSelectedBreakOption(t);
      }
      setBreakModalError(null);
    }
  }, [session.status, session.currentBreak?.type]);

  // Auto-dismiss meeting email feedback banner
  useEffect(() => {
    if (!meetingMailBanner) return;
    const t = setTimeout(() => setMeetingMailBanner(null), 7000);
    return () => clearTimeout(t);
  }, [meetingMailBanner]);

  // Save session whenever it changes
  const updateSession = (newSession: AttendanceSession) => {
    sessionRef.current = newSession;
    setSession(newSession);
    try {
      const storageKey = getStorageKey(userId);
      if (newSession.status === 'IDLE') {
        localStorage.removeItem(storageKey);
      } else {
        localStorage.setItem(storageKey, JSON.stringify(newSession));
      }
    } catch (e) {
      console.error('Error saving attendance session:', e);
    }
  };

  // Helper to sync state changes to API with retry and strict response verification
  const syncAttendanceToApi = async (
    payload: Record<string, unknown>,
    retries = 2
  ): Promise<{
    ok: boolean;
    unauthorized?: boolean;
    attendance?: {
      userId?: string;
      date?: string;
      checkInTime?: string | null;
      checkOutTime?: string | null;
      checkInLat?: number | null;
      checkInLng?: number | null;
      checkInAddress?: string | null;
      checkOutLat?: number | null;
      checkOutLng?: number | null;
      checkOutAddress?: string | null;
      currentBreakType?: string | null;
      currentBreakStart?: string | null;
      breaks?: BreakRecord[] | null;
    };
    updatedTasks?: Array<{ id: string; status: string; startedAt: string | null; timeSpent: number; description: string | null }>;
    meetingMailResult?: { sent: boolean; configured: boolean; error?: string } | null;
    error?: string;
  }> => {
    if (!userId) {
      return { ok: false, error: 'User session not found. Please refresh and log in again.' };
    }
    const targetDateStr = typeof payload.date === 'string' && payload.date
      ? payload.date
      : getIstDateString();
    let lastError = 'Failed to sync attendance. Please check your internet connection and try again.';

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch('/api/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date: targetDateStr,
            userId,
            ...payload
          })
        });

        let data: {
          attendance?: {
            userId?: string;
            date?: string;
            checkInTime?: string | null;
            checkOutTime?: string | null;
            checkInLat?: number | null;
            checkInLng?: number | null;
            checkInAddress?: string | null;
            checkOutLat?: number | null;
            checkOutLng?: number | null;
            checkOutAddress?: string | null;
            currentBreakType?: string | null;
            currentBreakStart?: string | null;
            breaks?: BreakRecord[] | null;
          };
          updatedTasks?: Array<{ id: string; status: string; startedAt: string | null; timeSpent: number; description: string | null }>;
          error?: string;
        } & { meetingMailResult?: { sent: boolean; configured: boolean; error?: string } | null } | null = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }

        if (!res.ok) {
          if (res.status === 401) {
            if (attempt === 0) {
              const refreshed = await fetch('/api/auth/refresh', { method: 'POST' }).catch(() => null);
              if (refreshed?.ok) {
                continue;
              }
            }
            return {
              ok: false,
              unauthorized: true,
              error: 'Your login session expired. Please sign in again — your attendance and break are saved.',
            };
          }
          lastError = data?.error || `Failed to save attendance (HTTP ${res.status})`;
          // Only retry transient 5xx server/pooler errors
          if (res.status >= 500 && attempt < retries) {
            await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
            continue;
          }
          return { ok: false, error: lastError };
        }

        if (!data?.attendance) {
          return { ok: false, error: 'Server did not confirm the attendance record. Please try again.' };
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('attendance-session-updated', {
              detail: { ...data.attendance, updatedTasks: data.updatedTasks }
            })
          );
          try {
            const bc = new BroadcastChannel('vastu-attendance-sync');
            bc.postMessage({ type: 'ATTENDANCE_UPDATED', userId, date: targetDateStr });
            bc.close();
          } catch { }
        }

        return {
          ok: true,
          attendance: data.attendance,
          updatedTasks: data.updatedTasks,
          meetingMailResult: data.meetingMailResult ?? null,
        };
      } catch (err) {
        console.error('Failed to sync attendance state to API:', err);
        lastError = 'Network error while saving attendance. Please check your connection and try again.';
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          continue;
        }
      }
    }

    return { ok: false, error: lastError };
  };

  // Timer loop
  useEffect(() => {
    if (!mounted) return;

    lastLoopTickMsRef.current = Date.now();
    lastPerfTickMsRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    wasBackgroundedSinceLastTickRef.current =
      typeof document !== 'undefined' &&
      (document.hidden || (typeof document.hasFocus === 'function' ? !document.hasFocus() : false));

    const interval = setInterval(() => {
      const now = Date.now();
      const perfNow = typeof performance !== 'undefined' ? performance.now() : now;
      const prevTick = lastLoopTickMsRef.current;
      const prevPerf = lastPerfTickMsRef.current;
      lastLoopTickMsRef.current = now;
      lastPerfTickMsRef.current = perfNow;

      const wallDelta = now - prevTick;
      const perfDelta = perfNow - prevPerf;
      const sleepDrift = wallDelta - perfDelta;
      const isHidden = typeof document !== 'undefined' && document.hidden;
      const hasFocus = typeof document !== 'undefined' && typeof document.hasFocus === 'function' ? document.hasFocus() : false;
      const wasBackgrounded = wasBackgroundedSinceLastTickRef.current;
      wasBackgroundedSinceLastTickRef.current = isHidden || !hasFocus;

      // Trigger auto-break ONLY on genuine OS hardware sleep or continuous focused window suspend (>= 3 min):
      // 1. Monotonic clock froze vs wall clock >= 3 min (hardware OS sleep in foreground or background)
      // 2. Portal stayed visibly open & focused the entire gap (not minimized/blurred in between) and froze >= 3 min
      const detectedSystemSleep =
        wallDelta >= AUTO_BREAK_DELAY_MS &&
        (sleepDrift >= AUTO_BREAK_DELAY_MS || (!wasBackgrounded && !isHidden && hasFocus));

      if (
        autoBreakEnabled &&
        sessionRef.current.status === 'WORKING' &&
        sessionRef.current.checkInTime &&
        detectedSystemSleep &&
        now < getIstAutoCheckoutMs(sessionRef.current.date || getIstDateString())
      ) {
        triggerAutoBreakRef.current(
          prevTick,
          sleepDrift >= AUTO_BREAK_DELAY_MS
            ? 'Device went to sleep or system suspended for 3+ minutes.'
            : 'Screen or browser session suspended for 3+ minutes.'
        );
      }

      // Foreground mouse/keyboard inactivity fallback ONLY when Chrome is visible AND focused & OS IdleDetector isn't active.
      // (When working in Excel or other apps, hasFocus is false so OS IdleDetector tracks mouse/keyboard across all apps safely.)
      if (
        autoBreakEnabled &&
        !isHidden &&
        hasFocus &&
        !idleDetectorActiveRef.current &&
        !idleConfirmPromptRef.current &&
        sessionRef.current.status === 'WORKING' &&
        sessionRef.current.checkInTime &&
        now < getIstAutoCheckoutMs(sessionRef.current.date || getIstDateString())
      ) {
        const lastMove = lastForegroundMouseMoveRef.current;
        if (
          now - lastMove >= IDLE_CONFIRM_PROMPT_DELAY_MS &&
          lastMove >= lastWorkingResumeAtRef.current
        ) {
          openIdleConfirmPromptRef.current(
            Math.max(lastMove, lastWorkingResumeAtRef.current || 0, sessionRef.current.checkInTime)
          );
        }
      }

      if (idleConfirmPromptRef.current) {
        const pendingPrompt = idleConfirmPromptRef.current;
        if (!autoBreakEnabled || sessionRef.current.status !== 'WORKING') {
          clearIdleConfirmPromptRef.current();
        } else {
          const remaining = Math.max(0, Math.ceil((pendingPrompt.deadlineAt - now) / 1000));
          setIdleConfirmRemainingSec(remaining);
          if (now >= pendingPrompt.deadlineAt) {
            const backdated = pendingPrompt.backdatedIdleStart;
            clearIdleConfirmPromptRef.current();
            triggerAutoBreakRef.current(
              backdated,
              'No mouse or keyboard movement was detected for 5 minutes (no response to 4-min check).'
            );
          }
        }
      }

      setCurrentTime(new Date());

      // Retry syncing any offline-queued Auto Break as soon as network connectivity is available
      if (
        userId &&
        now - lastPendingSyncAttemptMsRef.current >= 5_000 &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        readPendingAutoBreak(userId)
      ) {
        lastPendingSyncAttemptMsRef.current = now;
        void flushPendingAutoBreakRef.current(userId);
      }

      const todayDateStr = getIstDateString();
      const sessionDate = session.date || todayDateStr;
      const autoCheckoutMs = getIstAutoCheckoutMs(sessionDate);

      // Auto Check-Out at 7:10 PM (19:10) rule for unstamped active sessions
      if ((session.status === 'WORKING' || session.status === 'ON_BREAK') && session.checkInTime && now >= autoCheckoutMs) {
        if (autoCheckoutInFlightRef.current) return;
        autoCheckoutInFlightRef.current = true;

        const inTimeMs = Number(session.checkInTime);
        const effectiveOutMs = Math.max(inTimeMs, autoCheckoutMs);
        const isStaleDaySession = sessionDate !== todayDateStr;
        const updatedBreaks = sanitizeBreaksForDate([...session.breaks], sessionDate);

        if (session.status === 'ON_BREAK' && session.currentBreak) {
          const bStart = Number(session.currentBreak.startTime) || effectiveOutMs;
          const cappedEnd = Math.min(now, effectiveOutMs);
          const dur = Math.max(0, Math.floor((cappedEnd - bStart) / 1000));
          const closedBreak: BreakRecord = {
            type: session.currentBreak.type || 'Break',
            startTime: bStart,
            endTime: cappedEnd,
            durationSeconds: dur,
            ...(isMeetingBreakType(session.currentBreak.type) ? { countsAsWorkingTime: true } : {}),
          };
          if (sanitizeBreaksForDate([closedBreak], sessionDate).length > 0) {
            updatedBreaks.push(closedBreak);
          }
        }

        const totalBreaksSec = sumNonWorkingBreakSeconds(updatedBreaks);
        const actualWorkSec = Math.max(0, Math.floor((effectiveOutMs - inTimeMs) / 1000) - totalBreaksSec);

        if (isStaleDaySession) {
          // Tab slept overnight: close yesterday's session on yesterday's date only, and reset today to IDLE!
          updateSession({
            date: todayDateStr,
            status: 'IDLE',
            checkInTime: null,
            checkOutTime: null,
            currentBreak: null,
            breaks: [],
          });
          setWorkSeconds(0);
          setBreakSeconds(0);
        } else {
          const autoSession: AttendanceSession = {
            ...session,
            status: 'CHECKED_OUT',
            checkOutTime: effectiveOutMs,
            currentBreak: null,
            breaks: updatedBreaks,
          };

          updateSession(autoSession);
          setWorkSeconds(actualWorkSec);
          setBreakSeconds(0);
        }

        (async () => {
          try {
            // Soft/best-effort location on auto check-out (never blocks auto check-out if unavailable)
            const loc = await getBrowserLocation({ required: false, timeoutMs: 3500 });
            await syncAttendanceToApi({
              action: 'CHECK_OUT',
              date: sessionDate,
              isAutoCheckout: true,
              status: actualWorkSec >= 6.5 * 3600 ? 'PRESENT' : 'HALF_DAY',
              checkInTime: new Date(inTimeMs).toISOString(),
              checkOutTime: new Date(effectiveOutMs).toISOString(),
              ...(loc ? { checkOutLat: loc.lat, checkOutLng: loc.lng } : {}),
              breaks: updatedBreaks,
              note: 'Auto checked out at 07:10 PM'
            });
          } finally {
            autoCheckoutInFlightRef.current = false;
          }
        })();
        return;
      }

      if (session.status === 'WORKING' && session.checkInTime) {
        const totalPastBreaksSec = sumNonWorkingBreakSeconds(session.breaks);
        const totalElapsed = Math.floor((now - session.checkInTime) / 1000);
        const activeWork = Math.max(0, totalElapsed - totalPastBreaksSec);
        setWorkSeconds(activeWork);
      } else if (session.status === 'ON_BREAK' && session.currentBreak && session.checkInTime) {
        const totalPastBreaksSec = sumNonWorkingBreakSeconds(session.breaks);
        if (isMeetingBreakType(session.currentBreak.type)) {
          // Meeting duration counts toward active working hours
          const liveWork = Math.max(
            0,
            Math.floor((now - session.checkInTime) / 1000) - totalPastBreaksSec
          );
          setWorkSeconds(liveWork);
        } else {
          // Work timer is frozen at the moment non-working break started
          const elapsedAtBreakStart = Math.floor(
            (session.currentBreak.startTime - session.checkInTime) / 1000
          );
          const frozenWork = Math.max(0, elapsedAtBreakStart - totalPastBreaksSec);
          setWorkSeconds(frozenWork);
        }

        // Break elapsed timer ticks
        const currentBreakElapsed = Math.max(
          0,
          Math.floor((now - session.currentBreak.startTime) / 1000)
        );
        setBreakSeconds(currentBreakElapsed);
      } else if (session.status === 'CHECKED_OUT' && session.checkInTime && session.checkOutTime) {
        const totalPastBreaksSec = sumNonWorkingBreakSeconds(session.breaks);
        const totalElapsed = Math.floor(
          (session.checkOutTime - session.checkInTime) / 1000
        );
        const finalWork = Math.max(0, totalElapsed - totalPastBreaksSec);
        setWorkSeconds(finalWork);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [mounted, session, autoBreakEnabled]);

  // Format seconds into HH:MM:SS
  const formatTime = (totalSec: number) => {
    const hours = Math.floor(totalSec / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  };

  const startScreenLockDetector = useCallback(async (requestPromptIfNeeded: boolean) => {
    if (typeof window === 'undefined') return;
    if (!autoBreakEnabled) {
      idleAbortRef.current?.abort();
      idleAbortRef.current = null;
      idleDetectorActiveRef.current = false;
      return;
    }
    const IdleDetectorCtor = (window as unknown as { IdleDetector?: BrowserIdleDetectorConstructor }).IdleDetector;
    if (!IdleDetectorCtor) {
      setIdleSensorStatus('unsupported');
      return;
    }

    if (requestPromptIfNeeded) {
      setIsEnablingSensor(true);
      setSensorError(null);
    }

    try {
      let granted = false;
      if (navigator.permissions?.query) {
        const permStatus = await navigator.permissions.query({ name: 'idle-detection' as PermissionName }).catch(() => null);
        if (permStatus) {
          setIdleSensorStatus(permStatus.state as 'granted' | 'prompt' | 'denied');
          permStatus.onchange = () => {
            setIdleSensorStatus(permStatus.state as 'granted' | 'prompt' | 'denied');
            if (permStatus.state === 'granted') {
              setSensorError(null);
              if (!idleDetectorActiveRef.current) {
                void startScreenLockDetector(false);
              }
            }
          };
          if (permStatus.state === 'granted') {
            granted = true;
          } else if (permStatus.state === 'prompt' && requestPromptIfNeeded && IdleDetectorCtor.requestPermission) {
            const req = await IdleDetectorCtor.requestPermission();
            setIdleSensorStatus(req);
            granted = req === 'granted';
            if (!granted) {
              setSensorError('Permission was not granted. Please click Enable Activity Sensor and choose Allow.');
            }
          } else if (permStatus.state === 'denied' && requestPromptIfNeeded) {
            setSensorError('Activity Sensor is blocked in browser site settings. Please allow "Your device use" from the address bar.');
          }
        }
      } else if (requestPromptIfNeeded && IdleDetectorCtor.requestPermission) {
        const req = await IdleDetectorCtor.requestPermission();
        setIdleSensorStatus(req);
        granted = req === 'granted';
        if (!granted) {
          setSensorError('Permission was not granted. Please allow Activity Sensor to continue.');
        }
      } else {
        setIdleSensorStatus('prompt');
      }

      if (!granted || idleDetectorActiveRef.current) return;

      idleAbortRef.current?.abort();
      const controller = new AbortController();
      idleAbortRef.current = controller;
      idleDetectorActiveRef.current = true;

      const detector = new IdleDetectorCtor();
      prevIdleUserStateRef.current = null;
      detector.addEventListener('change', () => {
        // 1. OS Screen Lock detection (3 min)
        if (detector.screenState === 'locked') {
          if (
            sessionRef.current.status !== 'WORKING' ||
            isBreakActionRef.current ||
            autoCheckoutInFlightRef.current
          ) {
            return;
          }
          if (!screenLockedAtRef.current) {
            screenLockedAtRef.current = Date.now();
          }
          const lockedStart = screenLockedAtRef.current;
          if (autoBreakTimerRef.current) clearTimeout(autoBreakTimerRef.current);
          autoBreakTimerRef.current = setTimeout(() => {
            if (detector.screenState === 'locked' && sessionRef.current.status === 'WORKING') {
              triggerAutoBreakRef.current(
                lockedStart,
                'Your screen was locked for more than 3 minutes.'
              );
            }
          }, AUTO_BREAK_DELAY_MS);
        } else if (detector.screenState === 'unlocked') {
          if (autoBreakTimerRef.current) {
            clearTimeout(autoBreakTimerRef.current);
            autoBreakTimerRef.current = null;
          }
          const lockedStart = screenLockedAtRef.current;
          screenLockedAtRef.current = null;
          if (
            lockedStart &&
            Date.now() - lockedStart >= AUTO_BREAK_DELAY_MS &&
            sessionRef.current.status === 'WORKING'
          ) {
            triggerAutoBreakRef.current(
              lockedStart,
              'Your screen was locked for more than 3 minutes.'
            );
          }
        }

        // 2. System-wide mouse & keyboard idle detection (4 minutes -> "Are you working?" prompt -> 1 min auto-break).
        // Works even when browser is minimized / in background. Only triggers when user is actively WORKING.
        const nextUserState = detector.userState || null;
        const prevUserState = prevIdleUserStateRef.current;
        prevIdleUserStateRef.current = nextUserState;

        if (nextUserState === 'active') {
          lastForegroundMouseMoveRef.current = Date.now();
        } else if (nextUserState === 'idle' && prevUserState !== 'idle') {
          if (
            sessionRef.current.status === 'WORKING' &&
            sessionRef.current.checkInTime &&
            !idleConfirmPromptRef.current &&
            !isBreakActionRef.current &&
            !autoCheckoutInFlightRef.current &&
            detector.screenState !== 'locked' &&
            Date.now() - (lastWorkingResumeAtRef.current || 0) >= IDLE_CONFIRM_PROMPT_DELAY_MS - 1_000
          ) {
            const nowMs = Date.now();
            const backdatedIdleStart = Math.max(
              nowMs - IDLE_CONFIRM_PROMPT_DELAY_MS,
              lastWorkingResumeAtRef.current || 0,
              sessionRef.current.checkInTime
            );
            openIdleConfirmPromptRef.current(backdatedIdleStart);
          }
        }
      });

      await detector.start({ threshold: IDLE_CONFIRM_PROMPT_DELAY_MS, signal: controller.signal });
      if (controller.signal.aborted) {
        idleDetectorActiveRef.current = false;
        return;
      }
      setIdleSensorStatus('granted');
      setSensorError(null);
    } catch (err) {
      if (idleAbortRef.current?.signal.aborted) {
        idleDetectorActiveRef.current = false;
        return;
      }
      idleDetectorActiveRef.current = false;
      if (requestPromptIfNeeded) {
        setSensorError(
          err instanceof Error && err.message
            ? err.message
            : 'Could not enable Activity Sensor. Please allow browser permission and try again.'
        );
      }
    } finally {
      if (requestPromptIfNeeded) {
        setIsEnablingSensor(false);
      }
    }
  }, [autoBreakEnabled]);

  // Actions
  const handleCheckIn = async () => {
    if (isCheckingInRef.current || isCheckingIn) return;
    isCheckingInRef.current = true;
    setIsCheckingIn(true);
    setCheckInError(null);
    if (autoBreakEnabled && !idleDetectorActiveRef.current) {
      void startScreenLockDetector(false);
    }
    try {
      const loc = await getBrowserLocation({ required: true });
      if (!loc) {
        throw new Error('Location access is required to check in. Please allow location and try again.');
      }

      const now = Date.now();
      const todayStr = getIstDateString();

      // Wait for database confirmation before updating localStorage or showing celebration
      const result = await syncAttendanceToApi({
        action: 'CHECK_IN',
        status: 'PRESENT',
        checkInTime: new Date(now).toISOString(),
        checkInLat: loc.lat,
        checkInLng: loc.lng,
        note: 'Checked in via portal header timer'
      });

      if (!result.ok || !result.attendance) {
        const errMsg = result.error || 'Could not save check-in. Please try again.';
        if (result.unauthorized && typeof window !== 'undefined') {
          window.alert(errMsg);
          router.replace('/login');
          router.refresh();
          return;
        }
        setCheckInError(errMsg);
        if (sessionRef.current.status === 'IDLE') {
          setModalDismissed(false);
        } else if (typeof window !== 'undefined') {
          window.alert(errMsg);
        }
        return;
      }

      const confirmedCheckInMs = result.attendance.checkInTime
        ? new Date(result.attendance.checkInTime).getTime()
        : now;
      const nextDate = result.attendance.date || todayStr;
      const resolvedCheckInMs = isNaN(confirmedCheckInMs) ? now : confirmedCheckInMs;
      const confirmedBreaks = normalizeBreakRecords(result.attendance.breaks, nextDate);

      const nextSession: AttendanceSession = {
        date: nextDate,
        status: 'WORKING',
        checkInTime: resolvedCheckInMs,
        checkInLat: result.attendance.checkInLat ?? loc.lat,
        checkInLng: result.attendance.checkInLng ?? loc.lng,
        checkInAddress: result.attendance.checkInAddress ?? null,
        checkOutTime: null,
        checkOutLat: null,
        checkOutLng: null,
        checkOutAddress: null,
        currentBreak: null,
        breaks: confirmedBreaks,
      };

      const resumedWorkSec = Math.max(
        0,
        Math.floor((Date.now() - resolvedCheckInMs) / 1000) - sumNonWorkingBreakSeconds(confirmedBreaks)
      );
      setWorkSeconds(resumedWorkSec);
      updateSession(nextSession);
      const nowStamp = Date.now();
      lastLoopTickMsRef.current = nowStamp;
      lastPerfTickMsRef.current = typeof performance !== 'undefined' ? performance.now() : nowStamp;
      lastForegroundMouseMoveRef.current = nowStamp;
      lastWorkingResumeAtRef.current = nowStamp;
      prevIdleUserStateRef.current = 'active';
      screenLockedAtRef.current = null;
      setShowCelebration(true);
    } catch (err) {
      console.error('Error during check in:', err);
      const errMsg = err instanceof Error ? err.message : 'Location access is required to check in. Please try again.';
      setCheckInError(errMsg);
      if (sessionRef.current.status === 'IDLE') {
        setModalDismissed(false);
      } else if (typeof window !== 'undefined') {
        window.alert(errMsg);
      }
    } finally {
      isCheckingInRef.current = false;
      setIsCheckingIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch { }
    window.location.href = '/login';
  };

  const applyAutoBreakLocally = useCallback(
    (startMs: number, reasonText: string, breakType = 'Auto Break') => {
      try {
        localStorage.setItem(
          getBreakReasonStorageKey(userId),
          JSON.stringify({ startTime: startMs, reason: reasonText })
        );
      } catch { }

      const curSession = sessionRef.current;
      const totalPastBreaksSec = sumNonWorkingBreakSeconds(curSession.breaks);
      if (curSession.checkInTime) {
        const elapsedAtBreakStart = Math.floor((startMs - curSession.checkInTime) / 1000);
        setWorkSeconds(Math.max(0, elapsedAtBreakStart - totalPastBreaksSec));
      }

      const nextSession: AttendanceSession = {
        ...curSession,
        status: 'ON_BREAK',
        currentBreak: {
          type: breakType,
          startTime: startMs,
          reason: reasonText,
        },
      };
      updateSession(nextSession);
    },
    [userId]
  );

  const flushPendingAutoBreak = useCallback(
    async (uidOverride?: string): Promise<boolean> => {
      const targetUid = uidOverride || userId;
      if (!targetUid || pendingAutoBreakSyncRef.current) return false;
      const pending = readPendingAutoBreak(targetUid);
      if (!pending) return false;

      const todayStr = getIstDateString();
      if (pending.date !== todayStr) {
        writePendingAutoBreak(targetUid, null);
        return false;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return false;
      }

      pendingAutoBreakSyncRef.current = true;
      try {
        const result = await syncAttendanceToApi(
          {
            action: 'START_BREAK',
            date: pending.date,
            status: 'PRESENT',
            checkInTime: new Date(pending.checkInTime).toISOString(),
            currentBreakType: 'Auto Break',
            currentBreakStart: new Date(pending.startTime).toISOString(),
          },
          1
        );

        if (result.ok) {
          writePendingAutoBreak(targetUid, null);
          const confirmedStart = result.attendance?.currentBreakStart
            ? new Date(result.attendance.currentBreakStart).getTime()
            : pending.startTime;
          const resolvedStart = Number.isNaN(confirmedStart) ? pending.startTime : confirmedStart;
          if (sessionRef.current.status === 'WORKING') {
            applyAutoBreakLocally(
              resolvedStart,
              pending.reason,
              result.attendance?.currentBreakType || 'Auto Break'
            );
          }
          return true;
        }

        // Stop retrying if Auto Break is explicitly disabled or user already checked out
        if (result.error?.includes('Auto Break is disabled')) {
          writePendingAutoBreak(targetUid, null);
        }
        return false;
      } catch {
        return false;
      } finally {
        pendingAutoBreakSyncRef.current = false;
      }
    },
    [userId, applyAutoBreakLocally]
  );

  useEffect(() => {
    flushPendingAutoBreakRef.current = flushPendingAutoBreak;
  }, [flushPendingAutoBreak]);

  const triggerAutoBreak = async (offTimestampMs: number, reasonText: string) => {
    const cur = sessionRef.current;
    if (
      !autoBreakEnabled ||
      cur.status !== 'WORKING' ||
      !cur.checkInTime ||
      isBreakActionRef.current ||
      autoCheckoutInFlightRef.current ||
      isCheckingInRef.current
    ) {
      return;
    }

    const safeStartMs = Math.min(Date.now(), Math.max(cur.checkInTime, offTimestampMs));
    const todayStr = getIstDateString();
    if (safeStartMs >= getIstAutoCheckoutMs(cur.date || todayStr)) {
      return;
    }

    if (autoBreakTimerRef.current) {
      clearTimeout(autoBreakTimerRef.current);
      autoBreakTimerRef.current = null;
    }
    screenLockedAtRef.current = null;
    clearIdleConfirmPromptRef.current();

    const pendingBreak: PendingAutoBreak = {
      date: cur.date || todayStr,
      checkInTime: cur.checkInTime,
      startTime: safeStartMs,
      reason: reasonText,
    };

    isBreakActionRef.current = true;
    try {
      // Queue locally right away & move UI to ON_BREAK immediately if offline
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        writePendingAutoBreak(userId, pendingBreak);
        applyAutoBreakLocally(safeStartMs, reasonText, 'Auto Break');
        showAutoBreakDesktopNotificationRef.current(reasonText);
        return;
      }

      const result = await syncAttendanceToApi(
        {
          action: 'START_BREAK',
          status: 'PRESENT',
          checkInTime: new Date(cur.checkInTime).toISOString(),
          currentBreakType: 'Auto Break',
          currentBreakStart: new Date(safeStartMs).toISOString(),
        },
        1
      );

      if (!result.ok) {
        if (result.error?.includes('Auto Break is disabled') || result.unauthorized) {
          return;
        }
        // Network/transient failure: preserve exact break start locally & auto-sync when net returns
        writePendingAutoBreak(userId, pendingBreak);
        applyAutoBreakLocally(safeStartMs, reasonText, 'Auto Break');
        showAutoBreakDesktopNotificationRef.current(reasonText);
        return;
      }

      writePendingAutoBreak(userId, null);
      const confirmedStart = result.attendance?.currentBreakStart
        ? new Date(result.attendance.currentBreakStart).getTime()
        : safeStartMs;
      const resolvedStart = Number.isNaN(confirmedStart) ? safeStartMs : confirmedStart;

      applyAutoBreakLocally(
        resolvedStart,
        reasonText,
        result.attendance?.currentBreakType || 'Auto Break'
      );
      showAutoBreakDesktopNotificationRef.current(reasonText);
    } catch (err) {
      console.error('Error starting auto break on screen off:', err);
      writePendingAutoBreak(userId, pendingBreak);
      applyAutoBreakLocally(safeStartMs, reasonText, 'Auto Break');
      showAutoBreakDesktopNotificationRef.current(reasonText);
    } finally {
      isBreakActionRef.current = false;
    }
  };

  const triggerAutoBreakRef = useRef(triggerAutoBreak);
  useEffect(() => {
    triggerAutoBreakRef.current = triggerAutoBreak;
  });

  const syncNotificationPermission = useCallback(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationStatus('unsupported');
      return 'unsupported' as const;
    }
    const perm = Notification.permission;
    const mapped: 'granted' | 'prompt' | 'denied' =
      perm === 'granted' ? 'granted' : perm === 'denied' ? 'denied' : 'prompt';
    setNotificationStatus(mapped);
    return mapped;
  }, []);

  const requestDesktopNotificationPermission = useCallback(async (showError = true) => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationStatus('unsupported');
      return false;
    }
    try {
      const result = await Notification.requestPermission();
      const mapped: 'granted' | 'prompt' | 'denied' =
        result === 'granted' ? 'granted' : result === 'denied' ? 'denied' : 'prompt';
      setNotificationStatus(mapped);
      if (mapped === 'granted') {
        if ('serviceWorker' in navigator) {
          void navigator.serviceWorker.register('/sw.js').catch(() => {});
        }
        return true;
      }
      if (showError) {
        setSensorError(
          mapped === 'denied'
            ? 'Desktop Notifications are blocked in browser site settings. Please allow "Notifications" from the address bar.'
            : 'Desktop Notification permission was not granted. Please click Allow.'
        );
      }
      return false;
    } catch {
      if (showError) {
        setSensorError('Could not enable Desktop Notifications. Please allow Notifications in browser settings.');
      }
      return false;
    }
  }, []);

  const handleEnableMandatoryPermissions = useCallback(async () => {
    setSensorError(null);
    if (idleSensorStatus !== 'granted') {
      await startScreenLockDetector(true);
    }
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission !== 'granted') {
      await requestDesktopNotificationPermission(true);
    }
  }, [idleSensorStatus, startScreenLockDetector, requestDesktopNotificationPermission]);

  const closeTaggedDesktopNotification = useCallback(
    (tag: string, notifRef: React.MutableRefObject<Notification | null>) => {
      if (notifRef.current) {
        try {
          notifRef.current.close();
        } catch {}
        notifRef.current = null;
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const closeFromReg = async (reg?: ServiceWorkerRegistration) => {
          if (!reg || typeof reg.getNotifications !== 'function') return;
          const tagged = await reg.getNotifications({ tag }).catch(() => []);
          tagged.forEach((n) => n.close());
        };

        navigator.serviceWorker.ready
          .then((reg) => closeFromReg(reg))
          .catch(() => {});

        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => closeFromReg(r))))
          .catch(() => {});
      }
    },
    []
  );

  const showPortalDesktopNotification = useCallback(
    async (
      title: string,
      options: NotificationOptions & { actions?: Array<{ action: string; title: string }> },
      notifRef: React.MutableRefObject<Notification | null>
    ) => {
      if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
        return;
      }

      try {
        if ('serviceWorker' in navigator) {
          const reg =
            (await navigator.serviceWorker.getRegistration('/')) ||
            (await navigator.serviceWorker.register('/sw.js'));
          if (reg && typeof reg.showNotification === 'function') {
            await reg.showNotification(title, options as NotificationOptions);
            return;
          }
        }
      } catch {}

      try {
        const notif = new Notification(title, {
          body: options.body,
          icon: options.icon,
          tag: options.tag,
          requireInteraction: options.requireInteraction,
        });
        notif.onclick = () => {
          try {
            window.focus();
          } catch {}
          notif.close();
        };
        notifRef.current = notif;
      } catch {}
    },
    []
  );

  const closeIdleConfirmDesktopNotification = useCallback(() => {
    closeTaggedDesktopNotification('mtt-idle-confirm', activeIdleNotificationRef);
  }, [closeTaggedDesktopNotification]);

  const closeAutoBreakDesktopNotification = useCallback(() => {
    closeTaggedDesktopNotification('mtt-auto-break', activeAutoBreakNotificationRef);
  }, [closeTaggedDesktopNotification]);

  const showIdleConfirmDesktopNotification = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
      return;
    }

    const idleMinutesLabel = Math.max(1, Math.round(IDLE_CONFIRM_PROMPT_DELAY_MS / 60_000));
    const graceSecondsLabel = Math.max(1, Math.round(IDLE_CONFIRM_GRACE_MS / 1_000));
    const graceText = graceSecondsLabel >= 60
      ? `${Math.round(graceSecondsLabel / 60)} minute`
      : `${graceSecondsLabel} seconds`;

    await showPortalDesktopNotification(
      'Are you still working?',
      {
        body: `No mouse or keyboard activity for ${idleMinutesLabel} minute${idleMinutesLabel > 1 ? 's' : ''}. Confirm Yes within ${graceText} or Auto Break will start.`,
        icon: '/mango-tree-v3.png',
        badge: '/mango-tree-v3.png',
        tag: 'mtt-idle-confirm',
        requireInteraction: true,
        data: {
          type: 'IDLE_CONFIRM',
          url: window.location.pathname || '/admin/departments',
        },
        actions: [
          { action: 'working_yes', title: 'Yes, Working' },
          { action: 'working_no', title: 'No, Take Break' },
        ],
      },
      activeIdleNotificationRef
    );
  }, [showPortalDesktopNotification]);

  const showAutoBreakDesktopNotification = useCallback(
    async (reasonText: string) => {
      if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
        return;
      }
      await showPortalDesktopNotification(
        'Auto Break Applied',
        {
          body: `Your Auto Break has been applied. ${reasonText} Open the portal and select your break type to resume work.`,
          icon: '/mango-tree-v3.png',
          badge: '/mango-tree-v3.png',
          tag: 'mtt-auto-break',
          requireInteraction: true,
          data: {
            type: 'AUTO_BREAK_APPLIED',
            url: window.location.pathname || '/admin/departments',
          },
        },
        activeAutoBreakNotificationRef
      );
    },
    [showPortalDesktopNotification]
  );

  useEffect(() => {
    showAutoBreakDesktopNotificationRef.current = (reasonText: string) => {
      void showAutoBreakDesktopNotification(reasonText);
    };
  }, [showAutoBreakDesktopNotification]);

  const clearIdleConfirmPrompt = useCallback(() => {
    if (idleConfirmTimerRef.current) {
      clearTimeout(idleConfirmTimerRef.current);
      idleConfirmTimerRef.current = null;
    }
    idleConfirmPromptRef.current = null;
    setIdleConfirmPrompt(null);
    setIdleConfirmRemainingSec(Math.ceil(IDLE_CONFIRM_GRACE_MS / 1000));
    closeIdleConfirmDesktopNotification();
  }, [closeIdleConfirmDesktopNotification]);

  useEffect(() => {
    clearIdleConfirmPromptRef.current = clearIdleConfirmPrompt;
  }, [clearIdleConfirmPrompt]);

  const handleIdleConfirmYes = useCallback((skipBroadcast = false) => {
    clearIdleConfirmPrompt();
    const nowMs = Date.now();
    lastForegroundMouseMoveRef.current = nowMs;
    lastWorkingResumeAtRef.current = nowMs;

    if (!skipBroadcast && typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('mtt-idle-confirm');
        bc.postMessage({ type: 'IDLE_CONFIRM_RESPONSE', decision: 'yes' });
        bc.close();
      } catch {}
    }

    if (prevIdleUserStateRef.current === 'idle') {
      idleAbortRef.current?.abort();
      idleAbortRef.current = null;
      idleDetectorActiveRef.current = false;
      prevIdleUserStateRef.current = null;
      if (autoBreakEnabled) {
        void startScreenLockDetector(false);
      }
    }
  }, [autoBreakEnabled, clearIdleConfirmPrompt, startScreenLockDetector]);

  const handleIdleConfirmNo = useCallback((skipBroadcast = false) => {
    const backdated =
      idleConfirmPromptRef.current?.backdatedIdleStart ||
      Math.max(
        Date.now() - IDLE_CONFIRM_PROMPT_DELAY_MS,
        lastWorkingResumeAtRef.current || 0,
        sessionRef.current.checkInTime || 0
      );
    clearIdleConfirmPrompt();

    if (!skipBroadcast && typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('mtt-idle-confirm');
        bc.postMessage({ type: 'IDLE_CONFIRM_RESPONSE', decision: 'no' });
        bc.close();
      } catch {}
    }

    if (sessionRef.current.status === 'WORKING') {
      triggerAutoBreakRef.current(
        backdated,
        'No mouse or keyboard movement was detected for 4+ minutes.'
      );
    }
  }, [clearIdleConfirmPrompt]);

  const openIdleConfirmPrompt = useCallback((backdatedIdleStart: number) => {
    const cur = sessionRef.current;
    if (
      !autoBreakEnabled ||
      cur.status !== 'WORKING' ||
      !cur.checkInTime ||
      idleConfirmPromptRef.current ||
      isBreakActionRef.current ||
      autoCheckoutInFlightRef.current ||
      isCheckingInRef.current
    ) {
      return;
    }

    const nowMs = Date.now();
    const promptState = {
      triggeredAt: nowMs,
      deadlineAt: nowMs + IDLE_CONFIRM_GRACE_MS,
      backdatedIdleStart,
    };
    idleConfirmPromptRef.current = promptState;
    setIdleConfirmPrompt(promptState);
    setIdleConfirmRemainingSec(Math.ceil(IDLE_CONFIRM_GRACE_MS / 1000));

    if (idleConfirmTimerRef.current) clearTimeout(idleConfirmTimerRef.current);
    idleConfirmTimerRef.current = setTimeout(() => {
      const pending = idleConfirmPromptRef.current;
      if (!pending || sessionRef.current.status !== 'WORKING') return;
      const startMs = pending.backdatedIdleStart;
      clearIdleConfirmPromptRef.current();
      triggerAutoBreakRef.current(
        startMs,
        'No mouse or keyboard movement was detected for 5 minutes (no response to 4-min check).'
      );
    }, IDLE_CONFIRM_GRACE_MS);

    void showIdleConfirmDesktopNotification();
  }, [showIdleConfirmDesktopNotification]);

  useEffect(() => {
    openIdleConfirmPromptRef.current = openIdleConfirmPrompt;
  }, [openIdleConfirmPrompt]);

  const handleIdleConfirmYesRef = useRef(handleIdleConfirmYes);
  const handleIdleConfirmNoRef = useRef(handleIdleConfirmNo);
  useEffect(() => {
    handleIdleConfirmYesRef.current = handleIdleConfirmYes;
    handleIdleConfirmNoRef.current = handleIdleConfirmNo;
  }, [handleIdleConfirmYes, handleIdleConfirmNo]);

  // Listen to Desktop Notification action button responses (Yes / No) via Service Worker & BroadcastChannel
  useEffect(() => {
    if (!mounted) return;

    const handleDecision = (decision?: 'yes' | 'no' | null) => {
      if (decision === 'yes') {
        handleIdleConfirmYesRef.current(true);
      } else if (decision === 'no') {
        handleIdleConfirmNoRef.current(true);
      }
    };

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'IDLE_CONFIRM_RESPONSE') {
        handleDecision(event.data.decision);
      }
    };

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel('mtt-idle-confirm');
        bc.onmessage = (event: MessageEvent) => {
          if (event.data?.type === 'IDLE_CONFIRM_RESPONSE') {
            handleDecision(event.data.decision);
          }
        };
      } catch {}
    }

    return () => {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
      try {
        bc?.close();
      } catch {}
    };
  }, [mounted]);

  // Sync Desktop Notification permission & listen for browser address-bar changes
  useEffect(() => {
    if (!mounted) return;
    void Promise.resolve().then(() => syncNotificationPermission());
    let permObj: PermissionStatus | null = null;
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((status) => {
          permObj = status;
          syncNotificationPermission();
          status.onchange = () => {
            const next = syncNotificationPermission();
            if (next === 'granted') {
              setSensorError(null);
            }
          };
        })
        .catch(() => {});
    }
    const onFocusSync = () => syncNotificationPermission();
    window.addEventListener('focus', onFocusSync);
    return () => {
      if (permObj) permObj.onchange = null;
      window.removeEventListener('focus', onFocusSync);
    };
  }, [mounted, syncNotificationPermission]);

  // Start OS Screen Lock (3 min) & OS-wide 4-min Mouse/Keyboard Idle listener; minimizing or working in Excel never triggers a break if OS input is active.
  useEffect(() => {
    if (!mounted || !userId || !autoBreakEnabled) {
      idleAbortRef.current?.abort();
      idleAbortRef.current = null;
      idleDetectorActiveRef.current = false;
      screenLockedAtRef.current = null;
      clearIdleConfirmPromptRef.current();
      return;
    }
    void startScreenLockDetector(false);

    const recordActivity = () => {
      if (typeof document !== 'undefined' && !document.hidden && sessionRef.current.status === 'WORKING') {
        lastForegroundMouseMoveRef.current = Date.now();
      }
    };

    const handleVisibilityReset = () => {
      if (typeof document !== 'undefined') {
        if (document.hidden) {
          wasBackgroundedSinceLastTickRef.current = true;
        } else {
          lastForegroundMouseMoveRef.current = Date.now();
        }
      }
    };

    const handleWindowBlur = () => {
      wasBackgroundedSinceLastTickRef.current = true;
    };

    const activityEvents = ['mousemove', 'mousedown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
    for (const ev of activityEvents) {
      window.addEventListener(ev, recordActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', handleVisibilityReset);
    window.addEventListener('focus', handleVisibilityReset);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      for (const ev of activityEvents) {
        window.removeEventListener(ev, recordActivity);
      }
      document.removeEventListener('visibilitychange', handleVisibilityReset);
      window.removeEventListener('focus', handleVisibilityReset);
      window.removeEventListener('blur', handleWindowBlur);
      if (autoBreakTimerRef.current) {
        clearTimeout(autoBreakTimerRef.current);
        autoBreakTimerRef.current = null;
      }
      if (idleConfirmTimerRef.current) {
        clearTimeout(idleConfirmTimerRef.current);
        idleConfirmTimerRef.current = null;
      }
      idleAbortRef.current?.abort();
      idleAbortRef.current = null;
      idleDetectorActiveRef.current = false;
      screenLockedAtRef.current = null;
    };
  }, [mounted, userId, autoBreakEnabled, startScreenLockDetector]);

  const handleStartBreak = async (breakLabel: string, now: number) => {
    if (session.status !== 'WORKING' || isBreakActionRef.current) return;
    isBreakActionRef.current = true;
    setIsStartingBreak(true);
    setBreakMenuOpen(false);

    try {
      const result = await syncAttendanceToApi({
        action: 'START_BREAK',
        status: 'PRESENT',
        checkInTime: session.checkInTime ? new Date(session.checkInTime).toISOString() : undefined,
        currentBreakType: breakLabel,
        currentBreakStart: new Date(now).toISOString()
      });

      if (!result.ok) {
        if (typeof window !== 'undefined') {
          window.alert(result.error || 'Failed to start break. Please try again.');
          if (result.unauthorized) {
            router.replace('/login');
            router.refresh();
          }
        }
        return;
      }

      const confirmedBreakStartMs = result.attendance?.currentBreakStart
        ? new Date(result.attendance.currentBreakStart).getTime()
        : now;

      const resolvedStart = Number.isNaN(confirmedBreakStartMs) ? now : confirmedBreakStartMs;
      const manualReason = `Manually started ${result.attendance?.currentBreakType || breakLabel} from Break menu.`;
      try {
        localStorage.setItem(
          getBreakReasonStorageKey(userId),
          JSON.stringify({ startTime: resolvedStart, reason: manualReason })
        );
      } catch { }

      const nextSession: AttendanceSession = {
        ...sessionRef.current,
        status: 'ON_BREAK',
        currentBreak: {
          type: result.attendance?.currentBreakType || breakLabel,
          startTime: resolvedStart,
          reason: manualReason,
        },
      };
      updateSession(nextSession);
    } catch (err) {
      console.error('Error starting break:', err);
      if (typeof window !== 'undefined') {
        window.alert('Failed to start break. Please try again.');
      }
    } finally {
      isBreakActionRef.current = false;
      setIsStartingBreak(false);
    }
  };

  const submitEndBreak = async (overrideBreakType?: string, momText?: string) => {
    if (session.status !== 'ON_BREAK' || !session.currentBreak || isBreakActionRef.current) return;

    const currentType = session.currentBreak.type || 'Break';
    const isAutoBreak = currentType.trim().toLowerCase() === 'auto break';
    const finalBreakType = (overrideBreakType || (isAutoBreak ? selectedBreakOption : currentType)).trim();

    if (!finalBreakType || finalBreakType.toLowerCase() === 'auto break') {
      setBreakModalError('Please select a break type to resume working.');
      return;
    }

    const trimmedMom = (momText !== undefined ? momText : meetingMom).trim();
    const isMeeting = isMeetingBreakType(finalBreakType);
    if (isMeeting && !trimmedMom) {
      setBreakModalError('Minutes of Meeting (MOM) is required for Meeting before resuming.');
      return;
    }

    setBreakModalError(null);
    isBreakActionRef.current = true;
    setIsResuming(true);
    try {
      const now = Date.now();
      const breakStartTime = (session.currentBreak.startTime && !isNaN(Number(session.currentBreak.startTime)))
        ? Number(session.currentBreak.startTime)
        : now;
      const duration = Math.max(
        0,
        Math.floor((now - breakStartTime) / 1000)
      );

      const completedBreak: BreakRecord = {
        type: finalBreakType,
        startTime: breakStartTime,
        endTime: now,
        durationSeconds: duration,
        ...(isMeeting ? { mom: trimmedMom, countsAsWorkingTime: true } : {}),
      };

      const nextBreaks = [...session.breaks, completedBreak];

      const result = await syncAttendanceToApi({
        action: 'END_BREAK',
        status: 'PRESENT',
        checkInTime: session.checkInTime ? new Date(session.checkInTime).toISOString() : undefined,
        currentBreakType: finalBreakType,
        currentBreakStart: new Date(breakStartTime).toISOString(),
        ...(isMeeting ? { mom: trimmedMom } : {}),
        breaks: nextBreaks
      });

      if (!result.ok) {
        setBreakModalError(result.error || 'Failed to resume work. Please try again.');
        if (result.unauthorized && typeof window !== 'undefined') {
          window.alert(result.error || 'Session expired. Please login again.');
          router.replace('/login');
          router.refresh();
        }
        return;
      }

      writePendingAutoBreak(userId, null);

      const confirmedBreaks = Array.isArray(result.attendance?.breaks)
        ? result.attendance.breaks
        : nextBreaks;

      const nextSession: AttendanceSession = {
        ...sessionRef.current,
        status: 'WORKING',
        currentBreak: null,
        breaks: confirmedBreaks,
      };

      updateSession(nextSession);
      closeAutoBreakDesktopNotification();
      try {
        localStorage.removeItem(getBreakReasonStorageKey(userId));
      } catch { }
      const resumeStamp = Date.now();
      lastLoopTickMsRef.current = resumeStamp;
      lastPerfTickMsRef.current = typeof performance !== 'undefined' ? performance.now() : resumeStamp;
      lastForegroundMouseMoveRef.current = resumeStamp;
      lastWorkingResumeAtRef.current = resumeStamp;
      prevIdleUserStateRef.current = 'active';
      screenLockedAtRef.current = null;
      setBreakSeconds(0);
      setSelectedBreakOption('');
      setMeetingMom('');
      setBreakModalError(null);

      if (isMeeting && result.meetingMailResult) {
        if (result.meetingMailResult.sent) {
          setMeetingMailBanner({
            type: 'success',
            text: 'Meeting completed — MOM sent to your Reporting Manager via Outlook & Meeting time added to working hours.',
          });
        } else {
          setMeetingMailBanner({
            type: 'warning',
            text: `Meeting saved in working hours, but Outlook MOM email was not sent: ${result.meetingMailResult.error || 'Check Mail Settings / Reporting Manager.'}`,
          });
        }
      }
    } catch (err) {
      console.error('Error resuming work:', err);
      setBreakModalError('Failed to resume work. Please try again.');
    } finally {
      isBreakActionRef.current = false;
      setIsResuming(false);
    }
  };

  const handleResumeWorking = () => {
    void submitEndBreak();
  };

  const handleCheckOut = async () => {
    if (isCheckingOut) return;
    setCheckOutError(null);
    setIsCheckingOut(true);

    let loc: { lat: number; lng: number } | null = null;
    try {
      loc = await getBrowserLocation({ required: true });
      if (!loc) {
        throw new Error('Location access is required to check out. Please allow browser location and try again.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Location access is required to check out.';
      setCheckOutError(msg);
      setIsCheckingOut(false);
      return;
    }

    const prevSession = session;
    const now = Date.now();
    const updatedBreaks = [...session.breaks];

    // If currently on break, conclude that break first
    if (session.status === 'ON_BREAK' && session.currentBreak) {
      const breakStartTime = (session.currentBreak.startTime && !isNaN(Number(session.currentBreak.startTime)))
        ? Number(session.currentBreak.startTime)
        : now;
      const duration = Math.max(
        0,
        Math.floor((now - breakStartTime) / 1000)
      );
      updatedBreaks.push({
        type: session.currentBreak.type || 'Break',
        startTime: breakStartTime,
        endTime: now,
        durationSeconds: duration,
        ...(isMeetingBreakType(session.currentBreak.type) ? { countsAsWorkingTime: true } : {}),
      });
    }

    const nextSession: AttendanceSession = {
      ...session,
      status: 'CHECKED_OUT',
      checkOutTime: now,
      currentBreak: null,
      breaks: updatedBreaks,
    };

    updateSession(nextSession);
    setConfirmCheckOutOpen(false);

    const checkInMs = session.checkInTime && !isNaN(new Date(session.checkInTime).getTime())
      ? new Date(session.checkInTime).getTime()
      : now;
    const totalBreaksSec = sumNonWorkingBreakSeconds(updatedBreaks);
    const totalWorkingSec = Math.max(0, Math.floor((now - checkInMs) / 1000) - totalBreaksSec);
    const checkoutStatus = totalWorkingSec >= 6.5 * 3600 ? 'PRESENT' : 'HALF_DAY';

    const checkInIso = session.checkInTime && !isNaN(new Date(session.checkInTime).getTime())
      ? new Date(session.checkInTime).toISOString()
      : undefined;

    try {
      // Sync to backend API; rollback if DB fails
      const result = await syncAttendanceToApi({
        action: 'CHECK_OUT',
        isAutoCheckout: false,
        status: checkoutStatus,
        checkInTime: checkInIso,
        checkOutTime: new Date(now).toISOString(),
        checkOutLat: loc.lat,
        checkOutLng: loc.lng,
        currentBreakType: null,
        currentBreakStart: null,
        breaks: updatedBreaks
      });
      if (!result.ok) {
        updateSession(prevSession);
        if (typeof window !== 'undefined') {
          window.alert(result.error || 'Check-out failed. Please try again.');
          if (result.unauthorized) {
            router.replace('/login');
            router.refresh();
          }
        }
      } else if (result.attendance) {
        writePendingAutoBreak(userId, null);
        const confirmedOutMs = result.attendance.checkOutTime
          ? new Date(result.attendance.checkOutTime).getTime()
          : nextSession.checkOutTime;
        const confirmedBreaks = Array.isArray(result.attendance.breaks)
          ? result.attendance.breaks
          : nextSession.breaks;
        updateSession({
          ...nextSession,
          checkOutTime: confirmedOutMs && !Number.isNaN(confirmedOutMs) ? confirmedOutMs : nextSession.checkOutTime,
          breaks: confirmedBreaks,
          checkOutLat: result.attendance.checkOutLat ?? loc.lat,
          checkOutLng: result.attendance.checkOutLng ?? loc.lng,
          checkOutAddress: result.attendance.checkOutAddress ?? null,
        });
      }
    } finally {
      setIsCheckingOut(false);
    }
  };

  if (!mounted) {
    return null;
  }

  const isSunday = new Date().getDay() === 0;
  const isHolidayModeActive = isSunday && sundayDismissed;
  const shouldShowCheckInModal =
    mounted &&
    initialCheckDone &&
    session.status === 'IDLE' &&
    !isHolidayModeActive &&
    (!modalDismissed || (checkInRequired && !isSunday));

  const renderContent = () => {
    // 1. STATE: IDLE (Not Checked In)
    if (session.status === 'IDLE') {
      return (
        <>
          <div className="flex items-center">
            <Button
              onClick={() => {
                if (modalDismissed) {
                  setModalDismissed(false);
                } else {
                  handleCheckIn();
                }
              }}
              disabled={isCheckingIn}
              size="sm"
              className={cn(
                "h-8 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer",
                isSimple
                  ? "bg-[#10B981] hover:bg-[#059669] text-white"
                  : "bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-950 font-black border border-emerald-500/30 backdrop-blur-md shadow-xs"
              )}
              title={modalDismissed ? "Open Daily Check-In" : "Click to Check In and start work timer"}
            >
              {isCheckingIn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-800" />
              ) : (
                <LogIn className="h-3.5 w-3.5 text-emerald-800" />
              )}
              <span>{isCheckingIn ? 'Checking In...' : 'Check In'}</span>
            </Button>
          </div>

          {shouldShowCheckInModal && mounted && typeof document !== 'undefined' && createPortal(
            <div
              className="fixed inset-0 z-[9999] overflow-y-auto bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-300"
              onClick={(isSunday || !checkInRequired) ? () => setModalDismissed(true) : undefined}
            >
              <div
                className={cn(
                  "relative w-full max-w-lg overflow-hidden rounded-[2.5rem] p-6 sm:p-8 text-center transition-all animate-in zoom-in-95 duration-300 my-auto",
                  isSimple
                    ? "bg-[#FFFDF9] border border-[#E8E5DF] shadow-2xl text-gray-900"
                    : "bg-white/85 backdrop-blur-2xl border-2 border-white/80 shadow-[0_25px_60px_rgba(76,63,184,0.22),inset_0_1px_4px_rgba(255,255,255,0.95)] text-gray-900"
                )}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Decorative ambient gradient backdrop */}
                <div className="absolute -top-24 -left-24 w-48 h-48 bg-amber-400/20 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-purple-400/20 rounded-full blur-3xl pointer-events-none" />

                {/* Brand & Icon */}
                <div className="flex flex-col items-center">
                  <div className="relative mb-3">
                    <div className={cn(
                      "w-16 h-16 rounded-2xl flex items-center justify-center text-white transition-transform hover:scale-105",
                      isSimple
                        ? "bg-gradient-to-tr from-amber-500 to-amber-400 shadow-md"
                        : "bg-gradient-to-tr from-amber-500 to-amber-400 shadow-lg shadow-amber-500/30 border border-white/60 ring-4 ring-white/50"
                    )}>
                      <Sparkles className="h-8 w-8 text-white drop-shadow" />
                    </div>
                    <span className="absolute -bottom-1 -right-1 flex h-4 w-4">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500 border-2 border-white"></span>
                    </span>
                  </div>

                  <span className={cn(
                    "text-[11px] font-black uppercase tracking-widest px-3 py-1 rounded-full mb-2",
                    isSimple
                      ? "text-amber-800 bg-amber-100/80 border border-amber-300/50"
                      : "text-amber-950 bg-amber-500/15 backdrop-blur-md border border-amber-400/40 shadow-2xs"
                  )}>
                    Mango Tree Technology • Daily Work Portal
                  </span>

                  <h2 className="text-2xl font-black text-gray-900 tracking-tight">
                    {isSunday ? '🏖️ Sunday Attendance' : 'Mandatory Daily Check-In'}
                  </h2>

                  <p className="text-xs sm:text-sm text-gray-600 mt-1.5 max-w-sm">
                    {isSunday
                      ? 'Today is Sunday (Weekly Holiday). If you are working today, please check in to record your attendance and access tasks.'
                      : 'Please check in to record your attendance and begin your workday. Task tracking and portal features will unlock once you check in.'}
                  </p>
                </div>

                {/* Live Digital Clock & Date Card */}
                <div className={cn(
                  "my-5 p-4 rounded-2xl transition-all",
                  isSimple
                    ? "bg-[#FAF7F0] border border-[#E8E5DF]"
                    : "bg-white/40 backdrop-blur-xl border border-white/70 shadow-[inset_0_1px_3px_rgba(255,255,255,0.8),0_10px_25px_rgba(76,63,184,0.06)]"
                )}>
                  <div className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider mb-2",
                    isSimple
                      ? "bg-amber-100 text-amber-800 border border-amber-300"
                      : "bg-amber-500/15 text-amber-950 border border-amber-400/40 backdrop-blur-md"
                  )}>
                    <Clock className="h-3.5 w-3.5 text-amber-600" />
                    <span>Current Time (Live Clock)</span>
                  </div>

                  <div className="text-3xl sm:text-4xl font-mono font-black text-gray-950 tracking-tight">
                    {format(currentTime, 'hh:mm:ss')} <span className="text-lg font-bold text-amber-600">{format(currentTime, 'a')}</span>
                  </div>

                  <div className="text-xs text-gray-600 font-semibold mt-1 flex items-center justify-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-amber-600" />
                    <span>{format(currentTime, 'EEEE, MMMM dd, yyyy')}</span>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-amber-300/30 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-gray-600">
                    <span>Office Hours: 10:00 AM – 07:00 PM (Auto Check-Out at 07:10 PM)</span>
                  </div>
                </div>

                {/* User Info Pill */}
                {userName && (
                  <div className={cn(
                    "flex items-center justify-center gap-3 py-2 px-3.5 rounded-2xl mb-5 transition-all",
                    isSimple
                      ? "bg-white border border-[#E8E5DF]"
                      : "bg-white/40 backdrop-blur-md border border-white/60 shadow-2xs"
                  )}>
                    {userAvatar ? (
                      <img src={userAvatar} alt={userName} className="w-8 h-8 rounded-full object-cover border border-amber-300" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-amber-200 text-amber-900 font-black text-xs flex items-center justify-center border border-amber-400">
                        {userName.substring(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="text-left">
                      <span className="text-xs font-black text-gray-900 dark:text-white block leading-tight">{userName}</span>
                      <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block leading-tight">
                        {userRole || 'Team Member'} {userDepartment ? `• ${userDepartment}` : ''}
                      </span>
                    </div>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex flex-col gap-2.5">
                  <div className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50/90 border border-amber-200/80 rounded-xl px-3 py-1.5">
                    <MapPin className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <span>Browser location access is required for Check In &amp; Check Out</span>
                  </div>
                  {checkInError && (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 text-left">
                      {checkInError}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleCheckIn}
                    disabled={isCheckingIn}
                    className="w-full flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 text-white font-black text-sm shadow-xl shadow-emerald-600/30 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed"
                  >
                    {isCheckingIn ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-white" />
                        <span>Getting Location &amp; Checking In...</span>
                      </>
                    ) : (
                      <>
                        <LogIn className="h-4 w-4" />
                        <span>Check In & Start Working</span>
                      </>
                    )}
                  </button>

                  {isSunday ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSundayDismissed(true);
                        setModalDismissed(true);
                      }}
                      className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-gray-700 hover:text-gray-900 bg-black/5 hover:bg-black/10 border border-black/5 transition-colors cursor-pointer"
                    >
                      🏖️ Continue in Holiday Mode (View Only)
                    </button>
                  ) : !checkInRequired ? (
                    <button
                      type="button"
                      onClick={() => setModalDismissed(true)}
                      className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-gray-700 hover:text-gray-900 bg-black/5 hover:bg-black/10 border border-black/5 transition-colors cursor-pointer"
                    >
                      Continue Without Check-In
                    </button>
                  ) : null}
                </div>

                {/* Logout / Switch Account */}
                <div className="mt-4 pt-3 border-t border-gray-200/60 dark:border-gray-800 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="text-xs font-semibold text-gray-400 hover:text-rose-600 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="h-3 w-3" />
                    <span>Sign Out / Switch Account</span>
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}
        </>
      );
    }

    // 2. STATE: WORKING (Live Timer, Break & Check Out Options)
    if (session.status === 'WORKING') {
      return (
        <div className="flex items-center gap-2">
          {/* Live Timer Pill - 90% Transparent */}
          <div
            className={cn(
              "h-8 px-2.5 rounded-xl flex items-center gap-2 border text-xs font-semibold select-none",
              isSimple
                ? "bg-[#FFFFFF] border-[#E8E5DF] text-gray-800 shadow-2xs"
                : isSunrise
                  ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-100 backdrop-blur-md shadow-2xs"
                  : "bg-white/10 backdrop-blur-md border-white/30 text-gray-900 shadow-xs"
            )}
            title="Active Working Time"
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className={cn("font-mono font-bold tracking-tight text-xs sm:text-[13px]", isSunrise ? "text-emerald-200" : "text-emerald-800")}>
              {formatTime(workSeconds)}
            </span>
          </div>

          {/* 1-click Idle / Mouse Sensor Activation Pill (shown only if Chrome IdleDetector permission not yet granted) */}
          {autoBreakEnabled && idleSensorStatus !== 'checking' && idleSensorStatus !== 'granted' && idleSensorStatus !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void startScreenLockDetector(true)}
              className={cn(
                "h-8 px-2.5 rounded-xl text-[11px] font-bold flex items-center gap-1 border transition-all cursor-pointer",
                idleSensorStatus === 'denied'
                  ? "bg-rose-500/15 border-rose-300/40 text-rose-700"
                  : isSunrise
                    ? "bg-sky-500/20 border-sky-300/40 text-sky-100 hover:bg-sky-500/30 backdrop-blur-md"
                    : "bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100"
              )}
              title={
                idleSensorStatus === 'denied'
                  ? "Activity sensor blocked in browser site settings. Allow 'Your device use' for background mouse & screen lock detection."
                  : 'Allow OS mouse/keyboard idle (4m check + 1m auto-break) & screen-lock (3m) detection even when portal is minimized'
              }
            >
              <Sparkles className="h-3 w-3 shrink-0" />
              <span className="hidden md:inline">
                {idleSensorStatus === 'denied' ? 'Activity Blocked' : 'Enable Activity Sensor'}
              </span>
            </button>
          )}

          {/* Break Dropdown Button - 90% Transparent */}
          <div className="relative" ref={breakMenuRef}>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setBreakMenuOpen(!breakMenuOpen)}
              disabled={isStartingBreak}
              className={cn(
                "h-8 px-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all cursor-pointer",
                isSimple
                  ? "bg-[#FAF9F6] border-[#E8E5DF] text-amber-800 hover:bg-[#F5F3ED]"
                  : isSunrise
                    ? "bg-white/12 hover:bg-white/20 border-white/25 text-amber-100 font-bold backdrop-blur-md shadow-2xs"
                    : "bg-white/10 hover:bg-white/25 border border-white/30 text-amber-950 font-bold backdrop-blur-md shadow-xs"
              )}
              title="Take a Break (Lunch, Tea, etc.)"
            >
              {isStartingBreak ? (
                <Loader2 className={cn("h-3.5 w-3.5 animate-spin", isSunrise ? "text-amber-300" : "text-amber-700")} />
              ) : (
                <Coffee className={cn("h-3.5 w-3.5", isSunrise ? "text-amber-300" : "text-amber-700")} />
              )}
              <span className="hidden sm:inline">{isStartingBreak ? 'Starting...' : 'Break'}</span>
              <ChevronDown className={cn("h-3 w-3 transition-transform", isSunrise ? "text-amber-200" : "text-amber-800", breakMenuOpen && "rotate-180")} />
            </Button>

            {/* Break Options Popover */}
            {breakMenuOpen && (
              <div
                className={cn(
                  "absolute top-full mt-1.5 right-0 w-48 rounded-xl border shadow-lg py-1.5 z-50 animate-in fade-in-0 zoom-in-95",
                  isSimple
                    ? "bg-white border-[#E8E5DF]"
                    : "bg-white/80 backdrop-blur-xl border border-white/60 shadow-xl"
                )}
              >
                <div className="px-3 py-1 text-[11px] font-bold text-gray-400 uppercase tracking-wider border-b border-gray-100 mb-1">
                  Select Break Type
                </div>
                {BREAK_OPTIONS.map((item) => {
                  const IconComponent = item.icon;
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleStartBreak(item.label, Date.now())}
                      className="w-full text-left px-3 py-2 text-xs flex items-center justify-between text-gray-700 hover:bg-[#FFF7ED] hover:text-amber-900 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <IconComponent className="h-3.5 w-3.5 text-amber-600" />
                        <span className="font-medium">{item.label}</span>
                      </div>
                      <span className="text-[10px] text-gray-400">{item.hint}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Check Out Button - 90% Transparent */}
          <div className="relative" ref={checkOutRef}>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setCheckOutError(null);
                setConfirmCheckOutOpen(!confirmCheckOutOpen);
              }}
              className={cn(
                "h-8 px-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all cursor-pointer",
                isSimple
                  ? "bg-white border-[#E8E5DF] text-red-600 hover:bg-red-50 hover:border-red-200"
                  : isSunrise
                    ? "bg-gradient-to-r from-[#F59E0B] to-[#EA7B12] hover:from-[#D97706] hover:to-[#C25E0A] border-amber-400/50 text-white font-bold shadow-sm shadow-orange-500/20"
                    : "bg-white/10 hover:bg-white/25 border border-white/30 text-red-700 font-bold backdrop-blur-md shadow-xs"
              )}
              title="Check Out for today"
            >
              <LogOut className={cn("h-3.5 w-3.5", isSunrise ? "text-white" : "text-red-600")} />
              <span className="hidden sm:inline">Check Out</span>
            </Button>

            {/* Confirm Check Out Popover */}
            {confirmCheckOutOpen && (
              <div
                className={cn(
                  "absolute top-full mt-1.5 right-0 w-72 rounded-xl border shadow-xl p-3 z-50 animate-in fade-in-0 zoom-in-95",
                  isSimple
                    ? "bg-white border-[#E8E5DF]"
                    : "bg-white/90 backdrop-blur-xl border border-white/60 shadow-xl"
                )}
              >
                <h4 className="text-xs font-bold text-gray-900 mb-1">Confirm Check Out?</h4>
                <p className="text-[11px] text-gray-600 mb-2 leading-relaxed">
                  Total work time today: <strong className="text-gray-800">{formatTime(workSeconds)}</strong>.
                  Your live location will be recorded.
                </p>
                {checkOutError && (
                  <div className="mb-2 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] font-semibold text-rose-700 leading-snug">
                    {checkOutError}
                  </div>
                )}
                <div className="flex items-center justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={isCheckingOut}
                    onClick={() => {
                      setCheckOutError(null);
                      setConfirmCheckOutOpen(false);
                    }}
                    className="h-7 px-2 text-xs text-gray-600 hover:bg-gray-100 rounded-lg"
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={isCheckingOut}
                    onClick={handleCheckOut}
                    className="h-7 px-2.5 text-xs font-bold bg-red-600 hover:bg-red-700 text-white rounded-lg shadow-xs inline-flex items-center gap-1"
                  >
                    {isCheckingOut && <Loader2 className="h-3 w-3 animate-spin" />}
                    <span>{isCheckingOut ? 'Locating...' : 'Check Out'}</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      );
    }

    // 3. STATE: ON BREAK (Timer Paused or In Meeting, "Resume Working" / Break Type Selector & MOM blocking modal)
    if (session.status === 'ON_BREAK') {
      const breakType = session.currentBreak?.type || 'Break';
      const isAutoBreak = breakType.trim().toLowerCase() === 'auto break';
      const effectiveType = isAutoBreak ? (selectedBreakOption || 'Auto Break') : breakType;
      const isMeeting = isMeetingBreakType(effectiveType);
      const isLunch = effectiveType.toLowerCase().includes('lunch');
      const isTea = effectiveType.toLowerCase().includes('tea');
      const breakReasonDisplay =
        session.currentBreak?.reason ||
        (isAutoBreak
          ? 'Screen was locked, device went to sleep (3+ minutes), or no mouse activity was detected for 5+ minutes.'
          : `Manually started ${breakType} from the portal Break menu.`);

      return (
        <>
          <div className="flex items-center gap-2">
            {/* Break / Meeting Status Pill */}
            <div
              className={cn(
                "h-8 px-2.5 rounded-xl flex items-center gap-2 border text-xs font-semibold select-none",
                isMeeting
                  ? isSimple
                    ? "bg-blue-50 border-blue-200 text-blue-900 shadow-2xs"
                    : isSunrise
                      ? "bg-blue-500/25 border-blue-300/40 text-blue-100 backdrop-blur-md shadow-xs"
                      : "bg-blue-500/15 backdrop-blur-md border-blue-300/40 text-blue-950 shadow-xs"
                  : isSimple
                    ? "bg-[#FFFDF7] border-[#F0ECE4] text-amber-900 shadow-2xs"
                    : isSunrise
                      ? "bg-amber-500/20 border-amber-300/40 text-amber-100 backdrop-blur-md shadow-xs"
                      : "bg-white/10 backdrop-blur-md border-white/30 text-amber-950 shadow-xs"
              )}
              title={
                isMeeting
                  ? `Currently in Meeting (${formatTime(workSeconds)} total working). Enter MOM to complete.`
                  : `Currently on ${breakType}. Work timer is paused.`
              }
            >
              <span className="relative flex h-2 w-2">
                <span className={cn("animate-ping absolute inline-flex h-full w-full rounded-full opacity-75", isMeeting ? "bg-blue-400" : "bg-amber-400")}></span>
                <span className={cn("relative inline-flex rounded-full h-2 w-2", isMeeting ? "bg-blue-500" : "bg-amber-500")}></span>
              </span>
              <span className={cn("font-bold", isSunrise ? (isMeeting ? "text-blue-100" : "text-amber-100") : (isMeeting ? "text-blue-950" : "text-amber-950"))}>
                {breakType}
              </span>
              <span className={cn("font-mono text-[11px] px-1.5 py-0.5 rounded-md font-bold", isSunrise ? "text-amber-100 bg-white/15" : isMeeting ? "text-blue-900 bg-blue-100/70" : "text-amber-900 bg-amber-100/40")}>
                {formatTime(breakSeconds)}
              </span>
            </div>

            {/* Resume Working Button */}
            <Button
              size="sm"
              onClick={handleResumeWorking}
              disabled={isResuming}
              className={cn(
                "h-8 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer",
                isSimple
                  ? "bg-[#DE5B49] hover:bg-[#C84A35] text-white"
                  : isSunrise
                    ? "bg-gradient-to-r from-[#F59E0B] to-[#EA7B12] hover:from-[#D97706] hover:to-[#C25E0A] text-white border border-amber-400/50 shadow-sm"
                    : "bg-[#CC9630]/20 hover:bg-[#CC9630]/35 text-[#3A2805] font-black backdrop-blur-md border border-[#CC9630]/30 shadow-xs"
              )}
              title="Click to finish break and resume work timer"
            >
              {isResuming ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Play className="h-3 w-3 fill-current" />
              )}
              <span>{isResuming ? 'Resuming...' : 'Resume Working'}</span>
            </Button>
          </div>

          {/* Blocking Pop-Up Modal while On Break / Screen Return */}
          {mounted && typeof document !== 'undefined' && createPortal(
            <div className="fixed inset-0 z-[9999] overflow-y-auto bg-slate-950/50 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-300">
              <div
                className={cn(
                  "relative w-full max-w-lg overflow-hidden rounded-[2.5rem] p-6 sm:p-8 text-center transition-all animate-in zoom-in-95 duration-300 my-auto",
                  isSimple
                    ? "bg-[#FFFDF9] border border-[#E8E5DF] shadow-2xl text-gray-900"
                    : "bg-white/90 backdrop-blur-2xl border-2 border-white/80 shadow-[0_25px_60px_rgba(76,63,184,0.22),inset_0_1px_4px_rgba(255,255,255,0.95)] text-gray-900"
                )}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Ambient background glow */}
                <div className={cn("absolute -top-24 -left-24 w-48 h-48 rounded-full blur-3xl pointer-events-none", isMeeting ? "bg-blue-400/25" : "bg-amber-400/25")} />
                <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-teal-400/25 rounded-full blur-3xl pointer-events-none" />

                {/* Header Icon & Tag */}
                <div className="flex flex-col items-center">
                  <div className="relative mb-3.5 flex items-center justify-center">
                    {isLunch ? (
                      <div className={cn(
                        "relative w-20 h-20 rounded-full p-2 flex items-center justify-center transition-transform hover:scale-105",
                        isSimple
                          ? "bg-amber-100 border border-amber-300 shadow-md"
                          : "bg-white/70 backdrop-blur-xl border-2 border-white/90 shadow-[0_10px_25px_rgba(204,150,48,0.25),inset_0_1px_4px_rgba(255,255,255,0.9)] ring-4 ring-white/60"
                      )}>
                        <img
                          src="/icons/lunch-box.png"
                          alt="Lunch Break"
                          className="w-full h-full object-contain drop-shadow-sm"
                        />
                      </div>
                    ) : (
                      <div className={cn(
                        "w-18 h-18 rounded-2xl flex items-center justify-center transition-transform hover:scale-105 text-white",
                        isMeeting
                          ? "bg-gradient-to-tr from-blue-600 to-indigo-500 shadow-lg shadow-blue-500/30 border border-white/60 ring-4 ring-white/50"
                          : isSimple
                            ? "bg-gradient-to-tr from-amber-500 to-amber-400 shadow-md"
                            : "bg-gradient-to-tr from-amber-500 to-amber-400 shadow-lg shadow-amber-500/30 border border-white/60 ring-4 ring-white/50"
                      )}>
                        {isMeeting ? (
                          <Users className="h-9 w-9 text-white drop-shadow stroke-[2.3]" />
                        ) : isTea ? (
                          <Coffee className="h-9 w-9 text-white drop-shadow stroke-[2.3]" />
                        ) : (
                          <Clock className="h-9 w-9 text-white drop-shadow stroke-[2.3]" />
                        )}
                      </div>
                    )}
                    <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4">
                      <span className={cn("animate-ping absolute inline-flex h-full w-full rounded-full opacity-75", isMeeting ? "bg-blue-400" : "bg-amber-400")}></span>
                      <span className={cn("relative inline-flex rounded-full h-4 w-4 border-2 border-white shadow-xs", isMeeting ? "bg-blue-500" : "bg-amber-500")}></span>
                    </span>
                  </div>

                  <span className={cn(
                    "text-[11px] font-black uppercase tracking-widest px-3 py-1 rounded-full mb-2",
                    isMeeting
                      ? "text-blue-900 bg-blue-500/15 border border-blue-400/40"
                      : isSimple
                        ? "text-amber-800 bg-amber-100/80 border border-amber-300/50"
                        : "text-amber-950 bg-amber-500/15 backdrop-blur-md border border-amber-400/40 shadow-2xs"
                  )}>
                    {isAutoBreak
                      ? 'Auto Break Triggered'
                      : isMeeting
                        ? 'Currently In Meeting • Counts as Working Hours'
                        : `Currently On Break • ${breakType}`}
                  </span>

                  <div
                    className={cn(
                      "w-full rounded-xl px-3.5 py-2 mb-3 border text-xs font-bold",
                      isMeeting
                        ? "bg-blue-50/90 border-blue-200 text-blue-950"
                        : "bg-amber-50/95 border-amber-300/80 text-amber-950"
                    )}
                  >
                    <span className="block text-[10px] font-black uppercase tracking-wider opacity-70 mb-0.5">
                      Break Reason
                    </span>
                    <span>{breakReasonDisplay}</span>
                  </div>

                  <h2 className="text-2xl font-black text-gray-950 tracking-tight">
                    {isAutoBreak
                      ? 'Select Break Type'
                      : isMeeting
                        ? 'Meeting In Progress'
                        : 'Work Timer Paused'}
                  </h2>

                  <p className="text-xs sm:text-sm text-gray-600 mt-1.5 max-w-sm">
                    {isAutoBreak
                      ? 'Select the break type below to record this break and resume your work timer.'
                      : isMeeting
                        ? 'Meeting duration counts toward your working hours. Enter Minutes of Meeting (MOM) below to notify your Reporting Manager on Outlook.'
                        : `You are currently on ${breakType.toLowerCase()}. Work portal access and task updating are locked while on break. Click below to resume your work.`}
                  </p>
                </div>

                {/* Live Break / Meeting Elapsed Timer Card */}
                <div className={cn(
                  "my-4 p-3.5 rounded-2xl transition-all",
                  isMeeting
                    ? "bg-blue-50/70 border border-blue-200/80"
                    : isSimple
                      ? "bg-[#FAF7F0] border border-[#E8E5DF]"
                      : "bg-white/40 backdrop-blur-xl border border-white/70 shadow-[inset_0_1px_3px_rgba(255,255,255,0.8),0_10px_25px_rgba(76,63,184,0.06)]"
                )}>
                  <div className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider mb-1.5",
                    isMeeting
                      ? "bg-blue-100 text-blue-900 border border-blue-300"
                      : isSimple
                        ? "bg-amber-100 text-amber-800 border border-amber-300"
                        : "bg-amber-500/15 text-amber-950 border border-amber-400/40 backdrop-blur-md"
                  )}>
                    <Clock className={cn("h-3.5 w-3.5", isMeeting ? "text-blue-600" : "text-amber-600")} />
                    <span>{isMeeting ? 'Meeting Duration (Added to Working Hrs)' : 'Break Duration Elapsed'}</span>
                  </div>

                  <div className={cn("text-3xl sm:text-4xl font-mono font-black tracking-tight", isMeeting ? "text-blue-950" : "text-amber-950")}>
                    {formatTime(breakSeconds)}
                  </div>
                </div>

                {/* Break Type Selector Grid (shown when returning from Screen-Off Auto Break) */}
                {isAutoBreak && (
                  <div className="mb-4 text-left">
                    <label className="block text-xs font-black uppercase tracking-wider text-gray-700 mb-2">
                      Select Break Type <span className="text-rose-600">*</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {BREAK_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = selectedBreakOption === opt.label;
                        const optIsMeeting = opt.label === 'Meeting';
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setSelectedBreakOption(opt.label);
                              setBreakModalError(null);
                            }}
                            className={cn(
                              "flex items-center gap-2.5 p-3 rounded-2xl border text-left transition-all cursor-pointer",
                              active
                                ? optIsMeeting
                                  ? "bg-blue-600 text-white border-blue-700 shadow-md ring-2 ring-blue-300"
                                  : "bg-amber-500 text-white border-amber-600 shadow-md ring-2 ring-amber-300"
                                : "bg-white/80 hover:bg-amber-50 text-gray-900 border-gray-200 hover:border-amber-300"
                            )}
                          >
                            <div className={cn(
                              "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
                              active ? "bg-white/20 text-white" : optIsMeeting ? "bg-blue-100 text-blue-700" : "bg-amber-100 text-amber-700"
                            )}>
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold truncate">{opt.label}</div>
                              <div className={cn("text-[10px] font-semibold", active ? "text-white/90" : optIsMeeting ? "text-blue-600" : "text-gray-500")}>
                                {opt.hint}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* MOM (Minutes of Meeting) Field when Meeting is selected or active */}
                {isMeeting && (
                  <div className="mb-4 text-left p-3.5 rounded-2xl bg-blue-50/80 border border-blue-200">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-xs font-black uppercase tracking-wider text-blue-950">
                        Meeting MOM (Minutes of Meeting) <span className="text-rose-600">*</span>
                      </label>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 bg-white px-2 py-0.5 rounded-full border border-blue-200">
                        <Mail className="h-3 w-3" />
                        Emailed to Manager
                      </span>
                    </div>
                    <textarea
                      value={meetingMom}
                      onChange={(e) => {
                        setMeetingMom(e.target.value);
                        if (breakModalError) setBreakModalError(null);
                      }}
                      rows={3}
                      placeholder="Write key points discussed, decisions made, and next action items..."
                      className="w-full rounded-xl border border-blue-200 bg-white px-3 py-2 text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <p className="text-[11px] font-semibold text-blue-800/85 mt-1.5">
                      Meeting time is added to your Working Hours, and MOM will be sent via Outlook to your Reporting Manager.
                    </p>
                  </div>
                )}

                {/* Validation / Submission Error */}
                {breakModalError && (
                  <div className="mb-4 flex items-center gap-2 text-left rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{breakModalError}</span>
                  </div>
                )}

                {/* User Info Pill */}
                {userName && (
                  <div className={cn(
                    "flex items-center justify-center gap-3 py-2 px-3.5 rounded-2xl mb-4 transition-all",
                    isSimple
                      ? "bg-white border border-[#E8E5DF]"
                      : "bg-white/40 backdrop-blur-md border border-white/60 shadow-2xs"
                  )}>
                    {userAvatar ? (
                      <img src={userAvatar} alt={userName} className="w-8 h-8 rounded-full object-cover border border-amber-300" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-amber-200 text-amber-900 font-black text-xs flex items-center justify-center border border-amber-400">
                        {userName.substring(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="text-left">
                      <span className="text-xs font-black text-gray-900 block leading-tight">{userName}</span>
                      <span className="text-[10px] font-bold text-gray-500 block leading-tight">
                        {userRole || 'Team Member'} {userDepartment ? `• ${userDepartment}` : ''}
                      </span>
                    </div>
                  </div>
                )}

                {/* Primary Action: Resume Working */}
                <button
                  type="button"
                  onClick={handleResumeWorking}
                  disabled={isResuming}
                  className={cn(
                    "w-full flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-2xl text-white font-black text-sm transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed",
                    isMeeting
                      ? "bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 shadow-[0_10px_30px_rgba(37,99,235,0.35)] border border-blue-400/40"
                      : isSimple
                        ? "bg-emerald-600 hover:bg-emerald-700 shadow-md"
                        : "bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 shadow-[0_10px_30px_rgba(16,185,129,0.35)] border border-emerald-400/40"
                  )}
                >
                  {isResuming ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-white" />
                      <span>{isMeeting ? 'Submitting MOM & Resuming...' : 'Resuming your work...'}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 fill-current" />
                      <span>
                        {isMeeting
                          ? 'Submit MOM & Resume Working'
                          : isAutoBreak && selectedBreakOption
                            ? `Confirm ${selectedBreakOption} & Resume`
                            : 'Resume Working'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>,
            document.body
          )}
        </>
      );
    }

    // 4. STATE: CHECKED OUT (Session Completed)
    if (session.status === 'CHECKED_OUT') {
      return (
        <div className="flex items-center gap-2">
          <div
            className={cn(
              "h-8 px-2.5 rounded-xl flex items-center gap-1.5 border text-xs font-medium",
              isSimple
                ? "bg-[#F5F3ED] border-[#E8E5DF] text-gray-700"
                : isSunrise
                  ? "bg-white/12 border-white/20 text-slate-100 backdrop-blur-md"
                  : "bg-white/10 backdrop-blur-md border border-white/30 text-gray-800 shadow-xs"
            )}
            title="Checked out for today"
          >
            <Check className={cn("h-3.5 w-3.5 font-bold", isSunrise ? "text-emerald-300" : "text-emerald-700")} />
            <span className="hidden sm:inline">Checked Out</span>
            <span className={cn("font-mono text-xs font-bold", isSunrise ? "text-white" : "text-gray-900")}>
              ({formatTime(workSeconds)})
            </span>
          </div>

          <Button
            size="sm"
            variant="ghost"
            onClick={handleCheckIn}
            disabled={isCheckingIn}
            className={cn(
              "h-8 px-2 rounded-xl text-xs font-semibold flex items-center gap-1 border transition-all cursor-pointer",
              isSimple
                ? "bg-white border-[#E8E5DF] text-gray-600 hover:text-gray-900 hover:bg-[#F5F3ED]"
                : isSunrise
                  ? "border-white/25 bg-white/12 hover:bg-white/20 text-white font-bold backdrop-blur-md"
                  : "border border-white/30 bg-white/10 hover:bg-white/25 text-gray-800 font-bold backdrop-blur-md shadow-xs"
            )}
            title="Check In again"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="text-[11px]">Re-Check In</span>
          </Button>
        </div>
      );
    }
    return null;
  };

  const needsIdleSensor = autoBreakEnabled && idleSensorStatus !== 'granted';
  const needsDesktopNotification = autoBreakEnabled && notificationStatus !== 'granted' && notificationStatus !== 'unsupported';
  const isAnyPermissionDenied = autoBreakEnabled && (idleSensorStatus === 'denied' || notificationStatus === 'denied');
  const shouldShowMandatorySensorPopup =
    mounted &&
    initialCheckDone &&
    autoBreakEnabled &&
    idleSensorStatus !== 'checking' &&
    notificationStatus !== 'checking' &&
    (needsIdleSensor || needsDesktopNotification) &&
    session.status !== 'ON_BREAK' &&
    session.status !== 'CHECKED_OUT';

  return (
    <>
      {renderContent()}
      {mounted && idleConfirmPrompt && session.status === 'WORKING' && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[10002] overflow-y-auto bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-300">
          <div
            className={cn(
              "relative w-full max-w-md overflow-hidden rounded-[2.5rem] p-6 sm:p-8 text-center transition-all animate-in zoom-in-95 duration-300 my-auto",
              isSimple
                ? "bg-[#FFFDF9] border border-[#E8E5DF] shadow-2xl text-gray-900"
                : "bg-white/95 backdrop-blur-2xl border-2 border-white/80 shadow-[0_25px_60px_rgba(15,23,42,0.3),inset_0_1px_4px_rgba(255,255,255,0.95)] text-gray-900"
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute -top-24 -left-24 w-48 h-48 bg-amber-400/25 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-emerald-400/20 rounded-full blur-3xl pointer-events-none" />

            <div className="flex flex-col items-center">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-600 flex items-center justify-center mb-4 text-white shadow-lg shadow-amber-500/30 border border-white/60 ring-4 ring-white/50">
                <Clock className="h-8 w-8 text-white stroke-[2.2]" />
              </div>

              <span className="text-[11px] font-black uppercase tracking-widest px-3 py-1 rounded-full mb-2 text-amber-900 bg-amber-100 border border-amber-300">
                {Math.max(1, Math.round(IDLE_CONFIRM_PROMPT_DELAY_MS / 60_000))}-Minute Activity Check
              </span>

              <h2 className="text-2xl font-black text-gray-950 tracking-tight">
                Are You Still Working?
              </h2>

              <p className="text-xs sm:text-sm text-gray-600 mt-2 max-w-sm leading-relaxed">
                No mouse or keyboard activity was detected for <strong>{Math.max(1, Math.round(IDLE_CONFIRM_PROMPT_DELAY_MS / 60_000))} minute{Math.round(IDLE_CONFIRM_PROMPT_DELAY_MS / 60_000) > 1 ? 's' : ''}</strong>. Please confirm below, or an automatic break will start in:
              </p>

              <div className="mt-4 px-5 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 font-mono text-2xl font-black text-amber-900">
                00:{String(idleConfirmRemainingSec).padStart(2, '0')}
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleIdleConfirmYes(false);
                }}
                className="flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-sm shadow-lg shadow-emerald-600/25 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              >
                <Check className="h-4 w-4 stroke-[2.5]" />
                <span>Yes, Working</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleIdleConfirmNo(false);
                }}
                className="flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-black text-sm transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              >
                <Coffee className="h-4 w-4" />
                <span>No, Start Break</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {shouldShowMandatorySensorPopup && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[10001] overflow-y-auto bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-300">
          <div
            className={cn(
              "relative w-full max-w-md overflow-hidden rounded-[2.5rem] p-6 sm:p-8 text-center transition-all animate-in zoom-in-95 duration-300 my-auto",
              isSimple
                ? "bg-[#FFFDF9] border border-[#E8E5DF] shadow-2xl text-gray-900"
                : "bg-white/92 backdrop-blur-2xl border-2 border-white/80 shadow-[0_25px_60px_rgba(15,23,42,0.3),inset_0_1px_4px_rgba(255,255,255,0.95)] text-gray-900"
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute -top-24 -left-24 w-48 h-48 bg-sky-400/25 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-indigo-400/20 rounded-full blur-3xl pointer-events-none" />

            <div className="flex flex-col items-center">
              <div className={cn(
                "w-18 h-18 rounded-2xl flex items-center justify-center mb-4 text-white shadow-lg border border-white/60 ring-4 ring-white/50",
                isAnyPermissionDenied || idleSensorStatus === 'unsupported'
                  ? "bg-gradient-to-tr from-rose-600 to-orange-500 shadow-rose-500/30"
                  : "bg-gradient-to-tr from-sky-600 to-indigo-600 shadow-sky-500/30"
              )}>
                {isAnyPermissionDenied || idleSensorStatus === 'unsupported' ? (
                  <ShieldAlert className="h-9 w-9 text-white stroke-[2.2]" />
                ) : (
                  <ShieldCheck className="h-9 w-9 text-white stroke-[2.2]" />
                )}
              </div>

              <span className={cn(
                "text-[11px] font-black uppercase tracking-widest px-3 py-1 rounded-full mb-2",
                isAnyPermissionDenied || idleSensorStatus === 'unsupported'
                  ? "text-rose-900 bg-rose-100 border border-rose-300"
                  : "text-sky-900 bg-sky-100 border border-sky-300"
              )}>
                Mandatory Permissions Required
              </span>

              <h2 className="text-2xl font-black text-gray-950 tracking-tight">
                {idleSensorStatus === 'unsupported'
                  ? 'Supported Browser Required'
                  : 'Enable Sensor & Notifications'}
              </h2>

              <p className="text-xs sm:text-sm text-gray-600 mt-2 max-w-sm leading-relaxed">
                {idleSensorStatus === 'unsupported'
                  ? 'Activity Sensor (3-min screen-lock & 4-min activity check) requires Google Chrome or Microsoft Edge over HTTPS.'
                  : 'Both Activity Sensor and Desktop Notifications must be enabled so you receive the 4-min "Are you working?" alert even when the portal is minimized.'}
              </p>
            </div>

            {idleSensorStatus !== 'unsupported' && (
              <div className="my-4 space-y-2 text-left">
                <div className={cn(
                  "flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-bold",
                  idleSensorStatus === 'granted'
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : idleSensorStatus === 'denied'
                      ? "bg-rose-50 border-rose-200 text-rose-900"
                      : "bg-amber-50/80 border-amber-200 text-amber-950"
                )}>
                  <span className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 shrink-0" />
                    <span>1. Activity Sensor (Mouse &amp; Keyboard)</span>
                  </span>
                  <span>
                    {idleSensorStatus === 'granted' ? 'Allowed' : idleSensorStatus === 'denied' ? 'Blocked' : 'Required'}
                  </span>
                </div>

                <div className={cn(
                  "flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-bold",
                  notificationStatus === 'granted'
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : notificationStatus === 'denied'
                      ? "bg-rose-50 border-rose-200 text-rose-900"
                      : "bg-amber-50/80 border-amber-200 text-amber-950"
                )}>
                  <span className="flex items-center gap-2">
                    <Bell className="h-4 w-4 shrink-0" />
                    <span>2. Desktop Notifications</span>
                  </span>
                  <span>
                    {notificationStatus === 'granted' ? 'Allowed' : notificationStatus === 'denied' ? 'Blocked' : 'Required'}
                  </span>
                </div>
              </div>
            )}

            {isAnyPermissionDenied && (
              <div className="my-4 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-left text-xs text-rose-950 space-y-1.5">
                <div className="font-black text-rose-800 uppercase tracking-wider text-[10.5px]">
                  How to Allow Permissions in Chrome / Edge:
                </div>
                <p className="font-semibold">1. Click the Tune / Lock icon on the left side of your browser address bar.</p>
                <p className="font-semibold">
                  2. Allow {idleSensorStatus === 'denied' ? <><strong>Your device use</strong>{notificationStatus === 'denied' ? ' and ' : ''}</> : null}
                  {notificationStatus === 'denied' ? <strong>Notifications</strong> : null}.
                </p>
                <p className="font-semibold">3. Click <strong>Check Permission Again</strong> or reload the page.</p>
              </div>
            )}

            {sensorError && (
              <div className="my-3 flex items-center gap-2 text-left rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{sensorError}</span>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2.5">
              {idleSensorStatus !== 'unsupported' && !isAnyPermissionDenied && (needsIdleSensor || needsDesktopNotification) && (
                <button
                  type="button"
                  onClick={() => void handleEnableMandatoryPermissions()}
                  disabled={isEnablingSensor}
                  className="w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-2xl bg-gradient-to-r from-sky-600 via-indigo-600 to-blue-700 hover:from-sky-700 hover:to-indigo-800 text-white font-black text-sm shadow-lg shadow-sky-600/30 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer disabled:opacity-75"
                >
                  {isEnablingSensor ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Waiting for Browser Permission...</span>
                    </>
                  ) : (
                    <>
                      {needsIdleSensor ? <Sparkles className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                      <span>
                        {needsIdleSensor && needsDesktopNotification
                          ? 'Enable Activity Sensor & Notifications'
                          : needsIdleSensor
                            ? 'Enable Activity Sensor'
                            : 'Allow Desktop Notifications'}
                      </span>
                    </>
                  )}
                </button>
              )}

              {(isAnyPermissionDenied || idleSensorStatus === 'unsupported') && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      syncNotificationPermission();
                      void startScreenLockDetector(false);
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 py-3 px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>Check Permission Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="flex items-center justify-center gap-1.5 py-3 px-4 rounded-2xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-xs sm:text-sm border border-gray-200 transition-all cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reload</span>
                  </button>
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-gray-200/70 flex items-center justify-center">
              <button
                type="button"
                onClick={handleSignOut}
                className="text-xs font-semibold text-gray-500 hover:text-rose-600 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                <span>Sign Out / Switch Account</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {mounted && meetingMailBanner && typeof document !== 'undefined' && createPortal(
        <div className="fixed bottom-5 right-5 z-[10000] max-w-md animate-in slide-in-from-bottom-4 duration-300">
          <div
            className={cn(
              "flex items-start gap-2.5 rounded-2xl px-4 py-3 shadow-xl border text-xs font-semibold",
              meetingMailBanner.type === 'success'
                ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                : "bg-amber-50 border-amber-300 text-amber-950"
            )}
          >
            {meetingMailBanner.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-relaxed">{meetingMailBanner.text}</span>
            <button
              type="button"
              onClick={() => setMeetingMailBanner(null)}
              className="text-gray-500 hover:text-gray-800 font-bold px-1 cursor-pointer"
            >
              ×
            </button>
          </div>
        </div>,
        document.body
      )}
      {showCelebration && (
        <MangoCheckInCelebration
          userName={userName || 'Team Member'}
          onClose={handleCloseCelebration}
        />
      )}
    </>
  );
}
