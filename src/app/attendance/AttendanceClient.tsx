'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  addMonths,
  subMonths,
  subDays,
  parseISO
} from 'date-fns';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  Clock,
  XCircle,
  Lock,
  AlertCircle,
  CalendarCheck,
  Sparkles,
  Users,
  User,
  Building2,
  Search,
  Check,
  HelpCircle,
  LogOut,
  Upload,
  MapPin,
  Mail,
  Coffee
} from 'lucide-react';
import HolidayUploadModal, { HolidayRecord } from '@/components/dashboard/HolidayUploadModal';
import DepartmentFilterBar from '@/components/dashboard/DepartmentFilterBar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  getIstDateString,
  getIstAutoCheckoutMs,
  formatIstTime,
  formatIstLongDate,
  sanitizeBreaksForDate,
  sumNonWorkingBreakSeconds,
  isMeetingBreakType,
  isCheckoutGapBreak,
} from '@/lib/date/ist';
import { buildGoogleMapsUrl, formatShortLocation, getBrowserLocation } from '@/lib/location';
import { useTheme } from '@/lib/theme';

export interface AttendanceRecord {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  status: 'PRESENT' | 'HALF_DAY' | 'ABSENT';
  checkInTime?: string | Date | null;
  checkInLat?: number | null;
  checkInLng?: number | null;
  checkInAddress?: string | null;
  checkOutTime?: string | Date | null;
  checkOutLat?: number | null;
  checkOutLng?: number | null;
  checkOutAddress?: string | null;
  currentBreakType?: string | null;
  currentBreakStart?: string | Date | null;
  breaks?: any;
  markedById?: string | null;
  note?: string | null;
  createdAt?: string | Date;
  updatedAt?: string | Date;
  user?: {
    id: string;
    name: string;
    avatarUrl?: string | null;
  };
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  role: { name: string };
  department?: {
    id: string;
    name: string;
    parentId?: string | null;
    parent?: { id: string; name: string } | null;
  } | null;
}

// Helpers to extract Root / Main Department (ignoring subdepartments for main page grouping)
export const getMemberMainDepartment = (member: TeamMember): string => {
  if (member.department?.parent?.name) {
    return member.department.parent.name;
  }
  if (member.department?.name) {
    return member.department.name;
  }
  return 'General';
};

export const getMemberSubDepartment = (member: TeamMember): string | null => {
  if (member.department?.parent?.name && member.department?.name) {
    return member.department.name;
  }
  return null;
};

export interface LeaveRequestItem {
  id: string;
  userId: string;
  approverId?: string | null;
  approverEmail?: string | null;
  date: string; // YYYY-MM-DD
  leaveType: 'ABSENT' | 'HALF_DAY' | string;
  reason?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  decisionNote?: string | null;
  decidedAt?: string | null;
  emailSentAt?: string | null;
  emailError?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  user?: {
    id: string;
    name: string;
    email?: string | null;
    department?: { name: string } | null;
  } | null;
  approver?: {
    id: string;
    name: string;
    email?: string | null;
  } | null;
}

interface AttendanceClientProps {
  currentUser: {
    id: string;
    name: string;
    email: string;
    role: string;
    department: string;
    avatarUrl?: string | null;
  };
  isManagerOrAdmin: boolean;
  hasGlobalAccess?: boolean;
  departments?: { id: string; name: string; parentId?: string | null }[];
  teamMembers: TeamMember[];
  initialAttendances: AttendanceRecord[];
  initialHolidays?: HolidayRecord[];
  initialLeaveRequests?: LeaveRequestItem[];
  initialMonth: string; // YYYY-MM
}

function getEffectiveAttendanceStatus(
  record: AttendanceRecord | undefined,
  dateStr: string,
  todayStr: string,
  nowMs: number
): 'PRESENT' | 'HALF_DAY' | 'ABSENT' | undefined {
  if (!record) return undefined;
  if (record.status === 'ABSENT') return 'ABSENT';
  if (record.status === 'HALF_DAY') return 'HALF_DAY';
  if (record.checkInTime) {
    const inMs = new Date(record.checkInTime).getTime();
    if (!Number.isNaN(inMs)) {
      const autoCheckoutMs = getIstAutoCheckoutMs(dateStr);
      const isPastOrAfter710 = dateStr < todayStr || (dateStr === todayStr && nowMs >= autoCheckoutMs);
      const outMs = record.checkOutTime
        ? new Date(record.checkOutTime).getTime()
        : isPastOrAfter710
          ? Math.max(inMs, autoCheckoutMs)
          : null;
      if (outMs !== null && !Number.isNaN(outMs)) {
        const bList = sanitizeBreaksForDate(Array.isArray(record.breaks) ? record.breaks : [], dateStr);
        const bSec = sumNonWorkingBreakSeconds(bList);
        const workSec = Math.max(0, Math.floor((Math.max(inMs, outMs) - inMs) / 1000) - bSec);
        return workSec >= 6.5 * 3600 ? 'PRESENT' : 'HALF_DAY';
      }
    }
  }
  return record.status;
}

