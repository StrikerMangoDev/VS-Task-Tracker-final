'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { LogOut, Palette, ChevronRight, Loader2 } from 'lucide-react';
import { useTheme } from '@/lib/theme';
import { useSidebar } from '@/lib/sidebar';
import { cn } from '@/lib/utils';
import { AttendanceTrackerWidget } from './AttendanceTrackerWidget';
import { HeaderPointsBadge } from './HeaderPointsBadge';
import HeaderNoticeTicker from './HeaderNoticeTicker';

interface HeaderProps {
  user: {
    id?: string;
    name: string;
    role: string;
    department?: string | null;
    avatarUrl?: string | null;
  };
}

export default function DashboardHeader({ user }: HeaderProps) {
  const router = useRouter();
  const { theme, setTheme, isSimple, isLuxury } = useTheme();
  const { isCollapsed, setIsCollapsed } = useSidebar();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const confirmLogout = async () => {
    setIsLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    router.push('/login');
  };

  return (
    <header 
      className={cn(
        "flex h-16 items-center justify-between px-6 z-50 sticky top-0 transition-all",
        isSimple
          ? "bg-[#FAF9F6] border-b border-[#E8E5DF] shadow-2xs"
          : isLuxury
            ? "mx-3 sm:mx-4 mt-3 rounded-2xl border border-white/60 bg-white/30 backdrop-blur-xl shadow-lg text-gray-900"
            : "glass-header rounded-b-[2rem] mx-2"
      )}
    >
      <div className="flex items-center gap-3 shrink-0">
        {isCollapsed && (
          <button 
            type="button" 
            onClick={() => setIsCollapsed(false)}
            aria-label="Expand sidebar"
            title="Expand sidebar (>)"
            className={cn(
              "h-8 w-8 rounded-lg flex items-center justify-center transition-all cursor-pointer group shadow-2xs mr-1",
              isSimple 
                ? "bg-[#FAF9F6] border border-[#E8E5DF] text-gray-700 hover:bg-[#EFECE4]" 
                : "border border-gray-200/80 bg-white/50 hover:bg-white text-gray-700"
            )}
          >
            <ChevronRight className="h-4.5 w-4.5 transition-transform group-hover:translate-x-0.5 text-gray-700" />
          </button>
        )}
        <h1 className="text-base font-bold text-gray-900 whitespace-nowrap">Daily Work Portal</h1>
        {user.department && (
          <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700 whitespace-nowrap">
            {user.department}
          </span>
        )}
      </div>

      {/* Permanent Running Notice Board Ticker between Portal Title and Timer */}
      <div className="hidden lg:flex flex-1 min-w-0 mx-3 items-center">
        <HeaderNoticeTicker />
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {/* Attendance Check In / Break / Check Out Live Tracker */}
        <AttendanceTrackerWidget 
          key={user.id || 'anonymous'} 
          userId={user.id} 
          userName={user.name}
          userRole={user.role}
          userDepartment={user.department}
          userAvatar={user.avatarUrl}
        />

        {/* Monthly Performance Points Badge (100/100) */}
        <HeaderPointsBadge userId={user.id} />

        {/* Theme quick toggle */}
        <Button 
          variant="ghost" 
          size="sm" 
          onClick={() => {
            if (theme === 'luxury') setTheme('glassi');
            else if (theme === 'glassi') setTheme('simple');
            else setTheme('luxury');
          }} 
          className={cn(
            "h-8 px-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer",
            isSimple 
              ? "bg-[#F5F3ED] border border-[#E8E5DF] text-gray-700 hover:bg-[#EFECE4]" 
              : isLuxury
                ? "border border-amber-300/80 bg-white/75 hover:bg-white text-amber-900 shadow-xs"
                : "border border-gray-200/80 bg-white/50 hover:bg-white text-gray-700"
          )}
          title={`Click to switch theme (Current: ${theme === 'luxury' ? 'Luxury' : theme === 'simple' ? 'Simple' : 'Glassy'})`}
        >
          <Palette className="h-3.5 w-3.5 text-[#DE5B49]" />
          <span className="capitalize">{theme === 'luxury' ? 'Luxury' : theme === 'simple' ? 'Simple' : 'Glassy'}</span>
        </Button>

        {/* User profile */}
        <div className={cn("flex items-center gap-2.5 border-l pl-3", isSimple ? "border-[#E8E5DF]" : "border-gray-200")}>
          <div className="flex items-center gap-2">
            {user.avatarUrl ? (
              <img src={user.avatarUrl} alt={user.name} className="w-8 h-8 rounded-full object-cover border border-gray-200 shadow-2xs" />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#E5E7EB] flex items-center justify-center text-xs font-bold text-gray-700">
                {user.name?.substring(0, 2).toUpperCase()}
              </div>
            )}
            <div className="text-left hidden sm:block">
              <p className="text-xs font-bold leading-tight text-gray-900">{user.name}</p>
              <p className="text-[10px] text-gray-400 font-medium uppercase tracking-wider">{user.role}</p>
            </div>
          </div>

          <Button 
            variant="ghost" 
            size="icon" 
            onClick={() => setShowLogoutModal(true)} 
            className="h-8 w-8 text-red-500 hover:text-red-600 hover:bg-red-50 rounded-lg ml-1 cursor-pointer"
            title="Logout"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Logout Confirmation Modal (50% Transparency Glass) */}
      {showLogoutModal && mounted && typeof document !== 'undefined' && createPortal(
        <div 
          className="fixed inset-0 z-[120] overflow-y-auto flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setShowLogoutModal(false)}
        >
          <div 
            className="relative w-full max-w-sm p-6 sm:p-7 rounded-3xl bg-white/70 backdrop-blur-xl border border-white/70 shadow-2xl animate-in zoom-in-95 duration-200 text-center my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Red Icon Badge */}
            <div className="w-14 h-14 mx-auto mb-3.5 rounded-2xl bg-rose-500/20 text-rose-600 border border-rose-300/60 flex items-center justify-center shadow-lg shadow-rose-500/20 backdrop-blur-xs">
              <LogOut className="w-7 h-7 text-rose-600" />
            </div>

            {/* Title */}
            <h3 className="text-base font-black text-gray-950 mb-1.5">
              Log Out of Your Account?
            </h3>

            {/* User Info card (50% Transparent Glass) */}
            <div className="py-2.5 px-3.5 my-3 rounded-2xl bg-white/40 backdrop-blur-md border border-white/50 text-xs text-gray-900 flex items-center justify-center gap-2 shadow-xs">
              <span className="font-extrabold text-gray-950">{user.name}</span>
              {user.role && (
                <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-lg bg-black/10 text-gray-900 border border-black/5">
                  {user.role}
                </span>
              )}
            </div>

            {/* Description */}
            <p className="text-xs font-semibold text-gray-800 mb-6 leading-relaxed">
              Are you sure you want to log out? Your active session will end and you will be returned to the login screen.
            </p>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setShowLogoutModal(false)}
                disabled={isLoggingOut}
                className="w-full py-2.5 px-4 rounded-xl border border-white/40 bg-white/40 hover:bg-white/60 text-xs font-bold text-gray-900 transition-all cursor-pointer disabled:opacity-50 shadow-xs backdrop-blur-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmLogout}
                disabled={isLoggingOut}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-lg shadow-rose-600/30 transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {isLoggingOut ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Logging out...</span>
                  </>
                ) : (
                  <>
                    <LogOut className="w-4 h-4" />
                    <span>Yes, Log Out</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </header>
  );
}
