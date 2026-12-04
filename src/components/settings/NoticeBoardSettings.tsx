'use client';

import React, { useState, useEffect } from 'react';
import {
  Megaphone,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  PauseCircle,
  Loader2,
  Save,
  X,
  CalendarClock,
  Clock,
  Calendar,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  formatHhMm12h,
  formatIstDateTimeInput,
  formatIstDisplayDateTime,
  getNoticeScheduleStatus,
  istInputToIso,
  type NoticeLiveStatus,
} from '@/lib/notice-schedule';

interface NoticeItem {
  id: string;
  message: string;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  dailyStartTime: string | null;
  dailyEndTime: string | null;
  createdByName: string | null;
  createdAt: string;
}

const STATUS_BADGE_MAP: Record<NoticeLiveStatus, { label: string; style: string; icon: 'live' | 'upcoming' | 'paused' }> = {
  LIVE: {
    label: 'Running Live',
    style: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    icon: 'live',
  },
  UPCOMING: {
    label: 'Scheduled (Future)',
    style: 'bg-sky-100 text-sky-900 border-sky-300',
    icon: 'upcoming',
  },
  OUTSIDE_WINDOW: {
    label: 'Scheduled (Time Window)',
    style: 'bg-amber-100 text-amber-900 border-amber-300',
    icon: 'upcoming',
  },
  EXPIRED: {
    label: 'Ended',
    style: 'bg-stone-100 text-stone-700 border-stone-300',
    icon: 'paused',
  },
  PAUSED: {
    label: 'Paused',
    style: 'bg-gray-100 text-gray-700 border-gray-300',
    icon: 'paused',
  },
};