export default function AttendanceClient({
  currentUser,
  isManagerOrAdmin,
  hasGlobalAccess,
  departments = [],
  teamMembers,
  initialAttendances,
  initialHolidays = [],
  initialLeaveRequests = [],
  initialMonth
}: AttendanceClientProps) {
  const { isSimple, isSunrise } = useTheme();
  const [showSunriseQuickPanel, setShowSunriseQuickPanel] = useState(false);
  const todayStr = useMemo(() => getIstDateString(), []);

  // Holiday List State & Mapping
  const [holidays, setHolidays] = useState<HolidayRecord[]>(initialHolidays || []);
  const [isHolidayModalOpen, setIsHolidayModalOpen] = useState(false);

  const holidayMap = useMemo(() => {
    const map = new Map<string, HolidayRecord>();
    if (Array.isArray(holidays)) {
      for (const h of holidays) {
        if (h?.date) map.set(h.date, h);
      }
    }
    return map;
  }, [holidays]);

  // Selected Month State
  const [currentMonthDate, setCurrentMonthDate] = useState(() => {
    try {
      return parseISO(`${initialMonth}-01`);
    } catch {
      return new Date();
    }
  });

  // Selected view: Default to 'team_sheet' (first) for manager/admin, 'calendar' for member
  const [activeTab, setActiveTab] = useState<'calendar' | 'team_sheet'>(() =>
    isManagerOrAdmin ? 'team_sheet' : 'calendar'
  );

  // Selected user for calendar view
  const [selectedUserId, setSelectedUserId] = useState<string>(currentUser.id);

  // Search query for team roster
  const [searchMember, setSearchMember] = useState('');

  // Department Filter state (for users above department manager: Admin, CEO, Data Analyst)
  const isGlobalAdmin = hasGlobalAccess ?? ['ADMIN', 'CEO', 'DATA_ANALYST'].includes(currentUser.role);

  // Compute available Main / Root departments list (Excludes sub-departments like Editing/Graphics/Posting)
  const availableDepartments = useMemo(() => {
    const map = new Map<string, string>();
    if (departments && departments.length > 0) {
      for (const d of departments) {
        if (!d.parentId && d.name) {
          map.set(d.name, d.name);
        }
      }
    }
    for (const m of teamMembers) {
      const mainName = getMemberMainDepartment(m);
      map.set(mainName, mainName);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [departments, teamMembers]);

  // Compute department pages (only Main Departments with actual members)
  const departmentPages = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of teamMembers) {
      const mainName = getMemberMainDepartment(m);
      map.set(mainName, (map.get(mainName) || 0) + 1);
    }
    const list = availableDepartments.filter(d => (map.get(d) || 0) > 0);
    map.forEach((count, name) => {
      if (!list.includes(name)) list.push(name);
    });
    return list.sort((a, b) => a.localeCompare(b)).map(name => ({
      name,
      count: map.get(name) || 0
    }));
  }, [availableDepartments, teamMembers]);

  // Default to first main department page, or currentUser's main department if available
  const initialDefaultDepartment = useMemo(() => {
    if (currentUser.department) {
      const match = departmentPages.find(d =>
        d.name.toLowerCase() === currentUser.department.toLowerCase()
      );
      if (match) return match.name;
    }
    return departmentPages[0]?.name || 'all';
  }, [currentUser.department, departmentPages]);

  const [selectedDepartment, setSelectedDepartment] = useState<string>(() => initialDefaultDepartment);

  // Current department page index (0-based; -1 when 'all' is selected)
  const currentDeptPageIndex = useMemo(() => {
    if (selectedDepartment === 'all') return -1;
    return departmentPages.findIndex(d => d.name.toLowerCase() === selectedDepartment.toLowerCase());
  }, [selectedDepartment, departmentPages]);

  // Navigation functions for page-wise department switching
  const goToPrevDept = () => {
    if (departmentPages.length === 0) return;
    if (selectedDepartment === 'all') {
      setSelectedDepartment(departmentPages[departmentPages.length - 1].name);
      return;
    }
    if (currentDeptPageIndex > 0) {
      setSelectedDepartment(departmentPages[currentDeptPageIndex - 1].name);
    }
  };

  const goToNextDept = () => {
    if (departmentPages.length === 0) return;
    if (selectedDepartment === 'all') {
      setSelectedDepartment(departmentPages[0].name);
      return;
    }
    if (currentDeptPageIndex < departmentPages.length - 1) {
      setSelectedDepartment(departmentPages[currentDeptPageIndex + 1].name);
    }
  };

  // Filtered members by Main Department (All sub-department members are included under their Main Department)
  const departmentMembers = useMemo(() => {
    if (selectedDepartment === 'all') {
      return teamMembers;
    }
    const targetDept = selectedDepartment.toLowerCase();
    return teamMembers.filter(m => {
      const mainDept = getMemberMainDepartment(m).toLowerCase();
      return mainDept === targetDept;
    });
  }, [teamMembers, selectedDepartment]);

  // Selected date for team sheet view
  const [selectedSheetDate, setSelectedSheetDate] = useState<string>(todayStr);
  const isDateFiltered = selectedSheetDate !== todayStr;


  // Custom Date Picker Popover state
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());

  // Attendances Cache Map
  const [attendances, setAttendances] = useState<Record<string, AttendanceRecord>>(() => {
    const map: Record<string, AttendanceRecord> = {};
    for (const att of initialAttendances) {
      map[`${att.userId}_${att.date}`] = att;
    }
    return map;
  });

  // Leave Requests State & Lookup Map
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestItem[]>(initialLeaveRequests || []);
  const [leaveFeedback, setLeaveFeedback] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);
  const [decidingLeaveId, setDecidingLeaveId] = useState<string | null>(null);

  const leaveRequestMap = useMemo(() => {
    const map = new Map<string, LeaveRequestItem>();
    for (const lr of leaveRequests) {
      if (lr?.userId && lr?.date && !map.has(`${lr.userId}_${lr.date}`)) {
        map.set(`${lr.userId}_${lr.date}`, lr);
      }
    }
    return map;
  }, [leaveRequests]);

  const getLeaveRequest = (userId: string, dateStr: string) =>
    leaveRequestMap.get(`${userId}_${dateStr}`);

  const myPlannedLeaves = useMemo(() => {
    return leaveRequests
      .filter((lr) => lr.userId === currentUser.id)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6);
  }, [leaveRequests, currentUser.id]);

  const pendingTeamLeaves = useMemo(() => {
    if (!isManagerOrAdmin) return [];
    return leaveRequests
      .filter((lr) => lr.status === 'PENDING' && lr.userId !== currentUser.id)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [leaveRequests, isManagerOrAdmin, currentUser.id]);

  // Loading state
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Dialog State for clicking a specific date in calendar
  const [dialogOpen, setDialogOpen] = useState(false);
  const [activeDateStr, setActiveDateStr] = useState<string>('');
  const [activeStatus, setActiveStatus] = useState<'PRESENT' | 'HALF_DAY' | 'ABSENT'>('PRESENT');
  const [activeNote, setActiveNote] = useState<string>('');

  // Confirmation Popup State
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    userId: string;
    userName: string;
    dateStr: string;
    status: 'PRESENT' | 'HALF_DAY' | 'ABSENT';
    statusLabel: string;
    note?: string;
  }>({
    open: false,
    userId: '',
    userName: '',
    dateStr: '',
    status: 'PRESENT',
    statusLabel: 'Present (P)',
    note: ''
  });

  const selectedUser = useMemo(() => {
    return teamMembers.find(m => m.id === selectedUserId) || {
      id: currentUser.id,
      name: currentUser.name,
      email: currentUser.email,
      role: { name: currentUser.role },
      department: { id: '', name: currentUser.department }
    };
  }, [teamMembers, selectedUserId, currentUser]);

  // Track mount state for SSR hydration safety
  const [isMounted, setIsMounted] = useState(false);

  // Live ticking counter for working time
  const [nowTick, setNowTick] = useState(0);
  const [expandedBreakSummary, setExpandedBreakSummary] = useState<{
    userId: string;
    category: 'overall' | 'lunch' | 'short' | 'tea' | 'meeting';
  } | null>(null);
  const [breakHistoryModal, setBreakHistoryModal] = useState<{
    open: boolean;
    mode: 'day' | 'month';
    dateStr?: string;
    category: 'overall' | 'lunch' | 'short' | 'tea' | 'meeting';
  }>({
    open: false,
    mode: 'month',
    category: 'overall',
  });
  useEffect(() => {
    setIsMounted(true);
    setNowTick(Date.now());
    const interval = setInterval(() => {
      setNowTick(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Fetch attendance records when month changes
  const fetchMonthAttendances = async (monthDate: Date) => {
    const monthStr = format(monthDate, 'yyyy-MM');
    try {
      const res = await fetch(`/api/attendance?month=${monthStr}&_t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (!res.ok) {
        console.warn(`Could not sync month attendance for ${monthStr} (status: ${res.status})`);
        return;
      }
      const data = await res.json();
      if (data && Array.isArray(data.attendances)) {
        setAttendances(prev => {
          const next = { ...prev };
          for (const att of data.attendances) {
            next[`${att.userId}_${att.date}`] = att;
          }
          return next;
        });
      }
    } catch (err) {
      console.warn('Network issue fetching month attendances:', err);
    }
  };

  // Fetch leave requests (so Outlook approve/reject status reflects live)
  const fetchLeaveRequests = async () => {
    try {
      const res = await fetch(`/api/leave-requests?_t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data && Array.isArray(data.leaveRequests)) {
        setLeaveRequests(data.leaveRequests);
      }
    } catch (err) {
      console.warn('Network issue fetching leave requests:', err);
    }
  };

  // Listen to attendance updates from header or other components
  useEffect(() => {
    const handleSessionUpdate = (e: any) => {
      if (e?.detail && e.detail.userId && e.detail.date) {
        setAttendances(prev => ({
          ...prev,
          [`${e.detail.userId}_${e.detail.date}`]: e.detail
        }));
      }
      fetchMonthAttendances(currentMonthDate);
    };
    window.addEventListener('attendance-session-updated', handleSessionUpdate);

    // Cross-tab broadcast sync
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('vastu-attendance-sync');
      channel.onmessage = (event) => {
        if (event.data?.type === 'ATTENDANCE_UPDATED') {
          fetchMonthAttendances(currentMonthDate);
        }
      };
    } catch { }

    return () => {
      window.removeEventListener('attendance-session-updated', handleSessionUpdate);
      channel?.close();
    };
  }, [currentMonthDate]);

  // Sync fresh attendances and leave statuses on mount and on window focus (fallback periodic sync every 5 minutes)
  useEffect(() => {
    fetchMonthAttendances(currentMonthDate);
    fetchLeaveRequests();

    const onFocus = () => {
      if (!document.hidden) {
        fetchMonthAttendances(currentMonthDate);
        fetchLeaveRequests();
      }
    };
    window.addEventListener('focus', onFocus);

    // Fallback sync every 5 minutes (300s) instead of 15s to protect Supabase Nano connection pool
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchMonthAttendances(currentMonthDate);
        fetchLeaveRequests();
      }
    }, 300000);

    return () => {
      window.removeEventListener('focus', onFocus);
      clearInterval(interval);
    };
  }, [currentMonthDate]);

  // Helpers for time formatting (strictly IST so SSR and browser render identical times)
  const formatTimeOnly = (dateVal: number | string | Date | null | undefined, includeSeconds = false) => {
    return formatIstTime(dateVal, includeSeconds);
  };

  const formatBreakTimeRange = (startTime: number | string | Date, endTime?: number | string | Date) => {
    const startSimple = formatTimeOnly(startTime, false);
    const endSimple = endTime ? formatTimeOnly(endTime, false) : '';

    // If start and end are in the same minute (e.g. short test or quick break), show seconds so start and end are clearly distinguished!
    if (endTime && startSimple === endSimple) {
      return `${formatTimeOnly(startTime, true)} - ${formatTimeOnly(endTime, true)}`;
    }

    return `${startSimple}${endSimple ? ` - ${endSimple}` : ''}`;
  };

  const formatSecondsToHMS = (totalSec: number) => {
    const hours = Math.floor(totalSec / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  };

  const classifyBreakCategory = (
    rawType?: string | null,
    countsAsWorking?: boolean | null
  ): 'lunch' | 'short' | 'tea' | 'meeting' | 'other' => {
    if (isMeetingBreakType(rawType, countsAsWorking)) return 'meeting';
    const t = (rawType || '').toLowerCase();
    if (t.includes('lunch')) return 'lunch';
    if (t.includes('short')) return 'short';
    if (t.includes('tea')) return 'tea';
    return 'other';
  };

  const getRecordBreakSummary = (
    record: AttendanceRecord | undefined,
    dateStr: string,
    isTodayDate: boolean
  ) => {
    const rawList = sanitizeBreaksForDate(
      Array.isArray(record?.breaks) ? record.breaks : [],
      dateStr
    );
    const breaksList = rawList.filter((b: any) => !isCheckoutGapBreak(b));

    const liveStartMs = record?.currentBreakStart ? new Date(record.currentBreakStart).getTime() : 0;
    const hasLiveBreak = Boolean(record?.currentBreakStart && !Number.isNaN(liveStartMs));
    const liveElapsedSec =
      hasLiveBreak && isTodayDate && isMounted && nowTick > liveStartMs
        ? Math.max(0, Math.floor((nowTick - liveStartMs) / 1000))
        : 0;
    const liveCat = hasLiveBreak ? classifyBreakCategory(record?.currentBreakType) : null;

    let lunchSec = 0;
    let shortSec = 0;
    let teaSec = 0;
    let meetingSec = 0;
    let overallBreakSec = 0;
    let lunchCount = 0;
    let shortCount = 0;
    let teaCount = 0;
    let meetingCount = 0;
    let overallBreakCount = 0;

    for (const b of breaksList) {
      const dur = Math.max(0, Number(b.durationSeconds) || 0);
      const cat = classifyBreakCategory(b.type, b.countsAsWorkingTime);
      overallBreakSec += dur;
      overallBreakCount += 1;
      if (cat === 'meeting') {
        meetingSec += dur;
        meetingCount += 1;
      } else if (cat === 'lunch') {
        lunchSec += dur;
        lunchCount += 1;
      } else if (cat === 'short') {
        shortSec += dur;
        shortCount += 1;
      } else if (cat === 'tea') {
        teaSec += dur;
        teaCount += 1;
      }
    }

    if (hasLiveBreak) {
      overallBreakSec += liveElapsedSec;
      overallBreakCount += 1;
      if (liveCat === 'meeting') {
        meetingSec += liveElapsedSec;
        meetingCount += 1;
      } else if (liveCat === 'lunch') {
        lunchSec += liveElapsedSec;
        lunchCount += 1;
      } else if (liveCat === 'short') {
        shortSec += liveElapsedSec;
        shortCount += 1;
      } else if (liveCat === 'tea') {
        teaSec += liveElapsedSec;
        teaCount += 1;
      }
    }

    const summaryButtons: Array<{
      key: 'overall' | 'lunch' | 'short' | 'tea' | 'meeting';
      emoji: string;
      label: string;
      count: number;
      seconds: number;
      tone: 'overall' | 'break' | 'meeting';
    }> = [
      { key: 'overall', emoji: '📋', label: 'Overall', count: overallBreakCount, seconds: overallBreakSec, tone: 'overall' },
      { key: 'lunch', emoji: '🍱', label: 'Lunch Break', count: lunchCount, seconds: lunchSec, tone: 'break' },
      { key: 'short', emoji: '⏱️', label: 'Short Break', count: shortCount, seconds: shortSec, tone: 'break' },
      { key: 'tea', emoji: '☕', label: 'Tea Break', count: teaCount, seconds: teaSec, tone: 'break' },
      { key: 'meeting', emoji: '🤝', label: 'Meeting Working', count: meetingCount, seconds: meetingSec, tone: 'meeting' },
    ];

    return {
      breaksList,
      hasLiveBreak,
      liveElapsedSec,
      liveCat,
      overallBreakCount,
      overallBreakSec,
      summaryButtons,
    };
  };

  const formatDurationMinutes = (seconds?: number) => {
    if (!seconds || seconds <= 0) return '0s';
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const remSecs = seconds % 60;
    if (mins < 60) {
      return remSecs > 0 ? `${mins}m ${remSecs}s` : `${mins}m`;
    }
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
  };

  // Helper to compute live working time and break status
  const getMemberWorkingTime = (record: AttendanceRecord | undefined, isToday: boolean) => {
    if (!record || !record.checkInTime || record.status === 'ABSENT') {
      return { text: '--:--', isWorking: false, isBreak: false, isCheckedOut: false, isAutoCheckedOut: false };
    }

    const cTime = new Date(record.checkInTime).getTime();
    if (isNaN(cTime)) return { text: '--:--', isWorking: false, isBreak: false, isCheckedOut: false, isAutoCheckedOut: false };

    const coTime = record.checkOutTime ? new Date(record.checkOutTime).getTime() : null;
    const cbStart = record.currentBreakStart ? new Date(record.currentBreakStart).getTime() : null;

    const pastBreaks = sanitizeBreaksForDate(
      Array.isArray(record.breaks) ? record.breaks : [],
      record.date || todayStr
    );
    const totalPastBreaksSec = sumNonWorkingBreakSeconds(pastBreaks);

    // 1. Explicit check-out was recorded
    if (coTime) {
      const totalSec = Math.max(0, Math.floor((coTime - cTime) / 1000) - totalPastBreaksSec);
      return {
        text: formatSecondsToHMS(totalSec),
        subtext: 'Checked Out',
        isWorking: false,
        isBreak: false,
        isCheckedOut: true,
        isAutoCheckedOut: false
      };
    }

    // 2. Auto Check-Out at 7:10 PM (19:10) rule for unstamped records:
    // If it's a past date OR today has reached/passed 7:10 PM
    const recordDateStr = record.date || todayStr;
    const autoCheckoutMs = getIstAutoCheckoutMs(recordDateStr);
    const nowMs = nowTick;

    const isPastDate = recordDateStr < todayStr || (!isToday && recordDateStr !== todayStr);
    const isTodayPast710 = isToday && nowMs >= autoCheckoutMs;

    if (isPastDate || isTodayPast710) {
      // Effective auto checkout is 7:10 PM (or check-in time if checked in after 7:10 PM)
      const effectiveOutMs = Math.max(cTime, autoCheckoutMs);
      const actualWorkingSec = Math.max(0, Math.floor((effectiveOutMs - cTime) / 1000) - totalPastBreaksSec);
      return {
        text: formatSecondsToHMS(actualWorkingSec),
        subtext: 'Auto Check-Out (07:10 PM)',
        isWorking: false,
        isBreak: false,
        isCheckedOut: true,
        isAutoCheckedOut: true
      };
    }

    // 3. Currently on break today (before 7:10 PM)
    if (cbStart && record.currentBreakType) {
      const liveNow = (isToday && isMounted) ? nowTick : cbStart;
      const isLiveMeeting = isMeetingBreakType(record.currentBreakType);
      const effectiveBreakRef = isLiveMeeting ? liveNow : cbStart;
      const elapsedAtBreakStart = Math.max(0, Math.floor((effectiveBreakRef - cTime) / 1000) - totalPastBreaksSec);
      const currentBreakElapsed = Math.max(0, Math.floor((liveNow - cbStart) / 1000));
      return {
        text: formatSecondsToHMS(elapsedAtBreakStart),
        breakElapsedText: formatSecondsToHMS(currentBreakElapsed),
        breakType: record.currentBreakType,
        isWorking: isLiveMeeting,
        isBreak: true,
        isCheckedOut: false,
        isAutoCheckedOut: false
      };
    }

    // 4. Actively working today (before 7:10 PM)
    const now = (isToday && isMounted) ? nowTick : cTime;
    const totalElapsedSec = Math.max(0, Math.floor((now - cTime) / 1000) - totalPastBreaksSec);

    return {
      text: formatSecondsToHMS(totalElapsedSec),
      isWorking: true,
      isBreak: false,
      isCheckedOut: false,
      isAutoCheckedOut: false
    };
  };



  const handlePrevMonth = () => {
    const nextDate = subMonths(currentMonthDate, 1);
    setCurrentMonthDate(nextDate);
    fetchMonthAttendances(nextDate);
  };

  const handleNextMonth = () => {
    const nextDate = addMonths(currentMonthDate, 1);
    setCurrentMonthDate(nextDate);
    fetchMonthAttendances(nextDate);
  };

  const handleTodayClick = () => {
    const now = new Date();
    setCurrentMonthDate(now);
    fetchMonthAttendances(now);
  };

  // Sync fresh attendances whenever selectedSheetDate changes
  useEffect(() => {
    let isCancelled = false;
    const fetchDateAttendances = async () => {
      try {
        const res = await fetch(`/api/attendance?date=${selectedSheetDate}&_t=${Date.now()}`, {
          cache: 'no-store'
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.attendances && !isCancelled) {
          setAttendances(prev => {
            const next = { ...prev };
            for (const att of data.attendances) {
              next[`${att.userId}_${att.date}`] = att;
            }
            return next;
          });
        }
      } catch (err) {
        console.warn('Failed to fetch attendance for selected date:', err);
      }
    };

    fetchDateAttendances();

    // If month changed, also sync currentMonthDate & calendarMonth so calendars stay in sync
    try {
      const parsed = parseISO(selectedSheetDate);
      if (!isNaN(parsed.getTime())) {
        const selectedMonthKey = format(parsed, 'yyyy-MM');
        const currentMonthKey = format(currentMonthDate, 'yyyy-MM');
        if (selectedMonthKey !== currentMonthKey) {
          setCurrentMonthDate(parsed);
          fetchMonthAttendances(parsed);
        }
        setCalendarMonth(parsed);
      }
    } catch { }

    return () => {
      isCancelled = true;
    };
  }, [selectedSheetDate]);

  // Render custom calendar days for Sheet Date popover picker
  const renderCustomCalendarDays = () => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < firstDayIndex; i++) {
      cells.push(<div key={`empty-${i}`} className="w-9 h-9" />);
    }

    for (let day = 1; day <= totalDays; day++) {
      const dayDate = new Date(year, month, day);
      const dayStr = format(dayDate, 'yyyy-MM-dd');
      const isSelected = dayStr === selectedSheetDate;
      const isToday = dayStr === todayStr;
      const dayOfWeek = dayDate.getDay();
      const isSunday = dayOfWeek === 0;
      const holidayForDay = holidayMap.get(dayStr);
      const isOfficialHoliday = holidayForDay?.type === 'HOLIDAY';
      const isOptionalHoliday = holidayForDay?.type === 'OPTIONAL_HOLIDAY';

      cells.push(
        <button
          key={`day-${day}`}
          type="button"
          onClick={() => {
            setSelectedSheetDate(dayStr);
            setDatePickerOpen(false);
          }}
          title={holidayForDay ? `${holidayForDay.name} (${holidayForDay.type === 'HOLIDAY' ? 'Holiday' : 'Optional'})` : undefined}
          className={cn(
            "w-9 h-9 rounded-xl text-xs font-bold flex items-center justify-center transition-all cursor-pointer relative",
            isSelected
              ? "bg-[#CC9630] text-white shadow-md ring-2 ring-[#CC9630]/40 font-black scale-105 z-10"
              : isToday
                ? "border-2 border-[#CC9630] text-[#CC9630] font-black hover:bg-amber-50"
                : isOfficialHoliday
                  ? "text-purple-700 font-bold hover:bg-purple-50"
                  : isOptionalHoliday
                    ? "text-blue-700 font-bold hover:bg-blue-50"
                    : isSunday
                      ? "text-rose-600 font-bold hover:bg-rose-50"
                      : "text-gray-800 font-semibold hover:bg-amber-100/60 hover:text-[#CC9630]"
          )}
        >
          {day}
          {holidayForDay && !isSelected && (
            <span className={cn(
              "w-1 h-1 rounded-full absolute top-1 right-1",
              isOfficialHoliday ? "bg-purple-500" : "bg-blue-500"
            )}></span>
          )}
          {isToday && !isSelected && (
            <span className="w-1.5 h-1.5 rounded-full bg-[#CC9630] absolute bottom-1"></span>
          )}
        </button>
      );
    }
    return cells;
  };


  // Helper to get attendance for a user and date
  const getRecord = (userId: string, dateStr: string): AttendanceRecord | undefined => {
    return attendances[`${userId}_${dateStr}`];
  };

  // Open confirmation popup before marking attendance
  const requestConfirmAttendance = (
    userId: string,
    userName: string,
    dateStr: string,
    status: 'PRESENT' | 'HALF_DAY' | 'ABSENT',
    note?: string
  ) => {
    if (dateStr < todayStr && !isManagerOrAdmin) {
      alert('Past attendance cannot be edited by regular members. Only managers and admin can regularize past dates.');
      return;
    }
    if (dateStr > todayStr && status === 'PRESENT') {
      alert('Cannot mark Present for future dates. You can mark Leave/Absent or Half Day.');
      return;
    }

    const label = status === 'PRESENT' ? 'Present (P)' : status === 'HALF_DAY' ? 'Half Day (HL)' : 'Absent / Leave (AB)';

    setConfirmDialog({
      open: true,
      userId,
      userName,
      dateStr,
      status,
      statusLabel: label,
      note: note || ''
    });
  };

  // Execute attendance update
  const markAttendance = async (userId: string, dateStr: string, status: 'PRESENT' | 'HALF_DAY' | 'ABSENT', note?: string) => {
    if (dateStr < todayStr && !isManagerOrAdmin) {
      alert('Past attendance cannot be edited by regular members. Only managers and admin can regularize past dates.');
      return;
    }
    if (dateStr > todayStr && status === 'PRESENT') {
      alert('Cannot mark Present for future dates. You can mark Leave/Absent or Half Day.');
      return;
    }

    setIsSubmitting(true);
    try {
      const now = new Date();
      const isPast = dateStr < todayStr;
      const defaultPastIn = new Date(`${dateStr}T04:30:00.000Z`); // 10:00 AM IST
      const defaultPastOut = new Date(`${dateStr}T13:40:00.000Z`); // 07:10 PM IST

      const isSelfTodayCheckIn =
        status === 'PRESENT' && dateStr === todayStr && userId === currentUser.id;
      let checkInLoc: { lat: number; lng: number } | null = null;
      if (isSelfTodayCheckIn) {
        checkInLoc = await getBrowserLocation({ required: true });
        if (!checkInLoc) {
          throw new Error('Location access is required to check in. Please allow location and try again.');
        }
      }

      const checkInPayload = status === 'PRESENT'
        ? (isPast ? defaultPastIn.toISOString() : now.toISOString())
        : undefined;
      const checkOutPayload = (status === 'PRESENT' && isPast)
        ? defaultPastOut.toISOString()
        : undefined;

      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          date: dateStr,
          status,
          ...(isSelfTodayCheckIn ? { action: 'CHECK_IN' } : {}),
          ...(checkInLoc ? { checkInLat: checkInLoc.lat, checkInLng: checkInLoc.lng } : {}),
          checkInTime: checkInPayload,
          checkOutTime: checkOutPayload,
          note: note || undefined
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update attendance');

      if (data.attendance) {
        setAttendances(prev => ({
          ...prev,
          [`${userId}_${dateStr}`]: data.attendance
        }));
      }
      setDialogOpen(false);
      setConfirmDialog(prev => ({ ...prev, open: false }));

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('attendance-session-updated', { detail: data.attendance }));
      }
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to record attendance');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Plan leave for an upcoming date (creates PENDING LeaveRequest + sends Outlook approval mail)
  const submitLeavePlan = async (
    userId: string,
    dateStr: string,
    leaveType: 'ABSENT' | 'HALF_DAY',
    reason: string
  ) => {
    setIsSubmitting(true);
    setLeaveFeedback(null);
    try {
      const res = await fetch('/api/leave-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          date: dateStr,
          leaveType,
          reason: reason.trim() || undefined
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit leave plan');
      }

      if (data.leaveRequest) {
        setLeaveRequests((prev) => {
          const filtered = prev.filter((item) => item.id !== data.leaveRequest.id);
          return [data.leaveRequest, ...filtered];
        });
      }

      const formattedDay = (() => {
        try {
          return format(parseISO(dateStr), 'dd MMM yyyy');
        } catch {
          return dateStr;
        }
      })();

      if (data.emailSent) {
        setLeaveFeedback({
          type: 'success',
          message: `Leave plan saved for ${formattedDay} and Outlook approval email sent from ${currentUser.email || 'your account'}!`
        });
      } else if (!data.emailConfigured) {
        setLeaveFeedback({
          type: 'info',
          message: `Leave plan saved for ${formattedDay} (Pending Approval). In-portal notification sent; configure Microsoft Graph keys in .env to enable Outlook email sending.`
        });
      } else {
        setLeaveFeedback({
          type: 'info',
          message: `Leave plan saved for ${formattedDay} (Pending Approval). Outlook email could not be delivered (${data.emailError || 'mail error'}), so your manager was notified in the portal.`
        });
      }

      setDialogOpen(false);
    } catch (err: unknown) {
      console.error(err);
      alert(err instanceof Error ? err.message : 'Failed to submit leave plan');
    } finally {
      setIsSubmitting(false);
    }
  };

  // In-portal Approve / Reject handler for Managers & Admins
  const handleLeaveDecision = async (leaveId: string, decision: 'APPROVED' | 'REJECTED') => {
    setDecidingLeaveId(leaveId);
    setLeaveFeedback(null);
    try {
      const res = await fetch('/api/leave-requests/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: leaveId, decision })
      });
      const data = await res.json();
      if (data.leaveRequest) {
        setLeaveRequests((prev) =>
          prev.map((item) => (item.id === data.leaveRequest.id ? data.leaveRequest : item))
        );
      }
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update leave decision');
      }
      if (data.attendance) {
        setAttendances((prev) => ({
          ...prev,
          [`${data.attendance.userId}_${data.attendance.date}`]: data.attendance
        }));
      }

      setLeaveFeedback({
        type: 'success',
        message: `Leave request ${decision === 'APPROVED' ? 'approved' : 'rejected'} successfully.`
      });
    } catch (err: unknown) {
      console.error(err);
      alert(err instanceof Error ? err.message : 'Failed to process leave request');
    } finally {
      setDecidingLeaveId(null);
    }
  };

  // Open date details modal from calendar
  const handleOpenDateModal = (dateStr: string) => {
    setActiveDateStr(dateStr);
    const existing = getRecord(selectedUserId, dateStr);
    const existingLeave = dateStr > todayStr ? getLeaveRequest(selectedUserId, dateStr) : undefined;
    if (existingLeave) {
      setActiveStatus(existingLeave.leaveType === 'HALF_DAY' ? 'HALF_DAY' : 'ABSENT');
      setActiveNote(existingLeave.reason || '');
    } else if (existing) {
      setActiveStatus(existing.status);
      setActiveNote(existing.note || '');
    } else {
      if (dateStr > todayStr) {
        setActiveStatus('ABSENT');
      } else {
        setActiveStatus('PRESENT');
      }
      setActiveNote('');
    }
    setDialogOpen(true);
  };

  // Calculate monthly calendar days
  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonthDate);
    const monthEnd = endOfMonth(currentMonthDate);
    const startWeek = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endWeek = endOfWeek(monthEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: startWeek, end: endWeek });
  }, [currentMonthDate]);

  // Monthly stats for selected user
  const monthlyStats = useMemo(() => {
    const monthStart = startOfMonth(currentMonthDate);
    const monthEnd = endOfMonth(currentMonthDate);
    const daysInCurrentMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

    let presentCount = 0;
    let halfDayCount = 0;
    let absentCount = 0;
    let markedCount = 0;

    for (const day of daysInCurrentMonth) {
      const dStr = format(day, 'yyyy-MM-dd');
      const isSunday = day.getDay() === 0;
      const isOfficialHoliday = holidayMap.get(dStr)?.type === 'HOLIDAY';
      const rec = getRecord(selectedUserId, dStr);
      const effectiveStatus = getEffectiveAttendanceStatus(rec, dStr, todayStr, nowTick);
      const hasCheckedIn = Boolean(rec && (rec.checkInTime || effectiveStatus === 'PRESENT' || effectiveStatus === 'HALF_DAY'));

      if (hasCheckedIn) {
        markedCount++;
        if (effectiveStatus === 'HALF_DAY') halfDayCount++;
        else presentCount++;
      } else if (isSunday || isOfficialHoliday) {
        // Sunday or Official Holiday is off when not checked in - not counted as absent
      } else if (rec) {
        markedCount++;
        if (effectiveStatus === 'ABSENT') absentCount++;
      }
    }

    const effectiveScore = presentCount + halfDayCount * 0.5;
    const rate = markedCount > 0 ? Math.round((effectiveScore / markedCount) * 100) : 0;

    return {
      totalDays: daysInCurrentMonth.length,
      presentCount,
      halfDayCount,
      absentCount,
      markedCount,
      rate
    };
  }, [currentMonthDate, selectedUserId, attendances, holidayMap, todayStr, nowTick]);

  // Today's record for current user - synchronized with live session
  const myTodayRecord = useMemo(() => {
    const rec = getRecord(currentUser.id, todayStr);
    if (!isMounted || typeof window === 'undefined') return rec;
    try {
      const saved = localStorage.getItem(`vastu_attendance_live_session_${currentUser.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.date === todayStr && parsed.status && parsed.status !== 'IDLE') {
          return {
            ...rec,
            id: rec?.id || 'live-today',
            userId: currentUser.id,
            date: todayStr,
            status: rec?.status || (parsed.status === 'IDLE' ? 'ABSENT' : 'PRESENT'),
            checkInTime: (parsed.checkInTime ? new Date(parsed.checkInTime).toISOString() : null) || rec?.checkInTime,
            checkInLat: parsed.checkInLat ?? rec?.checkInLat ?? null,
            checkInLng: parsed.checkInLng ?? rec?.checkInLng ?? null,
            checkInAddress: parsed.checkInAddress ?? rec?.checkInAddress ?? null,
            checkOutTime: (parsed.status === 'CHECKED_OUT' && parsed.checkOutTime)
              ? new Date(parsed.checkOutTime).toISOString()
              : rec?.checkOutTime,
            checkOutLat: (parsed.status === 'CHECKED_OUT' ? parsed.checkOutLat : null) ?? rec?.checkOutLat ?? null,
            checkOutLng: (parsed.status === 'CHECKED_OUT' ? parsed.checkOutLng : null) ?? rec?.checkOutLng ?? null,
            checkOutAddress: (parsed.status === 'CHECKED_OUT' ? parsed.checkOutAddress : null) ?? rec?.checkOutAddress ?? null,
            currentBreakType: parsed.currentBreak?.type || rec?.currentBreakType,
            currentBreakStart: parsed.currentBreak?.startTime ? new Date(parsed.currentBreak.startTime).toISOString() : rec?.currentBreakStart,
            breaks: sanitizeBreaksForDate(
              (Array.isArray(parsed.breaks) && parsed.breaks.length > 0) ? parsed.breaks : rec?.breaks,
              todayStr
            ),
            createdAt: rec?.createdAt || new Date().toISOString()
          } as AttendanceRecord;
        }
      }
    } catch { }
    return rec;
  }, [attendances, currentUser.id, todayStr, nowTick]);

  // Filtered team members for roster (department filter + text search)
  const filteredMembers = useMemo(() => {
    if (!searchMember.trim()) return departmentMembers;
    const q = searchMember.toLowerCase();
    return departmentMembers.filter(m => {
      const mainDept = getMemberMainDepartment(m);
      const subDept = getMemberSubDepartment(m);
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.role.name.toLowerCase().includes(q) ||
        mainDept.toLowerCase().includes(q) ||
        (subDept && subDept.toLowerCase().includes(q))
      );
    });
  }, [departmentMembers, searchMember]);

  // Search matches across other departments (to guide user when searching on a department page)
  const otherDeptMatches = useMemo(() => {
    if (!searchMember.trim() || selectedDepartment === 'all') return [];
    const q = searchMember.toLowerCase();
    return teamMembers.filter(m => {
      const mainDept = getMemberMainDepartment(m);
      const subDept = getMemberSubDepartment(m);
      if (mainDept.toLowerCase() === selectedDepartment.toLowerCase()) return false;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.role.name.toLowerCase().includes(q) ||
        mainDept.toLowerCase().includes(q) ||
        (subDept && subDept.toLowerCase().includes(q))
      );
    });
  }, [searchMember, selectedDepartment, teamMembers]);

  // Overall company stats across all team members for selected sheet date
  const companyTodayStats = useMemo(() => {
    let p = 0;
    let hd = 0;
    let ab = 0;
    let holiday = 0;
    const sheetDateObj = parseISO(selectedSheetDate);
    const isSheetSunday = !isNaN(sheetDateObj.getTime()) && sheetDateObj.getDay() === 0;
    const isSheetOfficialHoliday = holidayMap.get(selectedSheetDate)?.type === 'HOLIDAY';
    const isSheetOff = isSheetSunday || isSheetOfficialHoliday;

    for (const member of teamMembers) {
      const rec = getRecord(member.id, selectedSheetDate);
      const effectiveStatus = getEffectiveAttendanceStatus(rec, selectedSheetDate, todayStr, nowTick);
      const hasCheckedIn = Boolean(rec && (rec.checkInTime || effectiveStatus === 'PRESENT' || effectiveStatus === 'HALF_DAY'));
      if (hasCheckedIn) {
        if (effectiveStatus === 'HALF_DAY') hd++;
        else p++;
      } else if (isSheetOff) {
        holiday++;
      } else {
        ab++;
      }
    }

    return {
      total: teamMembers.length,
      present: p,
      halfDay: hd,
      absent: ab,
      holiday
    };
  }, [teamMembers, attendances, selectedSheetDate, holidayMap, todayStr, nowTick]);

  // Team summary stats for selected sheet date - computed for filtered department
  const teamTodayStats = useMemo(() => {
    let p = 0;
    let hd = 0;
    let ab = 0;
    let holiday = 0;
    const sheetDateObj = parseISO(selectedSheetDate);
    const isSheetSunday = !isNaN(sheetDateObj.getTime()) && sheetDateObj.getDay() === 0;
    const isSheetOfficialHoliday = holidayMap.get(selectedSheetDate)?.type === 'HOLIDAY';
    const isSheetOff = isSheetSunday || isSheetOfficialHoliday;

    for (const member of departmentMembers) {
      const rec = getRecord(member.id, selectedSheetDate);
      const effectiveStatus = getEffectiveAttendanceStatus(rec, selectedSheetDate, todayStr, nowTick);
      const hasCheckedIn = Boolean(rec && (rec.checkInTime || effectiveStatus === 'PRESENT' || effectiveStatus === 'HALF_DAY'));
      if (hasCheckedIn) {
        if (effectiveStatus === 'HALF_DAY') hd++;
        else p++;
      } else if (isSheetOff) {
        holiday++;
      } else {
        ab++;
      }
    }

    return {
      total: departmentMembers.length,
      present: p,
      halfDay: hd,
      absent: ab,
      holiday,
      unmarked: isSheetOff ? 0 : ab
    };
  }, [departmentMembers, attendances, selectedSheetDate, holidayMap, todayStr, nowTick]);

  const renderSheetDatePopover = (compactSunrise?: boolean) => {
    const formattedBtnDate = (() => {
      try {
        const parsed = parseISO(selectedSheetDate);
        if (isNaN(parsed.getTime())) return selectedSheetDate;
        if (compactSunrise) {
          const prefix = selectedSheetDate === todayStr ? 'Today, ' : '';
          return `${prefix}${format(parsed, 'dd MMM yyyy')}`;
        }
        return format(parsed, 'dd/MM/yyyy');
      } catch {
        return selectedSheetDate;
      }
    })();

    return (
      <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
        <PopoverTrigger
          className={cn(
            "h-8 px-3 rounded-xl border flex items-center gap-2 font-bold text-xs transition-all cursor-pointer shadow-2xs group",
            isSimple
              ? "bg-white border-amber-300 hover:border-[#CC9630] text-gray-800 rounded-lg"
              : isSunrise
                ? "bg-white/90 hover:bg-white border-amber-200/80 text-gray-800"
                : "bg-white/40 hover:bg-white/60 backdrop-blur-md border-white/60 text-gray-800 shadow-sm rounded-lg"
          )}
        >
          <CalendarIcon className={cn("h-3.5 w-3.5 group-hover:scale-110 transition-transform shrink-0", isSunrise ? "text-[#EA7B12]" : "text-[#CC9630]")} />
          <span className="font-extrabold text-gray-900 whitespace-nowrap">
            {formattedBtnDate}
          </span>
          {!compactSunrise && (
            <span className="text-[11px] text-gray-500 font-semibold">
              {(() => {
                try {
                  const parsed = parseISO(selectedSheetDate);
                  return !isNaN(parsed.getTime()) ? `(${format(parsed, 'EEE')})` : '';
                } catch {
                  return '';
                }
              })()}
            </span>
          )}
          <ChevronDown className="h-3 w-3 text-gray-400 group-hover:text-gray-700 ml-0.5 transition-colors shrink-0" />
        </PopoverTrigger>
        <PopoverContent
          align={compactSunrise ? "end" : "start"}
          sideOffset={8}
          className={cn(
            "w-[320px] p-4 rounded-3xl border shadow-2xl z-50 text-gray-800",
            isSimple
              ? "bg-white border-[#E8E5DF]"
              : "!bg-white/95 backdrop-blur-2xl border-white/60 shadow-[0_20px_50px_rgba(0,0,0,0.18)]"
          )}
        >
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-xl bg-amber-500/15 text-[#CC9630]">
                <CalendarIcon className="h-4 w-4" />
              </div>
              <div>
                <span className="text-sm font-black text-gray-900 block leading-tight">
                  {format(calendarMonth, 'MMMM yyyy')}
                </span>
                <span className="text-[10px] text-gray-400 font-semibold block">
                  Select attendance date
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCalendarMonth(prev => subMonths(prev, 1))}
                className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-amber-100/60 text-gray-600 hover:text-[#CC9630] transition-colors cursor-pointer"
                title="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setCalendarMonth(new Date())}
                className="px-2 py-0.5 rounded-lg text-[10px] font-bold text-amber-700 hover:bg-amber-100/60 transition-colors cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setCalendarMonth(prev => addMonths(prev, 1))}
                className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-amber-100/60 text-gray-600 hover:text-[#CC9630] transition-colors cursor-pointer"
                title="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-gray-400 mb-2 uppercase tracking-wider">
            <div className="text-rose-500">Su</div>
            <div>Mo</div>
            <div>Tu</div>
            <div>We</div>
            <div>Th</div>
            <div>Fr</div>
            <div className="text-amber-600">Sa</div>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {renderCustomCalendarDays()}
          </div>

          <div className="flex items-center justify-between pt-3 mt-3 border-t border-gray-100">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedSheetDate(todayStr);
                  setCalendarMonth(new Date());
                  setDatePickerOpen(false);
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-bold text-white bg-[#CC9630] hover:bg-[#b58326] transition-colors cursor-pointer shadow-2xs"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  const y = subDays(new Date(), 1);
                  setSelectedSheetDate(format(y, 'yyyy-MM-dd'));
                  setCalendarMonth(y);
                  setDatePickerOpen(false);
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-bold text-gray-700 hover:bg-amber-50 transition-colors border border-gray-200 cursor-pointer"
              >
                Yesterday
              </button>
            </div>
            <button
              type="button"
              onClick={() => setDatePickerOpen(false)}
              className="text-xs font-semibold text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </PopoverContent>
      </Popover>
    );
  };

  const renderSunriseKpiRow = () => {
    const presentPct = teamTodayStats.total > 0 ? Math.round((teamTodayStats.present / teamTodayStats.total) * 1000) / 10 : 0;
    const halfDayPct = teamTodayStats.total > 0 ? Math.round((teamTodayStats.halfDay / teamTodayStats.total) * 1000) / 10 : 0;
    const absentPct = teamTodayStats.total > 0 ? Math.round((teamTodayStats.absent / teamTodayStats.total) * 1000) / 10 : 0;

    const kpiCardBase = isSimple
      ? "bg-white border border-[#E8E5DF] shadow-xs"
      : isSunrise
        ? "bg-white/85 backdrop-blur-xl border border-white/95 shadow-[0_6px_22px_rgba(170,110,45,0.07)]"
        : "bg-white/40 backdrop-blur-xl border border-white/60 shadow-sm";

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={cn("rounded-2xl p-3.5 flex items-center gap-3", kpiCardBase)}>
          <div className="h-11 w-11 rounded-full bg-gradient-to-br from-[#F59E0B] to-[#EA7B12] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-[11px] font-bold text-gray-600 block truncate">
              {selectedDepartment === 'all' ? 'Total Members' : `${selectedDepartment} Members`}
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-gray-900 leading-tight">{teamTodayStats.total}</span>
              {selectedDepartment !== 'all' && (
                <span className="text-[10px] text-gray-500 font-bold">(All: {companyTodayStats.total})</span>
              )}
            </div>
          </div>
        </div>

        <div className={cn(
          "rounded-2xl p-3.5 space-y-2",
          isSunrise
            ? "bg-gradient-to-br from-emerald-50/90 to-white/85 backdrop-blur-xl border border-white/95 shadow-[0_6px_22px_rgba(16,185,129,0.08)]"
            : kpiCardBase
        )}>
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-bold text-gray-600 block truncate">Present (Checked In)</span>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-black text-emerald-700 leading-tight">{teamTodayStats.present}</span>
                <span className="text-xs font-extrabold text-gray-700">{presentPct}%</span>
              </div>
            </div>
          </div>
          <div className="h-1.5 w-full rounded-full bg-emerald-100/90 overflow-hidden">
            <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400" style={{ width: `${Math.min(100, presentPct)}%` }} />
          </div>
        </div>

        <div className={cn(
          "rounded-2xl p-3.5 space-y-2",
          isSunrise
            ? "bg-gradient-to-br from-amber-50/90 to-white/85 backdrop-blur-xl border border-white/95 shadow-[0_6px_22px_rgba(245,158,11,0.08)]"
            : kpiCardBase
        )}>
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-full bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center shrink-0">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-bold text-gray-600 block truncate">Half Day</span>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-black text-amber-800 leading-tight">{teamTodayStats.halfDay}</span>
                <span className="text-xs font-extrabold text-gray-700">{halfDayPct}%</span>
              </div>
            </div>
          </div>
          <div className="h-1.5 w-full rounded-full bg-amber-100/90 overflow-hidden">
            <div className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-400" style={{ width: `${Math.max(halfDayPct, 0)}%` }} />
          </div>
        </div>

        <div className={cn(
          "rounded-2xl p-3.5 space-y-2",
          isSunrise
            ? "bg-gradient-to-br from-rose-50/90 to-white/85 backdrop-blur-xl border border-white/95 shadow-[0_6px_22px_rgba(244,63,94,0.08)]"
            : kpiCardBase
        )}>
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-full bg-rose-100 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
              <XCircle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-bold text-gray-600 block truncate">Absent (Not Checked In)</span>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-black text-rose-700 leading-tight">{teamTodayStats.absent}</span>
                <span className="text-xs font-extrabold text-gray-700">{absentPct}%</span>
              </div>
            </div>
          </div>
          <div className="h-1.5 w-full rounded-full bg-rose-100/90 overflow-hidden">
            <div className="h-full rounded-full bg-gradient-to-r from-rose-500 to-rose-400" style={{ width: `${Math.min(100, absentPct)}%` }} />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={cn(
      "space-y-3 transition-all",
      isSimple
        ? "bg-transparent p-1 md:p-2"
        : isSunrise
          ? "bg-transparent px-3 md:px-4 pt-1 pb-4"
          : "bg-transparent px-2 md:px-3 pt-1 pb-4"
    )}>
      {(isGlobalAdmin || (isManagerOrAdmin && departmentPages.length > 1)) && (
        <DepartmentFilterBar
          departments={departmentPages.map((d) => ({ id: d.name, name: d.name, count: d.count }))}
          selectedId={selectedDepartment}
          onSelect={setSelectedDepartment}
          includeAll
          allLabel="All Departments"
          allCount={teamMembers.length}
        />
      )}


      {/* Quick Action Banner: Toggleable across all themes */}
      {showSunriseQuickPanel && (
        <div className={cn(
          "rounded-2xl p-3 md:px-5 md:py-3 transition-all",
          isSimple
            ? "bg-white border border-[#E8E5DF] shadow-xs"
            : isSunrise
              ? "bg-white/88 backdrop-blur-xl border border-white/95 shadow-sm"
              : "bg-white/30 backdrop-blur-xl border border-white/50 shadow-md"
        )}>
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.2 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                  <Sparkles className="h-3 w-3 text-amber-600" />
                  QUICK CHECK-IN
                </span>
                <span className="text-[11px] text-gray-500 font-medium">Logged in as: <strong className="text-gray-800">{currentUser.name}</strong></span>
              </div>
              <h2 className="text-base md:text-lg font-black text-gray-900 leading-tight">
                Your Attendance for Today ({formatIstLongDate()})
              </h2>
              <div className="flex items-center gap-2 text-xs flex-wrap">
                <span className="text-gray-600 text-[11px]">Current Status:</span>
                {myTodayRecord ? (
                  <span className={cn(
                    "font-black px-2.5 py-0.5 rounded-full text-[11px] inline-flex items-center gap-1 shadow-2xs",
                    myTodayRecord.status === 'PRESENT' && "bg-emerald-100 text-emerald-800 border border-emerald-300",
                    myTodayRecord.status === 'HALF_DAY' && "bg-amber-100 text-amber-800 border border-amber-300",
                    myTodayRecord.status === 'ABSENT' && "bg-rose-100 text-rose-800 border border-rose-300"
                  )}>
                    {myTodayRecord.status === 'PRESENT' && <CheckCircle2 className="h-3 w-3 text-emerald-600" />}
                    {myTodayRecord.status === 'HALF_DAY' && <Clock className="h-3 w-3 text-amber-600" />}
                    {myTodayRecord.status === 'ABSENT' && <XCircle className="h-3 w-3 text-rose-600" />}
                    {myTodayRecord.status === 'PRESENT' ? 'PRESENT' : myTodayRecord.status === 'HALF_DAY' ? 'HALF DAY' : 'ABSENT / LEAVE'}
                  </span>
                ) : (
                  <span className="font-black px-2.5 py-0.5 rounded-full text-[11px] inline-flex items-center gap-1 shadow-2xs bg-rose-100 text-rose-800 border border-rose-300">
                    <XCircle className="h-3 w-3 text-rose-600" />
                    ABSENT (Not Checked In)
                  </span>
                )}

                {myTodayRecord?.checkInTime && myTodayRecord.status !== 'ABSENT' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-mono font-bold" suppressHydrationWarning>
                    <Clock className="h-3 w-3 text-emerald-600" />
                    Check In: {formatTimeOnly(myTodayRecord.checkInTime)}
                  </span>
                )}

                {myTodayRecord?.status !== 'ABSENT' && formatShortLocation(myTodayRecord?.checkInAddress, myTodayRecord?.checkInLat, myTodayRecord?.checkInLng) && (() => {
                  const text = formatShortLocation(myTodayRecord?.checkInAddress, myTodayRecord?.checkInLat, myTodayRecord?.checkInLng);
                  const mapHref = buildGoogleMapsUrl(myTodayRecord?.checkInLat, myTodayRecord?.checkInLng);
                  return mapHref ? (
                    <a
                      href={mapHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Check-In Location: ${text} (Open in Maps)`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50/90 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-semibold max-w-[260px]"
                    >
                      <MapPin className="h-3 w-3 text-emerald-600 shrink-0" />
                      <span className="truncate">In: {text}</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50/90 text-emerald-900 border border-emerald-200 text-[11px] font-semibold max-w-[260px]">
                      <MapPin className="h-3 w-3 text-emerald-600 shrink-0" />
                      <span className="truncate">In: {text}</span>
                    </span>
                  );
                })()}

                {myTodayRecord?.checkOutTime && myTodayRecord.status !== 'ABSENT' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 text-[11px] font-mono font-bold" suppressHydrationWarning>
                    <LogOut className="h-3 w-3 text-slate-600" />
                    Check Out: {formatTimeOnly(myTodayRecord.checkOutTime)}
                  </span>
                )}

                {myTodayRecord?.status !== 'ABSENT' && formatShortLocation(myTodayRecord?.checkOutAddress, myTodayRecord?.checkOutLat, myTodayRecord?.checkOutLng) && (() => {
                  const text = formatShortLocation(myTodayRecord?.checkOutAddress, myTodayRecord?.checkOutLat, myTodayRecord?.checkOutLng);
                  const mapHref = buildGoogleMapsUrl(myTodayRecord?.checkOutLat, myTodayRecord?.checkOutLng);
                  return mapHref ? (
                    <a
                      href={mapHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Check-Out Location: ${text} (Open in Maps)`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[11px] font-semibold max-w-[260px]"
                    >
                      <MapPin className="h-3 w-3 text-slate-600 shrink-0" />
                      <span className="truncate">Out: {text}</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-300 text-[11px] font-semibold max-w-[260px]">
                      <MapPin className="h-3 w-3 text-slate-600 shrink-0" />
                      <span className="truncate">Out: {text}</span>
                    </span>
                  );
                })()}
              </div>
            </div>

            {/* 3 Quick Action Buttons for Today (Opens Confirmation Popup) - compact single row */}
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
              <Button
                type="button"
                onClick={() => requestConfirmAttendance(currentUser.id, currentUser.name, todayStr, 'PRESENT', 'Present checked in')}
                disabled={isSubmitting}
                className={cn(
                  "h-8.5 px-3.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all shrink-0",
                  myTodayRecord?.status === 'PRESENT'
                    ? "bg-emerald-600 text-white ring-2 ring-emerald-500 ring-offset-1 hover:bg-emerald-700"
                    : isSimple
                      ? "bg-white text-emerald-700 border border-emerald-300 hover:bg-emerald-50"
                      : "bg-white/40 text-emerald-900 border border-emerald-400/50 hover:bg-white/60 backdrop-blur-md"
                )}
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>Mark Present (🟢)</span>
              </Button>

              <Button
                type="button"
                onClick={() => requestConfirmAttendance(currentUser.id, currentUser.name, todayStr, 'HALF_DAY', 'Half Day marked')}
                disabled={isSubmitting}
                className={cn(
                  "h-8.5 px-3.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all shrink-0",
                  myTodayRecord?.status === 'HALF_DAY'
                    ? "bg-amber-500 text-white ring-2 ring-amber-400 ring-offset-1 hover:bg-amber-600"
                    : isSimple
                      ? "bg-white text-amber-700 border border-amber-300 hover:bg-amber-50"
                      : "bg-white/40 text-amber-900 border border-amber-400/50 hover:bg-white/60 backdrop-blur-md"
                )}
              >
                <Clock className="h-3.5 w-3.5 text-amber-600" />
                <span>Half Day (🟡)</span>
              </Button>

              <Button
                type="button"
                onClick={() => requestConfirmAttendance(currentUser.id, currentUser.name, todayStr, 'ABSENT', 'Absent marked')}
                disabled={isSubmitting}
                className={cn(
                  "h-8.5 px-3.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all shrink-0",
                  myTodayRecord?.status === 'ABSENT'
                    ? "bg-rose-600 text-white ring-2 ring-rose-500 ring-offset-1 hover:bg-rose-700"
                    : isSimple
                      ? "bg-white text-rose-700 border border-rose-300 hover:bg-rose-50"
                      : "bg-white/40 text-rose-900 border border-rose-400/50 hover:bg-white/60 backdrop-blur-md"
                )}
              >
                <XCircle className="h-3.5 w-3.5 text-rose-600" />
                <span>Absent / Leave (🔴)</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Tabs & View Selector: TEAM DAILY SHEET FIRST, CALENDAR SECOND */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className={cn(
          "flex items-center gap-1.5 p-1 rounded-xl w-fit transition-all",
          isSimple
            ? "bg-white border border-[#E8E5DF] shadow-xs"
            : isSunrise
              ? "bg-white/85 backdrop-blur-xl border border-white/95 shadow-[0_4px_16px_rgba(170,110,45,0.06)]"
              : "bg-white/30 backdrop-blur-xl border border-white/50 shadow-xs"
        )}>
          {/* 1. Team Daily Sheet FIRST */}
          {isManagerOrAdmin && (
            <button
              onClick={() => setActiveTab('team_sheet')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer",
                activeTab === 'team_sheet'
                  ? isSunrise
                    ? "bg-gradient-to-r from-[#F59E0B] to-[#EA7B12] text-white shadow-2xs"
                    : "bg-[#CC9630] text-white shadow-2xs"
                  : "text-gray-600 hover:text-gray-900 hover:bg-amber-50/60"
              )}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Team Daily Sheet ({departmentMembers.length})</span>
            </button>
          )}

          {/* 2. Monthly Calendar SECOND */}
          <button
            onClick={() => setActiveTab('calendar')}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer",
              activeTab === 'calendar'
                ? isSunrise
                  ? "bg-gradient-to-r from-[#F59E0B] to-[#EA7B12] text-white shadow-2xs"
                  : "bg-[#CC9630] text-white shadow-2xs"
                : "text-gray-600 hover:text-gray-900 hover:bg-amber-50/60"
            )}
          >
            <CalendarIcon className="h-3.5 w-3.5" />
            <span>Monthly Calendar</span>
          </button>

          {/* 3. Upload Holiday List (Super Admin / Admin) */}
          {isGlobalAdmin && (
            <button
              type="button"
              onClick={() => setIsHolidayModalOpen(true)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 border cursor-pointer",
                isSimple
                  ? "bg-amber-50/90 hover:bg-amber-100 text-amber-900 border-amber-300 shadow-2xs"
                  : isSunrise
                    ? "bg-[#FFF8EE] hover:bg-amber-50 text-[#9A5012] border-amber-200/80 shadow-2xs"
                    : "bg-white/40 hover:bg-white/70 text-amber-950 border-amber-300/70 shadow-2xs backdrop-blur-md"
              )}
              title="Upload official & optional holidays list via CSV / Excel"
            >
              <Upload className={cn("h-3.5 w-3.5", isSunrise ? "text-[#EA7B12]" : "text-[#CC9630]")} />
              <span>Upload Holiday List</span>
              {holidays.length > 0 && (
                <span className={cn(
                  "px-1.5 py-0.2 rounded-full text-[10px] font-black text-white leading-none",
                  isSunrise ? "bg-[#EA7B12]" : "bg-[#CC9630]"
                )}>
                  {holidays.length}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Right side controls: Member Selector (in Calendar view) */}
        {activeTab === 'calendar' && isManagerOrAdmin && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {/* Member Selector (when in Monthly Calendar view) */}
            <div className={cn(
              "flex items-center gap-1 px-1.5 py-1 rounded-xl transition-all h-9",
              isSimple
                ? "bg-white border border-[#E8E5DF] shadow-xs"
                : isSunrise
                  ? "bg-white/85 backdrop-blur-xl border border-white/95 shadow-[0_4px_16px_rgba(170,110,45,0.06)]"
                  : "bg-white/30 backdrop-blur-xl border border-white/50 shadow-xs"
            )}>
              <Select value={selectedUserId} onValueChange={(val) => { if (val) setSelectedUserId(val); }}>
                <SelectTrigger
                  size="sm"
                  className="h-7 w-auto max-w-[250px] px-1.5 py-0 font-bold text-xs text-gray-900 border-none bg-transparent shadow-none focus:ring-0 focus-visible:ring-0 cursor-pointer"
                >
                  <span className="text-[11px] font-bold text-gray-500 flex items-center gap-1 shrink-0">
                    <User className="h-3.5 w-3.5 text-[#CC9630]" /> Member:
                  </span>
                  <SelectValue placeholder="Select Member" className="truncate">
                    {selectedUserId === currentUser.id
                      ? `${currentUser.name} (Me)`
                      : teamMembers.find(m => m.id === selectedUserId)?.name || 'Select Member'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className={cn(
                  "max-h-72 rounded-2xl border shadow-2xl z-50 text-gray-900",
                  isSimple
                    ? "bg-white border-[#E8E5DF]"
                    : "!bg-white/30 backdrop-blur-2xl border-white/50 shadow-[0_20px_50px_rgba(0,0,0,0.15)]"
                )}>
                  <SelectItem value={currentUser.id} className={cn(
                    "font-bold text-[#CC9630] cursor-pointer rounded-xl transition-colors",
                    isSimple ? "hover:bg-amber-50" : "hover:bg-white/50 focus:bg-white/60 focus:text-[#CC9630]"
                  )}>
                    👤 My Own Attendance ({currentUser.name})
                  </SelectItem>
                  {departmentMembers.filter(m => m.id !== currentUser.id).map(member => (
                    <SelectItem
                      key={member.id}
                      value={member.id}
                      className={cn(
                        "text-xs font-medium cursor-pointer rounded-xl transition-colors",
                        isSimple ? "hover:bg-amber-50" : "hover:bg-white/50 focus:bg-white/60 focus:text-gray-900"
                      )}
                    >
                      {member.name} ({member.role.name} - {member.department?.name || 'General'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
      </div>

      {/* ===================== LEAVE STATUS & OUTLOOK APPROVAL BANNER ===================== */}
      {(leaveFeedback || pendingTeamLeaves.length > 0 || myPlannedLeaves.length > 0) && (
        <div className="space-y-2.5">
          {leaveFeedback && (
            <div className={cn(
              "rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-3 border shadow-2xs",
              leaveFeedback.type === 'success' && "bg-emerald-50 border-emerald-200 text-emerald-900",
              leaveFeedback.type === 'info' && "bg-blue-50 border-blue-200 text-blue-900",
              leaveFeedback.type === 'error' && "bg-rose-50 border-rose-200 text-rose-900"
            )}>
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 shrink-0" />
                <span>{leaveFeedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setLeaveFeedback(null)}
                className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {pendingTeamLeaves.length > 0 && (
            <div className={cn(
              "rounded-2xl p-3.5 shadow-xs space-y-2.5 transition-all",
              isSimple
                ? "bg-amber-50/70 border border-amber-200"
                : "bg-white/40 backdrop-blur-xl border border-amber-300/60"
            )}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-amber-500 text-white text-xs font-black">
                    {pendingTeamLeaves.length}
                  </span>
                  <div>
                    <h3 className="text-xs font-black text-gray-900 uppercase tracking-wider">
                      Pending Leave Approvals
                    </h3>
                    <p className="text-[11px] text-gray-600">
                      Approve or reject directly here or via your Outlook notification email.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {pendingTeamLeaves.map((lr) => {
                  const formattedDate = (() => {
                    try {
                      return format(parseISO(lr.date), 'dd MMM yyyy (EEE)');
                    } catch {
                      return lr.date;
                    }
                  })();
                  const isBusy = decidingLeaveId === lr.id;
                  return (
                    <div
                      key={lr.id}
                      className="rounded-xl p-2.5 bg-white/85 border border-amber-200/80 flex items-center justify-between gap-2 shadow-2xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-black text-gray-900 truncate">
                            {lr.user?.name || 'Team Member'}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800">
                            {lr.leaveType === 'HALF_DAY' ? 'Half Day' : 'Full Day Leave'}
                          </span>
                          <span className="text-[10px] font-bold text-gray-600">
                            {formattedDate}
                          </span>
                        </div>
                        {lr.reason && (
                          <p className="text-[11px] text-gray-600 truncate" title={lr.reason}>
                            Reason: {lr.reason}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleLeaveDecision(lr.id, 'APPROVED')}
                          className="h-7 px-2.5 text-[11px] font-black rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                        >
                          {isBusy ? '...' : 'Approve'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleLeaveDecision(lr.id, 'REJECTED')}
                          className="h-7 px-2.5 text-[11px] font-black rounded-lg border-rose-300 text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {myPlannedLeaves.length > 0 && showSunriseQuickPanel && (
            <div className={cn(
              "rounded-2xl p-3 shadow-xs space-y-2 transition-all",
              isSimple
                ? "bg-white border border-[#E8E5DF]"
                : isSunrise
                  ? "bg-white/88 backdrop-blur-xl border border-white/95"
                  : "bg-white/35 backdrop-blur-xl border border-white/50"
            )}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-black uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                  <CalendarCheck className="h-3.5 w-3.5 text-[#CC9630]" />
                  My Planned Leave Requests
                </span>
                <span className="text-[10px] text-gray-500 font-medium">
                  Live sync with Outlook & Manager Approvals
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {myPlannedLeaves.map((lr) => {
                  const formattedDate = (() => {
                    try {
                      return format(parseISO(lr.date), 'dd MMM yyyy');
                    } catch {
                      return lr.date;
                    }
                  })();
                  const isApproved = lr.status === 'APPROVED';
                  const isRejected = lr.status === 'REJECTED';
                  return (
                    <div
                      key={lr.id}
                      onClick={() => {
                        setSelectedUserId(currentUser.id);
                        handleOpenDateModal(lr.date);
                      }}
                      className={cn(
                        "px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all",
                        isApproved && "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100",
                        isRejected && "bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100",
                        !isApproved && !isRejected && "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                      )}
                      title={lr.reason || undefined}
                    >
                      <span>{isApproved ? '✅' : isRejected ? '❌' : '⏳'}</span>
                      <span>
                        {formattedDate} ({lr.leaveType === 'HALF_DAY' ? 'Half Day' : 'Leave'}):{' '}
                        {isApproved
                          ? 'Your leave is Approved'
                          : isRejected
                            ? 'Your leave is Rejected'
                            : 'Pending Approval'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================== VIEW 1: TEAM DAILY SHEET (NOW FIRST & DEFAULT) ===================== */}
      {activeTab === 'team_sheet' && isManagerOrAdmin && (
        <div className="space-y-3">
          {renderSunriseKpiRow()}
          {holidayMap.get(selectedSheetDate) && (
            <div className={cn(
              "p-2.5 rounded-xl border flex items-center gap-2.5 text-xs font-bold transition-all",
              holidayMap.get(selectedSheetDate)?.type === 'HOLIDAY'
                ? "bg-purple-50/90 text-purple-900 border-purple-200 shadow-2xs"
                : "bg-blue-50/90 text-blue-900 border-blue-200 shadow-2xs"
            )}>
              <span className="text-base">
                {holidayMap.get(selectedSheetDate)?.type === 'HOLIDAY' ? '🏖️' : '✨'}
              </span>
              <div className="flex-1">
                <span className="font-extrabold text-xs text-gray-900 mr-2">
                  {holidayMap.get(selectedSheetDate)?.name}
                </span>
                <span className="text-[10px] font-medium text-gray-600">
                  {holidayMap.get(selectedSheetDate)?.type === 'HOLIDAY' ? 'Official Holiday' : 'Optional Holiday'}
                </span>
              </div>
            </div>
          )}

          {/* Members Table - Page-wise by Department */}
          <div className={cn(
            "rounded-2xl shadow-md overflow-hidden p-3 md:p-4 transition-all space-y-2.5",
            isSimple
              ? "bg-white border border-[#E8E5DF]"
              : isSunrise
                ? "bg-white/88 backdrop-blur-xl border border-white/95 shadow-[0_10px_30px_rgba(170,110,45,0.08)]"
                : "bg-white/30 backdrop-blur-xl border border-white/50 shadow-md"
          )}>
            {/* Prominent Department Page Info Banner */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-2 border-b border-gray-100/80 transition-all">
              <div className="flex items-center gap-2 flex-wrap">
                <div className={cn(
                  "w-8 h-8 rounded-xl text-white flex items-center justify-center shrink-0 shadow-xs",
                  isSimple ? "bg-[#DE5B49]" : isSunrise ? "bg-gradient-to-br from-[#F59E0B] to-[#EA7B12]" : "bg-[#CC9630]"
                )}>
                  <Users className="h-4 w-4" />
                </div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-black text-gray-900">
                    {selectedDepartment === 'all' ? 'All Team Members' : `${selectedDepartment} Department`}
                  </h3>
                </div>
                <span className="text-xs text-gray-600 font-bold">
                  • {filteredMembers.length} {filteredMembers.length === 1 ? 'member' : 'members'}
                </span>
                <span className="text-[10.5px] font-bold text-emerald-800 bg-emerald-100/90 px-2 py-0.5 rounded-full border border-emerald-300">
                  ● {teamTodayStats.present} Present
                </span>
                {teamTodayStats.halfDay > 0 && (
                  <span className="text-[10.5px] font-bold text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded-full border border-amber-300">
                    ● {teamTodayStats.halfDay} Half Day
                  </span>
                )}
                {teamTodayStats.absent > 0 && (
                  <span className="text-[10.5px] font-bold text-rose-800 bg-rose-100/90 px-2 py-0.5 rounded-full border border-rose-300">
                    ● {teamTodayStats.absent} Absent
                  </span>
                )}
              </div>

              {/* Department Page Quick Pagination Controls + Quick Check-In toggle */}
              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto flex-wrap">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowSunriseQuickPanel((prev) => !prev)}
                  className={cn(
                    "h-7 px-2.5 text-[11px] font-bold rounded-lg cursor-pointer shadow-2xs border",
                    showSunriseQuickPanel
                      ? isSimple
                        ? "bg-[#DE5B49] text-white border-[#DE5B49]"
                        : "bg-gradient-to-r from-[#F59E0B] to-[#EA7B12] text-white border-amber-400"
                      : "bg-white hover:bg-amber-50 text-gray-700 border-amber-200/80"
                  )}
                  title="Open Quick Check-In & Leave Status"
                >
                  Quick Check-In
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={selectedDepartment === 'all' ? false : currentDeptPageIndex <= 0}
                  onClick={goToPrevDept}
                  className="h-7 px-2 text-xs font-bold gap-1 rounded-lg bg-white/90 hover:bg-white text-gray-800 border-gray-200 cursor-pointer shadow-2xs disabled:opacity-40"
                  title={currentDeptPageIndex > 0 ? `Previous: Page ${currentDeptPageIndex} (${departmentPages[currentDeptPageIndex - 1]?.name})` : 'Previous department page'}
                >
                  <ChevronLeft className="h-3.5 w-3.5 text-gray-600" />
                  <span>Prev Dept</span>
                </Button>

                <span className={cn(
                  "px-2 py-0.5 text-xs font-black text-gray-800 font-mono rounded-md border",
                  isSunrise ? "bg-[#FAF5EE] border-amber-200/60" : "bg-white/60 border-gray-200"
                )}>
                  {selectedDepartment === 'all' ? `All (${departmentPages.length})` : `${currentDeptPageIndex + 1} / ${departmentPages.length}`}
                </span>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={selectedDepartment === 'all' ? false : currentDeptPageIndex >= departmentPages.length - 1}
                  onClick={goToNextDept}
                  className="h-7 px-2 text-xs font-bold gap-1 rounded-lg bg-white/90 hover:bg-white text-gray-800 border-gray-200 cursor-pointer shadow-2xs disabled:opacity-40"
                  title={currentDeptPageIndex < departmentPages.length - 1 ? `Next: Page ${currentDeptPageIndex + 2} (${departmentPages[currentDeptPageIndex + 1]?.name})` : 'Next department page'}
                >
                  <span>Next Dept</span>
                  <ChevronRight className="h-3.5 w-3.5 text-gray-600" />
                </Button>
              </div>
            </div>

            {/* 3. Search and Secondary Filter Row */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pb-2 border-b border-gray-100/80">
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="relative w-full sm:w-64">
                  <Search className="h-3.5 w-3.5 text-gray-400 absolute left-2.5 top-2.5" />
                  <Input
                    placeholder={selectedDepartment === 'all' ? "Search team member, email or role..." : `Search in ${selectedDepartment}...`}
                    value={searchMember}
                    onChange={(e) => setSearchMember(e.target.value)}
                    className={cn(
                      "pl-8 h-8 text-xs transition-all rounded-xl",
                      isSimple
                        ? "bg-gray-50 border-gray-200"
                        : isSunrise
                          ? "bg-[#FAF7F2] border-amber-200/70 text-gray-800 placeholder:text-gray-400"
                          : "bg-white/30 backdrop-blur-md border-white/50 text-gray-800 placeholder:text-gray-500"
                    )}
                  />
                  {searchMember && (
                    <button
                      type="button"
                      onClick={() => setSearchMember('')}
                      className="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-700 text-xs cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {selectedSheetDate < todayStr && (
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900 bg-amber-500/15 px-2.5 py-1 rounded-full border border-amber-300">
                    <Clock className="h-3 w-3 text-amber-600" />
                    Past Date ({selectedSheetDate}) {isManagerOrAdmin ? "— Editable" : "— Read Only"}
                  </div>
                )}
                {isDateFiltered && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setSelectedSheetDate(todayStr)}
                    className="h-7 px-2 text-xs font-bold text-amber-700 hover:text-amber-900 hover:bg-amber-50 cursor-pointer"
                  >
                    Reset to Today
                  </Button>
                )}
                {renderSheetDatePopover(true)}
              </div>
            </div>

            {/* Cross-Department Search Helper (If user searches someone on another department page) */}
            {otherDeptMatches.length > 0 && (
              <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2 flex-wrap">
                <span className="font-bold flex items-center gap-1">
                  🔍 Found in other department pages:
                </span>
                {otherDeptMatches.slice(0, 4).map(m => {
                  const mDept = getMemberMainDepartment(m);
                  const subDept = getMemberSubDepartment(m);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedDepartment(mDept)}
                      className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 text-[11px] font-bold text-amber-900 hover:bg-amber-100/70 transition-colors cursor-pointer"
                    >
                      {m.name} {subDept ? `(${subDept})` : ''} → Go to <strong>{mDept} Page</strong>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="overflow-x-auto mt-2">
              <table className="w-full text-xs min-w-[920px]">
                <thead className={cn(
                  "border-b transition-all",
                  isSimple
                    ? "bg-gray-50 border-gray-100"
                    : isSunrise
                      ? "bg-[#FAF5EE] border-amber-100/80"
                      : "bg-white/20 backdrop-blur-md border-white/30"
                )}>
                  <tr className="text-left text-[10.5px] font-bold text-gray-500 uppercase tracking-wider">
                    <th className="py-2.5 px-2.5 pl-3 w-10">#</th>
                    <th className="py-2.5 px-2.5">Member Name</th>
                    <th className="py-2.5 px-2.5">Role & Department</th>
                    <th className="py-2.5 px-2.5 text-center">Status</th>
                    <th className="py-2.5 px-2.5 text-center min-w-[115px]">Check In / Out</th>
                    <th className="py-2.5 px-2.5 text-center min-w-[115px]">Working Time</th>
                    <th className="py-2.5 px-2.5 text-center min-w-[260px]">Breaks Taken</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100/80">
                  {filteredMembers.map((member, mIdx) => {
                    const rawRecord = getRecord(member.id, selectedSheetDate);
                    const isToday = selectedSheetDate === todayStr;

                    // If this member is the current user and it's today, merge live header widget session
                    let record = rawRecord;
                    if (isMounted && isToday && member.id === currentUser.id && typeof window !== 'undefined') {
                      try {
                        const saved = localStorage.getItem(`vastu_attendance_live_session_${currentUser.id}`);
                        if (saved) {
                          const parsed = JSON.parse(saved);
                          if (parsed && parsed.date === todayStr && parsed.status && parsed.status !== 'IDLE') {
                            record = {
                              ...rawRecord,
                              id: rawRecord?.id || 'live-today',
                              userId: member.id,
                              date: todayStr,
                              status: rawRecord?.status || (parsed.status === 'IDLE' ? 'ABSENT' : 'PRESENT'),
                              checkInTime: (parsed.checkInTime ? new Date(parsed.checkInTime).toISOString() : null) || rawRecord?.checkInTime,
                              checkInLat: parsed.checkInLat ?? rawRecord?.checkInLat ?? null,
                              checkInLng: parsed.checkInLng ?? rawRecord?.checkInLng ?? null,
                              checkInAddress: parsed.checkInAddress ?? rawRecord?.checkInAddress ?? null,
                              checkOutTime: (parsed.status === 'CHECKED_OUT' && parsed.checkOutTime)
                                ? new Date(parsed.checkOutTime).toISOString()
                                : rawRecord?.checkOutTime,
                              checkOutLat: (parsed.status === 'CHECKED_OUT' ? parsed.checkOutLat : null) ?? rawRecord?.checkOutLat ?? null,
                              checkOutLng: (parsed.status === 'CHECKED_OUT' ? parsed.checkOutLng : null) ?? rawRecord?.checkOutLng ?? null,
                              checkOutAddress: (parsed.status === 'CHECKED_OUT' ? parsed.checkOutAddress : null) ?? rawRecord?.checkOutAddress ?? null,
                              currentBreakType: parsed.status === 'ON_BREAK' ? parsed.currentBreak?.type : rawRecord?.currentBreakType,
                              currentBreakStart: (parsed.status === 'ON_BREAK' && parsed.currentBreak?.startTime)
                                ? new Date(parsed.currentBreak.startTime).toISOString()
                                : rawRecord?.currentBreakStart,
                              breaks: sanitizeBreaksForDate(
                                (Array.isArray(parsed.breaks) && parsed.breaks.length > 0) ? parsed.breaks : rawRecord?.breaks,
                                todayStr
                              ),
                              createdAt: rawRecord?.createdAt || new Date().toISOString()
                            };
                          }
                        }
                      } catch { }
                    }

                    const sheetDateObj = parseISO(selectedSheetDate);
                    const isSheetSunday = !isNaN(sheetDateObj.getTime()) && sheetDateObj.getDay() === 0;
                    const sheetHoliday = holidayMap.get(selectedSheetDate);
                    const isSheetOfficialHoliday = sheetHoliday?.type === 'HOLIDAY';
                    const workInfo = getMemberWorkingTime(record, isToday);

                    // Automated status rule:
                    // 1. Not checked in at all: ABSENT (or HOLIDAY on Sunday / Official Holiday)
                    // 2. Checked in (active, no checkout yet): PRESENT
                    // 3. Checked out or Auto Checked-out at 7:10 PM: Working time >= 6.5 hours -> PRESENT, < 6.5 hours -> HALF_DAY
                    let computedStatus: 'PRESENT' | 'HALF_DAY' | 'ABSENT' | 'HOLIDAY' | undefined =
                      getEffectiveAttendanceStatus(record, selectedSheetDate, todayStr, nowTick);
                    if (!record?.checkInTime) {
                      if (isSheetSunday || isSheetOfficialHoliday) {
                        computedStatus = 'HOLIDAY' as any;
                      } else if (!record || record.status === 'ABSENT') {
                        computedStatus = 'ABSENT';
                      }
                    }

                    const isPresent = computedStatus === 'PRESENT';
                    const isHalfDay = computedStatus === 'HALF_DAY';
                    const isHoliday = computedStatus === 'HOLIDAY';
                    const isAbsent = !record || computedStatus === 'ABSENT';

                    const allBreaksList = sanitizeBreaksForDate(
                      Array.isArray(record?.breaks) ? record.breaks : [],
                      selectedSheetDate
                    );
                    const breaksList = allBreaksList.filter((b: any) => !isCheckoutGapBreak(b));
                    const hasBreaks = breaksList.length > 0;

                    return (
                      <tr key={member.id} className="hover:bg-amber-50/30 transition-colors">
                        <td className="py-2 px-2.5 pl-3 text-[11px] font-bold text-gray-500 font-mono">
                          {String(mIdx + 1).padStart(2, '0')}
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-amber-100 text-amber-800 font-black text-[11px] flex items-center justify-center border border-amber-300 shrink-0">
                              {member.name.substring(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <span className="font-extrabold text-xs text-gray-900 block truncate">{member.name}</span>
                              <span className="text-[10px] text-gray-400 block truncate">{member.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-2.5 text-xs">
                          <div>
                            <span className="font-bold text-[11px] text-gray-900 block leading-tight">
                              {member.role.name}
                            </span>
                            {(() => {
                              const mainDept = getMemberMainDepartment(member);
                              const subDept = getMemberSubDepartment(member);
                              return (
                                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                  <span className="text-[10px] font-bold text-gray-700 leading-tight">
                                    {mainDept}
                                  </span>
                                  {subDept && (
                                    <span className="text-[9px] font-bold text-amber-800 bg-amber-100/90 px-1.5 py-0.2 rounded-md border border-amber-300/70 leading-tight shadow-2xs">
                                      {subDept}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          {isPresent ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs">
                              <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                              <span>P (Present)</span>
                            </span>
                          ) : isHalfDay ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-black bg-amber-100 text-amber-800 border border-amber-300 shadow-2xs">
                              <Clock className="h-3 w-3 text-amber-600" />
                              <span>HD (Half Day)</span>
                            </span>
                          ) : isHoliday ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-black bg-purple-100 text-purple-800 border border-purple-300 shadow-2xs" title={sheetHoliday ? `${sheetHoliday.name} (Official Holiday)` : 'Holiday'}>
                              <span>🏖️</span>
                              <span className="truncate max-w-[110px]">{sheetHoliday ? sheetHoliday.name : 'Holiday'}</span>
                            </span>
                          ) : sheetHoliday?.type === 'OPTIONAL_HOLIDAY' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-black bg-blue-100 text-blue-800 border border-blue-300 shadow-2xs" title={`${sheetHoliday.name} (Optional Holiday)`}>
                              <span>✨</span>
                              <span className="truncate max-w-[110px]">Opt: {sheetHoliday.name}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-black bg-rose-100 text-rose-800 border border-rose-300 shadow-2xs">
                              <XCircle className="h-3 w-3 text-rose-600" />
                              <span>AB (Absent)</span>
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-center min-w-[165px]" suppressHydrationWarning>
                          {!isAbsent && (record?.checkInTime || record?.checkOutTime) ? (
                            <div className="flex flex-col items-center justify-center gap-1" suppressHydrationWarning>
                              {/* Check In Time & Location (Top) */}
                              {record?.checkInTime ? (
                                <div className="flex flex-col items-center gap-0.5">
                                  <div className="inline-flex items-center gap-1 px-2 py-0.2 rounded-md bg-emerald-50 text-emerald-900 border border-emerald-200 text-[10.5px] font-bold font-mono shadow-2xs" title="Check In Time" suppressHydrationWarning>
                                    <Clock className="h-2.5 w-2.5 text-emerald-600 shrink-0" />
                                    <span suppressHydrationWarning>{formatTimeOnly(record.checkInTime)}</span>
                                  </div>
                                  {formatShortLocation(record.checkInAddress, record.checkInLat, record.checkInLng) && (() => {
                                    const inText = formatShortLocation(record.checkInAddress, record.checkInLat, record.checkInLng);
                                    const inMapUrl = buildGoogleMapsUrl(record.checkInLat, record.checkInLng);
                                    return inMapUrl ? (
                                      <a
                                        href={inMapUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Check-In: ${inText} (View Map)`}
                                        className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold text-emerald-800 hover:underline max-w-[200px]"
                                      >
                                        <MapPin className="h-2.5 w-2.5 text-emerald-600 shrink-0" />
                                        <span className="truncate">{inText}</span>
                                      </a>
                                    ) : null;
                                  })()}
                                </div>
                              ) : (
                                <span className="text-gray-400 font-mono text-[10.5px]">--:--</span>
                              )}

                              {/* Check Out Time & Location / Auto Check Out / Active (Bottom) */}
                              {record?.checkOutTime ? (
                                <div className="flex flex-col items-center gap-0.5">
                                  <div className="inline-flex items-center gap-1 px-2 py-0.2 rounded-md bg-slate-100 text-slate-800 border border-slate-200 text-[10.5px] font-bold font-mono shadow-2xs" title="Check Out Time" suppressHydrationWarning>
                                    <LogOut className="h-2.5 w-2.5 text-slate-600 shrink-0" />
                                    <span suppressHydrationWarning>{formatTimeOnly(record.checkOutTime)}</span>
                                  </div>
                                  {formatShortLocation(record.checkOutAddress, record.checkOutLat, record.checkOutLng) && (() => {
                                    const outText = formatShortLocation(record.checkOutAddress, record.checkOutLat, record.checkOutLng);
                                    const outMapUrl = buildGoogleMapsUrl(record.checkOutLat, record.checkOutLng);
                                    return outMapUrl ? (
                                      <a
                                        href={outMapUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Check-Out: ${outText} (View Map)`}
                                        className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold text-slate-700 hover:underline max-w-[200px]"
                                      >
                                        <MapPin className="h-2.5 w-2.5 text-slate-500 shrink-0" />
                                        <span className="truncate">{outText}</span>
                                      </a>
                                    ) : null;
                                  })()}
                                </div>
                              ) : workInfo.isAutoCheckedOut ? (
                                <div className="inline-flex items-center gap-1 px-2 py-0.2 rounded-md bg-slate-100 text-slate-800 border border-slate-200 text-[10.5px] font-bold font-mono shadow-2xs" title="Auto Checked Out at 7:10 PM" suppressHydrationWarning>
                                  <LogOut className="h-2.5 w-2.5 text-slate-500 shrink-0" />
                                  <span suppressHydrationWarning>07:10 PM</span>
                                  <span className="text-[8.5px] font-sans font-bold text-amber-700 bg-amber-100/80 px-0.5 rounded">Auto</span>
                                </div>
                              ) : isToday && record?.checkInTime && workInfo.isWorking ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.2 rounded-full border border-emerald-200 shadow-2xs" suppressHydrationWarning>
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
                                  Active
                                </span>
                              ) : (
                                <span className="text-gray-400 font-mono text-[10.5px]">--:--</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-400 font-mono text-[10.5px]">--:--</span>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-center" suppressHydrationWarning>
                          {workInfo.isWorking ? (
                            <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-mono font-black bg-emerald-500/15 text-emerald-900 border border-emerald-400/50 shadow-2xs">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                              <span suppressHydrationWarning>{workInfo.text}</span>
                            </div>
                          ) : workInfo.isBreak ? (
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-mono font-bold bg-amber-500/15 text-amber-950 border border-amber-400/60 shadow-2xs animate-pulse">
                              <span>☕</span>
                              <span suppressHydrationWarning>{workInfo.breakType} ({workInfo.breakElapsedText})</span>
                            </div>
                          ) : workInfo.isCheckedOut ? (
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-mono font-bold bg-gray-100 text-gray-800 border border-gray-300">
                              <Clock className="h-2.5 w-2.5 text-gray-500" />
                              <span suppressHydrationWarning>{workInfo.text}</span>
                              {workInfo.isAutoCheckedOut && (
                                <span className="text-[8.5px] font-sans font-bold text-amber-700 bg-amber-100/80 px-0.5 rounded">Auto</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-400 font-mono text-xs">--:--</span>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          {hasBreaks || record?.currentBreakStart ? (() => {
                            type BreakCat = 'overall' | 'lunch' | 'short' | 'tea' | 'meeting';
                            const classifyBreak = (rawType?: string | null, countsAsWorking?: boolean | null): BreakCat | 'other' => {
                              if (isMeetingBreakType(rawType, countsAsWorking)) return 'meeting';
                              const t = (rawType || '').toLowerCase();
                              if (t.includes('lunch')) return 'lunch';
                              if (t.includes('short')) return 'short';
                              if (t.includes('tea')) return 'tea';
                              return 'other';
                            };

                            const liveStartMs = record?.currentBreakStart ? new Date(record.currentBreakStart).getTime() : 0;
                            const hasLiveBreak = Boolean(record?.currentBreakStart && !Number.isNaN(liveStartMs));
                            const liveElapsedSec = hasLiveBreak && isToday && isMounted && nowTick > liveStartMs
                              ? Math.max(0, Math.floor((nowTick - liveStartMs) / 1000))
                              : 0;
                            const liveCat = hasLiveBreak ? classifyBreak(record?.currentBreakType) : null;

                            let lunchSec = 0;
                            let shortSec = 0;
                            let teaSec = 0;
                            let meetingSec = 0;
                            let overallBreakSec = 0;
                            let lunchCount = 0;
                            let shortCount = 0;
                            let teaCount = 0;
                            let meetingCount = 0;
                            let overallBreakCount = 0;

                            for (const b of breaksList) {
                              const dur = Math.max(0, Number(b.durationSeconds) || 0);
                              const cat = classifyBreak(b.type, b.countsAsWorkingTime);
                              overallBreakSec += dur;
                              overallBreakCount += 1;
                              if (cat === 'meeting') {
                                meetingSec += dur;
                                meetingCount += 1;
                              } else if (cat === 'lunch') {
                                lunchSec += dur;
                                lunchCount += 1;
                              } else if (cat === 'short') {
                                shortSec += dur;
                                shortCount += 1;
                              } else if (cat === 'tea') {
                                teaSec += dur;
                                teaCount += 1;
                              }
                            }

                            if (hasLiveBreak) {
                              overallBreakSec += liveElapsedSec;
                              overallBreakCount += 1;
                              if (liveCat === 'meeting') {
                                meetingSec += liveElapsedSec;
                                meetingCount += 1;
                              } else if (liveCat === 'lunch') {
                                lunchSec += liveElapsedSec;
                                lunchCount += 1;
                              } else if (liveCat === 'short') {
                                shortSec += liveElapsedSec;
                                shortCount += 1;
                              } else if (liveCat === 'tea') {
                                teaSec += liveElapsedSec;
                                teaCount += 1;
                              }
                            }

                            const summaryButtons: Array<{
                              key: BreakCat;
                              emoji: string;
                              label: string;
                              count: number;
                              seconds: number;
                              tone: 'overall' | 'break' | 'meeting';
                            }> = [
                                { key: 'overall', emoji: '📋', label: 'Overall', count: overallBreakCount, seconds: overallBreakSec, tone: 'overall' },
                                { key: 'lunch', emoji: '🍱', label: 'Lunch Break', count: lunchCount, seconds: lunchSec, tone: 'break' },
                                { key: 'short', emoji: '⏱️', label: 'Short Break', count: shortCount, seconds: shortSec, tone: 'break' },
                                { key: 'tea', emoji: '☕', label: 'Tea Break', count: teaCount, seconds: teaSec, tone: 'break' },
                                { key: 'meeting', emoji: '🤝', label: 'Meeting Working', count: meetingCount, seconds: meetingSec, tone: 'meeting' },
                              ];

                            const activeCat =
                              expandedBreakSummary?.userId === member.id
                                ? expandedBreakSummary.category
                                : null;

                            const activeBtnMeta = activeCat
                              ? summaryButtons.find((btn) => btn.key === activeCat) || null
                              : null;

                            const filteredBreaks = activeCat
                              ? breaksList.filter((b: any) =>
                                activeCat === 'overall'
                                  ? true
                                  : classifyBreak(b.type, b.countsAsWorkingTime) === activeCat
                              )
                              : [];

                            const showLiveInExpanded = Boolean(
                              activeCat &&
                              hasLiveBreak &&
                              (activeCat === 'overall' || liveCat === activeCat)
                            );

                            return (
                              <div className="flex flex-col items-center gap-1.5 w-full max-w-[490px] mx-auto">
                                {/* 5 Category Summary Buttons */}
                                <div className="flex flex-wrap items-center justify-center gap-1">
                                  {summaryButtons.map((btn) => {
                                    const isActive = activeCat === btn.key;
                                    const isLiveThis =
                                      hasLiveBreak &&
                                      (btn.key === liveCat || btn.key === 'overall');
                                    const hasData =
                                      btn.count > 0 ||
                                      btn.seconds > 0 ||
                                      isLiveThis ||
                                      (btn.key === 'overall' && (breaksList.length > 0 || hasLiveBreak));

                                    return (
                                      <button
                                        key={btn.key}
                                        type="button"
                                        onClick={() =>
                                          setExpandedBreakSummary((prev) =>
                                            prev?.userId === member.id && prev.category === btn.key
                                              ? null
                                              : { userId: member.id, category: btn.key }
                                          )
                                        }
                                        title={`Click to view ${btn.label} summary (${btn.count} taken)`}
                                        className={cn(
                                          'inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-1 rounded-lg border transition-all cursor-pointer whitespace-nowrap',
                                          isActive
                                            ? btn.tone === 'meeting'
                                              ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                                              : btn.tone === 'overall'
                                                ? 'bg-slate-800 text-white border-slate-900 shadow-xs'
                                                : 'bg-amber-600 text-white border-amber-700 shadow-xs'
                                            : btn.tone === 'meeting'
                                              ? 'bg-blue-500/10 text-blue-900 border-blue-300/70 hover:bg-blue-500/20'
                                              : btn.tone === 'overall'
                                                ? 'bg-slate-100 text-slate-800 border-slate-300/80 hover:bg-slate-200/70'
                                                : 'bg-amber-500/10 text-amber-950 border-amber-300/70 hover:bg-amber-500/20',
                                          !hasData && !isActive && 'opacity-60 hover:opacity-100'
                                        )}
                                      >
                                        <span className="shrink-0">{btn.emoji}</span>
                                        <span>{btn.label}</span>
                                        <span
                                          className={cn(
                                            'font-mono text-[10px] font-black',
                                            isActive
                                              ? 'text-white/95'
                                              : btn.tone === 'meeting'
                                                ? 'text-blue-700'
                                                : btn.tone === 'overall'
                                                  ? 'text-slate-700'
                                                  : 'text-amber-800'
                                          )}
                                        >
                                          ({btn.count} • {formatDurationMinutes(btn.seconds)})
                                        </span>
                                        {isLiveThis && (
                                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Detailed Summary Drawer shown when any of the 5 buttons is clicked */}
                                {activeBtnMeta && (
                                  <div className="w-full rounded-xl border border-amber-200/90 bg-white/95 p-2 shadow-xs text-left animate-in fade-in duration-150">
                                    <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-gray-200/80">
                                      <span className="text-[10px] font-black uppercase tracking-wider text-gray-700">
                                        {activeBtnMeta.emoji} {activeBtnMeta.label} Summary •{' '}
                                        {filteredBreaks.length + (showLiveInExpanded ? 1 : 0)}{' '}
                                        {filteredBreaks.length + (showLiveInExpanded ? 1 : 0) === 1 ? 'entry' : 'entries'} •{' '}
                                        {formatDurationMinutes(activeBtnMeta.seconds)}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setExpandedBreakSummary(null)}
                                        className="text-xs font-black text-gray-400 hover:text-gray-800 px-1 leading-none cursor-pointer"
                                        aria-label="Close break summary"
                                      >
                                        ×
                                      </button>
                                    </div>

                                    {filteredBreaks.length === 0 && !showLiveInExpanded ? (
                                      <div className="text-[11px] font-semibold text-gray-500 py-1 text-center">
                                        No {activeBtnMeta.label.toLowerCase()} recorded on this date.
                                      </div>
                                    ) : (
                                      <div className="flex flex-col gap-1 items-center">
                                        {filteredBreaks.map((b: any, bIdx: number) => {
                                          const isMeeting = isMeetingBreakType(b.type, b.countsAsWorkingTime);
                                          const titleDetails = `${isMeeting ? 'Meeting' : 'Break'}: ${b.type}\nStart: ${formatTimeOnly(b.startTime, true)}\nEnd: ${b.endTime ? formatTimeOnly(b.endTime, true) : 'Ongoing'}\nDuration: ${formatDurationMinutes(b.durationSeconds)}${isMeeting ? ' (Counted in Working Hours)' : ''}${b.mom ? `\nMOM: ${b.mom}` : ''}`;
                                          return (
                                            <div
                                              key={bIdx}
                                              title={titleDetails}
                                              className={cn(
                                                'w-full flex flex-col gap-0.5 text-[10.5px] font-semibold px-2.5 py-1 rounded-md border shadow-2xs',
                                                isMeeting
                                                  ? 'bg-blue-500/10 text-blue-900 border-blue-300/70'
                                                  : 'bg-amber-500/10 text-amber-900 border-amber-300/60'
                                              )}
                                            >
                                              <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                                                <div className="inline-flex items-center gap-1 min-w-0">
                                                  <span className="shrink-0">
                                                    {isMeeting
                                                      ? '🤝'
                                                      : b.type?.toLowerCase().includes('lunch')
                                                        ? '🍱'
                                                        : b.type?.toLowerCase().includes('tea')
                                                          ? '☕'
                                                          : '⏱️'}
                                                  </span>
                                                  <span className="font-bold">{b.type}:</span>
                                                  <span className="text-gray-700 font-mono text-[10px]">
                                                    {formatBreakTimeRange(b.startTime, b.endTime)}
                                                  </span>
                                                </div>
                                                <span className={cn('font-extrabold shrink-0', isMeeting ? 'text-blue-700' : 'text-amber-800')}>
                                                  ({formatDurationMinutes(b.durationSeconds)}{isMeeting ? ' · Working' : ''})
                                                </span>
                                              </div>
                                              {isMeeting && b.mom && (
                                                <div className="text-[10px] text-blue-950/90 font-medium pl-5 whitespace-normal break-words">
                                                  <span className="font-bold">MOM:</span> {b.mom}
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                        {showLiveInExpanded && record?.currentBreakStart && (
                                          <div
                                            title={`Started live ${isMeetingBreakType(record.currentBreakType) ? 'meeting' : 'break'} at ${formatTimeOnly(record.currentBreakStart, true)}`}
                                            className={cn(
                                              'w-full inline-flex items-center justify-between gap-2 text-[10.5px] font-bold px-2.5 py-1 rounded-md border animate-pulse whitespace-nowrap',
                                              isMeetingBreakType(record.currentBreakType)
                                                ? 'bg-blue-500/20 text-blue-950 border-blue-400'
                                                : 'bg-amber-500/20 text-amber-950 border-amber-400'
                                            )}
                                          >
                                            <span className="inline-flex items-center gap-1">
                                              <span>{isMeetingBreakType(record.currentBreakType) ? '🤝' : '☕'}</span>
                                              <span>{record.currentBreakType || 'Break'}:</span>
                                              <span className="font-mono text-[10px]">Started {formatTimeOnly(record.currentBreakStart, true)}</span>
                                            </span>
                                            <span className="text-rose-700 font-black">
                                              (Live{liveElapsedSec > 0 ? ` · ${formatDurationMinutes(liveElapsedSec)}` : ''})
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })() : (
                            <span className="text-gray-400 text-xs">--</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================== VIEW 2: MONTHLY CALENDAR (NOW SECOND) ===================== */}
      {activeTab === 'calendar' && (
        <div className="space-y-3.5">
          {/* Member Profile & Monthly Stats Ribbon */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
            <div className={cn(
              "col-span-2 md:col-span-1 rounded-xl p-2.5 shadow-2xs flex flex-col justify-between transition-all",
              isSimple ? "bg-white border border-[#E8E5DF]" : "bg-white/30 backdrop-blur-xl border border-white/50"
            )}>
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-gray-500">Selected Member</span>
              <div className="mt-0.5">
                <span className="text-sm font-black text-gray-900 block truncate">{selectedUser.name}</span>
                <span className="text-[10.5px] text-amber-800 font-semibold block">{selectedUser.role?.name || 'MEMBER'}</span>
              </div>
            </div>

            <div className={cn(
              "rounded-xl p-2.5 shadow-2xs flex items-center justify-between transition-all",
              isSimple ? "bg-white border border-[#E8E5DF]" : "bg-white/30 backdrop-blur-xl border border-white/50"
            )}>
              <div>
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-700 block">Present Days</span>
                <span className="text-xl font-black text-emerald-800">{monthlyStats.presentCount}</span>
              </div>
              <div className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-700 font-bold text-xs">
                P
              </div>
            </div>

            <div className={cn(
              "rounded-xl p-2.5 shadow-2xs flex items-center justify-between transition-all",
              isSimple ? "bg-white border border-[#E8E5DF]" : "bg-white/30 backdrop-blur-xl border border-white/50"
            )}>
              <div>
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-amber-700 block">Half Days</span>
                <span className="text-xl font-black text-amber-800">{monthlyStats.halfDayCount}</span>
              </div>
              <div className="w-7 h-7 rounded-lg bg-amber-100 flex items-center justify-center text-amber-700 font-bold text-xs">
                HD
              </div>
            </div>

            <div className={cn(
              "rounded-xl p-2.5 shadow-2xs flex items-center justify-between transition-all",
              isSimple ? "bg-white border border-[#E8E5DF]" : "bg-white/30 backdrop-blur-xl border border-white/50"
            )}>
              <div>
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-rose-700 block">Leaves / Absent</span>
                <span className="text-xl font-black text-rose-800">{monthlyStats.absentCount}</span>
              </div>
              <div className="w-7 h-7 rounded-lg bg-rose-100 flex items-center justify-center text-rose-700 font-bold text-xs">
                AB
              </div>
            </div>

            <div className={cn(
              "rounded-xl p-2.5 shadow-2xs flex items-center justify-between transition-all",
              isSimple ? "bg-white border border-[#E8E5DF]" : "bg-white/30 backdrop-blur-xl border border-white/50"
            )}>
              <div>
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-blue-700 block">Attendance Rate</span>
                <span className="text-xl font-black text-blue-900">{monthlyStats.rate}%</span>
              </div>
              <div className="w-7 h-7 rounded-lg bg-blue-100 flex items-center justify-center text-blue-700 font-bold text-[11px]">
                %
              </div>
            </div>
          </div>

          {/* Calendar Card */}
          <div className={cn(
            "rounded-2xl shadow-md overflow-hidden p-3.5 md:p-4 transition-all",
            isSimple
              ? "bg-white border border-[#E8E5DF]"
              : "bg-white/30 backdrop-blur-xl border border-white/50 shadow-md"
          )}>
            {/* Calendar Controls */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pb-3 mb-3 border-b border-gray-100/60">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handlePrevMonth}
                  className="h-8 w-8 rounded-lg border-gray-200 hover:bg-amber-50 text-gray-700"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <h3 className="text-base md:text-lg font-black text-gray-900 min-w-[160px] text-center">
                  {format(currentMonthDate, 'MMMM yyyy')}
                </h3>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleNextMonth}
                  className="h-8 w-8 rounded-lg border-gray-200 hover:bg-amber-50 text-gray-700"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  onClick={handleTodayClick}
                  className="text-xs font-bold text-[#CC9630] hover:bg-amber-50 h-8 px-2.5 rounded-lg"
                >
                  Jump to Today
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setBreakHistoryModal({
                      open: true,
                      mode: 'month',
                      category: 'overall',
                    })
                  }
                  className="h-8 px-2.5 rounded-lg border-amber-300/80 bg-amber-50/80 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <Coffee className="h-3.5 w-3.5 text-[#CC9630]" />
                  <span>Break History</span>
                </Button>
              </div>

              {/* Legend */}
              <div className="flex items-center gap-2.5 text-[11px] font-semibold flex-wrap">
                <span className="flex items-center gap-1 text-gray-700">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span> Present (P)
                </span>
                <span className="flex items-center gap-1 text-gray-700">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span> Half Day (HD)
                </span>
                <span className="flex items-center gap-1 text-gray-700">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block"></span> Absent / Leave (AB)
                </span>
                <span className="flex items-center gap-1 text-purple-700 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full bg-purple-500 inline-block"></span> Holiday / Sunday
                </span>
                <span className="flex items-center gap-1 text-blue-700 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block"></span> Optional Holiday
                </span>
                <span className="flex items-center gap-1 text-gray-400">
                  <Lock className="w-2.5 h-2.5 inline-block" /> Past Locked
                </span>
              </div>
            </div>

            {/* Calendar Days of Week Header */}
            <div className="grid grid-cols-7 gap-1.5 md:gap-2 text-center mb-2">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, idx) => (
                <div
                  key={day}
                  className={cn(
                    "text-[11px] font-black uppercase tracking-wider py-1.5 rounded-lg",
                    idx === 6 ? "text-purple-700 bg-purple-50/60 font-black" : idx === 5 ? "text-amber-800 bg-amber-50/50" : "text-gray-500"
                  )}
                >
                  {day}
                </div>
              ))}
            </div>

            {/* Calendar Days Grid */}
            <div className="grid grid-cols-7 gap-1.5 md:gap-2">
              {calendarDays.map((day) => {
                const dayStr = format(day, 'yyyy-MM-dd');
                const isCurrentMonth = isSameMonth(day, currentMonthDate);
                const isDayToday = dayStr === todayStr;
                const isDayPast = dayStr < todayStr;
                const isDayFuture = dayStr > todayStr;
                const isSunday = day.getDay() === 0;
                const dayHoliday = holidayMap.get(dayStr);
                const isOfficialHoliday = dayHoliday?.type === 'HOLIDAY';
                const isOptionalHoliday = dayHoliday?.type === 'OPTIONAL_HOLIDAY';

                const rawRecord = getRecord(selectedUserId, dayStr);
                const record = (isDayToday && selectedUserId === currentUser.id && myTodayRecord)
                  ? myTodayRecord
                  : rawRecord;
                const dayLeave = getLeaveRequest(selectedUserId, dayStr);
                const workInfo = getMemberWorkingTime(record, isDayToday);
                const effectiveDayStatus = getEffectiveAttendanceStatus(record, dayStr, todayStr, nowTick);

                // Sunday / Holiday check: If user checked in, show work. Otherwise show Holiday.
                const hasCheckedIn = Boolean(record && (record.checkInTime || effectiveDayStatus === 'PRESENT' || effectiveDayStatus === 'HALF_DAY'));
                const isSundayOff = isSunday && !hasCheckedIn;
                const isHolidayOff = isOfficialHoliday && !hasCheckedIn;
                const isOffDay = (isSunday || isOfficialHoliday) && !hasCheckedIn;

                return (
                  <div
                    key={dayStr}
                    onClick={() => handleOpenDateModal(dayStr)}
                    className={cn(
                      "min-h-[90px] md:min-h-[105px] p-1.5 md:p-2 rounded-xl border transition-all cursor-pointer flex flex-col justify-between group relative select-none",
                      !isCurrentMonth && (isSimple ? "opacity-35 bg-gray-50/50 border-gray-100 hover:opacity-75" : "opacity-35 bg-white/10 border-white/20 hover:opacity-75"),
                      isCurrentMonth && (
                        isOffDay
                          ? (isSimple ? "bg-purple-50/25 border-purple-200/60 hover:bg-purple-50/40 hover:border-purple-300" : "bg-purple-500/5 border-purple-200/30 hover:bg-purple-500/10")
                          : isOptionalHoliday && !hasCheckedIn
                            ? (isSimple ? "bg-blue-50/25 border-blue-200/60 hover:bg-blue-50/40 hover:border-blue-300" : "bg-blue-500/5 border-blue-200/30 hover:bg-blue-500/10")
                            : (isSimple ? "bg-white border-gray-200/80 hover:shadow-md hover:border-amber-300" : "bg-white/30 backdrop-blur-md border-white/50 hover:bg-white/40 hover:shadow-md")
                      ),
                      isDayToday && "ring-2 ring-[#CC9630] border-[#CC9630] bg-amber-50/30 shadow-xs",
                      isDayPast && !isOffDay && (isSimple ? "hover:bg-gray-50/80" : "hover:bg-white/20")
                    )}
                  >
                    {/* Top Row: Day Number + Status Badge */}
                    <div className="flex items-center justify-between gap-1">
                      <span className={cn(
                        "text-xs md:text-sm font-black rounded-md w-6 h-6 flex items-center justify-center transition-colors shrink-0",
                        isDayToday
                          ? "bg-[#CC9630] text-white shadow-2xs"
                          : isOffDay
                            ? "text-purple-700 bg-purple-100/70 font-black"
                            : isOptionalHoliday
                              ? "text-blue-700 bg-blue-100/70 font-black"
                              : "text-gray-800 group-hover:text-amber-800"
                      )}>
                        {format(day, 'd')}
                      </span>

                      {/* Status / Indicator */}
                      {hasCheckedIn && record ? (
                        <div className={cn(
                          "px-1.5 py-0.2 rounded-full text-[9px] font-black shadow-2xs flex items-center gap-0.5 shrink-0",
                          effectiveDayStatus === 'PRESENT' && "bg-emerald-500 text-white",
                          effectiveDayStatus === 'HALF_DAY' && "bg-amber-500 text-white",
                          effectiveDayStatus === 'ABSENT' && "bg-rose-500 text-white"
                        )}>
                          {effectiveDayStatus === 'PRESENT' && <Check className="h-2 w-2 stroke-[3]" />}
                          {effectiveDayStatus === 'HALF_DAY' && <Clock className="h-2 w-2" />}
                          {effectiveDayStatus === 'ABSENT' && <XCircle className="h-2 w-2" />}
                          <span>
                            {effectiveDayStatus === 'PRESENT' ? 'P' : effectiveDayStatus === 'HALF_DAY' ? 'HD' : 'AB'}
                          </span>
                        </div>
                      ) : isHolidayOff ? (
                        <div className="px-1.5 py-0.2 rounded-full text-[9px] font-black shadow-2xs flex items-center gap-0.5 shrink-0 bg-purple-100 text-purple-700 border border-purple-200" title={dayHoliday?.name}>
                          <span>HOLIDAY</span>
                        </div>
                      ) : isSundayOff ? (
                        <div className="px-1.5 py-0.2 rounded-full text-[9px] font-black shadow-2xs flex items-center gap-0.5 shrink-0 bg-purple-100 text-purple-700 border border-purple-200">
                          <span>HOLIDAY</span>
                        </div>
                      ) : isOptionalHoliday ? (
                        <div className="px-1.5 py-0.2 rounded-full text-[9px] font-black shadow-2xs flex items-center gap-0.5 shrink-0 bg-blue-100 text-blue-700 border border-blue-200" title={dayHoliday?.name}>
                          <span>OPT</span>
                        </div>
                      ) : record ? (
                        <div className={cn(
                          "px-1.5 py-0.2 rounded-full text-[9px] font-black shadow-2xs flex items-center gap-0.5 shrink-0",
                          record.status === 'PRESENT' && "bg-emerald-500 text-white",
                          record.status === 'HALF_DAY' && "bg-amber-500 text-white",
                          record.status === 'ABSENT' && "bg-rose-500 text-white"
                        )}>
                          {record.status === 'PRESENT' && <Check className="h-2 w-2 stroke-[3]" />}
                          {record.status === 'HALF_DAY' && <Clock className="h-2 w-2" />}
                          {record.status === 'ABSENT' && <XCircle className="h-2 w-2" />}
                          <span>
                            {record.status === 'PRESENT' ? 'P' : record.status === 'HALF_DAY' ? 'HD' : 'AB'}
                          </span>
                        </div>
                      ) : isDayFuture && dayLeave ? (
                        <div className={cn(
                          "px-1.5 py-0.2 rounded-full text-[9px] font-black shadow-2xs flex items-center gap-0.5 shrink-0",
                          dayLeave.status === 'APPROVED' && "bg-emerald-600 text-white",
                          dayLeave.status === 'REJECTED' && "bg-rose-600 text-white",
                          dayLeave.status === 'PENDING' && "bg-amber-500 text-white"
                        )}>
                          <span>
                            {dayLeave.status === 'APPROVED'
                              ? 'APPROVED'
                              : dayLeave.status === 'REJECTED'
                                ? 'REJECTED'
                                : 'PENDING'}
                          </span>
                        </div>
                      ) : isDayToday ? (
                        <span className="text-[9px] font-black text-[#CC9630] bg-amber-100 px-1 py-0.2 rounded animate-pulse">
                          TODAY
                        </span>
                      ) : isDayPast ? (
                        <span title="Past date (Locked)" className="text-gray-300 group-hover:text-gray-400">
                          <Lock className="h-3 w-3" />
                        </span>
                      ) : (
                        <span className="text-[8.5px] font-semibold text-gray-400">
                          Upcoming
                        </span>
                      )}
                    </div>

                    {/* Middle: Check In, Check Out & Total Working Time */}
                    {hasCheckedIn && record ? (
                      <div className="my-1 flex flex-col gap-0.5 w-full bg-white/70 dark:bg-black/30 p-1 rounded-lg border border-black/5 shadow-2xs">
                        {/* Check In / Out Row */}
                        <div className="grid grid-cols-2 gap-0.5 text-[9px] font-mono">
                          {/* In */}
                          <div className="flex flex-col bg-emerald-500/10 px-1 py-0.2 rounded border border-emerald-300/40">
                            <span className="text-[7.5px] font-black uppercase text-emerald-800 leading-tight">In</span>
                            <span className="font-extrabold text-emerald-950 truncate text-[9.5px] leading-tight" suppressHydrationWarning>
                              {record.checkInTime ? formatTimeOnly(record.checkInTime) : '--:--'}
                            </span>
                          </div>

                          {/* Out */}
                          <div className="flex flex-col bg-slate-500/10 px-1 py-0.2 rounded border border-slate-300/40">
                            <span className="text-[7.5px] font-black uppercase text-slate-700 leading-tight">Out</span>
                            <span className="font-extrabold text-slate-900 truncate text-[9.5px] leading-tight" suppressHydrationWarning>
                              {record.checkOutTime ? (
                                formatTimeOnly(record.checkOutTime)
                              ) : workInfo.isAutoCheckedOut ? (
                                <span className="text-slate-800 flex items-center justify-center gap-0.5" title="Auto Checked Out at 7:10 PM">
                                  <span>07:10 PM</span>
                                  <span className="text-[7px] font-sans font-bold text-amber-700 bg-amber-100 px-0.5 rounded">Auto</span>
                                </span>
                              ) : isDayToday && record.checkInTime ? (
                                <span className="text-emerald-700 flex items-center gap-0.5 font-bold">
                                  <span className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse"></span>
                                  Active
                                </span>
                              ) : (
                                '--:--'
                              )}
                            </span>
                          </div>
                        </div>

                        {/* Total Working Time */}
                        <div className="flex items-center justify-between px-1 py-0.2 rounded bg-amber-500/10 border border-amber-300/40 text-[9px] font-mono leading-tight">
                          <span className="text-[7.5px] font-black uppercase text-amber-900 flex items-center gap-0.5">
                            <Clock className="h-2 w-2 text-amber-700 shrink-0" /> Work:
                          </span>
                          <span className={cn(
                            "font-black text-amber-950 text-[9.5px]",
                            workInfo.isWorking && "text-emerald-800 animate-pulse"
                          )} suppressHydrationWarning>
                            {workInfo.text}
                          </span>
                        </div>

                        {/* Break History Button per day */}
                        {(() => {
                          const dayBreakInfo = getRecordBreakSummary(record, dayStr, isDayToday);
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBreakHistoryModal({
                                  open: true,
                                  mode: 'day',
                                  dateStr: dayStr,
                                  category: 'overall',
                                });
                              }}
                              title="Click to check break count, timing & details for this day"
                              className={cn(
                                "w-full flex items-center justify-between px-1.5 py-0.5 rounded border text-[8.5px] font-bold transition-all cursor-pointer",
                                dayBreakInfo.overallBreakCount > 0 || dayBreakInfo.hasLiveBreak
                                  ? "bg-orange-50/90 hover:bg-orange-100 text-amber-900 border-amber-300/70"
                                  : "bg-gray-50/80 hover:bg-gray-100 text-gray-500 border-gray-200/70"
                              )}
                            >
                              <span className="inline-flex items-center gap-1 truncate">
                                <Coffee className="h-2.5 w-2.5 text-[#CC9630] shrink-0" />
                                <span>Break History</span>
                              </span>
                              <span className="font-mono font-black shrink-0" suppressHydrationWarning>
                                {dayBreakInfo.overallBreakCount > 0 || dayBreakInfo.hasLiveBreak
                                  ? `${dayBreakInfo.overallBreakCount} • ${formatDurationMinutes(dayBreakInfo.overallBreakSec)}`
                                  : '0'}
                              </span>
                            </button>
                          );
                        })()}
                      </div>
                    ) : isHolidayOff ? (
                      <div className={cn(
                        "text-[10px] font-bold text-center py-1 px-1 rounded-lg w-full my-1 flex flex-col items-center justify-center gap-0.2 transition-all",
                        isDayToday
                          ? "bg-purple-50 text-purple-800 border border-purple-300 font-extrabold hover:bg-purple-100"
                          : "bg-purple-50/70 text-purple-700/90 border border-purple-200/70"
                      )}>
                        <span className="flex items-center gap-1 max-w-full px-0.5">
                          <span>🏖️</span>
                          <span className="truncate">{dayHoliday?.name || 'Holiday'}</span>
                        </span>
                        {isDayToday && <span className="text-[8px] text-purple-600 font-semibold">(Tap to Work)</span>}
                      </div>
                    ) : isSundayOff ? (
                      <div className={cn(
                        "text-[10px] font-bold text-center py-1.5 rounded-lg w-full my-1 flex items-center justify-center gap-1 transition-all",
                        isDayToday
                          ? "bg-purple-50 text-purple-700 border border-purple-300 font-extrabold hover:bg-purple-100"
                          : "bg-purple-50/70 text-purple-700/90 border border-purple-200/70"
                      )}>
                        <span>🏖️</span>
                        <span>{isDayToday ? 'Holiday (Tap)' : 'Holiday'}</span>
                      </div>
                    ) : isOptionalHoliday ? (
                      <div className="text-[10px] font-bold text-center py-1 px-1 rounded-lg w-full my-1 flex flex-col items-center justify-center gap-0.2 bg-blue-50/70 text-blue-700 border border-blue-200/70">
                        <span className="flex items-center gap-1 max-w-full px-0.5">
                          <span>✨</span>
                          <span className="truncate">{dayHoliday?.name || 'Optional'}</span>
                        </span>
                        <span className="text-[8px] text-blue-600 font-semibold">{isDayToday ? 'Tap to Mark' : 'Optional'}</span>
                      </div>
                    ) : isDayFuture && dayLeave ? (
                      <div className={cn(
                        "my-1 py-1 px-1 text-center rounded-lg border text-[10px] font-bold leading-tight",
                        dayLeave.status === 'APPROVED' && "bg-emerald-50 text-emerald-800 border-emerald-200",
                        dayLeave.status === 'REJECTED' && "bg-rose-50 text-rose-700 border-rose-200",
                        dayLeave.status === 'PENDING' && "bg-amber-50 text-amber-800 border-amber-200"
                      )}>
                        {dayLeave.status === 'APPROVED'
                          ? (dayLeave.leaveType === 'HALF_DAY' ? '✅ Half Day Approved' : '✅ Leave Approved')
                          : dayLeave.status === 'REJECTED'
                            ? '❌ Leave Rejected'
                            : (dayLeave.leaveType === 'HALF_DAY' ? '⏳ Half Day Pending' : '⏳ Leave Pending')}
                      </div>
                    ) : record && record.status === 'ABSENT' ? (
                      <div className="my-1 py-1 px-1 text-center rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                        {dayLeave?.status === 'APPROVED' ? '✅ Leave Approved' : 'Absent / Leave'}
                      </div>
                    ) : (
                      <div className={cn(
                        "text-[10px] font-medium text-center py-1.5 rounded-lg text-gray-400 border border-dashed border-gray-200 w-full my-1",
                        isDayToday && "border-amber-400 text-amber-700 bg-amber-50 font-bold",
                        isDayFuture && "group-hover:border-blue-300 group-hover:text-blue-600"
                      )}>
                        {isDayToday ? 'Tap to Mark' : isDayFuture ? 'Plan Leave' : 'Not Marked'}
                      </div>
                    )}

                    {/* Bottom: Note snippet if any */}
                    <div className="text-[9px] text-gray-400 truncate h-3 flex items-center gap-1">
                      {record?.note || dayLeave?.reason ? (
                        <span className="truncate" title={record?.note || dayLeave?.reason || undefined}>
                          💬 {record?.note || dayLeave?.reason}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===================== CONFIRMATION POPUP DIALOG ===================== */}
      <Dialog
        open={confirmDialog.open}
        onOpenChange={(open) => setConfirmDialog(prev => ({ ...prev, open }))}
      >
        <DialogContent className="max-w-md w-[95vw] p-6 rounded-3xl bg-white text-gray-800 shadow-2xl">
          <DialogHeader className="border-b pb-3 mb-2">
            <DialogTitle className="text-xl font-black text-gray-900 flex items-center gap-2">
              <HelpCircle className="h-5 w-5 text-[#CC9630]" />
              <span>Confirm Attendance Update</span>
            </DialogTitle>
          </DialogHeader>

          <div className="py-4 text-center space-y-4">
            <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200/80 text-gray-800 space-y-2">
              <p className="text-sm font-semibold leading-relaxed">
                Do you want to mark attendance as{' '}
                <span className={cn(
                  "font-black px-2.5 py-1 rounded-full text-xs inline-block shadow-xs",
                  confirmDialog.status === 'PRESENT' && "bg-emerald-600 text-white",
                  confirmDialog.status === 'HALF_DAY' && "bg-amber-500 text-white",
                  confirmDialog.status === 'ABSENT' && "bg-rose-600 text-white"
                )}>
                  {confirmDialog.statusLabel}
                </span>{' '}
                for <strong className="text-gray-900 text-base">{confirmDialog.userName}</strong>?
              </p>

              <div className="text-xs text-gray-600 font-medium pt-1">
                📅 Date: <strong className="text-gray-900">{confirmDialog.dateStr ? format(parseISO(confirmDialog.dateStr), 'dd MMMM yyyy (EEEE)') : ''}</strong>
              </div>
            </div>

            <p className="text-xs text-gray-500 font-medium">
              Please click <strong>Yes</strong> to confirm this update, or <strong>No</strong> to cancel.
            </p>
          </div>

          <DialogFooter className="flex items-center gap-3 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmDialog(prev => ({ ...prev, open: false }))}
              disabled={isSubmitting}
              className="flex-1 sm:flex-none h-11 px-6 font-bold rounded-xl border-gray-300 hover:bg-gray-100"
            >
              No, Cancel
            </Button>

            <Button
              type="button"
              onClick={() => {
                markAttendance(confirmDialog.userId, confirmDialog.dateStr, confirmDialog.status, confirmDialog.note);
                setConfirmDialog(prev => ({ ...prev, open: false }));
              }}
              disabled={isSubmitting}
              className={cn(
                "flex-1 sm:flex-none h-11 px-6 font-black rounded-xl text-white shadow-md transition-all",
                confirmDialog.status === 'PRESENT' && "bg-emerald-600 hover:bg-emerald-700",
                confirmDialog.status === 'HALF_DAY' && "bg-amber-500 hover:bg-amber-600",
                confirmDialog.status === 'ABSENT' && "bg-rose-600 hover:bg-rose-700"
              )}
            >
              {isSubmitting ? 'Updating...' : `Yes, Mark as ${confirmDialog.status === 'PRESENT' ? 'P' : confirmDialog.status === 'HALF_DAY' ? 'HL' : 'AB'}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===================== DATE CALENDAR MODAL (FROM CALENDAR CELL CLICK) ===================== */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md w-[95vw] p-6 rounded-3xl bg-white text-gray-800 shadow-2xl">
          <DialogHeader className="border-b pb-3 mb-4">
            <DialogTitle className="text-xl font-black text-gray-900 flex items-center gap-2">
              <CalendarCheck className="h-5 w-5 text-[#CC9630]" />
              <span>
                {activeDateStr ? format(parseISO(activeDateStr), 'dd MMMM yyyy') : 'Attendance'}
              </span>
            </DialogTitle>
            <p className="text-xs text-gray-500 font-medium">
              Member: <strong className="text-gray-800">{selectedUser.name}</strong>
            </p>
          </DialogHeader>

          {/* Active Holiday Alert Banner */}
          {activeDateStr && holidayMap.get(activeDateStr) && (
            <div className={cn(
              "p-3 rounded-2xl border flex items-center gap-2.5 mb-2 text-xs font-bold",
              holidayMap.get(activeDateStr)?.type === 'HOLIDAY'
                ? "bg-purple-50 text-purple-900 border-purple-200"
                : "bg-blue-50 text-blue-900 border-blue-200"
            )}>
              <span className="text-lg">
                {holidayMap.get(activeDateStr)?.type === 'HOLIDAY' ? '🏖️' : '✨'}
              </span>
              <div>
                <span className="font-extrabold block text-sm">
                  {holidayMap.get(activeDateStr)?.type === 'HOLIDAY' ? 'Official Holiday' : 'Optional Holiday'}: {holidayMap.get(activeDateStr)?.name}
                </span>
                {holidayMap.get(activeDateStr)?.description && (
                  <span className="text-[11px] font-medium text-gray-600 block">
                    {holidayMap.get(activeDateStr)?.description}
                  </span>
                )}
              </div>
            </div>
          )}

          {activeDateStr < todayStr ? (
            /* PAST DATE: LOCKED */
            <div className="space-y-4 py-2">
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 text-center space-y-2">
                <div className="w-10 h-10 rounded-full bg-gray-200 text-gray-600 flex items-center justify-center mx-auto">
                  <Lock className="h-5 w-5" />
                </div>
                <h4 className="font-extrabold text-sm text-gray-800">Past Attendance is Locked</h4>
                <p className="text-xs text-gray-500">
                  Records for past dates cannot be modified as per portal attendance policies.
                </p>
              </div>

              {getRecord(selectedUserId, activeDateStr) ? (
                <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200/80 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500 font-bold">Recorded Status:</span>
                    <span className={cn(
                      "font-black px-2.5 py-0.5 rounded-full text-xs",
                      getRecord(selectedUserId, activeDateStr)?.status === 'PRESENT' && "bg-emerald-100 text-emerald-800",
                      getRecord(selectedUserId, activeDateStr)?.status === 'HALF_DAY' && "bg-amber-100 text-amber-800",
                      getRecord(selectedUserId, activeDateStr)?.status === 'ABSENT' && "bg-rose-100 text-rose-800"
                    )}>
                      {getRecord(selectedUserId, activeDateStr)?.status}
                    </span>
                  </div>
                  {getRecord(selectedUserId, activeDateStr)?.note && (
                    <div>
                      <span className="text-gray-500 font-bold block">Note:</span>
                      <span className="text-gray-800">{getRecord(selectedUserId, activeDateStr)?.note}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center text-xs text-purple-700 font-semibold py-2">
                  {(() => {
                    const parsed = parseISO(activeDateStr);
                    const isSunday = !isNaN(parsed.getTime()) && parsed.getDay() === 0;
                    const h = holidayMap.get(activeDateStr);
                    if (h && h.type === 'HOLIDAY') return `🏖️ ${h.name} is an official holiday.`;
                    if (h && h.type === 'OPTIONAL_HOLIDAY') return `✨ ${h.name} was an optional holiday.`;
                    return isSunday ? '🏖️ Sunday is a weekly off / holiday.' : 'No attendance was recorded on this past date.';
                  })()}
                </div>
              )}

              <DialogFooter className="mt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                  className="w-full h-10 font-bold rounded-xl"
                >
                  Close
                </Button>
              </DialogFooter>
            </div>
          ) : (
            /* TODAY OR FUTURE DATE: EDITABLE */
            <div className="space-y-4 py-2">
              {activeDateStr > todayStr && (() => {
                const activeLeave = getLeaveRequest(selectedUserId, activeDateStr);
                return (
                  <div className="space-y-2">
                    <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200 text-xs text-blue-800 flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                      <span>
                        Advance Leave Plan: Apply for <strong>Full Day Leave (Absent)</strong> or <strong>Half Day</strong>. An Outlook approval email with <strong>Approve / Reject</strong> buttons will be sent from your email (<strong>To:</strong> hr@mangotreetechnology.com | <strong>CC:</strong> gautam@mangotreetechnology.com &amp; Reporting Manager).
                      </span>
                    </div>
                    {activeLeave && (
                      <div className={cn(
                        "p-3 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2",
                        activeLeave.status === 'APPROVED' && "bg-emerald-50 border-emerald-200 text-emerald-800",
                        activeLeave.status === 'REJECTED' && "bg-rose-50 border-rose-200 text-rose-800",
                        activeLeave.status === 'PENDING' && "bg-amber-50 border-amber-200 text-amber-800"
                      )}>
                        <span>
                          {activeLeave.status === 'APPROVED'
                            ? '✅ Your leave is Approved'
                            : activeLeave.status === 'REJECTED'
                              ? '❌ Your leave is Rejected'
                              : '⏳ Pending Manager / Admin Approval'}
                        </span>
                        {activeLeave.decisionNote && (
                          <span className="text-[11px] font-normal opacity-80 truncate">
                            {activeLeave.decisionNote}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div>
                <label className="text-xs font-bold text-gray-600 uppercase tracking-wider block mb-2">
                  Attendance Status *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {/* Present only for Today */}
                  {activeDateStr === todayStr && (
                    <button
                      type="button"
                      onClick={() => setActiveStatus('PRESENT')}
                      className={cn(
                        "p-3 rounded-xl border text-xs font-black flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer",
                        activeStatus === 'PRESENT'
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-500"
                          : "bg-white text-emerald-700 border-gray-200 hover:bg-emerald-50"
                      )}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Present</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveStatus('HALF_DAY')}
                    className={cn(
                      "p-3 rounded-xl border text-xs font-black flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer",
                      activeDateStr > todayStr ? "col-span-1 sm:col-span-1" : "",
                      activeStatus === 'HALF_DAY'
                        ? "bg-amber-500 text-white border-amber-500 shadow-sm ring-2 ring-amber-400"
                        : "bg-white text-amber-700 border-gray-200 hover:bg-amber-50"
                    )}
                  >
                    <Clock className="h-4 w-4" />
                    <span>Half Day</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveStatus('ABSENT')}
                    className={cn(
                      "p-3 rounded-xl border text-xs font-black flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer",
                      activeDateStr > todayStr ? "col-span-1 sm:col-span-2" : "",
                      activeStatus === 'ABSENT'
                        ? "bg-rose-600 text-white border-rose-600 shadow-sm ring-2 ring-rose-500"
                        : "bg-white text-rose-700 border-gray-200 hover:bg-rose-50"
                    )}
                  >
                    <XCircle className="h-4 w-4" />
                    <span>Absent / Leave</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-600 uppercase tracking-wider block mb-1">
                  Reason / Note (Optional)
                </label>
                <Input
                  placeholder={activeDateStr > todayStr ? "e.g. Doctor appointment, Family vacation..." : "e.g. Regular shift, Half day first half..."}
                  value={activeNote}
                  onChange={(e) => setActiveNote(e.target.value)}
                  className="h-10 text-xs bg-gray-50 focus-visible:ring-[#CC9630]"
                />
              </div>

              <DialogFooter className="mt-4 flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                  disabled={isSubmitting}
                  className="w-1/2 h-11 font-bold rounded-xl"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    if (activeDateStr > todayStr) {
                      submitLeavePlan(
                        selectedUserId,
                        activeDateStr,
                        activeStatus === 'HALF_DAY' ? 'HALF_DAY' : 'ABSENT',
                        activeNote
                      );
                    } else {
                      markAttendance(selectedUserId, activeDateStr, activeStatus, activeNote);
                    }
                  }}
                  disabled={isSubmitting}
                  className="w-1/2 h-11 font-black rounded-xl bg-[#CC9630] hover:bg-[#B3832A] text-white shadow-md"
                >
                  {isSubmitting ? 'Saving...' : activeDateStr > todayStr ? 'Send Leave Plan' : 'Save Attendance'}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Holiday Upload Modal for Super Admin */}
      <HolidayUploadModal
        isOpen={isHolidayModalOpen}
        onClose={() => setIsHolidayModalOpen(false)}
        holidays={holidays}
        onHolidaysUpdated={(newHolidays) => setHolidays(newHolidays)}
      />

      {/* Member Break History Modal (Day & Full Month) */}
      <Dialog
        open={breakHistoryModal.open}
        onOpenChange={(open) => setBreakHistoryModal((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="max-w-2xl w-[95vw] max-h-[88vh] flex flex-col p-6 rounded-3xl bg-white text-gray-800 shadow-2xl overflow-hidden">
          {(() => {
            const modalMode = breakHistoryModal.mode;
            const activeCategory = breakHistoryModal.category;
            const targetDateStr = breakHistoryModal.dateStr || todayStr;
            const activeDateDisplay = /^\d{4}-\d{2}-\d{2}$/.test(targetDateStr)
              ? `${targetDateStr.slice(8, 10)}-${targetDateStr.slice(5, 7)}-${targetDateStr.slice(0, 4)}`
              : targetDateStr;

            // Collect month days for selected user
            const monthStart = startOfMonth(currentMonthDate);
            const monthEnd = endOfMonth(currentMonthDate);
            const monthDaysList = eachDayOfInterval({ start: monthStart, end: monthEnd });

            type DayEntry = {
              dateStr: string;
              displayDate: string;
              summary: ReturnType<typeof getRecordBreakSummary>;
              record: AttendanceRecord;
            };

            const monthBreakDays: DayEntry[] = [];
            let monthTotalBreaks = 0;
            let monthTotalSec = 0;
            const monthCategoryCounts: Record<'overall' | 'lunch' | 'short' | 'tea' | 'meeting', { count: number; seconds: number }> = {
              overall: { count: 0, seconds: 0 },
              lunch: { count: 0, seconds: 0 },
              short: { count: 0, seconds: 0 },
              tea: { count: 0, seconds: 0 },
              meeting: { count: 0, seconds: 0 },
            };

            for (const d of monthDaysList) {
              const dStr = format(d, 'yyyy-MM-dd');
              const rec = attendances[`${selectedUserId}_${dStr}`];
              if (!rec) continue;
              const sum = getRecordBreakSummary(rec, dStr, dStr === todayStr);
              if (sum.overallBreakCount > 0 || sum.hasLiveBreak) {
                monthBreakDays.push({
                  dateStr: dStr,
                  displayDate: `${dStr.slice(8, 10)}-${dStr.slice(5, 7)}-${dStr.slice(0, 4)}`,
                  summary: sum,
                  record: rec,
                });
              }
              monthTotalBreaks += sum.overallBreakCount;
              monthTotalSec += sum.overallBreakSec;
              for (const btn of sum.summaryButtons) {
                monthCategoryCounts[btn.key].count += btn.count;
                monthCategoryCounts[btn.key].seconds += btn.seconds;
              }
            }

            const dayRec = attendances[`${selectedUserId}_${targetDateStr}`];
            const daySum = getRecordBreakSummary(dayRec, targetDateStr, targetDateStr === todayStr);

            const categoryMetaList: Array<{
              key: 'overall' | 'lunch' | 'short' | 'tea' | 'meeting';
              emoji: string;
              label: string;
              count: number;
              seconds: number;
              tone: 'overall' | 'break' | 'meeting';
            }> =
              modalMode === 'day'
                ? daySum.summaryButtons
                : [
                    { key: 'overall', emoji: '📋', label: 'Overall', ...monthCategoryCounts.overall, tone: 'overall' },
                    { key: 'lunch', emoji: '🍱', label: 'Lunch Break', ...monthCategoryCounts.lunch, tone: 'break' },
                    { key: 'short', emoji: '⏱️', label: 'Short Break', ...monthCategoryCounts.short, tone: 'break' },
                    { key: 'tea', emoji: '☕', label: 'Tea Break', ...monthCategoryCounts.tea, tone: 'break' },
                    { key: 'meeting', emoji: '🤝', label: 'Meeting Working', ...monthCategoryCounts.meeting, tone: 'meeting' },
                  ];

            const dayFilteredBreaks = daySum.breaksList.filter((b: any) =>
              activeCategory === 'overall'
                ? true
                : classifyBreakCategory(b.type, b.countsAsWorkingTime) === activeCategory
            );
            const dayShowLive =
              daySum.hasLiveBreak && (activeCategory === 'overall' || daySum.liveCat === activeCategory);

            return (
              <>
                <DialogHeader className="border-b pb-3 shrink-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                    <div>
                      <DialogTitle className="text-lg font-black text-gray-900 flex items-center gap-2">
                        <Coffee className="h-5 w-5 text-[#CC9630]" />
                        <span>Break History — {selectedUser.name}</span>
                      </DialogTitle>
                      <p className="text-xs font-semibold text-gray-500 mt-0.5">
                        {modalMode === 'day'
                          ? `Date: ${activeDateDisplay}`
                          : `Month: ${format(currentMonthDate, 'MMMM yyyy')} • ${monthBreakDays.length} ${monthBreakDays.length === 1 ? 'day' : 'days'} with breaks`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() =>
                          setBreakHistoryModal((prev) => ({
                            ...prev,
                            mode: 'day',
                            dateStr: prev.dateStr || todayStr,
                          }))
                        }
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                          modalMode === 'day' ? 'bg-white text-amber-800 shadow-xs' : 'text-gray-600 hover:text-gray-900'
                        )}
                      >
                        Day View
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setBreakHistoryModal((prev) => ({
                            ...prev,
                            mode: 'month',
                          }))
                        }
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                          modalMode === 'month' ? 'bg-white text-amber-800 shadow-xs' : 'text-gray-600 hover:text-gray-900'
                        )}
                      >
                        Full Month ({format(currentMonthDate, 'MMM')})
                      </button>
                    </div>
                  </div>
                </DialogHeader>

                {/* Top Summary Stats */}
                <div className="grid grid-cols-2 gap-3 my-3 shrink-0">
                  <div className="rounded-2xl bg-amber-50/80 border border-amber-200 px-4 py-2.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 block">
                      Total Breaks Taken
                    </span>
                    <span className="text-xl font-black text-amber-950">
                      {modalMode === 'day' ? daySum.overallBreakCount : monthTotalBreaks}
                    </span>
                  </div>
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-2.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 block">
                      Total Break Time
                    </span>
                    <span className="text-xl font-black text-slate-900" suppressHydrationWarning>
                      {formatDurationMinutes(modalMode === 'day' ? daySum.overallBreakSec : monthTotalSec)}
                    </span>
                  </div>
                </div>

                {/* 5 Break Category Filter Buttons */}
                <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b shrink-0">
                  {categoryMetaList.map((btn) => {
                    const isActive = activeCategory === btn.key;
                    return (
                      <button
                        key={btn.key}
                        type="button"
                        onClick={() =>
                          setBreakHistoryModal((prev) => ({
                            ...prev,
                            category: btn.key,
                          }))
                        }
                        className={cn(
                          'inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer',
                          isActive
                            ? btn.tone === 'meeting'
                              ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                              : btn.tone === 'overall'
                                ? 'bg-slate-800 text-white border-slate-900 shadow-xs'
                                : 'bg-amber-600 text-white border-amber-700 shadow-xs'
                            : btn.tone === 'meeting'
                              ? 'bg-blue-50 text-blue-900 border-blue-200 hover:bg-blue-100'
                              : btn.tone === 'overall'
                                ? 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200'
                                : 'bg-amber-50 text-amber-950 border-amber-200 hover:bg-amber-100'
                        )}
                      >
                        <span>{btn.emoji}</span>
                        <span>{btn.label}</span>
                        <span className="font-mono text-[11px] opacity-90" suppressHydrationWarning>
                          ({btn.count} • {formatDurationMinutes(btn.seconds)})
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 overflow-y-auto py-3 space-y-2.5 pr-1">
                  {modalMode === 'day' ? (
                    dayFilteredBreaks.length === 0 && !dayShowLive ? (
                      <div className="py-10 text-center text-sm font-semibold text-gray-500">
                        No breaks recorded for this date.
                      </div>
                    ) : (
                      <>
                        {dayFilteredBreaks.map((b: any, idx: number) => {
                          const isMeeting = isMeetingBreakType(b.type, b.countsAsWorkingTime);
                          return (
                            <div
                              key={idx}
                              className={cn(
                                'rounded-xl border px-3.5 py-2.5 flex flex-col gap-1',
                                isMeeting
                                  ? 'bg-blue-50/70 border-blue-200 text-blue-950'
                                  : 'bg-amber-50/70 border-amber-200 text-amber-950'
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 font-bold text-xs">
                                  <span>
                                    {isMeeting
                                      ? '🤝'
                                      : b.type?.toLowerCase().includes('lunch')
                                        ? '🍱'
                                        : b.type?.toLowerCase().includes('tea')
                                          ? '☕'
                                          : '⏱️'}
                                  </span>
                                  <span>{b.type || 'Break'}</span>
                                  <span className="font-mono text-[11px] text-gray-700 font-semibold" suppressHydrationWarning>
                                    ({formatBreakTimeRange(b.startTime, b.endTime)})
                                  </span>
                                </div>
                                <span
                                  className={cn(
                                    'text-xs font-black px-2 py-0.5 rounded-md',
                                    isMeeting ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-900'
                                  )}
                                >
                                  {formatDurationMinutes(b.durationSeconds)}
                                  {isMeeting ? ' · Working' : ''}
                                </span>
                              </div>
                              {isMeeting && b.mom && (
                                <div className="text-[11px] text-blue-900 font-medium pl-6">
                                  <span className="font-bold">MOM:</span> {b.mom}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {dayShowLive && dayRec?.currentBreakStart && (
                          <div className="rounded-xl border border-rose-300 bg-rose-50/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
                              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                              <span>{dayRec.currentBreakType || 'Break'} (Ongoing)</span>
                              <span className="font-mono text-[11px] text-rose-700" suppressHydrationWarning>
                                Started at {formatTimeOnly(dayRec.currentBreakStart, true)}
                              </span>
                            </div>
                            <span className="text-xs font-black px-2 py-0.5 rounded-md bg-rose-100 text-rose-800" suppressHydrationWarning>
                              {formatDurationMinutes(daySum.liveElapsedSec)}
                            </span>
                          </div>
                        )}
                      </>
                    )
                  ) : monthBreakDays.length === 0 ? (
                    <div className="py-10 text-center text-sm font-semibold text-gray-500">
                      No breaks recorded in {format(currentMonthDate, 'MMMM yyyy')}.
                    </div>
                  ) : (
                    monthBreakDays
                      .filter((entry) => {
                        if (activeCategory === 'overall') return true;
                        const matchBtn = entry.summary.summaryButtons.find((b) => b.key === activeCategory);
                        return Boolean(matchBtn && matchBtn.count > 0);
                      })
                      .map((entry) => {
                        const catBtn =
                          activeCategory === 'overall'
                            ? null
                            : entry.summary.summaryButtons.find((b) => b.key === activeCategory);
                        const displayCount = catBtn ? catBtn.count : entry.summary.overallBreakCount;
                        const displaySec = catBtn ? catBtn.seconds : entry.summary.overallBreakSec;
                        return (
                          <button
                            key={entry.dateStr}
                            type="button"
                            onClick={() =>
                              setBreakHistoryModal((prev) => ({
                                ...prev,
                                mode: 'day',
                                dateStr: entry.dateStr,
                              }))
                            }
                            className="w-full text-left rounded-xl border border-amber-200/80 bg-amber-50/40 hover:bg-amber-50 px-3.5 py-2.5 flex items-center justify-between gap-2 transition-all cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono text-xs font-black px-2 py-0.5 rounded-md bg-white border border-amber-200 text-amber-900">
                                {entry.displayDate}
                              </span>
                              <span className="text-xs font-bold text-gray-800">
                                {displayCount} {displayCount === 1 ? 'break' : 'breaks'} taken
                              </span>
                            </div>
                            <span className="text-xs font-black text-amber-900 font-mono">
                              {formatDurationMinutes(displaySec)} →
                            </span>
                          </button>
                        );
                      })
                  )}
                </div>

                <DialogFooter className="border-t pt-3 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setBreakHistoryModal((prev) => ({ ...prev, open: false }))}
                    className="font-bold rounded-xl"
                  >
                    Close
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
