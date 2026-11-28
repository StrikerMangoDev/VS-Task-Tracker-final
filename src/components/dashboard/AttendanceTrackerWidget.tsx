'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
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
  X 
} from 'lucide-react';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import MangoCheckInCelebration from './MangoCheckInCelebration';

export type AttendanceStatus = 'IDLE' | 'WORKING' | 'ON_BREAK' | 'CHECKED_OUT';

export interface BreakRecord {
  type: string;
  startTime: number;
  endTime?: number;
  durationSeconds?: number;
}

export interface AttendanceSession {
  date: string;
  status: AttendanceStatus;
  checkInTime: number | null;
  checkOutTime: number | null;
  currentBreak: {
    type: string;
    startTime: number;
  } | null;
  breaks: BreakRecord[];
}

interface AttendanceTrackerWidgetProps {
  userId?: string;
  userName?: string;
  userRole?: string;
  userDepartment?: string | null;
  userAvatar?: string | null;
}

const getStorageKey = (uid?: string) => uid ? `vastu_attendance_live_session_${uid}` : 'vastu_attendance_live_session';

const BREAK_OPTIONS = [
  { id: 'lunch', label: 'Lunch Break', icon: Utensils, hint: '45-60 min' },
  { id: 'tea', label: 'Tea Break', icon: Coffee, hint: '15 min' },
  { id: 'short', label: 'Short Break', icon: Clock, hint: '5-10 min' },
];

