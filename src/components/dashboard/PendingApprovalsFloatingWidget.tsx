'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Award } from 'lucide-react';
import { cn } from '@/lib/utils';

export function PendingApprovalsFloatingWidget({ isSuperAdmin }: { isSuperAdmin?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    if (!isSuperAdmin) return;
    let isMounted = true;

    async function load() {
      try {
        const res = await fetch('/api/points/pending-count');
        if (res.ok && isMounted) {
          const data = await res.json();
          setPendingCount(typeof data.count === 'number' ? data.count : 0);
        }
      } catch {}
    }

    load();

    const handleUpdate = () => {
      if (!document.hidden) load();
    };

    window.addEventListener('points-updated', handleUpdate);
    window.addEventListener('focus', handleUpdate);

    // Poll every 60s (was 10s) to eliminate continuous pool saturation
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 60000);

    return () => {
      isMounted = false;
      window.removeEventListener('points-updated', handleUpdate);
      window.removeEventListener('focus', handleUpdate);
      clearInterval(timer);
    };
  }, [isSuperAdmin]);

  // Only display for Super Admin when there are pending deductions to approve
  if (!isSuperAdmin || pendingCount <= 0) {
    return null;
  }

  const handleClick = () => {
    if (pathname === '/points') {
      window.dispatchEvent(new CustomEvent('switch-points-tab', { detail: 'team' }));
      const el = document.getElementById('pending-approvals');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } else {
      router.push('/points?tab=team#pending-approvals');
    }
  };

  return (
    <div 
      className="fixed bottom-6 right-6 z-[60] flex items-center gap-3 animate-in fade-in slide-in-from-bottom-5 duration-300 select-none"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Tooltip on Hover */}
      {isHovered && (
        <div className="bg-slate-900/95 text-white text-xs font-bold py-2 px-3.5 rounded-2xl shadow-2xl backdrop-blur-md border border-white/20 whitespace-nowrap animate-in fade-in slide-in-from-right-2 duration-200 pointer-events-none">
          <span className="text-amber-400 font-black">{pendingCount}</span> {pendingCount === 1 ? 'Point Deduction Approval' : 'Point Deduction Approvals'} Pending
        </div>
      )}

      {/* Main Floating Action Circle */}
      <button
        type="button"
        onClick={handleClick}
        className={cn(
          "relative w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center cursor-pointer transition-all duration-300 shadow-2xl group",
          "bg-gradient-to-tr from-amber-500 via-orange-500 to-amber-600 text-white",
          "border-2 border-white/95 hover:scale-110 active:scale-95 shadow-orange-500/40 hover:shadow-orange-500/60 ring-4 ring-amber-400/20"
        )}
        title={`${pendingCount} Point Deduction Approval(s) Pending. Click to review.`}
        aria-label={`${pendingCount} pending approvals`}
      >
        {/* Glowing pulse ring */}
        <span className="absolute inset-0 rounded-full bg-amber-400/40 animate-ping pointer-events-none" />

        {/* Center Icon */}
        <Award className="w-7 h-7 sm:w-8 sm:h-8 text-white drop-shadow-sm group-hover:rotate-12 transition-transform duration-200 shrink-0" />

        {/* Counter Badge at top-right of the circle */}
        <span className="absolute -top-1.5 -right-1.5 min-w-[26px] h-[26px] px-1.5 rounded-full bg-rose-600 text-white text-[12px] font-black flex items-center justify-center border-2 border-white shadow-lg animate-bounce">
          {pendingCount}
        </span>
      </button>
    </div>
  );
}
export default PendingApprovalsFloatingWidget;
