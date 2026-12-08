'use client';

import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { 
  Calendar as CalendarIcon, 
  ChevronLeft, 
  ChevronRight, 
  Award, 
  CheckCircle2, 
  Plus, 
  Trash2, 
  Info, 
  X,
  UserCheck,
  TrendingDown,
  Clock,
  ShieldCheck
} from 'lucide-react';
import { 
  format, 
  getDaysInMonth, 
  startOfMonth, 
  getDay, 
  addMonths, 
  subMonths, 
  parseISO
} from 'date-fns';
import { cn } from '@/lib/utils';
import { useTheme } from '@/lib/theme';

interface DeductionRecord {
  id: string;
  memberId: string;
  memberName: string;
  parameterId: number;
  parameterName: string;
  pointsDeducted: number;
  reason: string;
  date: string;
  recordedBy: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  verifiedById?: string | null;
  verifiedByName?: string | null;
  verifiedAt?: string | null;
  rejectionReason?: string | null;
}

interface TeamMember {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  role: { name: string };
  department?: { id: string; name: string } | null;
  managerId?: string | null;
  manager?: { id: string; name: string; role?: { name: string } } | null;
}

interface DailyPointsCalendarProps {
  currentUser: {
    id: string;
    name: string;
    email: string;
    role: string;
    departmentName: string;
  };
  teamMembers: TeamMember[];
  records: DeductionRecord[];
  isManagerOrAdmin: boolean;
  isSuperAdmin?: boolean;
  canDeductForMember: (member: TeamMember) => boolean;
  onOpenDeductModal: (memberId: string, dateStr: string) => void;
  onDeleteRecord: (id: string) => void;
  onVerifyRecord?: (id: string, action: 'APPROVE' | 'REJECT') => void;
}

