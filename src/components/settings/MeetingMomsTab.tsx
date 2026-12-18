'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Users,
  Search,
  Calendar,
  Clock,
  Building2,
  RefreshCw,
  Loader2,
  Mail,
  Copy,
  Check,
  FileText,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { formatIstLongDate, formatIstTime } from '@/lib/date/ist';
import type { MeetingMomEntry } from '@/lib/meeting-moms';

interface DepartmentOption {
  id: string;
  name: string;
  parentId?: string | null;
}

interface MemberOption {
  id: string;
  name: string;
  email: string;
  departmentId?: string | null;
}

function formatDurationHuman(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${rem}s`;
  return `${rem}s`;
}

export default function MeetingMomsTab() {
  const [entries, setEntries] = useState<MeetingMomEntry[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [scope, setScope] = useState<'ADMIN' | 'MANAGER' | 'SELF'>('SELF');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeptId, setSelectedDeptId] = useState('all');
  const [selectedUserId, setSelectedUserId] = useState('all');
  const [selectedMonth, setSelectedMonth] = useState(''); // '' = All Months, 'YYYY-MM' = specific month
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Selection & Copy State
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkCopied, setBulkCopied] = useState(false);

  const fetchMeetingMoms = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedDeptId && selectedDeptId !== 'all') params.set('departmentId', selectedDeptId);
      if (selectedUserId && selectedUserId !== 'all') params.set('userId', selectedUserId);
      if (selectedMonth) params.set('month', selectedMonth);
      params.set('_t', String(Date.now()));

      const res = await fetch(`/api/settings/meeting-moms?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load Meeting MOM records');
      }

      setEntries(Array.isArray(data.entries) ? data.entries : []);
      setDepartments(Array.isArray(data.departments) ? data.departments : []);
      setMembers(Array.isArray(data.members) ? data.members : []);
      if (data.scope === 'ADMIN' || data.scope === 'MANAGER' || data.scope === 'SELF') {
        setScope(data.scope);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load Meeting MOM records');
    } finally {
      setLoading(false);
    }
  }, [selectedDeptId, selectedUserId, selectedMonth]);

  useEffect(() => {
    fetchMeetingMoms();
  }, [fetchMeetingMoms]);

  // Refresh immediately when a Meeting MOM is submitted from the header tracker
  useEffect(() => {
    const handleSync = () => {
      fetchMeetingMoms();
    };
    window.addEventListener('attendance-session-updated', handleSync);
    return () => window.removeEventListener('attendance-session-updated', handleSync);
  }, [fetchMeetingMoms]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((item) =>
      item.mom.toLowerCase().includes(q) ||
      item.userName.toLowerCase().includes(q) ||
      item.userEmail.toLowerCase().includes(q) ||
      item.departmentName.toLowerCase().includes(q) ||
      item.rootDepartmentName.toLowerCase().includes(q) ||
      (item.managerName || '').toLowerCase().includes(q)
    );
  }, [entries, searchQuery]);

  const filteredMembers = useMemo(() => {
    if (selectedDeptId === 'all') return members;
    const matchingDeptIds = new Set(
      departments
        .filter((d) => d.id === selectedDeptId || d.parentId === selectedDeptId)
        .map((d) => d.id)
    );
    matchingDeptIds.add(selectedDeptId);
    return members.filter((m) => m.departmentId && matchingDeptIds.has(m.departmentId));
  }, [members, departments, selectedDeptId]);

  const totalMeetingSeconds = useMemo(
    () => filteredEntries.reduce((acc, item) => acc + (item.durationSeconds || 0), 0),
    [filteredEntries]
  );

  useEffect(() => {
    const validIds = new Set(entries.map((e) => e.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [entries]);

  const visibleIds = useMemo(() => filteredEntries.map((e) => e.id), [filteredEntries]);
  const selectedVisibleCount = visibleIds.filter((id) => selectedIds.has(id)).length;
  const allVisibleSelected = filteredEntries.length > 0 && selectedVisibleCount === filteredEntries.length;

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleCopySelectedMoms = async () => {
    const selectedEntries = filteredEntries.filter((item) => selectedIds.has(item.id));
    if (selectedEntries.length === 0) return;
    const text = selectedEntries
      .map((item, idx) =>
        [
          `${idx + 1}. Meeting MOM — ${item.userName} (${item.departmentName})`,
          `Date: ${formatIstLongDate(new Date(item.startTime))} | Time: ${formatIstTime(new Date(item.startTime))}${item.endTime ? ` – ${formatIstTime(new Date(item.endTime))} IST` : ' IST'} | Duration: ${formatDurationHuman(item.durationSeconds)}`,
          `MOM: ${item.mom}`,
        ].join('\n')
      )
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setBulkCopied(true);
      setTimeout(() => setBulkCopied(false), 2000);
    } catch {}
  };

  const handleCopyMom = async (item: MeetingMomEntry) => {
    const text = [
      `Meeting MOM — ${item.userName} (${item.departmentName})`,
      `Date: ${formatIstLongDate(new Date(item.startTime))}`,
      `Time: ${formatIstTime(new Date(item.startTime))}${item.endTime ? ` – ${formatIstTime(new Date(item.endTime))} IST` : ' IST'}`,
      `Duration: ${formatDurationHuman(item.durationSeconds)}`,
      '',
      item.mom,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 2000);
    } catch { }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedDeptId('all');
    setSelectedUserId('all');
    setSelectedMonth('');
  };

  const scopeBadgeText =
    scope === 'ADMIN'
      ? 'Admin View — All Departments'
      : scope === 'MANAGER'
        ? 'Manager View — Your Department Team'
        : 'My Meeting MOM Records';

  return (
    <div className="space-y-5">
      {/* Header & Summary Card */}
      <Card className="glass-card-static border-0 rounded-2xl overflow-hidden">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-3 rounded-2xl bg-blue-600/15 text-blue-700 border border-blue-500/25 shadow-2xs shrink-0">
                <Users className="h-6 w-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-black text-black tracking-tight">
                    Meeting MOM Archive
                  </h2>
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-900 border border-blue-200">
                    <ShieldCheck className="h-3 w-3" />
                    {scopeBadgeText}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                    <Calendar className="h-3 w-3" />
                    Last 45 Days Auto-Retention
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-gray-700 font-semibold mt-1">
                  Minutes of Meeting (MOM) from the last 45 days are stored here; entries older than 45 days are automatically deleted.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="px-3.5 py-2 rounded-xl bg-white/80 border border-black/10 text-left">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-gray-500">
                  Total Meetings
                </span>
                <span className="text-base font-black text-gray-900">
                  {filteredEntries.length}
                </span>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-blue-50/90 border border-blue-200 text-left">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-blue-700">
                  Total Working Meeting Hrs
                </span>
                <span className="text-base font-black text-blue-950 font-mono">
                  {formatDurationHuman(totalMeetingSeconds)}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={fetchMeetingMoms}
                disabled={loading}
                className="h-10 px-3.5 rounded-xl bg-white/90 border-black/15 text-black font-bold hover:bg-white cursor-pointer flex items-center gap-2"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </Button>
            </div>
          </div>

          {/* Filters Row */}
          <div className="mt-5 pt-4 border-t border-black/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
            <div className="relative lg:col-span-4">
              <Search className="h-4 w-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search MOM notes, member, or manager..."
                className="pl-9 h-10 bg-white/90 border-black/15 text-black font-semibold placeholder:text-gray-500"
              />
            </div>

            {(scope === 'ADMIN' || departments.length > 1) && (
              <div className="lg:col-span-3">
                <Select
                  value={selectedDeptId}
                  onValueChange={(val) => {
                    setSelectedDeptId(val || 'all');
                    setSelectedUserId('all');
                  }}
                >
                  <SelectTrigger className="h-10 bg-white/90 border-black/15 text-black font-bold">
                    <div className="flex items-center gap-2 truncate">
                      <Building2 className="h-4 w-4 text-amber-700 shrink-0" />
                      <SelectValue placeholder="All Departments" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="bg-white border-black/10">
                    <SelectItem value="all" className="font-bold">
                      All Accessible Departments
                    </SelectItem>
                    {departments.map((dept) => (
                      <SelectItem key={dept.id} value={dept.id} className="font-semibold">
                        {dept.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {(scope === 'ADMIN' || scope === 'MANAGER') && (
              <div className="lg:col-span-2">
                <Select value={selectedUserId} onValueChange={(val) => setSelectedUserId(val || 'all')}>
                  <SelectTrigger className="h-10 bg-white/90 border-black/15 text-black font-bold">
                    <SelectValue placeholder="All Members" />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-black/10 max-h-72">
                    <SelectItem value="all" className="font-bold">
                      All Members
                    </SelectItem>
                    {filteredMembers.map((m) => (
                      <SelectItem key={m.id} value={m.id} className="font-semibold">
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="lg:col-span-2">
              <div className="relative flex items-center">
                <Calendar className="h-4 w-4 text-gray-500 absolute left-3 pointer-events-none" />
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full h-10 pl-9 pr-2.5 rounded-md border border-black/15 bg-white/90 text-xs font-bold text-black focus:outline-none focus:ring-2 focus:ring-blue-500"
                  title="Filter by Month (leave empty for All Months)"
                />
              </div>
            </div>

            <div className="lg:col-span-1 flex justify-end">
              {(searchQuery || selectedDeptId !== 'all' || selectedUserId !== 'all' || selectedMonth) && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={resetFilters}
                  className="h-10 px-3 text-xs font-bold text-gray-700 hover:text-black hover:bg-white/70 cursor-pointer flex items-center gap-1"
                  title="Reset Filters"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </Button>
              )}
            </div>
          </div>

          {/* Selection & Bulk Actions Toolbar */}
          {filteredEntries.length > 0 && (
            <div className="mt-3 pt-3 border-t border-black/10 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-800 cursor-pointer select-none px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white border border-black/10 shadow-2xs">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="h-4 w-4 rounded border-gray-300 accent-blue-600 cursor-pointer"
                  />
                  <span>
                    {allVisibleSelected
                      ? `Deselect All (${filteredEntries.length})`
                      : `Select All (${filteredEntries.length})`}
                  </span>
                </label>

                {selectedIds.size > 0 && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-extrabold text-blue-900 bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-full">
                      {selectedIds.size} selected
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="text-[11px] font-bold text-gray-600 hover:text-black underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={selectedIds.size === 0}
                  onClick={handleCopySelectedMoms}
                  className="h-8 px-3 rounded-xl text-xs font-bold bg-white/90 border-black/15 text-gray-800 hover:bg-white disabled:opacity-50 gap-1.5 cursor-pointer"
                >
                  {bulkCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Selected{selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Error State */}
      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm font-bold text-rose-800">
          {error}
        </div>
      )}

      {/* Loading State */}
      {loading && entries.length === 0 ? (
        <Card className="glass-card-static border-0 rounded-2xl">
          <CardContent className="py-16 flex flex-col items-center justify-center text-gray-700">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600 mb-3" />
            <p className="text-sm font-bold">Loading Meeting MOM records...</p>
          </CardContent>
        </Card>
      ) : filteredEntries.length === 0 ? (
        <Card className="glass-card-static border-0 rounded-2xl">
          <CardContent className="py-16 flex flex-col items-center justify-center text-center px-6">
            <div className="w-14 h-14 rounded-2xl bg-blue-100/80 text-blue-700 flex items-center justify-center border border-blue-200 mb-3">
              <FileText className="h-7 w-7" />
            </div>
            <h3 className="text-base font-black text-gray-900">No Meeting MOMs Found</h3>
            <p className="text-xs sm:text-sm text-gray-600 font-semibold max-w-md mt-1">
              When team members select <strong>Meeting</strong> after a break and submit their Minutes of Meeting (MOM), every entry will appear here automatically.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3.5">
          {filteredEntries.map((item) => {
            const startObj = new Date(item.startTime);
            const endObj = item.endTime ? new Date(item.endTime) : null;
            const dateLabel = formatIstLongDate(startObj);
            const timeLabel = `${formatIstTime(startObj)}${endObj ? ` – ${formatIstTime(endObj)}` : ''} IST`;
            const isCopied = copiedId === item.id;

            const isSelected = selectedIds.has(item.id);

            return (
              <Card
                key={item.id}
                className={`backdrop-blur-xl rounded-2xl shadow-sm hover:shadow-md transition-all overflow-hidden border ${
                  isSelected
                    ? 'bg-blue-50/75 border-blue-400 ring-2 ring-blue-300/60'
                    : 'bg-white/90 border-white/80'
                }`}
              >
                <CardContent className="p-4 sm:p-5">
                  {/* Top Row: Selection Checkbox + User Info + Date/Duration Badges */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-gray-200/80">
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(item.id)}
                        aria-label={`Select Meeting MOM by ${item.userName}`}
                        className="h-4 w-4 rounded border-gray-300 accent-blue-600 cursor-pointer shrink-0"
                      />
                      {item.userAvatarUrl ? (
                        <img
                          src={item.userAvatarUrl}
                          alt={item.userName}
                          className="w-10 h-10 rounded-full object-cover border border-blue-300 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-900 font-black text-xs flex items-center justify-center border border-blue-300 shrink-0">
                          {item.userName.substring(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black text-gray-950 truncate">
                            {item.userName}
                          </span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                            {item.departmentName}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-semibold text-gray-600 mt-0.5">
                          <span>{item.userEmail}</span>
                          {item.managerName && (
                            <span className="inline-flex items-center gap-1 text-blue-800 font-bold">
                              <Mail className="h-3 w-3" />
                              Reporting Manager: {item.managerName}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-200">
                        <Calendar className="h-3.5 w-3.5 text-slate-600" />
                        {dateLabel}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-200">
                        <Clock className="h-3.5 w-3.5 text-slate-600" />
                        {timeLabel}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-black px-2.5 py-1 rounded-lg bg-blue-100 text-blue-900 border border-blue-200">
                        {formatDurationHuman(item.durationSeconds)} • Working Hrs
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCopyMom(item)}
                        className="h-7 px-2.5 rounded-lg text-[11px] font-bold bg-gray-100 hover:bg-gray-200 text-gray-800 cursor-pointer flex items-center gap-1"
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  {/* MOM Content Box */}
                  <div className="mt-3 rounded-xl bg-blue-50/60 border border-blue-200/80 p-3.5">
                    <div className="text-[10.5px] font-black uppercase tracking-wider text-blue-900 mb-1.5 flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5" />
                      <span>Minutes of Meeting (MOM)</span>
                    </div>
                    <p className="text-xs sm:text-sm text-gray-900 font-medium leading-relaxed whitespace-pre-wrap break-words">
                      {item.mom}
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
