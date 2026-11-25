'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select';
import { 
  History, 
  Search, 
  Calendar, 
  User, 
  Target, 
  CheckCircle2, 
  Edit3, 
  PlusCircle, 
  Trash2, 
  RefreshCw, 
  Loader2, 
  ArrowRight,
  Filter,
  Tag,
  Building2,
  ShieldCheck
} from 'lucide-react';
import { format } from 'date-fns';

interface TaskHistoryEntry {
  id: string;
  taskId: string;
  taskTitle?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  userId?: string | null;
  userName?: string | null;
  userRole?: string | null;
  action: string;
  fieldName?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  details?: string | null;
  createdAt: string | Date;
}

interface TaskHistoryTabProps {
  departments?: { id: string; name: string }[];
  currentUser?: any;
  hasGlobalAccess?: boolean;
}

const ACTION_OPTIONS = [
  { value: 'all', label: 'All Actions' },
  { value: 'DUE_DATE_CHANGED', label: '📅 Due Date Changes' },
  { value: 'ASSIGNEE_CHANGED', label: '👤 Assignee Changes' },
  { value: 'TARGET_CHANGED', label: '🎯 Target Changes' },
  { value: 'STATUS_CHANGED', label: '✅ Status Changes' },
  { value: 'ACHIEVED_UPDATED', label: '📊 Achieved Updates' },
  { value: 'TASK_CREATED', label: '➕ Tasks Created' },
  { value: 'TASK_DELETED', label: '🗑️ Tasks Deleted' },
];

