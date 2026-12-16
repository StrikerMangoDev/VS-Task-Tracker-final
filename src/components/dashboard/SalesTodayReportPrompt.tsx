'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  PhoneCall,
  IndianRupee,
  ClipboardList,
  Lock,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

interface PendingSalesTask {
  id: string;
  title: string;
  status: string;
  callReached: number;
  amountReached: number;
  remark: string;
}

interface PendingApiResponse {
  hasTask: boolean;
  pending: boolean;
  isMandatoryTime: boolean;
  todayDate: string;
  msUntilPrompt: number;
  task: PendingSalesTask | null;
}

/**
 * Global mandatory popup for Sales team members at/after 06:45 PM IST daily.
 * Blocks dismissal until today's "Today Report" (Call Reached & Amount Reached) is filled and saved.
 */
export default function SalesTodayReportPrompt({ userId }: { userId: string }) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [pendingTask, setPendingTask] = useState<PendingSalesTask | null>(null);
  const [todayDate, setTodayDate] = useState('');

  const [callReached, setCallReached] = useState('');
  const [amountReached, setAmountReached] = useState('');
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notifiedDateRef = useRef<string | null>(null);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const checkPendingReport = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await fetch(`/api/tasks/sales-today-report/pending?_t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as PendingApiResponse;

      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      if (!data.pending || !data.task) {
        setOpen(false);
        setPendingTask(null);
        return;
      }

      setPendingTask(data.task);
      setTodayDate(data.todayDate);

      if (data.isMandatoryTime) {
        setOpen(true);
        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          notifiedDateRef.current !== data.todayDate
        ) {
          notifiedDateRef.current = data.todayDate;
          try {
            new Notification('Sales Today Report Mandatory (06:45 PM)', {
              body: 'Please fill & save your Call Reached and Amount Reached for today.',
              icon: '/mango-tree-v3.png',
              requireInteraction: true,
            });
          } catch {}
        }
      } else {
        setOpen(false);
        const waitMs = Math.max(1000, Math.min(data.msUntilPrompt + 500, 2_147_483_000));
        timerRef.current = setTimeout(() => {
          checkPendingReport();
        }, waitMs);
      }
    } catch {
      // ignore transient polling failure
    }
  }, [userId]);

  useEffect(() => {
    checkPendingReport();

    const interval = setInterval(checkPendingReport, 30_000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        checkPendingReport();
      }
    };
    const onSaved = () => {
      setOpen(false);
      setPendingTask(null);
      setCallReached('');
      setAmountReached('');
      setRemark('');
      setError(null);
      checkPendingReport();
    };

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    window.addEventListener('sales-today-report-saved', onSaved);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.removeEventListener('sales-today-report-saved', onSaved);
    };
  }, [checkPendingReport]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTask) return;
    setError(null);

    if (callReached.trim() === '' || amountReached.trim() === '') {
      setError('Both Call Reached and Amount Reached (₹) are mandatory.');
      return;
    }

    const callsNum = parseInt(callReached, 10);
    const amountNum = parseInt(amountReached, 10);
    if (Number.isNaN(callsNum) || callsNum < 0 || Number.isNaN(amountNum) || amountNum < 0) {
      setError('Please enter valid non-negative numbers for Calls and Amount.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(pendingTask.id)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SAVE_ACHIEVED',
          achieved: String(callsNum),
          callAchieved: String(callsNum),
          amountAchieved: String(amountNum),
          remark: remark.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save Today Report');
      }

      setOpen(false);
      setPendingTask(null);
      setCallReached('');
      setAmountReached('');
      setRemark('');
      setError(null);

      window.dispatchEvent(
        new CustomEvent('sales-today-report-saved', { detail: data.task })
      );
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save Today Report');
    } finally {
      setSaving(false);
    }
  };

  if (!mounted || !open || !pendingTask) return null;

  const formattedDate = /^\d{4}-\d{2}-\d{2}$/.test(todayDate)
    ? `${todayDate.slice(8, 10)}-${todayDate.slice(5, 7)}-${todayDate.slice(0, 4)}`
    : todayDate;

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mandatory-sales-report-title"
    >
      <div className="w-full max-w-lg rounded-3xl bg-[#FFFDF8] border-2 border-[#D4AF37]/60 shadow-[0_24px_70px_rgba(0,0,0,0.35)] p-6 sm:p-7 space-y-5 text-gray-900">
        <div className="flex items-start justify-between gap-3 border-b border-amber-200/80 pb-4">
          <div className="flex items-start gap-3">
            <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-[#D4AF37] to-[#A47148] text-white flex items-center justify-center shadow-sm shrink-0">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 id="mandatory-sales-report-title" className="text-lg font-black text-gray-900">
                  Sales Today Report
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">
                  <Lock className="h-2.5 w-2.5" /> Mandatory (6:45 PM)
                </span>
              </div>
              <p className="text-xs text-gray-600 font-medium mt-1">
                Date: <strong className="text-gray-900">{formattedDate}</strong> — Please fill &amp; save your daily Call Reached and Amount Received to continue.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="text-xs font-extrabold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                <PhoneCall className="h-3.5 w-3.5 text-blue-600" />
                <span>Call Reached *</span>
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                placeholder="Enter total calls..."
                value={callReached}
                onKeyDown={(e) => {
                  if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault();
                }}
                onChange={(e) => setCallReached(e.target.value.replace(/[^0-9]/g, ''))}
                disabled={saving}
                className="w-full h-11 px-3.5 rounded-xl bg-white border border-gray-300 text-sm font-extrabold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#D4AF37] shadow-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-extrabold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                <IndianRupee className="h-3.5 w-3.5 text-emerald-600" />
                <span>Amount Reached (₹) *</span>
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                placeholder="Enter total amount..."
                value={amountReached}
                onKeyDown={(e) => {
                  if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault();
                }}
                onChange={(e) => setAmountReached(e.target.value.replace(/[^0-9]/g, ''))}
                disabled={saving}
                className="w-full h-11 px-3.5 rounded-xl bg-white border border-gray-300 text-sm font-extrabold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#D4AF37] shadow-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-extrabold uppercase tracking-wider text-gray-700 block">
              Remark (Optional)
            </label>
            <input
              type="text"
              placeholder="Add work notes or remarks..."
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              disabled={saving}
              className="w-full h-11 px-3.5 rounded-xl bg-white border border-gray-300 text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#D4AF37] shadow-xs"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-1">
            <Button
              type="submit"
              disabled={saving || callReached.trim() === '' || amountReached.trim() === ''}
              className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold shadow-md cursor-pointer flex items-center justify-center gap-2"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving Today Report...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Save &amp; Submit Today Report</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
