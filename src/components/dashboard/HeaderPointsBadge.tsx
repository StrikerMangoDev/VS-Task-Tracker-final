'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Award } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTheme } from '@/lib/theme';

export function HeaderPointsBadge({ userId }: { userId?: string }) {
  const { isSimple, isSunrise } = useTheme();
  const [points, setPoints] = useState<number>(100);
  const [deducted, setDeducted] = useState<number>(0);
  const [loaded, setLoaded] = useState(false);

  const fetchPoints = useCallback(async () => {
    try {
      const url = userId ? `/api/points?userId=${userId}` : '/api/points';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.currentPoints === 'number') {
          setPoints(data.currentPoints);
          setDeducted(data.totalDeducted || 0);
          setLoaded(true);
        }
      }
    } catch {}
  }, [userId]);

  useEffect(() => {
    fetchPoints();

    // Listen to custom event when a deduction is added or removed
    const handleUpdate = () => fetchPoints();
    window.addEventListener('points-updated', handleUpdate);

    // Also re-fetch on window focus
    window.addEventListener('focus', handleUpdate);

    return () => {
      window.removeEventListener('points-updated', handleUpdate);
      window.removeEventListener('focus', handleUpdate);
    };
  }, [fetchPoints]);

  return (
    <Link
      href="/points"
      className={cn(
        "h-8 px-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer group select-none",
        isSimple 
          ? "bg-[#F5F3ED] border border-[#E8E5DF] text-gray-800 hover:bg-[#EFECE4]" 
          : isSunrise
            ? "border border-amber-300/40 bg-white/12 hover:bg-white/20 text-white backdrop-blur-md"
            : "border border-amber-300/60 bg-amber-50/70 hover:bg-amber-100/90 text-amber-950 shadow-[0_0_12px_rgba(245,158,11,0.15)]"
      )}
      title={
        loaded && deducted > 0
          ? `Performance Points: ${points}/100 (${deducted} pts deducted this month). Click to view details.`
          : `Performance Points: 100/100 (Full Points). Click to view Points Policy.`
      }
    >
      <Award className={cn("h-3.5 w-3.5 group-hover:scale-110 transition-transform shrink-0", isSunrise ? "text-amber-300" : "text-amber-600")} />
      <span className="font-extrabold tracking-tight flex items-baseline gap-0.5">
        <span 
          className={cn(
            points === 100 
              ? isSunrise ? "text-emerald-300" : "text-emerald-700" 
              : points >= 75 
                ? isSunrise ? "text-amber-300" : "text-amber-800" 
                : isSunrise ? "text-rose-300 font-black" : "text-rose-600 font-black"
          )}
        >
          {points}
        </span>
        <span className={cn("font-semibold text-[11px]", isSunrise ? "text-slate-300" : "text-gray-400")}>/100</span>
      </span>
    </Link>
  );
}