export default function TaskHistoryTab({ departments = [], currentUser, hasGlobalAccess }: TaskHistoryTabProps) {
  const [logs, setLogs] = useState<TaskHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('all');
  const [selectedAction, setSelectedAction] = useState('all');
  const [error, setError] = useState<string | null>(null);

  const userRole = (currentUser?.role?.name || '').toUpperCase();
  const isGlobal = hasGlobalAccess || ['ADMIN', 'CEO', 'DATA_ANALYST', 'SUPER_ADMIN', 'SUPERADMIN'].includes(userRole);

  const fetchLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedDept !== 'all') params.append('departmentId', selectedDept);
      if (selectedAction !== 'all') params.append('action', selectedAction);
      if (searchQuery.trim()) params.append('query', searchQuery.trim());
      params.append('limit', '200');

      const res = await fetch(`/api/tasks/history?${params.toString()}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to fetch task history');
      }
      const data = await res.json();
      setLogs(data.history || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load task history');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [selectedDept, selectedAction]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchLogs();
  };

  const getActionBadge = (action: string) => {
    switch (action) {
      case 'DUE_DATE_CHANGED':
        return {
          label: 'Due Date Changed',
          color: 'bg-blue-100 text-blue-800 border-blue-200',
          icon: Calendar
        };
      case 'ASSIGNEE_CHANGED':
        return {
          label: 'Assignee Changed',
          color: 'bg-amber-100 text-amber-800 border-amber-200',
          icon: User
        };
      case 'TARGET_CHANGED':
        return {
          label: 'Target Changed',
          color: 'bg-purple-100 text-purple-800 border-purple-200',
          icon: Target
        };
      case 'STATUS_CHANGED':
        return {
          label: 'Status Changed',
          color: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          icon: CheckCircle2
        };
      case 'ACHIEVED_UPDATED':
        return {
          label: 'Achieved Updated',
          color: 'bg-teal-100 text-teal-800 border-teal-200',
          icon: Target
        };
      case 'TITLE_CHANGED':
      case 'TASK_EDITED':
        return {
          label: 'Task Edited',
          color: 'bg-indigo-100 text-indigo-800 border-indigo-200',
          icon: Edit3
        };
      case 'TASK_CREATED':
        return {
          label: 'Task Created',
          color: 'bg-green-100 text-green-800 border-green-200',
          icon: PlusCircle
        };
      case 'TASK_DELETED':
        return {
          label: 'Task Deleted',
          color: 'bg-rose-100 text-rose-800 border-rose-200',
          icon: Trash2
        };
      default:
        return {
          label: action.replace(/_/g, ' '),
          color: 'bg-gray-100 text-gray-800 border-gray-200',
          icon: Tag
        };
    }
  };

  const getRoleBadgeStyle = (role?: string | null) => {
    const r = (role || '').toUpperCase();
    if (r.includes('ADMIN')) return 'bg-purple-100 text-purple-800 border-purple-200';
    if (r.includes('CEO')) return 'bg-amber-100 text-amber-900 border-amber-300';
    if (r.includes('ANALYST')) return 'bg-blue-100 text-blue-800 border-blue-200';
    if (r.includes('MANAGER') || r.includes('TL')) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    return 'bg-gray-100 text-gray-700 border-gray-200';
  };

  const getAvatarColor = (role?: string | null) => {
    const r = (role || '').toUpperCase();
    if (r.includes('ADMIN')) return 'bg-purple-600 text-white';
    if (r.includes('CEO')) return 'bg-amber-600 text-white';
    if (r.includes('ANALYST')) return 'bg-blue-600 text-white';
    if (r.includes('MANAGER') || r.includes('TL')) return 'bg-emerald-600 text-white';
    return 'bg-slate-600 text-white';
  };

  // Stats calculation
  const totalCount = logs.length;
  const dueDateChangesCount = logs.filter(l => l.action === 'DUE_DATE_CHANGED').length;
  const assigneeChangesCount = logs.filter(l => l.action === 'ASSIGNEE_CHANGED').length;
  const statusChangesCount = logs.filter(l => l.action === 'STATUS_CHANGED' || l.action === 'ACHIEVED_UPDATED').length;

  return (
    <div className="space-y-6">
      {/* Global Visibility Notice for Admin, CEO, and Data Analyst */}
      {isGlobal && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/70 backdrop-blur-md border border-blue-200/80 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-gray-900 flex items-center gap-2">
                <span>Organization-wide History</span>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  {userRole.replace(/_/g, ' ') || 'Global Access'}
                </span>
              </div>
              <p className="text-[11px] text-gray-500">
                You have global visibility to track all task modifications made by all users across all departments.
              </p>
            </div>
          </div>
          <div className="text-xs font-semibold text-gray-500">
            Showing <span className="font-bold text-gray-900">{totalCount}</span> total logs
          </div>
        </div>
      )}

      {/* KPI Cards Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-gray-200/80 shadow-xs">
          <div className="flex items-center gap-2 text-gray-500 text-xs font-semibold mb-1">
            <History className="h-4 w-4 text-blue-600" /> Total Logs
          </div>
          <div className="text-2xl font-black text-gray-900">{totalCount}</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200/80 shadow-xs">
          <div className="flex items-center gap-2 text-gray-500 text-xs font-semibold mb-1">
            <Calendar className="h-4 w-4 text-blue-600" /> Due Date Changes
          </div>
          <div className="text-2xl font-black text-blue-700">{dueDateChangesCount}</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200/80 shadow-xs">
          <div className="flex items-center gap-2 text-gray-500 text-xs font-semibold mb-1">
            <User className="h-4 w-4 text-amber-600" /> Assignee Changes
          </div>
          <div className="text-2xl font-black text-amber-700">{assigneeChangesCount}</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200/80 shadow-xs">
          <div className="flex items-center gap-2 text-gray-500 text-xs font-semibold mb-1">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Status & Metrics
          </div>
          <div className="text-2xl font-black text-emerald-700">{statusChangesCount}</div>
        </div>
      </div>

      {/* Main Filter & Table Card */}
      <Card className="border border-gray-200/90 shadow-sm rounded-2xl bg-white overflow-hidden">
        {/* Filter Controls Header */}
        <div className="p-4 sm:p-5 border-b border-gray-100 bg-gray-50/70 backdrop-blur-md flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <Input 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by user name, task title, or changes..."
              className="pl-9 h-9 text-xs bg-white/80 backdrop-blur-md border-gray-200 focus-visible:ring-1"
            />
          </form>

          <div className="flex flex-wrap items-center gap-2.5">
            {departments.length > 0 && (
              <Select value={selectedDept} onValueChange={(val) => setSelectedDept(val || 'all')}>
                <SelectTrigger className="h-9 min-w-[160px] text-xs bg-white/80 backdrop-blur-md border-gray-200 hover:bg-white shadow-xs">
                  <SelectValue placeholder="Department">
                    {selectedDept === 'all' 
                      ? 'All Departments' 
                      : departments.find(d => d.id === selectedDept)?.name || 'Department'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="bg-white/70 backdrop-blur-xl border border-gray-200/80 shadow-2xl">
                  <SelectItem value="all">All Departments</SelectItem>
                  {departments.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select value={selectedAction} onValueChange={(val) => setSelectedAction(val || 'all')}>
              <SelectTrigger className="h-9 min-w-[160px] text-xs bg-white/80 backdrop-blur-md border-gray-200 hover:bg-white shadow-xs">
                <SelectValue placeholder="Action Type">
                  {selectedAction === 'all'
                    ? 'All Actions'
                    : ACTION_OPTIONS.find(a => a.value === selectedAction)?.label || 'Action Type'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-white/70 backdrop-blur-xl border border-gray-200/80 shadow-2xl">
                {ACTION_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant="outline"
              size="sm"
              onClick={fetchLogs}
              disabled={loading}
              className="h-9 px-3 text-xs border-gray-200 hover:bg-gray-100 flex items-center gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {/* Table Content */}
        <CardContent className="p-0">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center text-gray-400 gap-2">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
              <p className="text-sm font-medium">Loading history logs...</p>
            </div>
          ) : error ? (
            <div className="py-16 text-center text-rose-500 text-sm flex flex-col items-center justify-center gap-2">
              <p className="font-semibold">{error}</p>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={fetchLogs} 
                className="text-xs border-rose-200 hover:bg-rose-50 text-rose-600"
              >
                Try Again
              </Button>
            </div>
          ) : logs.length === 0 ? (
            <div className="py-20 text-center text-gray-400 flex flex-col items-center justify-center">
              <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mb-3">
                <History className="h-7 w-7 text-gray-300" />
              </div>
              <h4 className="font-bold text-gray-700 text-base">No History Records Found</h4>
              <p className="text-xs text-gray-500 max-w-sm mt-1">
                Any changes made to tasks like due date adjustments, status updates, or reassignments will be captured here in real-time.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-gray-50/80 border-b border-gray-200/70 text-gray-500 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3.5 px-4 w-[160px]">Timestamp</th>
                    <th className="py-3.5 px-4 min-w-[200px]">Task Name & Dept</th>
                    <th className="py-3.5 px-4 w-[170px]">Action Type</th>
                    <th className="py-3.5 px-4 min-w-[260px]">Change Details</th>
                    <th className="py-3.5 px-4 w-[180px]">Changed By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {logs.map((item) => {
                    const badge = getActionBadge(item.action);
                    const BadgeIcon = badge.icon;
                    const createdDate = new Date(item.createdAt);

                    return (
                      <tr key={item.id} className="hover:bg-gray-50/60 transition-colors">
                        {/* Timestamp */}
                        <td className="py-3 px-4 font-mono text-gray-600 whitespace-nowrap">
                          <span className="font-semibold text-gray-800 block">
                            {format(createdDate, 'dd MMM yyyy')}
                          </span>
                          <span className="text-[10px] text-gray-400 block">
                            {format(createdDate, 'hh:mm a')}
                          </span>
                        </td>

                        {/* Task Name & Department */}
                        <td className="py-3 px-4 max-w-[240px]">
                          <span className="font-semibold text-gray-900 block truncate" title={item.taskTitle || 'Task'}>
                            {item.taskTitle || 'Task'}
                          </span>
                          {item.departmentName && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-900 bg-amber-50/80 border border-amber-200/70 px-2 py-0.5 rounded-full mt-1">
                              <Building2 className="h-2.5 w-2.5 text-amber-700" />
                              {item.departmentName}
                            </span>
                          )}
                        </td>

                        {/* Action Badge */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.color}`}>
                            <BadgeIcon className="h-3 w-3" />
                            {badge.label}
                          </span>
                        </td>

                        {/* Details with Before / After */}
                        <td className="py-3 px-4">
                          <p className="font-medium text-gray-800 leading-snug">
                            {item.details || 'Task updated'}
                          </p>
                          {(item.oldValue || item.newValue) && (
                            <div className="flex flex-wrap items-center gap-2 mt-1 font-mono text-[11px]">
                              {item.oldValue && (
                                <span className="bg-gray-100 text-gray-600 line-through px-1.5 py-0.5 rounded border border-gray-200/80 truncate max-w-[180px]" title={item.oldValue}>
                                  {item.oldValue}
                                </span>
                              )}
                              {item.oldValue && item.newValue && <ArrowRight className="h-3 w-3 text-gray-400 shrink-0" />}
                              {item.newValue && (
                                <span className="bg-emerald-50 text-emerald-800 border border-emerald-300 font-bold px-1.5 py-0.5 rounded truncate max-w-[200px]" title={item.newValue}>
                                  {item.newValue}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Changed By with Role Badge */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-7 h-7 rounded-full ${getAvatarColor(item.userRole)} text-[11px] font-bold flex items-center justify-center shrink-0 shadow-xs`}>
                              {item.userName ? item.userName.substring(0, 2).toUpperCase() : 'U'}
                            </div>
                            <div>
                              <span className="font-bold text-gray-900 block truncate max-w-[130px]" title={item.userName || 'System'}>
                                {item.userName || 'System'}
                              </span>
                              {item.userRole && (
                                <span className={`inline-block text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded border ${getRoleBadgeStyle(item.userRole)} mt-0.5`}>
                                  {item.userRole.replace(/_/g, ' ')}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