export function AttendanceTrackerWidget({ 
  userId,
  userName,
  userRole,
  userDepartment,
  userAvatar
}: AttendanceTrackerWidgetProps) {
  const { isSimple } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [initialCheckDone, setInitialCheckDone] = useState(false);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [isStartingBreak, setIsStartingBreak] = useState(false);
  const [isResuming, setIsResuming] = useState(false);
  const [sundayDismissed, setSundayDismissed] = useState(false);
  const [modalDismissed, setModalDismissed] = useState(false);
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  const [showCelebration, setShowCelebration] = useState(false);

  const handleCloseCelebration = useCallback(() => {
    setShowCelebration(false);
  }, []);

  const [session, setSession] = useState<AttendanceSession>({
    date: format(new Date(), 'yyyy-MM-dd'),
    status: 'IDLE',
    checkInTime: null,
    checkOutTime: null,
    currentBreak: null,
    breaks: [],
  });

  const sessionRef = useRef<AttendanceSession>(session);
  const isCheckingInRef = useRef(false);
  const isBreakActionRef = useRef(false);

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
      const res = await fetch(`/api/attendance?date=${todayDate}&userId=${uid}&_t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (!res.ok) {
        console.warn(`Failed to verify attendance session from DB (status: ${res.status})`);
        return;
      }
      const data = await res.json();
      if (!data || !Array.isArray(data.attendances)) {
        return;
      }
      const rec = data.attendances[0];

      if (rec && rec.checkInTime && rec.status !== 'ABSENT') {
        const cTime = new Date(rec.checkInTime).getTime();
        let coTime = rec.checkOutTime ? new Date(rec.checkOutTime).getTime() : null;
        let cb = rec.currentBreakType && rec.currentBreakStart ? {
          type: rec.currentBreakType,
          startTime: new Date(rec.currentBreakStart).getTime()
        } : null;
        const brs: BreakRecord[] = Array.isArray(rec.breaks) ? rec.breaks.map((b: { type: string; startTime: string | number; endTime?: string | number; durationSeconds?: number }) => ({
          type: b.type,
          startTime: typeof b.startTime === 'string' ? new Date(b.startTime).getTime() : Number(b.startTime),
          endTime: b.endTime ? (typeof b.endTime === 'string' ? new Date(b.endTime).getTime() : Number(b.endTime)) : undefined,
          durationSeconds: b.durationSeconds || 0
        })) : [];

        // Auto check-out at 7:10 PM (19:10) rule for unstamped records
        const autoCheckoutMs = new Date(`${todayDate}T19:10:00`).getTime();
        const now = Date.now();
        const isPastOrExpired = todayDate < format(new Date(), 'yyyy-MM-dd') || now >= autoCheckoutMs;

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
          checkOutTime: coTime,
          currentBreak: cb,
          breaks: brs
        };
        sessionRef.current = dbSession;
        setSession(dbSession);
        setCheckInError(null);
        try {
          localStorage.setItem(key, JSON.stringify(dbSession));
        } catch {}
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
        } catch {}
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
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const storageKey = getStorageKey(userId);

    // Clean up old legacy non-user-scoped key to avoid pollution across different accounts
    try {
      localStorage.removeItem('vastu_attendance_live_session');
    } catch {}

    // 1. Check user-scoped localStorage first for instant hydration
    let localRestored = false;
    try {
      if (userId) {
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const parsed: AttendanceSession = JSON.parse(saved);
          if (parsed.date === todayStr && parsed.status && parsed.status !== 'IDLE') {
            const autoCheckoutMs = new Date(`${todayStr}T19:10:00`).getTime();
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

      const todayStr = format(new Date(), 'yyyy-MM-dd');
      const storageKey = getStorageKey(userId);
      refreshUserSessionFromDb(userId, todayStr, storageKey);
    };

    window.addEventListener('attendance-session-updated', handleSessionUpdateEvent as EventListener);

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('vastu-attendance-sync');
      channel.onmessage = (event: MessageEvent<{ type?: string; userId?: string }>) => {
        if (event.data?.type === 'ATTENDANCE_UPDATED' && (!event.data.userId || event.data.userId === userId)) {
          const todayStr = format(new Date(), 'yyyy-MM-dd');
          const storageKey = getStorageKey(userId);
          refreshUserSessionFromDb(userId, todayStr, storageKey);
        }
      };
    } catch {}

    return () => {
      window.removeEventListener('attendance-session-updated', handleSessionUpdateEvent as EventListener);
      channel?.close();
    };
  }, [userId]);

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
    attendance?: { userId?: string; checkInTime?: string | null };
    updatedTasks?: Array<{ id: string; status: string; startedAt: string | null; timeSpent: number; description: string | null }>;
    error?: string;
  }> => {
    if (!userId) {
      return { ok: false, error: 'User session not found. Please refresh and log in again.' };
    }
    const todayDateStr = format(new Date(), 'yyyy-MM-dd');
    let lastError = 'Failed to sync attendance. Please check your internet connection and try again.';

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch('/api/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId,
            date: todayDateStr,
            ...payload
          })
        });

        let data: {
          attendance?: { userId?: string; checkInTime?: string | null };
          updatedTasks?: Array<{ id: string; status: string; startedAt: string | null; timeSpent: number; description: string | null }>;
          error?: string;
        } | null = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }

        if (!res.ok) {
          if (res.status === 401) {
            return { ok: false, error: 'Your login session expired. Please sign in again and check in.' };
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
            bc.postMessage({ type: 'ATTENDANCE_UPDATED', userId, date: todayDateStr });
            bc.close();
          } catch {}
        }

        return { ok: true, attendance: data.attendance, updatedTasks: data.updatedTasks };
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

    const interval = setInterval(() => {
      const now = Date.now();
      setCurrentTime(new Date());
      const todayDateStr = format(new Date(), 'yyyy-MM-dd');
      const sessionDate = session.date || todayDateStr;
      const autoCheckoutMs = new Date(`${sessionDate}T19:10:00`).getTime();

      // Auto Check-Out at 7:10 PM (19:10) rule for unstamped active sessions
      if ((session.status === 'WORKING' || session.status === 'ON_BREAK') && session.checkInTime && now >= autoCheckoutMs) {
        const inTimeMs = Number(session.checkInTime);
        const effectiveOutMs = Math.max(inTimeMs, autoCheckoutMs);
        const updatedBreaks = [...session.breaks];

        if (session.status === 'ON_BREAK' && session.currentBreak) {
          const bStart = Number(session.currentBreak.startTime) || effectiveOutMs;
          const cappedEnd = Math.min(now, effectiveOutMs);
          const dur = Math.max(0, Math.floor((cappedEnd - bStart) / 1000));
          updatedBreaks.push({
            type: session.currentBreak.type || 'Break',
            startTime: bStart,
            endTime: cappedEnd,
            durationSeconds: dur
          });
        }

        const autoSession: AttendanceSession = {
          ...session,
          status: 'CHECKED_OUT',
          checkOutTime: effectiveOutMs,
          currentBreak: null,
          breaks: updatedBreaks,
        };

        updateSession(autoSession);

        const totalBreaksSec = updatedBreaks.reduce((acc, b) => acc + (b.durationSeconds || 0), 0);
        const actualWorkSec = Math.max(0, Math.floor((effectiveOutMs - inTimeMs) / 1000) - totalBreaksSec);
        setWorkSeconds(actualWorkSec);
        setBreakSeconds(0);

        syncAttendanceToApi({
          action: 'CHECK_OUT',
          status: actualWorkSec >= 6.5 * 3600 ? 'PRESENT' : 'HALF_DAY',
          checkInTime: new Date(inTimeMs).toISOString(),
          checkOutTime: new Date(effectiveOutMs).toISOString(),
          breaks: updatedBreaks,
          note: 'Auto checked out at 07:10 PM'
        });
        return;
      }

      if (session.status === 'WORKING' && session.checkInTime) {
        const totalPastBreaksSec = session.breaks.reduce(
          (acc, b) => acc + (b.durationSeconds || 0),
          0
        );
        const totalElapsed = Math.floor((now - session.checkInTime) / 1000);
        const activeWork = Math.max(0, totalElapsed - totalPastBreaksSec);
        setWorkSeconds(activeWork);
      } else if (session.status === 'ON_BREAK' && session.currentBreak && session.checkInTime) {
        // Work timer is frozen at the moment break started
        const totalPastBreaksSec = session.breaks.reduce(
          (acc, b) => acc + (b.durationSeconds || 0),
          0
        );
        const elapsedAtBreakStart = Math.floor(
          (session.currentBreak.startTime - session.checkInTime) / 1000
        );
        const frozenWork = Math.max(0, elapsedAtBreakStart - totalPastBreaksSec);
        setWorkSeconds(frozenWork);

        // Break elapsed timer ticks
        const currentBreakElapsed = Math.max(
          0,
          Math.floor((now - session.currentBreak.startTime) / 1000)
        );
        setBreakSeconds(currentBreakElapsed);
      } else if (session.status === 'CHECKED_OUT' && session.checkInTime && session.checkOutTime) {
        const totalPastBreaksSec = session.breaks.reduce(
          (acc, b) => acc + (b.durationSeconds || 0),
          0
        );
        const totalElapsed = Math.floor(
          (session.checkOutTime - session.checkInTime) / 1000
        );
        const finalWork = Math.max(0, totalElapsed - totalPastBreaksSec);
        setWorkSeconds(finalWork);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [mounted, session]);

  // Format seconds into HH:MM:SS
  const formatTime = (totalSec: number) => {
    const hours = Math.floor(totalSec / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  };

  // Actions
  const handleCheckIn = async () => {
    if (isCheckingInRef.current || isCheckingIn) return;
    isCheckingInRef.current = true;
    setIsCheckingIn(true);
    setCheckInError(null);
    try {
      const now = Date.now();
      const todayStr = format(new Date(), 'yyyy-MM-dd');

      // Wait for database confirmation before updating localStorage or showing celebration
      const result = await syncAttendanceToApi({
        action: 'CHECK_IN',
        status: 'PRESENT',
        checkInTime: new Date(now).toISOString(),
        note: 'Checked in via portal header timer'
      });

      if (!result.ok || !result.attendance) {
        const errMsg = result.error || 'Could not save check-in. Please try again.';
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

      const nextSession: AttendanceSession = {
        date: todayStr,
        status: 'WORKING',
        checkInTime: isNaN(confirmedCheckInMs) ? now : confirmedCheckInMs,
        checkOutTime: null,
        currentBreak: null,
        breaks: [],
      };

      updateSession(nextSession);
      setShowCelebration(true);
    } catch (err) {
      console.error('Error during check in:', err);
      const errMsg = 'Unexpected error while checking in. Please try again.';
      setCheckInError(errMsg);
      if (sessionRef.current.status === 'IDLE') {
        setModalDismissed(false);
      }
    } finally {
      isCheckingInRef.current = false;
      setIsCheckingIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    window.location.href = '/login';
  };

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
        }
        return;
      }

      const nextSession: AttendanceSession = {
        ...sessionRef.current,
        status: 'ON_BREAK',
        currentBreak: {
          type: breakLabel,
          startTime: now,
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

  const handleResumeWorking = async () => {
    if (session.status !== 'ON_BREAK' || !session.currentBreak || isBreakActionRef.current) return;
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
        type: session.currentBreak.type || 'Break',
        startTime: breakStartTime,
        endTime: now,
        durationSeconds: duration,
      };

      const nextBreaks = [...session.breaks, completedBreak];

      const result = await syncAttendanceToApi({
        action: 'END_BREAK',
        status: 'PRESENT',
        checkInTime: session.checkInTime ? new Date(session.checkInTime).toISOString() : undefined,
        currentBreakType: null,
        currentBreakStart: null,
        breaks: nextBreaks
      });

      if (!result.ok) {
        if (typeof window !== 'undefined') {
          window.alert(result.error || 'Failed to resume work. Please try again.');
        }
        return;
      }

      const nextSession: AttendanceSession = {
        ...sessionRef.current,
        status: 'WORKING',
        currentBreak: null,
        breaks: nextBreaks,
      };

      updateSession(nextSession);
      setBreakSeconds(0);
    } catch (err) {
      console.error('Error resuming work:', err);
      if (typeof window !== 'undefined') {
        window.alert('Failed to resume work. Please try again.');
      }
    } finally {
      isBreakActionRef.current = false;
      setIsResuming(false);
    }
  };

  const handleCheckOut = async () => {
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
    const totalBreaksSec = updatedBreaks.reduce((acc, b) => acc + (b.durationSeconds || 0), 0);
    const totalWorkingSec = Math.max(0, Math.floor((now - checkInMs) / 1000) - totalBreaksSec);
    const checkoutStatus = totalWorkingSec >= 6.5 * 3600 ? 'PRESENT' : 'HALF_DAY';

    const checkInIso = session.checkInTime && !isNaN(new Date(session.checkInTime).getTime())
      ? new Date(session.checkInTime).toISOString()
      : undefined;

    // Sync to backend API; rollback if DB fails
    const result = await syncAttendanceToApi({
      action: 'CHECK_OUT',
      status: checkoutStatus,
      checkInTime: checkInIso,
      checkOutTime: new Date(now).toISOString(),
      currentBreakType: null,
      currentBreakStart: null,
      breaks: updatedBreaks
    });
    if (!result.ok) {
      updateSession(prevSession);
      if (typeof window !== 'undefined') {
        window.alert(result.error || 'Check-out failed. Please try again.');
      }
    }
  };

  if (!mounted) {
    return null;
  }

  const isSunday = new Date().getDay() === 0;
  const isHolidayModeActive = isSunday && sundayDismissed;
  const shouldShowCheckInModal = mounted && initialCheckDone && session.status === 'IDLE' && !isHolidayModeActive && !modalDismissed;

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
            onClick={() => setModalDismissed(true)}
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
              {/* Close Button (✕) */}
              <button
                type="button"
                onClick={() => setModalDismissed(true)}
                className="absolute top-4 right-4 sm:top-5 sm:right-5 p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-black/5 transition-colors cursor-pointer z-20"
                aria-label="Close"
                title="Close"
              >
                <X className="h-5 w-5" />
              </button>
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
                      <span>Checking you in...</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="h-4 w-4" />
                      <span>Check In & Start Working</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isSunday) setSundayDismissed(true);
                    setModalDismissed(true);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-gray-700 hover:text-gray-900 bg-black/5 hover:bg-black/10 border border-black/5 transition-colors cursor-pointer"
                >
                  {isSunday ? '🏖️ Continue in Holiday Mode (View Only)' : 'Remind Me Later / View Portal'}
                </button>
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
              : "bg-white/10 backdrop-blur-md border-white/30 text-gray-900 shadow-xs"
          )}
          title="Active Working Time"
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <span className="font-mono font-bold tracking-tight text-emerald-800 text-xs sm:text-[13px]">
            {formatTime(workSeconds)}
          </span>
        </div>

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
                : "bg-white/10 hover:bg-white/25 border border-white/30 text-amber-950 font-bold backdrop-blur-md shadow-xs"
            )}
            title="Take a Break (Lunch, Tea, etc.)"
          >
            {isStartingBreak ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-700" />
            ) : (
              <Coffee className="h-3.5 w-3.5 text-amber-700" />
            )}
            <span className="hidden sm:inline">{isStartingBreak ? 'Starting...' : 'Break'}</span>
            <ChevronDown className={cn("h-3 w-3 text-amber-800 transition-transform", breakMenuOpen && "rotate-180")} />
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
            onClick={() => setConfirmCheckOutOpen(!confirmCheckOutOpen)}
            className={cn(
              "h-8 px-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all cursor-pointer",
              isSimple
                ? "bg-white border-[#E8E5DF] text-red-600 hover:bg-red-50 hover:border-red-200"
                : "bg-white/10 hover:bg-white/25 border border-white/30 text-red-700 font-bold backdrop-blur-md shadow-xs"
            )}
            title="Check Out for today"
          >
            <LogOut className="h-3.5 w-3.5 text-red-600" />
            <span className="hidden sm:inline">Check Out</span>
          </Button>

          {/* Confirm Check Out Popover */}
          {confirmCheckOutOpen && (
            <div
              className={cn(
                "absolute top-full mt-1.5 right-0 w-60 rounded-xl border shadow-xl p-3 z-50 animate-in fade-in-0 zoom-in-95",
                isSimple
                  ? "bg-white border-[#E8E5DF]"
                  : "bg-white/80 backdrop-blur-xl border border-white/60 shadow-xl"
              )}
            >
              <h4 className="text-xs font-bold text-gray-900 mb-1">Confirm Check Out?</h4>
              <p className="text-[11px] text-gray-500 mb-3 leading-relaxed">
                Total work time today: <strong className="text-gray-800">{formatTime(workSeconds)}</strong>.
              </p>
              <div className="flex items-center justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmCheckOutOpen(false)}
                  className="h-7 px-2 text-xs text-gray-600 hover:bg-gray-100 rounded-lg"
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={handleCheckOut}
                  className="h-7 px-2.5 text-xs font-bold bg-red-600 hover:bg-red-700 text-white rounded-lg shadow-xs"
                >
                  Check Out
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 3. STATE: ON BREAK (Timer Paused, Break Timer running, "Resume Working" button & blocking modal)
  if (session.status === 'ON_BREAK') {
    const breakType = session.currentBreak?.type || 'Break';
    const isLunch = breakType.toLowerCase().includes('lunch');
    const isTea = breakType.toLowerCase().includes('tea');

    return (
      <>
        <div className="flex items-center gap-2">
          {/* Break Status Pill - 90% Transparent */}
          <div
            className={cn(
              "h-8 px-2.5 rounded-xl flex items-center gap-2 border text-xs font-semibold select-none",
              isSimple
                ? "bg-[#FFFDF7] border-[#F0ECE4] text-amber-900 shadow-2xs"
                : "bg-white/10 backdrop-blur-md border-white/30 text-amber-950 shadow-xs"
            )}
            title={`Currently on ${breakType}. Work timer is paused.`}
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
            </span>
            <span className="font-bold text-amber-950">
              {breakType}
            </span>
            <span className="font-mono text-[11px] text-amber-900 bg-amber-100/40 px-1.5 py-0.5 rounded-md font-bold">
              {formatTime(breakSeconds)}
            </span>
          </div>

          {/* Resume Working Button - 90% Transparent */}
          <Button
            size="sm"
            onClick={handleResumeWorking}
            disabled={isResuming}
            className={cn(
              "h-8 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer",
              isSimple
                ? "bg-[#DE5B49] hover:bg-[#C84A35] text-white"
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

        {/* Blocking Pop-Up Modal while On Break */}
        {mounted && typeof document !== 'undefined' && createPortal(
          <div className="fixed inset-0 z-[9999] overflow-y-auto bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-300">
            <div 
              className={cn(
                "relative w-full max-w-lg overflow-hidden rounded-[2.5rem] p-6 sm:p-8 text-center transition-all animate-in zoom-in-95 duration-300 my-auto",
                isSimple
                  ? "bg-[#FFFDF9] border border-[#E8E5DF] shadow-2xl text-gray-900"
                  : "bg-white/85 backdrop-blur-2xl border-2 border-white/80 shadow-[0_25px_60px_rgba(76,63,184,0.22),inset_0_1px_4px_rgba(255,255,255,0.95)] text-gray-900"
              )}
              onClick={(e) => e.stopPropagation()}
            >
            {/* Ambient background glow */}
            <div className="absolute -top-24 -left-24 w-48 h-48 bg-amber-400/25 rounded-full blur-3xl pointer-events-none" />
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
                    isSimple
                      ? "bg-gradient-to-tr from-amber-500 to-amber-400 shadow-md"
                      : "bg-gradient-to-tr from-amber-500 to-amber-400 shadow-lg shadow-amber-500/30 border border-white/60 ring-4 ring-white/50"
                  )}>
                    {isTea ? (
                      <Coffee className="h-9 w-9 text-white drop-shadow stroke-[2.3]" />
                    ) : (
                      <Clock className="h-9 w-9 text-white drop-shadow stroke-[2.3]" />
                    )}
                  </div>
                )}
                <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-4 w-4 bg-amber-500 border-2 border-white shadow-xs"></span>
                </span>
              </div>

              <span className={cn(
                "text-[11px] font-black uppercase tracking-widest px-3 py-1 rounded-full mb-2",
                isSimple 
                  ? "text-amber-800 bg-amber-100/80 border border-amber-300/50"
                  : "text-amber-950 bg-amber-500/15 backdrop-blur-md border border-amber-400/40 shadow-2xs"
              )}>
                Currently On Break • {breakType}
              </span>

              <h2 className="text-2xl font-black text-gray-950 tracking-tight">
                Work Timer Paused
              </h2>

              <p className="text-xs sm:text-sm text-gray-600 mt-1.5 max-w-sm">
                You are currently on {breakType.toLowerCase()}. Work portal access and task updating are locked while on break. Click below to resume your work.
              </p>
            </div>

            {/* Live Break Elapsed Timer Card */}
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
                <span>Break Duration Elapsed</span>
              </div>

              <div className="text-3xl sm:text-4xl font-mono font-black text-amber-950 tracking-tight">
                {formatTime(breakSeconds)}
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
                isSimple
                  ? "bg-emerald-600 hover:bg-emerald-700 shadow-md"
                  : "bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 shadow-[0_10px_30px_rgba(16,185,129,0.35)] border border-emerald-400/40"
              )}
            >
              {isResuming ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-white" />
                  <span>Resuming your work...</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  <span>Resume Working</span>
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
              : "bg-white/10 backdrop-blur-md border border-white/30 text-gray-800 shadow-xs"
          )}
          title="Checked out for today"
        >
          <Check className="h-3.5 w-3.5 text-emerald-700 font-bold" />
          <span className="hidden sm:inline">Checked Out</span>
          <span className="font-mono text-xs font-bold text-gray-900">
            ({formatTime(workSeconds)})
          </span>
        </div>

        <Button
          size="sm"
          variant="ghost"
          onClick={handleCheckIn}
          disabled={isCheckingIn}
          className={cn(
            "h-8 px-2 rounded-xl text-xs font-semibold flex items-center gap-1 border transition-all text-gray-600 hover:text-gray-900 cursor-pointer",
            isSimple
              ? "bg-white border-[#E8E5DF] hover:bg-[#F5F3ED]"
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

  return (
    <>
      {renderContent()}
      {showCelebration && (
        <MangoCheckInCelebration
          userName={userName || 'Team Member'}
          onClose={handleCloseCelebration}
        />
      )}
    </>
  );
}
