'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import MangoLogo from '@/components/dashboard/MangoLogo';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Users,
  Settings,
  Building2,
  CalendarCheck,
  MessageSquare,
  Mail,
  ChevronDown,
  ChevronLeft,
  LayoutGrid,
  Award,
  BookOpen
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTheme } from '@/lib/theme';
import { useSidebar } from '@/lib/sidebar';

export interface SidebarDepartment {
  id: string;
  name: string;
  parentId?: string | null;
}

const managerNavigation = [
  { name: 'Team Report', href: '/departments/my', icon: Users },
  { name: 'Attendance', href: '/attendance', icon: CalendarCheck },
  { name: 'Points', href: '/points', icon: Award },
  { name: 'Knowledge Hub', href: '/department-hub', icon: BookOpen },
  { name: 'Chat', href: '/chat', icon: MessageSquare },
  { name: 'Mail', href: '/notifications', icon: Mail },
];

const bottomNavigation = [
  { name: 'Settings', href: '/settings', icon: Settings },
];

const adminNavigation = [
  { name: 'Department Tasks', href: '/admin/departments', icon: LayoutGrid },
  { name: 'Attendance', href: '/attendance', icon: CalendarCheck },
  { name: 'Points', href: '/points', icon: Award },
  { name: 'Knowledge Hub', href: '/department-hub', icon: BookOpen },
  { name: 'Chat', href: '/chat', icon: MessageSquare },
  { name: 'Mail', href: '/notifications', icon: Mail },
];

