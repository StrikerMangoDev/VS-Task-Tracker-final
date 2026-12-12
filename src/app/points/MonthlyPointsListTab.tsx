'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Loader2,
  RotateCcw,
  Search,
  Users,
  X,
  XCircle,
  TrendingDown,
  Award,
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useTheme } from '@/lib/theme';

export interface MonthlyPointsMember {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  role: { name: string };
  department?: { id: string; name: string } | null;
  managerId?: string | null;
  manager?: { id: string; name: string; role?: { name: string } } | null;
}

export interface MonthlyApiPointRecord {
  id: string;
  userId: string;
  parameterId: number;
  parameterName: string;
  pointsDeducted: number;
  reason: string;
  date: string;
  recordedByName: string;
  status?: 'PENDING' | 'APPROVED' | 'REJECTED';
  verifiedByName?: string | null;
  verifiedAt?: string | null;
  rejectionReason?: string | null;
}

interface MonthlyPointsListTabProps {
  currentUserId: string;
  teamMembers: MonthlyPointsMember[];
  isTeamMember: boolean;
  hideDepartmentFilter?: boolean;
}

type PointsPeriodType = 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'YEARLY';

const PERIOD_TYPE_OPTIONS: Array<{ value: PointsPeriodType; label: string }> = [
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'HALF_YEARLY', label: 'Half Yearly' },
  { value: 'YEARLY', label: 'Yearly' },
];

const QUARTER_OPTIONS = [
  { value: 'Q1', label: 'Q1 (Jan – Mar)', months: ['01', '02', '03'] },
  { value: 'Q2', label: 'Q2 (Apr – Jun)', months: ['04', '05', '06'] },
  { value: 'Q3', label: 'Q3 (Jul – Sep)', months: ['07', '08', '09'] },
  { value: 'Q4', label: 'Q4 (Oct – Dec)', months: ['10', '11', '12'] },
];

const HALF_YEAR_OPTIONS = [
  { value: 'H1', label: 'H1 (Jan – Jun)', months: ['01', '02', '03', '04', '05', '06'] },
  { value: 'H2', label: 'H2 (Jul – Dec)', months: ['07', '08', '09', '10', '11', '12'] },
];

const MONTH_OPTIONS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

function getScoreTier(points: number, basePoints = 100) {
  const pct = basePoints > 0 ? (points / basePoints) * 100 : 0;
  if (pct >= 85) {
    return {
      label: 'Excellent',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      barColor: 'bg-emerald-500',
      scoreText: 'text-emerald-700',
    };
  }
  if (pct >= 75) {
    return {
      label: 'Very Good',
      badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
      barColor: 'bg-blue-500',
      scoreText: 'text-blue-700',
    };
  }
  if (pct >= 65) {
    return {
      label: 'Good',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      barColor: 'bg-amber-500',
      scoreText: 'text-amber-700',
    };
  }
  if (pct >= 55) {
    return {
      label: 'Needs Improvement',
      badgeClass: 'bg-orange-100 text-orange-800 border-orange-300',
      barColor: 'bg-orange-500',
      scoreText: 'text-orange-700',
    };
  }
  return {
    label: 'Poor',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    barColor: 'bg-rose-500',
    scoreText: 'text-rose-700',
  };
}

function formatRecordDateDisplay(rawDate: string): { dateLabel: string; timeLabel: string } {
  const trimmed = (rawDate || '').trim();
  const [datePart, timePart] = trimmed.split(' ');
  try {
    if (datePart && /^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
      const parsed = new Date(`${datePart}T12:00:00`);
      return {
        dateLabel: format(parsed, 'dd MMM yyyy'),
        timeLabel: timePart || '',
      };
    }
  } catch {
    // Fallback to raw value
  }
  return { dateLabel: trimmed || '-', timeLabel: '' };
}

