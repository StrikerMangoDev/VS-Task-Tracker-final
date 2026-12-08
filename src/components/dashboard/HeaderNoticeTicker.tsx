'use client';

import React, { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { isNoticeLiveNow } from '@/lib/notice-schedule';

interface ActiveNotice {
  id: string;
  message: string;
  isActive: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  dailyStartTime?: string | null;
  dailyEndTime?: string | null;
}

export default function HeaderNoticeTicker() {
  const { isSimple, isLuxury, isSunrise } = useTheme();
  const [notices, setNotices] = useState<ActiveNotice[]>([]);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    let active = true;
    const syncNotices = () => {
      fetch('/api/notices', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { notices?: ActiveNotice[] } | null) => {
          if (active && data && Array.isArray(data.notices)) {
            setNotices(data.notices);
            setNowTick(Date.now());
          }
        })
        .catch(() => {});
    };

    syncNotices();

    const handleRefresh = () => {
      syncNotices();
    };
    const handleVisibility = () => {
      if (!document.hidden) syncNotices();
    };

    window.addEventListener('notice-board-updated', handleRefresh);
    window.addEventListener('focus', handleVisibility);
    document.addEventListener('visibilitychange', handleVisibility);

    // Poll every 30s so future-scheduled notices appear promptly & check cutoff every 15s
    const syncTimer = setInterval(() => {
      if (!document.hidden) syncNotices();
    }, 30_000);
    const clockTimer = setInterval(() => {
      setNowTick(Date.now());
    }, 15_000);

    return () => {
      active = false;
      window.removeEventListener('notice-board-updated', handleRefresh);
      window.removeEventListener('focus', handleVisibility);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(syncTimer);
      clearInterval(clockTimer);
    };
  }, []);

  const nowDate = new Date(nowTick);
  const liveNotices = notices.filter((n) => isNoticeLiveNow(n, nowDate));

  if (liveNotices.length === 0) {
    return null;
  }

  const combinedText = liveNotices.map((n) => `📢 ${n.message}`).join('     •     ');
  const durationSec = Math.max(14, Math.min(45, Math.round(combinedText.length * 0.2)));

  return (
    <div
      className={cn(
        'mtt-notice-ticker w-full flex items-center gap-2.5 rounded-2xl px-3.5 py-2 min-w-0 overflow-hidden',
        isSimple
          ? 'bg-amber-50 border border-amber-300/90 text-amber-950 shadow-2xs'
          : isSunrise
            ? 'bg-white/12 border border-white/20 text-white shadow-xs backdrop-blur-md'
            : isLuxury
              ? 'bg-white/75 border border-amber-300/85 text-black shadow-xs backdrop-blur-md'
              : 'bg-white/55 border border-white/70 text-black shadow-xs backdrop-blur-md'
      )}
      title={liveNotices.map((n) => n.message).join(' | ')}
    >
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500 text-white text-[11px] font-black uppercase tracking-wider shrink-0 shadow-2xs">
        <Megaphone className="h-3.5 w-3.5" />
        <span className="hidden xl:inline">Notice</span>
      </span>
      <div className="flex-1 min-w-0 overflow-hidden">
        <span
          className={cn(
            'mtt-notice-track text-sm xl:text-[15px] font-extrabold tracking-[0.01em] leading-snug',
            isSunrise ? 'text-white' : isSimple ? 'text-amber-950' : 'text-black'
          )}
          style={{ animationDuration: `${durationSec}s` }}
        >
          {combinedText}
        </span>
      </div>
    </div>
  );
}
