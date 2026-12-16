'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { format } from 'date-fns';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  PhoneCall,
  IndianRupee,
  Calendar,
  Search,
  RefreshCw,
  Loader2,
  ClipboardList,
  RotateCcw,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { getIstDateString, shiftIstDateString } from '@/lib/date/ist';

interface SalesTodayReportEntry {
  id: string;
  date: string;
  userId: string;
  userName: string;
  userEmail: string;
  departmentName: string;
  callReached: number;
  amountReached: number;
  remark: string;
  savedAt: string;
}

interface SalesMemberOption {
  id: string;
  name: string;
  email: string;
}

function formatDisplayDateDDMMYYYY(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!m) return dateStr || '-';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export default function SalesTodayReportsTab() {
  const todayIst = getIstDateString();
  const [entries, setEntries] = useState<SalesTodayReportEntry[]>([]);
  const [members, setMembers] = useState<SalesMemberOption[]>([]);
  const [scope, setScope] = useState<'ADMIN' | 'MANAGER' | 'SELF'>('SELF');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [awaitingEndPick, setAwaitingEndPick] = useState(false);

  const [selectedUserId, setSelectedUserId] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const applyRange = (from: string, to: string, closePopover = true) => {
    setFromDate(from);
    setToDate(to);
    setAwaitingEndPick(false);
    if (closePopover) setDatePopoverOpen(false);
  };

  const handleCalendarDayClick = (dayStr: string) => {
    if (!awaitingEndPick || !fromDate) {
      setFromDate(dayStr);
      setToDate(dayStr);
      setAwaitingEndPick(true);
      return;
    }

    if (dayStr < fromDate) {
      setToDate(fromDate);
      setFromDate(dayStr);
    } else {
      setToDate(dayStr);
    }
    setAwaitingEndPick(false);
  };

  const dateFilterLabel = useMemo(() => {
    if (!fromDate && !toDate) return 'All Dates (Select Range)';
    if (fromDate && toDate && fromDate === toDate) {
      return fromDate === todayIst
        ? `Today (${formatDisplayDateDDMMYYYY(fromDate)})`
        : formatDisplayDateDDMMYYYY(fromDate);
    }
    if (fromDate && toDate) {
      return `${formatDisplayDateDDMMYYYY(fromDate)} to ${formatDisplayDateDDMMYYYY(toDate)}`;
    }
    if (fromDate) return `From ${formatDisplayDateDDMMYYYY(fromDate)}`;
    return `Up to ${formatDisplayDateDDMMYYYY(toDate)}`;
  }, [fromDate, toDate, todayIst]);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      if (selectedUserId && selectedUserId !== 'all') params.set('userId', selectedUserId);
      params.set('_t', String(Date.now()));

      const res = await fetch(`/api/settings/sales-today-reports?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load Sales Today Report records');
      }
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      setMembers(Array.isArray(data.members) ? data.members : []);
      if (data.scope === 'ADMIN' || data.scope === 'MANAGER' || data.scope === 'SELF') {
        setScope(data.scope);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load Sales Today Report records');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, selectedUserId]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((item) => {
      const hay = `${item.userName} ${item.userEmail} ${item.departmentName} ${item.remark} ${formatDisplayDateDDMMYYYY(item.date)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [entries, searchQuery]);

  const totals = useMemo(() => {
    return filteredEntries.reduce(
      (acc, row) => {
        acc.calls += row.callReached || 0;
        acc.amount += row.amountReached || 0;
        return acc;
      },
      { calls: 0, amount: 0 }
    );
  }, [filteredEntries]);

  const renderCalendarCells = () => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: React.ReactNode[] = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push(<div key={`empty-${i}`} className="w-8 h-8" />);
    }

    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const dayStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const isFrom = Boolean(fromDate && dayStr === fromDate);
      const isTo = Boolean(toDate && dayStr === toDate);
      const isSelected = isFrom || isTo;
      const isBetween = Boolean(fromDate && toDate && dayStr > fromDate && dayStr < toDate);
      const isToday = dayStr === todayIst;

      cells.push(
        <button
          key={dayStr}
          type="button"
          onClick={() => handleCalendarDayClick(dayStr)}
          className={`w-8 h-8 rounded-full text-xs flex items-center justify-center transition-colors cursor-pointer ${
            isSelected
              ? 'bg-[#A47148] text-white font-extrabold shadow-sm hover:bg-[#8B5E3C]'
              : isBetween
                ? 'bg-amber-100 text-amber-950 font-bold'
                : isToday
                  ? 'border border-[#A47148] text-[#A47148] font-bold hover:bg-amber-50'
                  : 'text-gray-700 hover:bg-gray-100 font-medium'
          }`}
        >
          {dayNum}
        </button>
      );
    }

    return cells;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/70 backdrop-blur-md p-5 rounded-2xl border border-black/10 shadow-sm">
        <div>
          <h3 className="text-lg font-black text-black flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-[#A47148]" />
            <span>Sales Today Report</span>
          </h3>
          <p className="text-xs text-gray-600 font-medium mt-0.5">
            {scope === 'SELF'
              ? 'Daily call reached & amount received entries saved in your Today Report task.'
              : 'All Sales team daily Call Reached & Amount Received submissions from Today Report.'}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={fetchReports}
          disabled={loading}
          className="bg-white border-black/15 text-black font-bold hover:bg-amber-50 cursor-pointer shrink-0"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <RefreshCw className="h-4 w-4 mr-1.5" />}
          Refresh
        </Button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Card className="bg-white/75 border border-black/10 rounded-2xl shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500">Total Reports Saved</p>
              <p className="text-2xl font-black text-gray-900 mt-1">{filteredEntries.length}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-100 text-[#A47148] flex items-center justify-center">
              <Calendar className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white/75 border border-blue-200/80 rounded-2xl shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">Total Call Reached</p>
              <p className="text-2xl font-black text-blue-950 mt-1">{totals.calls.toLocaleString('en-IN')}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
              <PhoneCall className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white/75 border border-emerald-200/80 rounded-2xl shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">Total Amount Received</p>
              <p className="text-2xl font-black text-emerald-950 mt-1">₹{totals.amount.toLocaleString('en-IN')}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <IndianRupee className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Unified Filters Row */}
      <Card className="bg-white/75 border border-black/10 rounded-2xl shadow-xs">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className={scope !== 'SELF' ? 'md:col-span-5 relative' : 'md:col-span-7 relative'}>
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-500" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by member name, date (DD-MM-YYYY), or remark..."
                className="pl-9 h-9 bg-white border-black/15 text-xs font-medium text-gray-900"
              />
            </div>

            {/* Single Unified Date Range Filter */}
            <div className={scope !== 'SELF' ? 'md:col-span-4 flex items-center gap-1.5' : 'md:col-span-5 flex items-center gap-1.5'}>
              <Popover
                open={datePopoverOpen}
                onOpenChange={(open) => {
                  setDatePopoverOpen(open);
                  if (!open) setAwaitingEndPick(false);
                }}
              >
                <PopoverTrigger
                  type="button"
                  className="w-full h-9 px-3 rounded-md bg-white border border-black/15 text-xs font-bold text-gray-900 flex items-center justify-between gap-2 hover:bg-amber-50/40 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Calendar className="h-3.5 w-3.5 text-[#A47148] shrink-0" />
                    <span className="truncate">{dateFilterLabel}</span>
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-72 p-4 bg-[#FFFDF8] border border-[#D4AF37]/40 shadow-2xl rounded-2xl z-[120]"
                >
                  {/* Quick Range Options */}
                  <div className="flex flex-wrap gap-1.5 mb-3 pb-3 border-b border-amber-100">
                    <button
                      type="button"
                      onClick={() => applyRange(todayIst, todayIst)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                        fromDate === todayIst && toDate === todayIst
                          ? 'bg-[#A47148] text-white'
                          : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => applyRange(shiftIstDateString(todayIst, -6), todayIst)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer transition-colors"
                    >
                      Last 7 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => applyRange(`${todayIst.slice(0, 7)}-01`, todayIst)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                        fromDate === `${todayIst.slice(0, 7)}-01` && toDate === todayIst
                          ? 'bg-[#A47148] text-white'
                          : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      This Month
                    </button>
                    <button
                      type="button"
                      onClick={() => applyRange('', '')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                        !fromDate && !toDate
                          ? 'bg-[#2A2B2E] text-white'
                          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      }`}
                    >
                      All Dates
                    </button>
                  </div>

                  {/* Interactive Calendar */}
                  <div className="select-none">
                    <div className="flex justify-between items-center mb-3">
                      <button
                        type="button"
                        onClick={() =>
                          setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))
                        }
                        className="w-7 h-7 flex items-center justify-center hover:bg-amber-50 rounded-full text-gray-600 cursor-pointer"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <span className="text-xs font-extrabold text-gray-900">
                        {format(calendarMonth, 'MMMM yyyy')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))
                        }
                        className="w-7 h-7 flex items-center justify-center hover:bg-amber-50 rounded-full text-gray-600 cursor-pointer"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-gray-400 mb-1.5 uppercase">
                      <div>Su</div><div>Mo</div><div>Tu</div><div>We</div><div>Th</div><div>Fr</div><div>Sa</div>
                    </div>
                    <div className="grid grid-cols-7 gap-1 place-items-center">
                      {renderCalendarCells()}
                    </div>
                  </div>

                  {/* Selected Range Footer */}
                  <div className="mt-3 pt-2.5 border-t border-amber-100 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-gray-600 font-semibold truncate">
                      {awaitingEndPick
                        ? `From ${formatDisplayDateDDMMYYYY(fromDate)} → select end date`
                        : fromDate && toDate
                          ? `${formatDisplayDateDDMMYYYY(fromDate)} → ${formatDisplayDateDDMMYYYY(toDate)}`
                          : 'Click start & end date'}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setDatePopoverOpen(false)}
                      className="h-6 px-2 text-[11px] font-bold cursor-pointer"
                    >
                      Done
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
              {scope === 'SELF' && (fromDate || toDate || searchQuery) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                    setAwaitingEndPick(false);
                    setSearchQuery('');
                  }}
                  title="Reset Filters"
                  className="h-9 w-9 shrink-0 text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>

            {scope !== 'SELF' && (
              <div className="md:col-span-3 flex items-center gap-1.5">
                <Select
                  value={selectedUserId}
                  onValueChange={(val) => setSelectedUserId(val || 'all')}
                >
                  <SelectTrigger className="w-full h-9 bg-white border-black/15 text-xs font-bold text-gray-900">
                    <SelectValue placeholder="All Sales Members">
                      {selectedUserId === 'all'
                        ? 'All Sales Members'
                        : members.find((m) => m.id === selectedUserId)?.name || 'Selected Member'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-[#FFFDF7] border border-[#D4AF37]/40 shadow-xl z-[100] max-h-64">
                    <SelectItem value="all" className="text-xs font-bold">
                      All Sales Members
                    </SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.id} value={m.id} className="text-xs font-semibold">
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {(fromDate || toDate || selectedUserId !== 'all' || searchQuery) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setFromDate('');
                      setToDate('');
                      setAwaitingEndPick(false);
                      setSelectedUserId('all');
                      setSearchQuery('');
                    }}
                    title="Reset Filters"
                    className="h-9 w-9 shrink-0 text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Records Table */}
      <Card className="bg-white/80 border border-black/10 rounded-2xl overflow-hidden shadow-sm">
        {error ? (
          <CardContent className="py-10 text-center text-sm font-bold text-rose-600">{error}</CardContent>
        ) : loading ? (
          <CardContent className="py-12 flex items-center justify-center gap-2 text-sm font-bold text-gray-600">
            <Loader2 className="h-5 w-5 animate-spin text-[#A47148]" />
            <span>Loading Sales Today Report records...</span>
          </CardContent>
        ) : filteredEntries.length === 0 ? (
          <CardContent className="py-12 text-center space-y-1.5">
            <p className="text-sm font-bold text-gray-800">No Sales Today Report entries saved yet</p>
            <p className="text-xs text-gray-500">
              When Sales team members fill & save Call Reached and Amount Reached in their Today Report task, records appear here.
            </p>
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-amber-50/90 border-b border-black/10 text-[11px] font-extrabold uppercase tracking-wider text-[#5C4321]">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4 text-center">Total Call Reached</th>
                  <th className="py-3 px-4 text-right">Total Amount Received</th>
                  <th className="py-3 px-4">Remark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {filteredEntries.map((row) => (
                  <tr key={row.id} className="hover:bg-amber-50/40 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap font-mono font-bold text-gray-800">
                      {formatDisplayDateDDMMYYYY(row.date)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <div className="h-7 w-7 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold flex items-center justify-center border border-amber-300 shrink-0">
                          {row.userName.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold text-gray-900">{row.userName}</div>
                          <div className="text-[10px] text-gray-500">{row.departmentName}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-center">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-extrabold">
                        <PhoneCall className="h-3 w-3" />
                        {row.callReached.toLocaleString('en-IN')}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-extrabold">
                        ₹{row.amountReached.toLocaleString('en-IN')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-700 font-medium max-w-[280px]">
                      {row.remark ? (
                        <span className="break-words">{row.remark}</span>
                      ) : (
                        <span className="text-gray-400 italic">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