export function MonthlyPointsListTab({
  currentUserId,
  teamMembers,
  isTeamMember,
  hideDepartmentFilter = false,
}: MonthlyPointsListTabProps) {
  const { isSimple } = useTheme();
  const now = useMemo(() => new Date(), []);
  const defaultMonth = String(now.getMonth() + 1).padStart(2, '0');
  const defaultYear = String(now.getFullYear());
  const defaultQuarter = `Q${Math.floor(now.getMonth() / 3) + 1}`;
  const defaultHalf = now.getMonth() < 6 ? 'H1' : 'H2';

  const [periodType, setPeriodType] = useState<PointsPeriodType>('MONTHLY');
  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [selectedQuarter, setSelectedQuarter] = useState<string>(defaultQuarter);
  const [selectedHalf, setSelectedHalf] = useState<string>(defaultHalf);
  const [selectedYear, setSelectedYear] = useState<string>(defaultYear);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');

  const [monthRecords, setMonthRecords] = useState<MonthlyApiPointRecord[]>([]);
  const [availableYears, setAvailableYears] = useState<number[]>(() => {
    const y = now.getFullYear();
    return [y + 1, y, y - 1];
  });
  const [loadedMonthKey, setLoadedMonthKey] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [historyMember, setHistoryMember] = useState<MonthlyPointsMember | null>(null);

  const periodSpec = useMemo(() => {
    if (periodType === 'QUARTERLY') {
      const q = QUARTER_OPTIONS.find((item) => item.value === selectedQuarter) || QUARTER_OPTIONS[0];
      return {
        monthsList: q.months.map((m) => `${selectedYear}-${m}`),
        title: `${q.label} ${selectedYear}`,
        requestKey: `QUARTERLY:${selectedYear}:${q.value}`,
      };
    }
    if (periodType === 'HALF_YEARLY') {
      const h = HALF_YEAR_OPTIONS.find((item) => item.value === selectedHalf) || HALF_YEAR_OPTIONS[0];
      return {
        monthsList: h.months.map((m) => `${selectedYear}-${m}`),
        title: `${h.label} ${selectedYear}`,
        requestKey: `HALF_YEARLY:${selectedYear}:${h.value}`,
      };
    }
    if (periodType === 'YEARLY') {
      return {
        monthsList: MONTH_OPTIONS.map((m) => `${selectedYear}-${m.value}`),
        title: `Year ${selectedYear}`,
        requestKey: `YEARLY:${selectedYear}`,
      };
    }
    const monthLabel = MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label || selectedMonth;
    return {
      monthsList: [`${selectedYear}-${selectedMonth}`],
      title: `${monthLabel} ${selectedYear}`,
      requestKey: `MONTHLY:${selectedYear}-${selectedMonth}`,
    };
  }, [periodType, selectedMonth, selectedQuarter, selectedHalf, selectedYear]);

  const monthKey = periodSpec.requestKey;
  const periodTitle = periodSpec.title;
  const loading = loadedMonthKey !== monthKey && !fetchError;

  const triggerReload = useCallback(() => {
    setFetchError(null);
    setLoadedMonthKey(null);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const monthsQuery = periodSpec.monthsList.join(',');
    fetch(`/api/points?all=true&months=${encodeURIComponent(monthsQuery)}`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Failed to load monthly points');
        }
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        const rawList = Array.isArray(data.records) ? (data.records as MonthlyApiPointRecord[]) : [];
        const scopedList = isTeamMember
          ? rawList.filter((r) => r.userId === currentUserId)
          : rawList;

        setMonthRecords(scopedList);
        setFetchError(null);
        setLoadedMonthKey(monthKey);
        if (Array.isArray(data.availableYears) && data.availableYears.length > 0) {
          setAvailableYears(data.availableYears as number[]);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Unable to load monthly points list';
        setFetchError(msg);
        setMonthRecords([]);
        setLoadedMonthKey(monthKey);
      });

    return () => {
      cancelled = true;
    };
  }, [monthKey, isTeamMember, currentUserId, refreshTick]);

  useEffect(() => {
    const handleRefresh = () => {
      triggerReload();
    };
    window.addEventListener('points-updated', handleRefresh);
    return () => window.removeEventListener('points-updated', handleRefresh);
  }, [triggerReload]);

  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const m of teamMembers) {
      if (m.department?.name) set.add(m.department.name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [teamMembers]);

  const memberRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return teamMembers
      .filter((member) => {
        if (selectedDepartment !== 'all' && (member.department?.name || '') !== selectedDepartment) {
          return false;
        }
        if (q) {
          const hay = `${member.name} ${member.email} ${member.department?.name || ''} ${member.manager?.name || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((member) => {
        const recordsForMember = monthRecords.filter((r) => r.userId === member.id);
        const approvedRecords = recordsForMember.filter((r) => !r.status || r.status === 'APPROVED');
        const pendingRecords = recordsForMember.filter((r) => r.status === 'PENDING');

        const verifiedDeducted = Number(
          approvedRecords.reduce((sum, r) => sum + Number(r.pointsDeducted || 0), 0).toFixed(2)
        );
        const pendingDeducted = Number(
          pendingRecords.reduce((sum, r) => sum + Number(r.pointsDeducted || 0), 0).toFixed(2)
        );

        // Points are always scored out of 100: for Quarterly/Half Yearly/Yearly, compute the average monthly score (100 - monthCut) across months in the period.
        const monthsCount = Math.max(1, periodSpec.monthsList.length);
        let monthlyScoreSum = 0;
        for (const mKey of periodSpec.monthsList) {
          const cutInMonth = approvedRecords
            .filter((r) => (r as MonthlyApiPointRecord & { month?: string }).month === mKey || (r.date || '').startsWith(mKey))
            .reduce((sum, r) => sum + Number(r.pointsDeducted || 0), 0);
          monthlyScoreSum += Math.max(0, 100 - cutInMonth);
        }
        const remainingPoints = Number((monthlyScoreSum / monthsCount).toFixed(2));
        const avgMonthlyCut = Number((verifiedDeducted / monthsCount).toFixed(2));

        return {
          member,
          recordsForMember,
          approvedCount: approvedRecords.length,
          pendingCount: pendingRecords.length,
          verifiedDeducted,
          pendingDeducted,
          avgMonthlyCut,
          startingPoints: 100,
          remainingPoints,
          tier: getScoreTier(remainingPoints, 100),
        };
      });
  }, [teamMembers, monthRecords, searchQuery, selectedDepartment, periodSpec.monthsList]);

  const summaryStats = useMemo(() => {
    const totalMembers = memberRows.length;
    const totalApprovedCut = Number(
      memberRows.reduce((sum, row) => sum + row.verifiedDeducted, 0).toFixed(2)
    );
    const fullScoreCount = memberRows.filter((row) => row.remainingPoints === 100).length;
    const avgRemaining = totalMembers > 0
      ? Number((memberRows.reduce((sum, row) => sum + row.remainingPoints, 0) / totalMembers).toFixed(2))
      : 100;

    return {
      totalMembers,
      totalApprovedCut,
      fullScoreCount,
      avgRemaining,
    };
  }, [memberRows]);

  const activeHistoryRow = useMemo(() => {
    if (!historyMember) return null;
    return memberRows.find((row) => row.member.id === historyMember.id) || null;
  }, [historyMember, memberRows]);

  const isDefaultPeriod =
    periodType === 'MONTHLY' && selectedMonth === defaultMonth && selectedYear === defaultYear;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header & Period / Year Filter Card */}
      <div className={cn(
        'rounded-3xl p-5 sm:p-6 border shadow-sm space-y-4',
        isSimple
          ? 'bg-white border-[#E8E5DF]'
          : 'bg-white/60 backdrop-blur-xl border-white/70'
      )}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-gray-900 flex items-center gap-2">
              <span className="w-2.5 h-6 rounded-full bg-amber-500 inline-block" />
              <span>Points List &amp; Deduction History</span>
            </h2>
            <p className="text-xs font-medium text-gray-600 mt-1">
              Filter by Monthly, Quarterly, Half Yearly, or Yearly to inspect remaining points per member and view full deduction history.
            </p>
          </div>

          {/* Period Type, Sub-Period, Year & Search Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Period Type Filter (Monthly / Quarterly / Half Yearly / Yearly) */}
            <div className="flex items-center gap-1.5 bg-white border border-amber-300/90 rounded-xl px-3 h-10 shadow-2xs">
              <label htmlFor="points-period-type" className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">
                Period:
              </label>
              <select
                id="points-period-type"
                value={periodType}
                onChange={(e) => {
                  setFetchError(null);
                  setPeriodType(e.target.value as PointsPeriodType);
                }}
                className="bg-transparent text-xs font-extrabold text-gray-900 focus:outline-none cursor-pointer pr-1"
              >
                {PERIOD_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Sub-Period Filter */}
            {periodType === 'MONTHLY' && (
              <div className="flex items-center gap-1.5 bg-white border border-amber-200/80 rounded-xl px-3 h-10 shadow-2xs">
                <Calendar className="h-4 w-4 text-amber-600 shrink-0" />
                <label htmlFor="points-list-month" className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                  Month:
                </label>
                <select
                  id="points-list-month"
                  value={selectedMonth}
                  onChange={(e) => {
                    setFetchError(null);
                    setSelectedMonth(e.target.value);
                  }}
                  className="bg-transparent text-xs font-extrabold text-gray-900 focus:outline-none cursor-pointer pr-1"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {periodType === 'QUARTERLY' && (
              <div className="flex items-center gap-1.5 bg-white border border-amber-200/80 rounded-xl px-3 h-10 shadow-2xs">
                <Calendar className="h-4 w-4 text-amber-600 shrink-0" />
                <label htmlFor="points-list-quarter" className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                  Quarter:
                </label>
                <select
                  id="points-list-quarter"
                  value={selectedQuarter}
                  onChange={(e) => {
                    setFetchError(null);
                    setSelectedQuarter(e.target.value);
                  }}
                  className="bg-transparent text-xs font-extrabold text-gray-900 focus:outline-none cursor-pointer pr-1"
                >
                  {QUARTER_OPTIONS.map((q) => (
                    <option key={q.value} value={q.value}>
                      {q.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {periodType === 'HALF_YEARLY' && (
              <div className="flex items-center gap-1.5 bg-white border border-amber-200/80 rounded-xl px-3 h-10 shadow-2xs">
                <Calendar className="h-4 w-4 text-amber-600 shrink-0" />
                <label htmlFor="points-list-half" className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                  Half:
                </label>
                <select
                  id="points-list-half"
                  value={selectedHalf}
                  onChange={(e) => {
                    setFetchError(null);
                    setSelectedHalf(e.target.value);
                  }}
                  className="bg-transparent text-xs font-extrabold text-gray-900 focus:outline-none cursor-pointer pr-1"
                >
                  {HALF_YEAR_OPTIONS.map((h) => (
                    <option key={h.value} value={h.value}>
                      {h.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Year Filter */}
            <div className="flex items-center gap-1.5 bg-white border border-amber-200/80 rounded-xl px-3 h-10 shadow-2xs">
              <label htmlFor="points-list-year" className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                Year:
              </label>
              <select
                id="points-list-year"
                value={selectedYear}
                onChange={(e) => {
                  setFetchError(null);
                  setSelectedYear(e.target.value);
                }}
                className="bg-transparent text-xs font-extrabold text-gray-900 focus:outline-none cursor-pointer pr-1"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={String(yr)}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            {/* Department Filter (only shown if top DepartmentFilterBar isn't active) */}
            {!hideDepartmentFilter && !isTeamMember && departmentOptions.length > 1 && (
              <select
                value={selectedDepartment}
                onChange={(e) => setSelectedDepartment(e.target.value)}
                className="h-10 px-3 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-amber-500/40 cursor-pointer"
              >
                <option value="all">All Departments</option>
                {departmentOptions.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            )}

            {/* Search Filter */}
            {!isTeamMember && teamMembers.length > 1 && (
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search member..."
                  className="h-10 pl-8 pr-3 rounded-xl bg-white border border-gray-200 text-xs font-semibold text-gray-800 placeholder:text-gray-400 shadow-2xs focus:outline-none focus:ring-2 focus:ring-amber-500/40 w-44"
                />
              </div>
            )}

            {/* Jump back to Current Month */}
            {!isDefaultPeriod && (
              <button
                type="button"
                onClick={() => {
                  setFetchError(null);
                  setPeriodType('MONTHLY');
                  setSelectedMonth(defaultMonth);
                  setSelectedQuarter(defaultQuarter);
                  setSelectedHalf(defaultHalf);
                  setSelectedYear(defaultYear);
                }}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-extrabold transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Current Month</span>
              </button>
            )}
          </div>
        </div>

        {/* Period Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="rounded-2xl p-3.5 bg-white/80 border border-amber-100 shadow-2xs">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-gray-500">
              <span>Selected Period</span>
              <Calendar className="h-3.5 w-3.5 text-amber-600" />
            </div>
            <div className="text-base sm:text-lg font-black text-gray-900 mt-1">{periodTitle}</div>
            <div className="text-[11px] font-semibold text-gray-500">
              Base: 100 Pts / Member{periodSpec.monthsList.length > 1 ? ` (${periodSpec.monthsList.length} mo avg)` : ''}
            </div>
          </div>

          <div className="rounded-2xl p-3.5 bg-white/80 border border-indigo-100 shadow-2xs">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-gray-500">
              <span>Members Shown</span>
              <Users className="h-3.5 w-3.5 text-indigo-600" />
            </div>
            <div className="text-base sm:text-lg font-black text-gray-900 mt-1">{summaryStats.totalMembers}</div>
            <div className="text-[11px] font-semibold text-emerald-700">
              {summaryStats.fullScoreCount} with full 100/100 pts
            </div>
          </div>

          <div className="rounded-2xl p-3.5 bg-white/80 border border-rose-100 shadow-2xs">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-gray-500">
              <span>Approved Points Cut</span>
              <TrendingDown className="h-3.5 w-3.5 text-rose-600" />
            </div>
            <div className="text-base sm:text-lg font-black text-rose-600 mt-1">
              -{summaryStats.totalApprovedCut} Pts
            </div>
            <div className="text-[11px] font-semibold text-gray-500">
              Across {periodTitle}
            </div>
          </div>

          <div className="rounded-2xl p-3.5 bg-white/80 border border-emerald-100 shadow-2xs">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-gray-500">
              <span>Avg. Remaining Points</span>
              <Award className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <div className="text-base sm:text-lg font-black text-emerald-700 mt-1">
              {summaryStats.avgRemaining} / 100
            </div>
            <div className="text-[11px] font-semibold text-gray-500">
              {periodType === 'MONTHLY'
                ? 'Monthly team average'
                : periodType === 'QUARTERLY'
                  ? 'Quarterly team average'
                  : periodType === 'HALF_YEARLY'
                    ? 'Half-yearly team average'
                    : 'Yearly team average'}
            </div>
          </div>
        </div>
      </div>

      {/* Points List Table */}
      <div className={cn(
        'rounded-3xl p-4 sm:p-6 border shadow-md',
        isSimple
          ? 'bg-white border-[#E8E5DF]'
          : 'bg-white/60 backdrop-blur-xl border-white/70'
      )}>
        {fetchError && (
          <div className="mb-4 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between">
            <span>{fetchError}</span>
            <button
              type="button"
              onClick={triggerReload}
              className="px-2.5 py-1 rounded-lg bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-gray-600">
            <Loader2 className="h-6 w-6 animate-spin text-amber-600" />
            <span className="text-xs font-bold">Loading points for {periodTitle}...</span>
          </div>
        ) : memberRows.length === 0 ? (
          <div className="py-14 text-center text-gray-500 text-xs font-bold bg-white/60 rounded-2xl border border-dashed border-gray-300">
            No matching members found for {periodTitle}.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-gray-200/80 bg-white/85">
            <table className="w-full text-xs text-left">
              <thead className="bg-amber-50/70 text-gray-900 uppercase font-black text-[11px] border-b border-amber-200/70 tracking-wider">
                <tr>
                  <th className="py-3.5 px-4 w-12">#</th>
                  <th className="py-3.5 px-4">Member Name</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">{periodType === 'MONTHLY' ? 'Month & Year' : 'Selected Period'}</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">Starting Points</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">Points Cut</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">{periodType === 'MONTHLY' ? 'Remaining Points' : 'Avg. Points (Out of 100)'}</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200/70 text-gray-900">
                {memberRows.map((row, idx) => {
                  const initials = (row.member.name || 'U')
                    .split(' ')
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase();

                  return (
                    <tr key={row.member.id} className="hover:bg-amber-50/40 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-gray-500">{idx + 1}</td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-amber-100 border border-amber-200 text-amber-900 font-black text-[11px] flex items-center justify-center shrink-0">
                            {initials}
                          </div>
                          <div>
                            <div className="font-extrabold text-gray-950 text-xs sm:text-sm">
                              {row.member.name}
                            </div>
                            <div className="text-[11px] font-semibold text-gray-500">
                              {row.member.department?.name || 'Department'}
                              {row.member.manager?.name ? ` • Reports to ${row.member.manager.name}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-gray-700 whitespace-nowrap">
                        {periodTitle}
                      </td>
                      <td className="py-3.5 px-4 text-center font-bold text-gray-700 whitespace-nowrap">
                        {row.startingPoints} Pts
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="flex flex-col items-center gap-1">
                          {row.verifiedDeducted > 0 ? (
                            <div className="flex flex-col items-center">
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-black bg-rose-100 text-rose-700 border border-rose-200">
                                -{row.verifiedDeducted} Pts
                              </span>
                              {periodSpec.monthsList.length > 1 && (
                                <span className="text-[10px] font-semibold text-gray-500 mt-0.5">
                                  Avg -{row.avgMonthlyCut}/mo
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs font-bold text-gray-400">0 Pts</span>
                          )}
                          {row.pendingDeducted > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                              <Clock className="h-3 w-3" /> -{row.pendingDeducted} pending
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 min-w-[180px]">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className={cn('text-sm font-black', row.tier.scoreText)}>
                            {row.remainingPoints} / {row.startingPoints} Pts
                          </span>
                          <span className={cn(
                            'inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black uppercase border',
                            row.tier.badgeClass
                          )}>
                            {row.tier.label}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-gray-200/80 overflow-hidden">
                          <div
                            className={cn('h-full rounded-full transition-all', row.tier.barColor)}
                            style={{ width: `${row.startingPoints > 0 ? Math.min(100, (row.remainingPoints / row.startingPoints) * 100) : 0}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setHistoryMember(row.member)}
                          className={cn(
                            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer shadow-2xs border',
                            row.recordsForMember.length > 0
                              ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-700'
                              : 'bg-white hover:bg-gray-100 text-gray-700 border-gray-300'
                          )}
                        >
                          <History className="h-3.5 w-3.5" />
                          <span>
                            History
                            {row.recordsForMember.length > 0 ? ` (${row.recordsForMember.length})` : ''}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Member Monthly Deduction History Modal */}
      {activeHistoryRow && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setHistoryMember(null)}
        >
          <div
            className="relative w-full max-w-2xl p-6 rounded-3xl bg-white shadow-2xl border border-amber-200/80 animate-in fade-in zoom-in-95 duration-200 my-auto max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-gray-200 shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                    <History className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-gray-900">
                      {activeHistoryRow.member.name} — Point Cut History
                    </h3>
                    <p className="text-xs font-semibold text-gray-500">
                      {activeHistoryRow.member.department?.name || 'Department'} • {periodTitle}
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setHistoryMember(null)}
                className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
                aria-label="Close history modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Points Breakdown Banner */}
            <div className="grid grid-cols-3 gap-3 my-4 shrink-0">
              <div className="rounded-2xl p-3 bg-gray-50 border border-gray-200 text-center">
                <span className="text-[10px] font-black uppercase text-gray-500 block">Starting</span>
                <span className="text-base font-black text-gray-900">{activeHistoryRow.startingPoints} Pts</span>
              </div>
              <div className="rounded-2xl p-3 bg-rose-50 border border-rose-200 text-center">
                <span className="text-[10px] font-black uppercase text-rose-700 block">Verified Cut</span>
                <span className="text-base font-black text-rose-700">-{activeHistoryRow.verifiedDeducted} Pts</span>
              </div>
              <div className="rounded-2xl p-3 bg-emerald-50 border border-emerald-200 text-center">
                <span className="text-[10px] font-black uppercase text-emerald-700 block">Remaining</span>
                <span className="text-base font-black text-emerald-700">{activeHistoryRow.remainingPoints} / {activeHistoryRow.startingPoints}</span>
              </div>
            </div>

            {/* Deduction List */}
            <div className="overflow-y-auto flex-1 pr-1">
              {activeHistoryRow.recordsForMember.length === 0 ? (
                <div className="py-12 px-4 text-center rounded-2xl bg-emerald-50/50 border border-dashed border-emerald-300">
                  <CheckCircle2 className="h-8 w-8 text-emerald-600 mx-auto mb-2" />
                  <p className="text-sm font-black text-emerald-900">
                    No point deductions in {periodTitle}!
                  </p>
                  <p className="text-xs font-semibold text-emerald-700 mt-1">
                    {activeHistoryRow.member.name} has full {activeHistoryRow.startingPoints} / {activeHistoryRow.startingPoints} points for this {periodType === 'MONTHLY' ? 'month' : 'period'}.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {activeHistoryRow.recordsForMember.map((rec) => {
                    const { dateLabel, timeLabel } = formatRecordDateDisplay(rec.date);
                    return (
                      <div
                        key={rec.id}
                        className="rounded-2xl p-4 border border-gray-200 bg-gray-50/70 hover:bg-white transition-colors"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-xs font-extrabold text-gray-900 shadow-2xs">
                              <Calendar className="h-3.5 w-3.5 text-amber-600" />
                              <span>{dateLabel}</span>
                              {timeLabel && (
                                <span className="text-[10px] font-semibold text-gray-400">{timeLabel}</span>
                              )}
                            </span>

                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-rose-100 border border-rose-200 text-xs font-black text-rose-700">
                              -{rec.pointsDeducted} {rec.pointsDeducted === 1 ? 'Pt' : 'Pts'} Cut
                            </span>
                          </div>

                          <div>
                            {rec.status === 'PENDING' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                                <Clock className="h-3 w-3" /> Pending Verification
                              </span>
                            ) : rec.status === 'REJECTED' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-gray-100 text-gray-700 border border-gray-300">
                                <XCircle className="h-3 w-3" /> Denied (No Cut)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-900 border border-emerald-300">
                                <CheckCircle2 className="h-3 w-3" /> Verified &amp; Deducted
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-start gap-2 text-xs text-gray-800 bg-white rounded-xl p-3 border border-gray-200/80">
                          <FileText className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
                          <div>
                            <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 block mb-0.5">
                              Reason
                            </span>
                            <p className="font-semibold text-gray-900 leading-relaxed">{rec.reason}</p>
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-gray-500 px-1">
                          <span>Recorded by: <strong className="text-gray-800">{rec.recordedByName}</strong></span>
                          {rec.verifiedByName && (
                            <span>Verified by: <strong className="text-gray-800">{rec.verifiedByName}</strong></span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-4 mt-4 border-t border-gray-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setHistoryMember(null)}
                className="px-4 py-2 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