export default function NoticeBoardSettings() {
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [newMessage, setNewMessage] = useState('');
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [startsAtInput, setStartsAtInput] = useState('');
  const [endsAtInput, setEndsAtInput] = useState('');
  const [dailyStartInput, setDailyStartInput] = useState('');
  const [dailyEndInput, setDailyEndInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editMessage, setEditMessage] = useState('');
  const [editScheduleEnabled, setEditScheduleEnabled] = useState(false);
  const [editStartsAtInput, setEditStartsAtInput] = useState('');
  const [editEndsAtInput, setEditEndsAtInput] = useState('');
  const [editDailyStartInput, setEditDailyStartInput] = useState('');
  const [editDailyEndInput, setEditDailyEndInput] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/notices?all=true', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { notices?: NoticeItem[] } | null) => {
        if (active && data && Array.isArray(data.notices)) {
          setNotices(data.notices);
        }
      })
      .catch((err) => {
        console.error('Failed to load notices:', err);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const notifyHeaderTicker = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('notice-board-updated'));
    }
  };

  const buildSchedulePayload = (
    enabled: boolean,
    sAt: string,
    eAt: string,
    dStart: string,
    dEnd: string
  ): {
    ok: true;
    startsAt: string | null;
    endsAt: string | null;
    dailyStartTime: string | null;
    dailyEndTime: string | null;
  } | { ok: false; error: string } => {
    if (!enabled) {
      return { ok: true, startsAt: null, endsAt: null, dailyStartTime: null, dailyEndTime: null };
    }
    const startsAt = istInputToIso(sAt);
    const endsAt = istInputToIso(eAt);
    if (startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      return { ok: false, error: 'End Date & Time must be after Start Date & Time.' };
    }
    const cleanDStart = dStart.trim() || null;
    const cleanDEnd = dEnd.trim() || null;
    if (Boolean(cleanDStart) !== Boolean(cleanDEnd)) {
      return { ok: false, error: 'Please select both Daily From Time and To Time.' };
    }
    if (!startsAt && !endsAt && !cleanDStart && !cleanDEnd) {
      return {
        ok: false,
        error: 'Please set a Future Start/End Date & Time or a Daily Time Slot, or choose Permanent.',
      };
    }
    return { ok: true, startsAt, endsAt, dailyStartTime: cleanDStart, dailyEndTime: cleanDEnd };
  };

  const handleAddNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMessage.trim();
    if (!trimmed) {
      setErrorMsg('Please enter a notice message.');
      return;
    }

    const sched = buildSchedulePayload(
      scheduleEnabled,
      startsAtInput,
      endsAtInput,
      dailyStartInput,
      dailyEndInput
    );
    if (!sched.ok) {
      setErrorMsg(sched.error);
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/notices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          isActive: true,
          startsAt: sched.startsAt,
          endsAt: sched.endsAt,
          dailyStartTime: sched.dailyStartTime,
          dailyEndTime: sched.dailyEndTime,
        }),
      });
      const data = (await res.json()) as { notice?: NoticeItem; error?: string };
      if (!res.ok || !data.notice) {
        throw new Error(data.error || 'Failed to add notice');
      }
      setNotices((prev) => [data.notice!, ...prev]);
      setNewMessage('');
      setScheduleEnabled(false);
      setStartsAtInput('');
      setEndsAtInput('');
      setDailyStartInput('');
      setDailyEndInput('');
      notifyHeaderTicker();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add notice');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (notice: NoticeItem) => {
    setBusyId(notice.id);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/notices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: notice.id, isActive: !notice.isActive }),
      });
      const data = (await res.json()) as { notice?: NoticeItem; error?: string };
      if (!res.ok || !data.notice) {
        throw new Error(data.error || 'Failed to update notice');
      }
      setNotices((prev) => prev.map((n) => (n.id === notice.id ? data.notice! : n)));
      notifyHeaderTicker();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update notice');
    } finally {
      setBusyId(null);
    }
  };

  const startEdit = (notice: NoticeItem) => {
    const hasSchedule = Boolean(
      notice.startsAt || notice.endsAt || notice.dailyStartTime || notice.dailyEndTime
    );
    setEditingId(notice.id);
    setEditMessage(notice.message);
    setEditScheduleEnabled(hasSchedule);
    setEditStartsAtInput(formatIstDateTimeInput(notice.startsAt));
    setEditEndsAtInput(formatIstDateTimeInput(notice.endsAt));
    setEditDailyStartInput(notice.dailyStartTime || '');
    setEditDailyEndInput(notice.dailyEndTime || '');
  };

  const handleSaveEdit = async (id: string) => {
    const trimmed = editMessage.trim();
    if (!trimmed) {
      setErrorMsg('Notice message cannot be empty.');
      return;
    }

    const sched = buildSchedulePayload(
      editScheduleEnabled,
      editStartsAtInput,
      editEndsAtInput,
      editDailyStartInput,
      editDailyEndInput
    );
    if (!sched.ok) {
      setErrorMsg(sched.error);
      return;
    }

    setBusyId(id);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/notices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          message: trimmed,
          startsAt: sched.startsAt,
          endsAt: sched.endsAt,
          dailyStartTime: sched.dailyStartTime,
          dailyEndTime: sched.dailyEndTime,
        }),
      });
      const data = (await res.json()) as { notice?: NoticeItem; error?: string };
      if (!res.ok || !data.notice) {
        throw new Error(data.error || 'Failed to update notice');
      }
      setNotices((prev) => prev.map((n) => (n.id === id ? data.notice! : n)));
      setEditingId(null);
      setEditMessage('');
      notifyHeaderTicker();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update notice');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteNotice = async (id: string) => {
    setBusyId(id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/notices?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Failed to delete notice');
      }
      setNotices((prev) => prev.filter((n) => n.id !== id));
      notifyHeaderTicker();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete notice');
    } finally {
      setBusyId(null);
    }
  };

  const liveCount = notices.filter((n) => getNoticeScheduleStatus(n) === 'LIVE').length;
  const scheduledCount = notices.filter((n) => {
    const s = getNoticeScheduleStatus(n);
    return s === 'UPCOMING' || s === 'OUTSIDE_WINDOW';
  }).length;

  return (
    <Card className="glass-card-static border-0 rounded-2xl overflow-hidden">
      <CardHeader className="border-b border-white/20 bg-transparent pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-lg flex items-center gap-2 text-black font-extrabold">
              <Megaphone className="h-5 w-5 text-[#A47148]" />
              <span>Notice Board</span>
            </CardTitle>
            <p className="text-xs text-black/80 font-bold mt-1">
              Publish permanent or scheduled running notices (future dates &amp; daily time slots in IST) for all team members.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            {scheduledCount > 0 && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-sky-100/90 border border-sky-300 text-sky-900 text-xs font-black">
                {scheduledCount} Scheduled
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100/90 border border-amber-300 text-amber-950 text-xs font-black">
              {liveCount} Live {liveCount === 1 ? 'Notice' : 'Notices'}
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-6 space-y-6">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
            {errorMsg}
          </div>
        )}

        {/* Add Notice Form */}
        <form onSubmit={handleAddNotice} className="space-y-4 rounded-2xl bg-white/45 border border-white/70 p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <Input
              type="text"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              maxLength={500}
              placeholder="Write a notice (e.g. Important: Submit daily task reports before 7:00 PM)..."
              className="flex-1 h-11 bg-white/85 border-black/15 text-black font-semibold rounded-xl"
              disabled={isSubmitting}
            />
            <Button
              type="submit"
              disabled={isSubmitting || !newMessage.trim()}
              className="h-11 px-5 rounded-xl bg-[#A47148] hover:bg-[#8B5E3C] text-white font-bold flex items-center gap-2 cursor-pointer shrink-0"
            >
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              <span>{isSubmitting ? 'Saving...' : scheduleEnabled ? 'Schedule Notice' : 'Add Notice'}</span>
            </Button>
          </div>

          {/* Permanent vs Scheduled Mode Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setScheduleEnabled(false);
                setErrorMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                !scheduleEnabled
                  ? 'bg-[#A47148] text-white border-[#A47148] shadow-2xs'
                  : 'bg-white/80 text-black/80 border-black/15 hover:bg-white'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Run Immediately / Permanent
            </button>
            <button
              type="button"
              onClick={() => {
                setScheduleEnabled(true);
                setErrorMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                scheduleEnabled
                  ? 'bg-[#A47148] text-white border-[#A47148] shadow-2xs'
                  : 'bg-white/80 text-black/80 border-black/15 hover:bg-white'
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              Schedule (Future Date / Time Slot)
            </button>
          </div>

          {scheduleEnabled && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-black/10">
              {/* Future Start & End Date-Time */}
              <div className="rounded-xl bg-white/75 border border-black/10 p-3 space-y-2.5">
                <p className="text-xs font-extrabold text-black flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-[#A47148]" />
                  Future Date &amp; Time Range (IST - Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-black/75">Start From (Date &amp; Time)</label>
                    <Input
                      type="datetime-local"
                      value={startsAtInput}
                      onChange={(e) => setStartsAtInput(e.target.value)}
                      className="h-9 bg-white text-xs font-semibold text-black rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-black/75">End At (Date &amp; Time)</label>
                    <Input
                      type="datetime-local"
                      value={endsAtInput}
                      onChange={(e) => setEndsAtInput(e.target.value)}
                      className="h-9 bg-white text-xs font-semibold text-black rounded-lg"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-black/60 font-medium">
                  Set a future Start date to auto-launch later, and/or End date to auto-stop.
                </p>
              </div>

              {/* Daily Time Window (From Time -> To Time) */}
              <div className="rounded-xl bg-white/75 border border-black/10 p-3 space-y-2.5">
                <p className="text-xs font-extrabold text-black flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#A47148]" />
                  Daily Active Time Slot (Kis Time Se Kis Time Tk)
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-black/75">From Time (IST)</label>
                    <Input
                      type="time"
                      value={dailyStartInput}
                      onChange={(e) => setDailyStartInput(e.target.value)}
                      className="h-9 bg-white text-xs font-semibold text-black rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-black/75">To Time (IST)</label>
                    <Input
                      type="time"
                      value={dailyEndInput}
                      onChange={(e) => setDailyEndInput(e.target.value)}
                      className="h-9 bg-white text-xs font-semibold text-black rounded-lg"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-black/60 font-medium">
                  Optional: Only show the notice between these exact hours each active day.
                </p>
              </div>
            </div>
          )}
        </form>

        {/* Notices List */}
        {isLoading ? (
          <div className="py-8 text-center text-xs font-bold text-black/60 flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading notices...
          </div>
        ) : notices.length === 0 ? (
          <div className="py-10 text-center rounded-2xl bg-white/40 border border-dashed border-black/20 text-xs font-bold text-black/70">
            No notices added yet. Add or schedule a notice above to display it in the top header.
          </div>
        ) : (
          <div className="space-y-3">
            {notices.map((notice) => {
              const isEditing = editingId === notice.id;
              const isBusy = busyId === notice.id;
              const liveStatus = getNoticeScheduleStatus(notice);
              const badge = STATUS_BADGE_MAP[liveStatus];
              const hasAnySchedule = Boolean(
                notice.startsAt || notice.endsAt || notice.dailyStartTime || notice.dailyEndTime
              );

              return (
                <div
                  key={notice.id}
                  className="p-4 rounded-2xl bg-white/65 border border-white/80 shadow-xs flex flex-col gap-3"
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <Input
                          type="text"
                          value={editMessage}
                          onChange={(e) => setEditMessage(e.target.value)}
                          maxLength={500}
                          className="flex-1 h-9 bg-white text-xs font-semibold text-black rounded-lg"
                          disabled={isBusy}
                        />
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleSaveEdit(notice.id)}
                            disabled={isBusy}
                            className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                          >
                            <Save className="h-3.5 w-3.5 mr-1" /> Save
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingId(null);
                              setEditMessage('');
                            }}
                            className="h-9 px-2.5 rounded-lg text-xs cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditScheduleEnabled(false)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            !editScheduleEnabled
                              ? 'bg-[#A47148] text-white border-[#A47148]'
                              : 'bg-white text-black/75 border-black/15'
                          }`}
                        >
                          Permanent
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditScheduleEnabled(true)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            editScheduleEnabled
                              ? 'bg-[#A47148] text-white border-[#A47148]'
                              : 'bg-white text-black/75 border-black/15'
                          }`}
                        >
                          Scheduled
                        </button>
                      </div>

                      {editScheduleEnabled && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-black/70">Start From (IST)</label>
                            <Input
                              type="datetime-local"
                              value={editStartsAtInput}
                              onChange={(e) => setEditStartsAtInput(e.target.value)}
                              className="h-8 bg-white text-[11px] font-semibold"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-black/70">End At (IST)</label>
                            <Input
                              type="datetime-local"
                              value={editEndsAtInput}
                              onChange={(e) => setEditEndsAtInput(e.target.value)}
                              className="h-8 bg-white text-[11px] font-semibold"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-black/70">From Time (IST)</label>
                            <Input
                              type="time"
                              value={editDailyStartInput}
                              onChange={(e) => setEditDailyStartInput(e.target.value)}
                              className="h-8 bg-white text-[11px] font-semibold"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-black/70">To Time (IST)</label>
                            <Input
                              type="time"
                              value={editDailyEndInput}
                              onChange={(e) => setEditDailyEndInput(e.target.value)}
                              className="h-8 bg-white text-[11px] font-semibold"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${badge.style}`}
                          >
                            {badge.icon === 'live' ? (
                              <CheckCircle2 className="h-3 w-3 text-emerald-700" />
                            ) : badge.icon === 'upcoming' ? (
                              <CalendarClock className="h-3 w-3" />
                            ) : (
                              <PauseCircle className="h-3 w-3 text-gray-600" />
                            )}
                            {badge.label}
                          </span>
                          <span className="text-[11px] font-semibold text-black/60">
                            By {notice.createdByName || 'Admin'}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-black mt-1.5 break-words">{notice.message}</p>

                        {hasAnySchedule ? (
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#6E491E]">
                            {notice.startsAt && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5">
                                <Calendar className="h-3 w-3 text-[#A47148]" />
                                Starts: {formatIstDisplayDateTime(notice.startsAt)}
                              </span>
                            )}
                            {notice.endsAt && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5">
                                <Calendar className="h-3 w-3 text-[#A47148]" />
                                Ends: {formatIstDisplayDateTime(notice.endsAt)}
                              </span>
                            )}
                            {notice.dailyStartTime && notice.dailyEndTime && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 border border-sky-200 text-sky-900 px-2 py-0.5">
                                <Clock className="h-3 w-3 text-sky-700" />
                                Daily: {formatHhMm12h(notice.dailyStartTime)} – {formatHhMm12h(notice.dailyEndTime)} IST
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="mt-1.5 text-[11px] font-semibold text-black/50">
                            Permanent notice (runs continuously while active)
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleToggleActive(notice)}
                          className="h-8 px-3 rounded-xl text-xs font-bold bg-white/80 hover:bg-white cursor-pointer"
                        >
                          {notice.isActive ? 'Pause' : 'Activate'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => startEdit(notice)}
                          className="h-8 px-2.5 rounded-xl bg-white/80 hover:bg-white cursor-pointer"
                          title="Edit Notice & Schedule"
                        >
                          <Edit2 className="h-3.5 w-3.5 text-amber-800" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleDeleteNotice(notice.id)}
                          className="h-8 px-2.5 rounded-xl bg-white/80 hover:bg-rose-50 text-rose-600 border-rose-200 cursor-pointer"
                          title="Delete Notice"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