export function DailyPointsCalendar({
  currentUser,
  teamMembers,
  records,
  isManagerOrAdmin,
  isSuperAdmin = false,
  canDeductForMember,
  onOpenDeductModal,
  onDeleteRecord,
  onVerifyRecord
}: DailyPointsCalendarProps) {
  const { isSimple, isSunrise } = useTheme();

  // Active Month State
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  // Active Member State
  const [selectedMemberId, setSelectedMemberId] = useState<string>(currentUser.id);
  // Inspected Day Modal/Drawer
  const [inspectedDateStr, setInspectedDateStr] = useState<string | null>(null);

  // Month calculations
  const daysInMonth = getDaysInMonth(currentDate);
  const firstDayIndex = getDay(startOfMonth(currentDate)); // 0 = Sun, 1 = Mon ...
  const monthKey = format(currentDate, 'yyyy-MM');
  const monthTitle = format(currentDate, 'MMMM yyyy');
  const dailyQuota = Number((100 / daysInMonth).toFixed(2));

  // Active Member details
  const activeMember = useMemo(() => {
    if (selectedMemberId === currentUser.id) {
      return {
        id: currentUser.id,
        name: currentUser.name,
        role: { name: currentUser.role },
        department: { name: currentUser.departmentName },
        managerId: null,
        manager: null
      };
    }
    return teamMembers.find(m => m.id === selectedMemberId) || {
      id: currentUser.id,
      name: currentUser.name,
      role: { name: currentUser.role },
      department: { name: currentUser.departmentName },
      managerId: null,
      manager: null
    };
  }, [selectedMemberId, currentUser, teamMembers]);

  // Records for active member in selected month
  const memberMonthRecords = useMemo(() => {
    return records.filter(
      r => r.memberId === activeMember.id && r.date.startsWith(monthKey)
    );
  }, [records, activeMember.id, monthKey]);

  // Only APPROVED deductions decrease the actual monthly score!
  const totalDeductedThisMonth = useMemo(() => {
    return Number(
      memberMonthRecords
        .filter(r => r.status === 'APPROVED' || !r.status)
        .reduce((sum, r) => sum + r.pointsDeducted, 0)
        .toFixed(2)
    );
  }, [memberMonthRecords]);

  const netMonthScore = Math.max(0, Number((100 - totalDeductedThisMonth).toFixed(2)));

  const isAuthorizedToDeductForActiveMember = canDeductForMember(activeMember as TeamMember);

  // Day array for grid
  const daysArray = useMemo(() => {
    const list = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${monthKey}-${String(day).padStart(2, '0')}`;
      const dayRecs = memberMonthRecords.filter(r => r.date.startsWith(dateKey));
      const dayApprovedRecs = dayRecs.filter(r => r.status === 'APPROVED' || !r.status);
      const dayPendingRecs = dayRecs.filter(r => r.status === 'PENDING');
      const dayDeducted = Number(dayApprovedRecs.reduce((sum, r) => sum + r.pointsDeducted, 0).toFixed(2));
      const dayPendingPts = Number(dayPendingRecs.reduce((sum, r) => sum + r.pointsDeducted, 0).toFixed(2));
      const dayNet = Math.max(0, Number((dailyQuota - dayDeducted).toFixed(2)));
      const today = format(new Date(), 'yyyy-MM-dd') === dateKey;
      const isPastOrToday = dateKey <= format(new Date(), 'yyyy-MM-dd');

      list.push({
        dayNumber: day,
        dateKey,
        dayDeducted,
        dayPendingPts,
        dayNet,
        isToday: today,
        isPastOrToday,
        records: dayRecs
      });
    }
    return list;
  }, [daysInMonth, monthKey, memberMonthRecords, dailyQuota]);

  // Selected Day info for drawer
  const inspectedDayInfo = useMemo(() => {
    if (!inspectedDateStr) return null;
    return daysArray.find(d => d.dateKey === inspectedDateStr) || null;
  }, [inspectedDateStr, daysArray]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header Toolbar */}
      <div className={cn(
        "rounded-2xl p-4 sm:p-5 border flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all",
        isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/50"
      )}>
        {/* Month Navigator */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCurrentDate(prev => subMonths(prev, 1))}
            className="p-2 rounded-xl bg-white hover:bg-gray-50 border border-gray-300 shadow-2xs transition-all cursor-pointer"
            title="Previous Month"
          >
            <ChevronLeft className="h-4 w-4 text-gray-700" />
          </button>

          <span className="text-base sm:text-lg font-black text-gray-900 min-w-[150px] text-center">
            {monthTitle}
          </span>

          <button
            type="button"
            onClick={() => setCurrentDate(prev => addMonths(prev, 1))}
            className="p-2 rounded-xl bg-white hover:bg-gray-50 border border-gray-300 shadow-2xs transition-all cursor-pointer"
            title="Next Month"
          >
            <ChevronRight className="h-4 w-4 text-gray-700" />
          </button>

          <button
            type="button"
            onClick={() => setCurrentDate(new Date())}
            className="text-xs font-bold px-3 py-1.5 rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200 border border-amber-300 transition-all cursor-pointer ml-1"
          >
            Current Month
          </button>
        </div>

        {/* Member Selector (for Manager/Admin) */}
        <div className="flex items-center gap-3 self-stretch md:self-auto">
          {isManagerOrAdmin && teamMembers.length > 0 ? (
            <div className="flex items-center gap-2 w-full md:w-auto">
              <label className="text-xs font-bold text-gray-700 shrink-0">Viewing Member:</label>
              <select
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="w-full md:w-auto px-3.5 py-2 rounded-xl border border-gray-300 bg-white text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/50 shadow-2xs"
              >
                <option value={currentUser.id}>👤 {currentUser.name} (My Calendar)</option>
                {teamMembers.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.department?.name || 'Dept'})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/70 border border-gray-200 text-xs font-bold text-gray-800">
              <UserCheck className="h-4 w-4 text-amber-600" />
              <span>{currentUser.name} ({currentUser.departmentName || 'Dept'})</span>
            </div>
          )}

          {/* Quick Add Deduction Button (if manager) */}
          {isAuthorizedToDeductForActiveMember && (
            <button
              type="button"
              onClick={() => onOpenDeductModal(activeMember.id, format(new Date(), 'yyyy-MM-dd'))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-indigo-600/20 cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Record Deduction</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Summary Cards (Daily Distribution Metrics) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Monthly Base */}
        <div className={cn(
          "rounded-2xl p-4 sm:p-5 border transition-all",
          isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/50"
        )}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Monthly Base</span>
            <Award className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-gray-900">100 Pts</div>
          <div className="text-[11px] text-gray-500 mt-1">Starting balance for {monthTitle}</div>
        </div>

        {/* Card 2: Daily Quota */}
        <div className={cn(
          "rounded-2xl p-4 sm:p-5 border transition-all",
          isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/50"
        )}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Daily Distribution</span>
            <CalendarIcon className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-indigo-700">{dailyQuota} Pts</div>
          <div className="text-[11px] text-gray-500 mt-1">100 Pts ÷ {daysInMonth} Days (Daily Cap)</div>
        </div>

        {/* Card 3: Deductions */}
        <div className={cn(
          "rounded-2xl p-4 sm:p-5 border transition-all",
          isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/50"
        )}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Month Deductions</span>
            <TrendingDown className="h-4 w-4 text-rose-600" />
          </div>
          <div className={cn("text-2xl font-black", totalDeductedThisMonth > 0 ? "text-rose-600" : "text-emerald-700")}>
            -{totalDeductedThisMonth} Pts
          </div>
          <div className="text-[11px] text-gray-500 mt-1">
            {memberMonthRecords.length} deduction(s) in {monthTitle}
          </div>
        </div>

        {/* Card 4: Net Balance */}
        <div className={cn(
          "rounded-2xl p-4 sm:p-5 border transition-all",
          isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/50"
        )}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Current Score</span>
            <span className={cn(
              "text-[10px] font-black px-2 py-0.5 rounded-md uppercase",
              netMonthScore >= 85 ? "bg-emerald-100 text-emerald-800" :
              netMonthScore >= 75 ? "bg-blue-100 text-blue-800" :
              netMonthScore >= 65 ? "bg-amber-100 text-amber-800" :
              "bg-rose-100 text-rose-800"
            )}>
              {netMonthScore >= 85 ? 'Excellent' : netMonthScore >= 75 ? 'Very Good' : netMonthScore >= 65 ? 'Good' : 'Needs Impr.'}
            </span>
          </div>
          <div className="text-2xl font-black text-gray-900">
            {netMonthScore} <span className="text-xs font-semibold text-gray-400">/ 100</span>
          </div>
          <div className="text-[11px] text-gray-500 mt-1">
            {activeMember.name} • {monthTitle}
          </div>
        </div>
      </div>

      {/* Performance Points Policy Banner */}
      <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200/80 text-xs text-amber-950 space-y-2">
        <div className="flex items-start gap-2.5">
          <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <strong>Monthly Performance Evaluation:</strong> Har member ka month <strong>100 Baseline Points</strong> se shuru hota hai. Reporting Manager kisi mistake ya performance defect par <strong>1 se 5 points</strong> valid reason ke sath deduct request submit kar sakta hai.
          </div>
        </div>
        <div className="flex items-center gap-2 pl-6.5 text-[11px] text-amber-800 font-medium">
          <ShieldCheck className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          <span>Point deduction request submit hone par Super Admin verification ke liye jayegi. Super Admin ke approve karne ke baad hi points deduct honge.</span>
        </div>
      </div>

      {/* Monthly Calendar Grid */}
      <div className={cn(
        "rounded-3xl p-4 sm:p-6 border overflow-hidden",
        isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/50"
      )}>
        {/* Weekday Labels */}
        <div className="grid grid-cols-7 gap-2 mb-2 text-center">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((dayName, idx) => (
            <div key={dayName} className={cn(
              "text-[11px] font-black uppercase tracking-wider py-1.5",
              idx === 0 || idx === 6 ? "text-amber-800/80" : "text-gray-500"
            )}>
              {dayName}
            </div>
          ))}
        </div>

        {/* Calendar Grid Cells */}
        <div className="grid grid-cols-7 gap-2 sm:gap-3">
          {/* Empty cells before month start */}
          {Array.from({ length: firstDayIndex }).map((_, i) => (
            <div
              key={`empty-${i}`}
              className={cn(
                "min-h-[90px] sm:min-h-[115px] rounded-2xl border border-dashed",
                isSunrise
                  ? "bg-white/45 border-[#DFCDB8]"
                  : "bg-gray-50/40 border-gray-200/60 opacity-40"
              )}
            />
          ))}

          {/* Actual Month Days */}
          {daysArray.map((day) => {
            const hasDeductions = day.dayDeducted > 0;
            const remainingDaily = Math.max(0, Number((dailyQuota - day.dayDeducted).toFixed(2)));

            return (
              <div
                key={day.dateKey}
                onClick={() => setInspectedDateStr(day.dateKey)}
                className={cn(
                  "min-h-[90px] sm:min-h-[115px] p-2.5 sm:p-3 rounded-2xl border flex flex-col justify-between transition-all cursor-pointer group relative",
                  day.isToday && "ring-2 ring-amber-500 border-amber-400 bg-amber-50/60 shadow-sm",
                  hasDeductions 
                    ? "bg-rose-50/85 border-rose-300/90 hover:bg-rose-100/80 hover:shadow-md" 
                    : day.isPastOrToday 
                      ? isSunrise
                        ? "bg-white/95 border-[#DFCDB8] hover:bg-white hover:shadow-md hover:border-amber-400 shadow-2xs"
                        : "bg-white/80 border-gray-200 hover:bg-white hover:shadow-md hover:border-gray-300" 
                      : isSunrise
                        ? "bg-white/88 border-[#E2D3C0] hover:bg-white hover:shadow-md hover:border-amber-300 shadow-2xs"
                        : "bg-gray-50/60 border-gray-200/70 opacity-70 hover:opacity-100 hover:bg-white"
                )}
              >
                {/* Cell Header: Day Number & Today tag */}
                <div className="flex items-center justify-between gap-1">
                  <span className={cn(
                    "text-xs sm:text-sm font-black",
                    day.isToday ? "text-amber-900" : hasDeductions ? "text-rose-900" : "text-gray-900"
                  )}>
                    {day.dayNumber}
                  </span>

                  {day.isToday && (
                    <span className="text-[9px] font-black px-1.5 py-0.5 rounded-md bg-amber-500 text-white uppercase tracking-wider">
                      Today
                    </span>
                  )}

                  <span className={cn(
                    "text-[10px] font-bold hidden sm:inline",
                    isSunrise ? "text-gray-600" : "text-gray-400"
                  )}>
                    +{dailyQuota}
                  </span>
                </div>

                {/* Cell Body: Points status */}
                <div className="my-1">
                  {hasDeductions ? (
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1 text-[11px] font-black text-rose-700 bg-rose-100/90 px-1.5 py-0.5 rounded-md">
                        <TrendingDown className="h-3 w-3" />
                        <span>-{day.dayDeducted} pts</span>
                      </div>
                      <div className="text-[10px] font-semibold text-gray-600 hidden sm:block">
                        Net: <strong className="text-gray-900">{day.dayNet}</strong> / {dailyQuota}
                      </div>
                    </div>
                  ) : day.dayPendingPts > 0 ? (
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-100/90 px-1.5 py-0.5 rounded-md">
                        <Clock className="h-3 w-3 text-amber-600 animate-pulse" />
                        <span>⏳ -{day.dayPendingPts} pts</span>
                      </div>
                      <div className="text-[10px] font-semibold text-gray-500 hidden sm:block">
                        Pending Admin
                      </div>
                    </div>
                  ) : day.isPastOrToday ? (
                    <div className="text-[10px] font-bold text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                      <span className="hidden sm:inline">{dailyQuota} / {dailyQuota} pts</span>
                    </div>
                  ) : (
                    <div className={cn(
                      "text-[10px] font-semibold",
                      isSunrise ? "text-gray-700" : "text-gray-400 font-medium"
                    )}>
                      {dailyQuota} pts
                    </div>
                  )}
                </div>

                {/* Cell Footer: Mini Action */}
                <div className={cn(
                  "flex items-center justify-between text-[10px] pt-1 border-t",
                  isSunrise ? "border-amber-200/60" : "border-black/5"
                )}>
                  <span className={cn(
                    "font-semibold transition-colors",
                    isSunrise ? "text-gray-600 group-hover:text-gray-900" : "text-gray-400 group-hover:text-gray-700 font-medium"
                  )}>
                    {day.records.length > 0 ? `${day.records.length} cut` : 'Details'}
                  </span>

                  {isAuthorizedToDeductForActiveMember && day.isPastOrToday && remainingDaily > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDeductModal(activeMember.id, day.dateKey);
                      }}
                      className="text-indigo-600 font-bold hover:underline opacity-0 group-hover:opacity-100 transition-opacity"
                      title={`Deduct for ${day.dateKey} (Max ${remainingDaily} pts)`}
                    >
                      + Cut
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Inspected Day Detail Modal */}
      {inspectedDayInfo && typeof document !== 'undefined' && createPortal(
        <div 
          className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setInspectedDateStr(null)}
        >
          <div 
            className="relative w-full max-w-lg p-6 sm:p-7 rounded-3xl bg-white shadow-2xl border border-gray-200 animate-in fade-in zoom-in-95 duration-200 my-auto max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setInspectedDateStr(null)}
              className="absolute top-5 right-5 p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-all cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Header */}
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-amber-100 text-amber-800 rounded-2xl">
                <CalendarIcon className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-black text-gray-900">
                  {format(parseISO(`${inspectedDayInfo.dateKey}T00:00:00`), 'EEEE, d MMMM yyyy')}
                </h3>
                <p className="text-xs text-gray-500">
                  Performance points status for <strong>{activeMember.name}</strong>
                </p>
              </div>
            </div>

            {/* Day Score Breakdown Stats */}
            <div className="grid grid-cols-3 gap-2.5 p-3.5 bg-gray-50 rounded-2xl border mb-4 text-center">
              <div>
                <div className="text-[10px] font-bold text-gray-400 uppercase">Daily Allocation</div>
                <div className="text-base font-black text-gray-900">{dailyQuota} Pts</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-rose-500 uppercase">Approved Cut</div>
                <div className="text-base font-black text-rose-600">
                  {inspectedDayInfo.dayDeducted > 0 ? `-${inspectedDayInfo.dayDeducted} Pts` : '0 Pts'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-amber-600 uppercase">Pending Review</div>
                <div className="text-base font-black text-amber-700">
                  {inspectedDayInfo.dayPendingPts > 0 ? `-${inspectedDayInfo.dayPendingPts} Pts` : '0 Pts'}
                </div>
              </div>
            </div>

            {/* Deductions recorded on this day */}
            <div className="space-y-3 mb-6">
              <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                Recorded Deductions on this Date ({inspectedDayInfo.records.length})
              </h4>

              {inspectedDayInfo.records.length === 0 ? (
                <div className="p-4 bg-emerald-50/60 border border-emerald-200/80 rounded-2xl text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>No deductions on this day. Full {dailyQuota} performance points secured!</span>
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {inspectedDayInfo.records.map((r) => (
                    <div key={r.id} className="p-3 rounded-xl bg-white border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-gray-900">{r.parameterName}</span>
                          <span className={cn(
                            "text-[11px] font-black px-2 py-0.5 rounded-md border",
                            r.status === 'PENDING' ? "text-amber-800 bg-amber-50 border-amber-300" :
                            r.status === 'APPROVED' ? "text-rose-600 bg-rose-50 border-rose-200" :
                            "text-gray-400 bg-gray-50 border-gray-200 line-through"
                          )}>
                            -{r.pointsDeducted} pts
                          </span>
                          {r.status === 'PENDING' ? (
                            <span className="text-[9px] font-black text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded-md border border-amber-300">
                              ⏳ Pending Super Admin
                            </span>
                          ) : r.status === 'APPROVED' ? (
                            <span className="text-[9px] font-black text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded-md border border-emerald-300">
                              ✓ Verified & Deducted
                            </span>
                          ) : (
                            <span className="text-[9px] font-black text-rose-800 bg-rose-100 px-1.5 py-0.5 rounded-md border border-rose-300">
                              ✕ Denied (Not Cut)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-600">{r.reason}</p>
                        <div className="text-[10px] text-gray-400">
                          By: <strong>{r.recordedBy}</strong> • {r.date}
                          {r.verifiedByName && <span className="ml-2 text-emerald-700">Verified by: {r.verifiedByName}</span>}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                        {isSuperAdmin && r.status === 'PENDING' && onVerifyRecord && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onVerifyRecord(r.id, 'APPROVE');
                                setInspectedDateStr(null);
                              }}
                              className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black shadow-xs cursor-pointer flex items-center gap-1"
                              title="Verify & Deduct Points"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onVerifyRecord(r.id, 'REJECT');
                                setInspectedDateStr(null);
                              }}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[10px] font-black shadow-xs cursor-pointer flex items-center gap-1"
                              title="Deny (Points will NOT be cut)"
                            >
                              <X className="h-3 w-3" /> Deny
                            </button>
                          </>
                        )}

                        {isManagerOrAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteRecord(r.id);
                              setInspectedDateStr(null);
                            }}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Delete deduction"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setInspectedDateStr(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 cursor-pointer"
              >
                Close
              </button>

              {isAuthorizedToDeductForActiveMember && inspectedDayInfo.isPastOrToday && (
                <button
                  type="button"
                  onClick={() => {
                    const dateToDeduct = inspectedDayInfo.dateKey;
                    setInspectedDateStr(null);
                    onOpenDeductModal(activeMember.id, dateToDeduct);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-indigo-600/20 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Deduct Points (1-5 Pts)</span>
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