export default function Sidebar({
  role,
  departments = []
}: {
  role: string;
  departments?: SidebarDepartment[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentDeptParam = searchParams.get('dept');
  const { isSimple, isLuxury, isSunrise } = useTheme();
  const { isCollapsed, setIsCollapsed } = useSidebar();

  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [deptList, setDeptList] = useState<SidebarDepartment[]>(departments || []);
  const [deptDropdownOpen, setDeptDropdownOpen] = useState(false);
  const deptDropdownRef = useRef<HTMLDivElement>(null);

  // Close department dropdown on route change
  useEffect(() => {
    setDeptDropdownOpen(false);
  }, [pathname]);

  // Close department dropdown when clicking outside of it
  useEffect(() => {
    if (!deptDropdownOpen) return;

    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (deptDropdownRef.current && !deptDropdownRef.current.contains(event.target as Node)) {
        setDeptDropdownOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [deptDropdownOpen]);

  // Sync departments prop or fetch if empty
  useEffect(() => {
    if (departments && departments.length > 0) {
      setDeptList(departments);
    } else {
      fetch('/api/departments')
        .then(res => res.json())
        .then(data => {
          if (data?.departments) setDeptList(data.departments);
        })
        .catch(() => { });
    }
  }, [departments, role]);

  useEffect(() => {

    const fetchUnread = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const [notifRes, chatRes] = await Promise.all([
          fetch('/api/notifications/unread-count'),
          fetch('/api/chat/unread-count')
        ]);
        if (notifRes.ok) {
          const data = await notifRes.json();
          setUnreadNotifications(data.count || 0);
        }
        if (chatRes.ok) {
          const chatData = await chatRes.json();
          setUnreadChatCount(chatData.unreadCount || 0);
        }
      } catch {
        // ignore
      }
    };

    fetchUnread();
    const timer = setInterval(fetchUnread, 45000);

    const handleVisibility = () => {
      if (!document.hidden) {
        fetchUnread();
      }
    };
    const handleNotificationsUpdated = () => {
      fetchUnread();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('notifications-updated', handleNotificationsUpdated);
    window.addEventListener('chat-updated', handleNotificationsUpdated);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('notifications-updated', handleNotificationsUpdated);
      window.removeEventListener('chat-updated', handleNotificationsUpdated);
    };
  }, [pathname]);

  let navigation = managerNavigation;
  if (role === 'ADMIN' || role === 'CEO' || role === 'SUPER_ADMIN' || role === 'DATA_ANALYST') navigation = adminNavigation;

  return (
    <aside
      className={cn(
        "relative shrink-0 transition-all duration-300 ease-in-out z-40",
        isCollapsed
          ? "w-0 border-0"
          : isLuxury
            ? "w-[276px] p-3 pr-0"
            : "w-64"
      )}
      aria-label="Sidebar"
    >
      <div
        className={cn(
          "w-64 h-full flex flex-col transition-transform duration-300 ease-in-out overflow-hidden",
          isCollapsed ? "-translate-x-full pointer-events-none" : "translate-x-0",
          isSimple
            ? "bg-[#FAF9F6] border-r border-t border-b border-[#E8E5DF] shadow-md rounded-r-[2.5rem]"
            : isSunrise
              ? "sidebar-bg rounded-r-[24px] text-white"
              : isLuxury
                ? "bg-white/30 backdrop-blur-2xl border border-white/60 shadow-2xl rounded-3xl"
                : "sidebar-bg border-r border-t border-b border-white/30 shadow-2xl rounded-r-[2.5rem]"
        )}
      >
        <div
          className={cn(
            "relative flex shrink-0 flex-col items-center justify-center pt-5 pb-3.5 px-3",
            isSimple
              ? "border-b border-[#E8E5DF]"
              : isSunrise
                ? "border-b border-white/10"
                : isLuxury
                  ? "border-b border-white/30"
                  : "border-b border-white/20"
          )}
        >
          {/* Collapse button < */}
          <button
            type="button"
            onClick={() => setIsCollapsed(true)}
            className={cn(
              "absolute right-2.5 top-2.5 h-7 w-7 rounded-full flex items-center justify-center transition-all cursor-pointer group shadow-2xs z-10",
              isSimple
                ? "bg-[#F5F3ED] border border-[#E8E5DF] text-gray-600 hover:bg-[#EFECE4] hover:text-gray-900 rounded-lg"
                : isSunrise
                  ? "bg-white/15 border border-white/20 text-white/90 hover:bg-white/25 hover:text-white backdrop-blur-md"
                  : isLuxury
                    ? "bg-white/40 border border-white/50 text-gray-800 hover:bg-white/70 hover:text-black backdrop-blur-md shadow-xs rounded-lg"
                    : "bg-white/60 border border-white/40 text-gray-600 hover:bg-white hover:text-gray-900 backdrop-blur-md rounded-lg"
            )}
            title="Collapse sidebar (<)"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft className={cn("h-4 w-4 transition-transform group-hover:-translate-x-0.5", isSunrise ? "text-white" : "text-gray-700")} />
          </button>

          <div className="flex flex-col items-center justify-center w-full pt-1">
            <MangoLogo
              priority
              className={cn("w-full", isSunrise ? "max-w-[222px]" : "max-w-[205px]")}
              darkMode={isSunrise}
            />
          </div>
        </div>
        <div className="flex flex-1 flex-col overflow-y-auto pt-6 pb-4">
          <nav className="flex-1 space-y-1.5 px-3">
            {navigation.map((item) => {
              const isDeptTasks = item.name === 'Department Tasks';
              const isActive = isDeptTasks
                ? pathname.startsWith('/admin/departments')
                : (item.name === 'Dashboard' ? pathname === item.href : (pathname === item.href || pathname.startsWith(`${item.href}/`)));

              if (isDeptTasks) {
                return (
                  <div ref={deptDropdownRef} key={item.name} className="flex flex-col">
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        if (deptList.length === 0) {
                          fetch('/api/departments')
                            .then(res => res.json())
                            .then(data => {
                              if (data?.departments) setDeptList(data.departments);
                            })
                            .catch(() => { });
                        }
                        setDeptDropdownOpen(prev => !prev);
                        if (!pathname.startsWith('/admin/departments')) {
                          router.push('/admin/departments');
                        }
                      }}
                      className={cn(
                        isSimple
                          ? isActive
                            ? 'bg-[#FFF1EE] text-[#DE5B49] border-l-4 border-[#DE5B49] font-bold rounded-r-xl'
                            : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900 rounded-xl'
                          : isActive
                            ? 'sidebar-btn-active'
                            : 'sidebar-btn',
                        'group flex items-center justify-between px-4 py-3 mx-1 mb-1 text-sm font-medium transition-all cursor-pointer select-none'
                      )}
                    >
                      <div className="flex items-center min-w-0">
                        <item.icon
                          className={cn(
                            isSimple
                              ? isActive ? 'text-[#DE5B49]' : 'text-gray-500'
                              : isSunrise
                                ? isActive ? 'text-white' : 'text-slate-300'
                                : isActive ? 'text-[#000]' : 'text-[#4A4A68]',
                            'mr-3 h-5 w-5 flex-shrink-0'
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.name}</span>
                      </div>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 transition-transform duration-200",
                          isSimple
                            ? isActive ? 'text-[#DE5B49]' : 'text-gray-400'
                            : isSunrise
                              ? isActive ? 'text-white' : 'text-slate-400'
                              : isActive ? "text-[#000]" : "text-[#4A4A68]",
                          deptDropdownOpen ? "rotate-180" : ""
                        )}
                      />
                    </div>

                    {/* Dropdown Items (Teams) */}
                    {deptDropdownOpen && deptList.length > 0 && (
                      <div className="flex flex-col gap-1.5 pl-3 pr-2 py-1.5 mb-2 transition-all">
                        {deptList.map((dept) => {
                          const isTeamActive = pathname.startsWith('/admin/departments') && (
                            currentDeptParam === dept.id ||
                            (!currentDeptParam && dept.id === deptList[0]?.id)
                          );

                          return (
                            <Link
                              key={dept.id}
                              href={`/admin/departments?dept=${dept.id}`}
                              className={cn(
                                "text-left px-3.5 py-2 transition-all flex items-center group relative overflow-hidden rounded-xl whitespace-nowrap text-xs",
                                isSimple
                                  ? isTeamActive
                                    ? "bg-[#DE5B49] text-white font-semibold shadow-xs"
                                    : "bg-white border border-[#E8E5DF] text-gray-700 hover:bg-[#F5F3ED]"
                                  : isTeamActive
                                    ? "team-btn-active scale-[1.02]"
                                    : "pill-btn"
                              )}
                            >
                              <span className="font-semibold flex items-center gap-2 relative z-10">
                                <Building2 className={cn("h-3.5 w-3.5 transition-colors", isTeamActive ? "text-white" : "text-gray-400")} />
                                <span className="truncate">{dept.name}</span>
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    isSimple
                      ? isActive
                        ? 'bg-[#FFF1EE] text-[#DE5B49] border-l-4 border-[#DE5B49] font-bold rounded-r-xl'
                        : 'text-gray-600 hover:bg-[#EFECE4] hover:text-gray-900 rounded-xl'
                      : isActive
                        ? 'sidebar-btn-active'
                        : 'sidebar-btn',
                    'group flex items-center justify-between px-4 py-3 mx-1 mb-1 text-sm font-medium transition-all'
                  )}
                >
                  <div className="flex items-center min-w-0">
                    <item.icon
                      className={cn(
                        isSimple
                          ? isActive ? 'text-[#DE5B49]' : 'text-gray-500'
                          : isSunrise
                            ? isActive ? 'text-white' : 'text-slate-300'
                            : isActive ? 'text-[#000]' : 'text-[#4A4A68]',
                        'mr-3 h-5 w-5 flex-shrink-0'
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.name}</span>
                  </div>
                  {(item.name === 'Mail' || item.name === 'Notifications') && unreadNotifications > 0 && (
                    <span className="ml-2 text-[10px] font-black px-1.5 py-0.5 rounded-full bg-[#DE5B49] text-white shrink-0 shadow-xs">
                      {unreadNotifications}
                    </span>
                  )}
                  {item.name === 'Chat' && unreadChatCount > 0 && (
                    <span className={cn(
                      "ml-2 text-[10px] font-black px-1.5 py-0.5 rounded-full text-white shrink-0 shadow-xs",
                      isSunrise ? "bg-red-500" : "bg-[#CC9630] animate-pulse"
                    )}>
                      {unreadChatCount}
                    </span>
                  )}
                </Link>
              );
            })}

            <div className="mt-6 space-y-1.5">
              {bottomNavigation.map((item) => {
                const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={cn(
                      isSimple
                        ? isActive
                          ? 'bg-[#FFF1EE] text-[#DE5B49] border-l-4 border-[#DE5B49] font-bold rounded-r-xl'
                          : 'text-gray-600 hover:bg-[#EFECE4] hover:text-gray-900 rounded-xl'
                        : isActive
                          ? 'sidebar-btn-active'
                          : 'sidebar-btn',
                      'group flex items-center px-4 py-3 mx-1 mb-1 text-sm font-medium transition-all'
                    )}
                  >
                    <item.icon
                      className={cn(
                        isSimple
                          ? isActive ? 'text-[#DE5B49]' : 'text-gray-500'
                          : isSunrise
                            ? isActive ? 'text-white' : 'text-slate-300'
                            : isActive ? 'text-[#000]' : 'text-[#4A4A68]',
                        'mr-3 h-5 w-5 flex-shrink-0'
                      )}
                      aria-hidden="true"
                    />
                    {item.name}
                  </Link>
                );
              })}
            </div>
          </nav>
        </div>
      </div>
    </aside>
  );
}
