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
    autoBreakEnabled?: boolean;
    checkInRequired?: boolean;
  };
}

export default function DashboardHeader({ user }: HeaderProps) {
  const router = useRouter();
  const { theme, setTheme, isSimple, isLuxury, isSunrise } = useTheme();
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

  const themeLabel =
    theme === 'luxury'
      ? 'Luxury'
      : theme === 'sunrise'
        ? 'Sunrise'
        : theme === 'simple'
          ? 'Simple'
          : 'Glassy';

  return (
    <header 
      style={
        isSunrise
          ? {
              backgroundColor: '#111827',
              backgroundImage:
                "linear-gradient(90deg, rgba(15, 21, 35, 0.94) 0%, rgba(18, 24, 38, 0.88) 50%, rgba(22, 24, 34, 0.56) 76%, rgba(19, 22, 32, 0.78) 100%), url('/sunrise-sidebar-bg.jpg')",
              backgroundSize: 'cover',
              backgroundPosition: 'center 80%',
              backgroundRepeat: 'no-repeat',
            }
          : undefined
      }
      className={cn(
        "flex h-16 items-center justify-between px-6 z-50 sticky top-0 transition-all",
        isSimple
          ? "bg-[#FAF9F6] border-b border-[#E8E5DF] shadow-2xs"
          : isSunrise
            ? "mx-3 sm:mx-4 mt-3 mb-1 rounded-2xl border border-white/15 shadow-[0_10px_28px_rgba(17,24,39,0.24)] text-white"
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
                : isSunrise
                  ? "bg-white/15 border border-white/25 text-white hover:bg-white/25"
                  : "border border-gray-200/80 bg-white/50 hover:bg-white text-gray-700"
            )}
          >
            <ChevronRight className={cn("h-4.5 w-4.5 transition-transform group-hover:translate-x-0.5", isSunrise ? "text-white" : "text-gray-700")} />
          </button>
        )}
        <h1 className={cn("text-base font-bold whitespace-nowrap", isSunrise ? "text-white" : "text-gray-900")}>Daily Work Portal</h1>
        {user.department && (
          <span className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
            isSunrise ? "bg-white/15 text-slate-100 border border-white/20" : "bg-gray-100 text-gray-700"
          )}>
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
          autoBreakEnabled={user.autoBreakEnabled ?? true}
          checkInRequired={user.checkInRequired ?? true}
        />

        {/* Monthly Performance Points Badge (100/100) */}
        <HeaderPointsBadge userId={user.id} />

        {/* Theme quick toggle */}
        <Button 
          variant="ghost" 
          size="sm" 
          onClick={() => {
            if (theme === 'luxury') setTheme('sunrise');
            else if (theme === 'sunrise') setTheme('glassi');
            else if (theme === 'glassi') setTheme('simple');
            else setTheme('luxury');
          }} 
          className={cn(
            "h-8 px-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer",
            isSimple 
              ? "bg-[#F5F3ED] border border-[#E8E5DF] text-gray-700 hover:bg-[#EFECE4]" 
              : isSunrise
                ? "border border-amber-300/40 bg-white/12 hover:bg-white/20 text-amber-200 backdrop-blur-md shadow-xs"
                : isLuxury
                  ? "border border-amber-300/80 bg-white/75 hover:bg-white text-amber-900 shadow-xs"
                  : "border border-gray-200/80 bg-white/50 hover:bg-white text-gray-700"
          )}
          title={`Click to switch theme (Current: ${themeLabel})`}
        >
          <Palette className={cn("h-3.5 w-3.5", isSunrise ? "text-[#F59E0B]" : "text-[#DE5B49]")} />
          <span className="capitalize">{themeLabel}</span>
        </Button>

        {/* User profile */}
        <div className={cn("flex items-center gap-2.5 border-l pl-3", isSimple ? "border-[#E8E5DF]" : isSunrise ? "border-white/20" : "border-gray-200")}>
          <div className="flex items-center gap-2">
            {user.avatarUrl ? (
              <img src={user.avatarUrl} alt={user.name} className={cn("w-8 h-8 rounded-full object-cover border shadow-2xs", isSunrise ? "border-white/30" : "border-gray-200")} />
            ) : (
              <div className={cn("w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold", isSunrise ? "bg-white/15 text-white border border-white/25" : "bg-[#E5E7EB] text-gray-700")}>
                {user.name?.substring(0, 2).toUpperCase()}
              </div>
            )}
            <div className="text-left hidden sm:block">
              <p className={cn("text-xs font-bold leading-tight", isSunrise ? "text-white" : "text-gray-900")}>{user.name}</p>
              <p className={cn("text-[10px] font-medium uppercase tracking-wider", isSunrise ? "text-slate-300" : "text-gray-400")}>{user.role}</p>
            </div>
          </div>

          <Button 
            variant="ghost" 
            size="icon" 
            onClick={() => setShowLogoutModal(true)} 
            className={cn(
              "h-8 w-8 rounded-lg ml-1 cursor-pointer",
              isSunrise ? "text-rose-300 hover:text-rose-200 hover:bg-white/15" : "text-red-500 hover:text-red-600 hover:bg-red-50"
            )}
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
