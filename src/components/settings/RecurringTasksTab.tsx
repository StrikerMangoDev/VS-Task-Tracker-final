'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { format, addDays } from 'date-fns';
import { 
  Repeat, 
  Search, 
  Trash2, 
  Pencil, 
  Calendar, 
  Clock, 
  Target, 
  Building2, 
  CheckCircle2, 
  XCircle,
  RefreshCw,
  Info,
  Power,
  PauseCircle
} from 'lucide-react';

interface RecurringTask {
  id: string;
  title: string;
  taskType: string;
  taskName: string;
  assignBy: string;
  target: number;
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | string;
  weekDays?: string[];
  monthStartDay?: number;
  monthEndDay?: number;
  priority: string;
  status: string;
  startDate: string;
  dueDate: string | null;
  createdAt: string;
  isStopped: boolean;
  stoppedFrom: string | null;
  isReplaced?: boolean;
  replacedBy?: string | null;
  assignedTo?: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string;
  };
  createdBy?: {
    id: string;
    name: string;
    email: string;
  };
  department?: {
    id: string;
    name: string;
  };
  description?: string;
}

interface RecurringTasksTabProps {
  currentUser: any;
  departments: any[];
  users: any[];
  hasGlobalAccess: boolean;
}

export default function RecurringTasksTab({ currentUser, departments = [], users = [], hasGlobalAccess }: RecurringTasksTabProps) {
  const currentRoleName = typeof currentUser?.role === 'string' ? currentUser.role : (currentUser?.role?.name || '');
  const isAdmin = currentRoleName === 'ADMIN' || currentRoleName === 'SUPER_ADMIN';

  const [tasks, setTasks] = useState<RecurringTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [frequencyFilter, setFrequencyFilter] = useState<'ALL' | 'DAILY' | 'WEEKLY' | 'MONTHLY'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'STOPPED'>('ACTIVE');
  const [selectedUserId, setSelectedUserId] = useState<string>('ALL');
  const [selectedDeptId, setSelectedDeptId] = useState<string>('ALL');
  const [showReplacedHistory, setShowReplacedHistory] = useState(false);

  // Edit Modal State
  const [editingTask, setEditingTask] = useState<RecurringTask | null>(null);
  const [editForm, setEditForm] = useState({
    title: '',
    taskName: '',
    target: 0,
    priority: 'HIGH',
    assignedToId: '',
    notes: '',
    includePast: false
  });
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete / Stop Modal State
  const [stoppingTask, setStoppingTask] = useState<RecurringTask | null>(null);
  const [stopMode, setStopMode] = useState<'today' | 'tomorrow' | 'custom'>('tomorrow');
  const [customStopDate, setCustomStopDate] = useState<string>(format(addDays(new Date(), 2), 'yyyy-MM-dd'));
  const [isConfirmChecked, setIsConfirmChecked] = useState(false);
  const [confirmCheckError, setConfirmCheckError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Multi-select & Bulk Actions State
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(() => new Set());
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const tomorrowStr = format(addDays(new Date(), 1), 'yyyy-MM-dd');

  const fetchRecurringTasks = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedDeptId && selectedDeptId !== 'ALL') {
        params.set('departmentId', selectedDeptId);
      }
      if (isAdmin && showReplacedHistory) {
        params.set('includeReplaced', 'true');
      }
      const queryStr = params.toString();
      const url = queryStr ? `/api/tasks/recurring?${queryStr}` : '/api/tasks/recurring';
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch recurring tasks');
      const data = await res.json();
      setTasks(data.tasks || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecurringTasks();
  }, [selectedDeptId, showReplacedHistory]);

  const filterableUsers = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const t of tasks) {
      if (t.assignedTo?.id && t.assignedTo?.name) {
        map.set(t.assignedTo.id, { id: t.assignedTo.id, name: t.assignedTo.name });
      }
    }
    for (const u of users) {
      if (!u?.id || !u?.name) continue;
      if (selectedDeptId !== 'ALL') {
        const deptMatch = u.departmentId === selectedDeptId || u.department?.parentId === selectedDeptId;
        if (!deptMatch) continue;
      }
      if (!map.has(u.id)) {
        map.set(u.id, { id: u.id, name: u.name });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [tasks, users, selectedDeptId]);

  const frequencyLabel =
    frequencyFilter === 'DAILY'
      ? 'Daily Tasks'
      : frequencyFilter === 'WEEKLY'
        ? 'Weekly Tasks'
        : frequencyFilter === 'MONTHLY'
          ? 'Monthly Tasks'
          : 'All Frequencies';

  const statusLabel =
    statusFilter === 'ACTIVE'
      ? 'Active Recurrence'
      : statusFilter === 'STOPPED'
        ? 'Stopped Recurrence'
        : 'All Status';

  const selectedUserLabel =
    selectedUserId === 'ALL'
      ? 'All Users'
      : (filterableUsers.find((u) => u.id === selectedUserId)?.name || 'All Users');

  const selectedDeptLabel =
    selectedDeptId === 'ALL'
      ? 'All Departments'
      : (departments.find((d) => d.id === selectedDeptId)?.name || 'All Departments');

  // Filtered Tasks
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      // Frequency Filter
      if (frequencyFilter !== 'ALL' && t.frequency !== frequencyFilter) {
        return false;
      }
      // Status Filter
      if (statusFilter === 'ACTIVE' && t.isStopped) {
        return false;
      }
      if (statusFilter === 'STOPPED' && !t.isStopped) {
        return false;
      }
      // User Filter
      if (selectedUserId !== 'ALL' && t.assignedTo?.id !== selectedUserId) {
        return false;
      }
      // Search
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchTitle = t.title.toLowerCase().includes(q);
        const matchName = (t.taskName || '').toLowerCase().includes(q);
        const matchType = (t.taskType || '').toLowerCase().includes(q);
        const matchAssignee = (t.assignedTo?.name || '').toLowerCase().includes(q);
        const matchDept = (t.department?.name || '').toLowerCase().includes(q);
        if (!matchTitle && !matchName && !matchType && !matchAssignee && !matchDept) {
          return false;
        }
      }
      return true;
    });
  }, [tasks, frequencyFilter, statusFilter, selectedUserId, searchTerm]);

  useEffect(() => {
    const validIds = new Set(tasks.map((t) => t.id));
    setSelectedTaskIds((prev) => {
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [tasks]);

  const visibleTaskIds = useMemo(() => filteredTasks.map((t) => t.id), [filteredTasks]);
  const selectedVisibleCount = visibleTaskIds.filter((id) => selectedTaskIds.has(id)).length;
  const allVisibleSelected = filteredTasks.length > 0 && selectedVisibleCount === filteredTasks.length;

  const toggleSelectAllVisible = () => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleTaskIds.forEach((id) => next.delete(id));
      } else {
        visibleTaskIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const toggleSelectOne = (taskId: string) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });
  };

  const handleBulkAction = async (action: 'ACTIVATE' | 'DEACTIVATE' | 'DELETE') => {
    const ids = Array.from(selectedTaskIds);
    if (ids.length === 0 || isBulkProcessing) return;

    setIsBulkProcessing(true);
    setBulkFeedback(null);
    try {
      const res = await fetch('/api/tasks/recurring/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskIds: ids, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Failed to ${action.toLowerCase()} selected tasks`);
      }

      const affected = data.count ?? ids.length;
      const label =
        action === 'ACTIVATE'
          ? 'activated'
          : action === 'DEACTIVATE'
            ? 'deactivated'
            : 'deleted';
      setBulkFeedback({
        type: 'success',
        message: `${affected} recurring task${affected === 1 ? '' : 's'} ${label} successfully.`,
      });
      setSelectedTaskIds(new Set());
      setBulkDeleteDialogOpen(false);
      await fetchRecurringTasks();
    } catch (err: unknown) {
      setBulkFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Bulk action failed. Please try again.',
      });
    } finally {
      setIsBulkProcessing(false);
    }
  };

  // Open Edit Modal
  const handleOpenEdit = (task: RecurringTask) => {
    if ((task.isStopped || task.isReplaced) && !isAdmin) {
      alert('Only Admin can edit past or stopped task records.');
      return;
    }
    setEditingTask(task);
    setEditForm({
      title: task.title,
      taskName: task.taskName,
      target: task.target || 0,
      priority: task.priority || 'HIGH',
      assignedToId: task.assignedTo?.id || '',
      notes: '',
      includePast: Boolean(task.isStopped || task.isReplaced)
    });
  };

  // Submit Edit
  const handleSaveEdit = async () => {
    if (!editingTask) return;
    setIsSavingEdit(true);
    try {
      // Update target in description
      let updatedDesc = editingTask.description || '';
      if (editForm.target !== undefined) {
        if (/TARGET:\d+/.test(updatedDesc)) {
          updatedDesc = updatedDesc.replace(/TARGET:\d+/, `TARGET:${editForm.target}`);
        } else {
          updatedDesc = `${updatedDesc} | TARGET:${editForm.target}`;
        }
      }

      const editScope = isAdmin && (editForm.includePast || editingTask.isStopped || editingTask.isReplaced)
        ? 'include_past'
        : 'from_today';

      const body: any = {
        title: editForm.title || editingTask.title,
        priority: editForm.priority,
        description: updatedDesc,
        editScope
      };

      if (editForm.assignedToId && editForm.assignedToId !== editingTask.assignedTo?.id) {
        body.assignedToId = editForm.assignedToId;
      }

      const res = await fetch(`/api/tasks/${editingTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to update task');
      }

      setEditingTask(null);
      await fetchRecurringTasks();
    } catch (err: any) {
      alert(err.message || 'Error updating task');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Open Delete / Stop Modal
  const handleOpenDelete = (task: RecurringTask) => {
    setStoppingTask(task);
    setStopMode('tomorrow');
    setCustomStopDate(format(addDays(new Date(), 2), 'yyyy-MM-dd'));
    setIsConfirmChecked(false);
    setConfirmCheckError(null);
    setDeleteError(null);
  };

  // Submit Delete / Stop
  const handleConfirmDelete = async () => {
    if (!stoppingTask) return;
    if (!isConfirmChecked) {
      setConfirmCheckError('Ticking this box is mandatory to confirm deletion.');
      return;
    }

    setConfirmCheckError(null);
    setDeleteError(null);
    setIsDeleting(true);
    try {
      const params = new URLSearchParams({ stopFrom: stopMode });
      if (stopMode === 'custom' && customStopDate) {
        params.set('customDate', customStopDate);
      }

      const res = await fetch(`/api/tasks/${stoppingTask.id}?${params.toString()}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to delete task (HTTP ${res.status})`);
      }

      setStoppingTask(null);
      await fetchRecurringTasks();
    } catch (err: any) {
      setDeleteError(err.message || 'Error deleting task');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <Card className="border border-white/60 bg-white/70 backdrop-blur-xl shadow-xs rounded-2xl overflow-hidden">
        <CardHeader className="pb-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-700 border border-amber-500/20 shadow-2xs">
                  <Repeat className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle className="text-xl font-bold text-gray-900 tracking-tight flex items-center gap-2">
                    Recurring Tasks Management
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                      Daily • Weekly • Monthly
                    </span>
                  </CardTitle>
                  <p className="text-xs text-gray-500 mt-0.5">
                    View, edit, or safely stop recurring task assignments across your department.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isAdmin && (
                <Button
                  variant={showReplacedHistory ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setShowReplacedHistory((prev) => !prev)}
                  className={`h-9 px-3 rounded-xl text-xs font-semibold gap-1.5 shadow-2xs ${
                    showReplacedHistory
                      ? 'bg-amber-600 hover:bg-amber-700 text-white'
                      : 'border-gray-200 bg-white hover:bg-gray-50 text-gray-700'
                  }`}
                >
                  <Calendar className="h-3.5 w-3.5" />
                  {showReplacedHistory ? 'Hiding Replaced: Off' : 'Past Versions'}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={fetchRecurringTasks}
                disabled={loading}
                className="h-9 px-3 rounded-xl border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold gap-1.5 shadow-2xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className={`mt-4 pt-4 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-2 ${hasGlobalAccess ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-3`}>
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search task or assignee..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-9 text-xs rounded-xl border-gray-200 bg-white focus-visible:ring-amber-500/20"
              />
            </div>

            {/* Frequency Filter */}
            <Select value={frequencyFilter} onValueChange={(val: any) => setFrequencyFilter(val || 'ALL')}>
              <SelectTrigger className="w-full h-9 text-xs rounded-xl border-gray-200 bg-white">
                <SelectValue placeholder="All Frequencies">
                  {frequencyLabel}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Frequencies</SelectItem>
                <SelectItem value="DAILY">Daily Tasks</SelectItem>
                <SelectItem value="WEEKLY">Weekly Tasks</SelectItem>
                <SelectItem value="MONTHLY">Monthly Tasks</SelectItem>
              </SelectContent>
            </Select>

            {/* Status Filter */}
            <Select value={statusFilter} onValueChange={(val: any) => setStatusFilter(val || 'ACTIVE')}>
              <SelectTrigger className="w-full h-9 text-xs rounded-xl border-gray-200 bg-white">
                <SelectValue placeholder="All Status">
                  {statusLabel}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Status</SelectItem>
                <SelectItem value="ACTIVE">Active Recurrence</SelectItem>
                <SelectItem value="STOPPED">Stopped Recurrence</SelectItem>
              </SelectContent>
            </Select>

            {/* User Name Filter */}
            <Select value={selectedUserId} onValueChange={(val) => setSelectedUserId(val || 'ALL')}>
              <SelectTrigger className="w-full h-9 text-xs rounded-xl border-gray-200 bg-white">
                <SelectValue placeholder="All Users">
                  {selectedUserLabel}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="max-h-64">
                <SelectItem value="ALL">All Users</SelectItem>
                {filterableUsers.map((u) => (
                  <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Department Filter (for Global/Admin) */}
            {hasGlobalAccess && (
              <Select
                value={selectedDeptId}
                onValueChange={(val) => {
                  setSelectedDeptId(val || 'ALL');
                  setSelectedUserId('ALL');
                }}
              >
                <SelectTrigger className="w-full h-9 text-xs rounded-xl border-gray-200 bg-white">
                  <SelectValue placeholder="All Departments">
                    {selectedDeptLabel}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Departments</SelectItem>
                  {departments.map((d) => (
                    <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Selection & Bulk Actions Bar */}
          <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer select-none px-2.5 py-1.5 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  disabled={filteredTasks.length === 0 || isBulkProcessing}
                  className="h-4 w-4 rounded border-gray-300 accent-amber-600 cursor-pointer"
                />
                <span>
                  {allVisibleSelected
                    ? `Deselect All (${filteredTasks.length})`
                    : `Select All (${filteredTasks.length})`}
                </span>
              </label>

              {selectedTaskIds.size > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-amber-800 bg-amber-100/80 border border-amber-200 px-2.5 py-1 rounded-full">
                    {selectedTaskIds.size} selected
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedTaskIds(new Set())}
                    className="text-[11px] font-semibold text-gray-500 hover:text-gray-800 underline cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={selectedTaskIds.size === 0 || isBulkProcessing}
                onClick={() => handleBulkAction('ACTIVATE')}
                className="h-8 px-3 rounded-xl text-xs font-bold border-emerald-200 bg-emerald-50/80 text-emerald-700 hover:bg-emerald-600 hover:text-white disabled:opacity-50 gap-1.5 cursor-pointer"
              >
                <Power className="h-3.5 w-3.5" />
                <span>Activate{selectedTaskIds.size > 0 ? ` (${selectedTaskIds.size})` : ''}</span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={selectedTaskIds.size === 0 || isBulkProcessing}
                onClick={() => handleBulkAction('DEACTIVATE')}
                className="h-8 px-3 rounded-xl text-xs font-bold border-amber-200 bg-amber-50/80 text-amber-800 hover:bg-amber-600 hover:text-white disabled:opacity-50 gap-1.5 cursor-pointer"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                <span>Deactivate{selectedTaskIds.size > 0 ? ` (${selectedTaskIds.size})` : ''}</span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={selectedTaskIds.size === 0 || isBulkProcessing}
                onClick={() => setBulkDeleteDialogOpen(true)}
                className="h-8 px-3 rounded-xl text-xs font-bold border-rose-200 bg-rose-50/80 text-rose-700 hover:bg-rose-600 hover:text-white disabled:opacity-50 gap-1.5 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete{selectedTaskIds.size > 0 ? ` (${selectedTaskIds.size})` : ''}</span>
              </Button>
            </div>
          </div>

          {bulkFeedback && (
            <div
              className={`mt-2.5 px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 border ${
                bulkFeedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              <span>{bulkFeedback.message}</span>
              <button
                type="button"
                onClick={() => setBulkFeedback(null)}
                className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}
        </CardHeader>

        {/* Content Table */}
        <CardContent className="p-0">
          {loading ? (
            <div className="py-16 text-center text-sm text-gray-500 flex flex-col items-center justify-center gap-2">
              <RefreshCw className="h-6 w-6 animate-spin text-amber-600" />
              <span>Loading recurring tasks...</span>
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="py-16 text-center text-sm text-gray-500 flex flex-col items-center justify-center gap-2">
              <Repeat className="h-10 w-10 text-gray-300 stroke-1" />
              <span className="font-semibold text-gray-700">No recurring tasks found</span>
              <span className="text-xs text-gray-400 max-w-sm">
                No active or stopped daily, weekly, or monthly tasks match the current search filters.
              </span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50/75 border-y border-gray-100 text-gray-500 font-semibold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        disabled={filteredTasks.length === 0 || isBulkProcessing}
                        aria-label="Select all recurring tasks"
                        className="h-4 w-4 rounded border-gray-300 accent-amber-600 cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-4">Task Details</th>
                    <th className="py-3 px-4">Frequency</th>
                    <th className="py-3 px-4">Assigned To</th>
                    <th className="py-3 px-4">Target</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white/40">
                  {filteredTasks.map((task) => {
                    const isDaily = task.frequency === 'DAILY';
                    const isWeekly = task.frequency === 'WEEKLY';
                    const isMonthly = task.frequency === 'MONTHLY';

                    return (
                      <tr key={task.id} className={`transition-colors ${selectedTaskIds.has(task.id) ? 'bg-amber-50/60 hover:bg-amber-50/80' : 'hover:bg-amber-50/30'}`}>
                        {/* Selection Checkbox */}
                        <td className="py-3.5 pl-4 pr-2 w-10 align-middle">
                          <input
                            type="checkbox"
                            checked={selectedTaskIds.has(task.id)}
                            onChange={() => toggleSelectOne(task.id)}
                            disabled={isBulkProcessing}
                            aria-label={`Select ${task.taskName || task.title}`}
                            className="h-4 w-4 rounded border-gray-300 accent-amber-600 cursor-pointer"
                          />
                        </td>
                        {/* Task Details */}
                        <td className="py-3.5 px-4">
                          <div className="flex flex-col">
                            <span className="font-bold text-gray-900 text-sm">
                              {task.taskName || task.title}
                            </span>
                            <div className="flex items-center gap-2 mt-0.5 text-gray-500 text-[11px]">
                              <span className="font-medium text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200/60">
                                {task.taskType}
                              </span>
                              <span>•</span>
                              <span>By: {task.assignBy}</span>
                            </div>
                          </div>
                        </td>

                        {/* Frequency Badge */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {isDaily && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <Repeat className="h-3 w-3" /> Daily
                            </span>
                          )}
                          {isWeekly && (
                            <div className="flex flex-col gap-0.5">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 w-fit">
                                <Calendar className="h-3 w-3" /> Weekly
                              </span>
                              {task.weekDays && task.weekDays.length > 0 && (
                                <span className="text-[10px] text-gray-400 font-medium">
                                  {task.weekDays.join(', ')}
                                </span>
                              )}
                            </div>
                          )}
                          {isMonthly && (
                            <div className="flex flex-col gap-0.5">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200 w-fit">
                                <Clock className="h-3 w-3" /> Monthly
                              </span>
                              <span className="text-[10px] text-gray-400 font-medium">
                                Day {task.monthStartDay}{task.monthEndDay && task.monthEndDay !== task.monthStartDay ? ` - ${task.monthEndDay}` : ''}
                              </span>
                            </div>
                          )}
                        </td>

                        {/* Assigned To */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold flex items-center justify-center shrink-0 border border-amber-200">
                              {task.assignedTo?.name ? task.assignedTo.name.slice(0, 2).toUpperCase() : 'U'}
                            </div>
                            <div>
                              <span className="font-semibold text-gray-900 block">
                                {task.assignedTo?.name || 'Unassigned'}
                              </span>
                              <span className="text-[10px] text-gray-400 block truncate max-w-[140px]">
                                {task.assignedTo?.email || ''}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Target */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {task.target > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold bg-blue-50 text-blue-700 text-xs border border-blue-200">
                              <Target className="h-3 w-3" /> {task.target}
                            </span>
                          ) : (
                            <span className="text-gray-400 text-xs">—</span>
                          )}
                        </td>

                        {/* Department */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 font-medium text-[11px]">
                            <Building2 className="h-3 w-3 text-gray-400" />
                            {task.department?.name || 'General'}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {task.isStopped ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200" title={`Stopped recurrence from ${task.stoppedFrom || 'past'}`}>
                              <XCircle className="h-3 w-3" /> Stopped {task.stoppedFrom ? `(${task.stoppedFrom})` : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="h-3 w-3" /> Active
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-4 whitespace-nowrap text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {(!task.isStopped && !task.isReplaced) || isAdmin ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenEdit(task)}
                                className="h-8 w-8 p-0 rounded-lg border-gray-200 text-gray-600 hover:text-amber-700 hover:bg-amber-50"
                                title={task.isStopped || task.isReplaced ? 'Edit Past Task (Admin Only)' : 'Edit Recurring Task'}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            ) : null}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenDelete(task)}
                              className="h-8 w-8 p-0 rounded-lg border-rose-200 text-rose-600 hover:text-white hover:bg-rose-600 transition-colors"
                              title="Delete / Stop Recurring Task"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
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

      {/* 1. Edit Recurring Task Modal */}
      {editingTask && (
        <Dialog open={!!editingTask} onOpenChange={(open) => { if (!open && !isSavingEdit) setEditingTask(null); }}>
          <DialogContent className="max-w-md w-[95vw] p-6 rounded-3xl bg-white shadow-2xl border border-gray-100 text-gray-800">
            <DialogHeader className="space-y-1">
              <DialogTitle className="text-xl font-bold text-gray-900 flex items-center gap-2">
                <Pencil className="h-5 w-5 text-amber-600" />
                Edit Recurring Task
              </DialogTitle>
              <p className="text-xs text-gray-500">
                Update details for this recurring {editingTask.frequency.toLowerCase()} task template.
              </p>
            </DialogHeader>

            <div className="space-y-4 my-4 text-xs">
              {/* Task Title */}
              <div className="space-y-1.5">
                <Label htmlFor="task-title" className="text-gray-700 font-semibold">Task Title / Name</Label>
                <Input
                  id="task-title"
                  value={editForm.title}
                  onChange={(e) => setEditForm(prev => ({ ...prev, title: e.target.value }))}
                  className="h-9 text-xs rounded-xl border-gray-200"
                />
              </div>

              {/* Target & Priority */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="task-target" className="text-gray-700 font-semibold">Daily/Periodic Target</Label>
                  <Input
                    id="task-target"
                    type="number"
                    min="0"
                    value={editForm.target}
                    onChange={(e) => setEditForm(prev => ({ ...prev, target: parseInt(e.target.value, 10) || 0 }))}
                    className="h-9 text-xs rounded-xl border-gray-200"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="task-priority" className="text-gray-700 font-semibold">Priority</Label>
                  <Select 
                    value={editForm.priority} 
                    onValueChange={(val) => setEditForm(prev => ({ ...prev, priority: val || 'HIGH' }))}
                  >
                    <SelectTrigger id="task-priority" className="w-full h-9 text-xs rounded-xl border-gray-200">
                      <SelectValue>
                        {editForm.priority === 'LOW'
                          ? 'Low'
                          : editForm.priority === 'MEDIUM'
                            ? 'Medium'
                            : editForm.priority === 'URGENT'
                              ? 'Urgent'
                              : 'High'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="LOW">Low</SelectItem>
                      <SelectItem value="MEDIUM">Medium</SelectItem>
                      <SelectItem value="HIGH">High</SelectItem>
                      <SelectItem value="URGENT">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Assignee */}
              <div className="space-y-1.5">
                <Label htmlFor="task-assignee" className="text-gray-700 font-semibold">Assigned Member</Label>
                <Select
                  value={editForm.assignedToId}
                  onValueChange={(val) => setEditForm(prev => ({ ...prev, assignedToId: val || '' }))}
                >
                  <SelectTrigger id="task-assignee" className="w-full h-9 text-xs rounded-xl border-gray-200">
                    <SelectValue placeholder="Select team member">
                      {users.find((u: any) => u.id === editForm.assignedToId)?.name || 'Select team member'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    {users
                      .filter((u: any) => !editingTask.department?.id || u.departmentId === editingTask.department?.id || hasGlobalAccess)
                      .map((u: any) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name} ({u.role?.name || 'Member'})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl text-[11px] text-amber-800 flex items-start gap-2">
                <Info className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  {editingTask.isStopped || editingTask.isReplaced
                    ? 'Admin Past-Record Edit: You are editing a past/stopped recurring task snapshot.'
                    : `Changes apply from Today (${format(new Date(), 'dd MMM yyyy')}) onwards. Past records before today will remain preserved.`}
                </span>
              </div>

              {isAdmin && !editingTask.isStopped && !editingTask.isReplaced && editingTask.startDate < todayStr && (
                <label className="flex items-center gap-2 p-2.5 rounded-xl border border-amber-200 bg-white cursor-pointer text-[11px] font-semibold text-gray-700">
                  <input
                    type="checkbox"
                    checked={editForm.includePast}
                    onChange={(e) => setEditForm(prev => ({ ...prev, includePast: e.target.checked }))}
                    className="rounded text-amber-600"
                  />
                  <span>Also update past records (Admin only)</span>
                </label>
              )}
            </div>

            <DialogFooter className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditingTask(null)}
                disabled={isSavingEdit}
                className="h-9 px-4 rounded-xl text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleSaveEdit}
                disabled={isSavingEdit}
                className="h-9 px-4 rounded-xl text-xs font-semibold bg-[#2A2B2E] hover:bg-black text-white"
              >
                {isSavingEdit ? 'Saving...' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 2. Delete / Stop Recurring Task Confirmation Dialog (IN ENGLISH AS REQUESTED) */}
      {stoppingTask && (
        <Dialog open={!!stoppingTask} onOpenChange={(open) => { if (!open && !isDeleting) setStoppingTask(null); }}>
          <DialogContent className="max-w-lg w-[95vw] p-6 rounded-3xl bg-white shadow-2xl border border-gray-100 text-gray-800">
            <DialogHeader className="space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shadow-2xs">
                <Trash2 className="h-6 w-6" />
              </div>
              <div>
                <DialogTitle className="text-xl font-bold text-gray-900">
                  Delete Recurring Task
                </DialogTitle>
                <p className="text-xs text-gray-500 mt-1">
                  Choose from which date you want to delete or stop this recurring task. Past performance history before this date will remain safely preserved in reports and attendance.
                </p>
              </div>
            </DialogHeader>

            {/* Task Summary */}
            <div className="my-3 p-3.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-gray-900 text-sm">{stoppingTask.taskName || stoppingTask.title}</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold border border-amber-200">
                  {stoppingTask.frequency}
                </span>
              </div>
              <div className="flex items-center gap-4 text-gray-500 text-[11px]">
                <span>Assigned to: <strong className="text-gray-700">{stoppingTask.assignedTo?.name || 'Unassigned'}</strong></span>
                <span>•</span>
                <span>Type: <strong className="text-gray-700">{stoppingTask.taskType}</strong></span>
              </div>
            </div>

            {/* Date Options */}
            <div className="space-y-2.5 my-4">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-700 block mb-1">
                Select Effective Date for Deletion / Stop:
              </span>

              {/* Option 1: Stop from Today */}
              <label 
                className={`flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition-all ${
                  stopMode === 'today'
                    ? 'border-rose-500 bg-rose-50/40 shadow-xs'
                    : 'border-gray-200 hover:border-gray-300 bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="stopMode"
                  value="today"
                  checked={stopMode === 'today'}
                  onChange={() => setStopMode('today')}
                  className="mt-1 text-rose-600 focus:ring-rose-500"
                />
                <div>
                  <span className="font-bold text-gray-900 text-xs block">
                    Delete from Today ({format(new Date(), 'dd MMM yyyy')})
                  </span>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    The task will stop immediately starting today. Past days (before today) will remain safely preserved in attendance and reports.
                  </p>
                </div>
              </label>

              {/* Option 2: Stop from Tomorrow */}
              <label 
                className={`flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition-all ${
                  stopMode === 'tomorrow'
                    ? 'border-rose-500 bg-rose-50/40 shadow-xs'
                    : 'border-gray-200 hover:border-gray-300 bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="stopMode"
                  value="tomorrow"
                  checked={stopMode === 'tomorrow'}
                  onChange={() => setStopMode('tomorrow')}
                  className="mt-1 text-rose-600 focus:ring-rose-500"
                />
                <div>
                  <span className="font-bold text-gray-900 text-xs block">
                    Delete from Tomorrow ({format(addDays(new Date(), 1), 'dd MMM yyyy')})
                  </span>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Today&apos;s task remains active. The recurrence will stop starting tomorrow morning.
                  </p>
                </div>
              </label>

              {/* Option 3: Stop from Custom Date */}
              <label 
                className={`flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition-all ${
                  stopMode === 'custom'
                    ? 'border-rose-500 bg-rose-50/40 shadow-xs'
                    : 'border-gray-200 hover:border-gray-300 bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="stopMode"
                  value="custom"
                  checked={stopMode === 'custom'}
                  onChange={() => setStopMode('custom')}
                  className="mt-1 text-rose-600 focus:ring-rose-500"
                />
                <div className="flex-1">
                  <span className="font-bold text-gray-900 text-xs block">
                    Delete from Custom Date
                  </span>
                  <p className="text-[11px] text-gray-500 mt-0.5 mb-2">
                    Active until this date; stops repeating from the selected date onwards.
                  </p>

                  {stopMode === 'custom' && (
                    <Input
                      type="date"
                      min={todayStr}
                      value={customStopDate}
                      onChange={(e) => setCustomStopDate(e.target.value)}
                      className="h-8 text-xs rounded-xl border-gray-300 bg-white w-full max-w-[200px]"
                    />
                  )}
                </div>
              </label>
            </div>

            {/* Mandatory Confirmation Checkbox (Past records always remain preserved) */}
            <div className="pt-2.5 border-t border-gray-100">
              <label
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors text-[11px] ${
                  confirmCheckError
                    ? 'border-red-400 bg-red-50/70 text-red-700'
                    : isConfirmChecked
                      ? 'border-rose-300 bg-rose-50/40 text-gray-800'
                      : 'border-gray-200 hover:border-gray-300 bg-gray-50/60 text-gray-600'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isConfirmChecked}
                  onChange={(e) => {
                    setIsConfirmChecked(e.target.checked);
                    if (e.target.checked) setConfirmCheckError(null);
                  }}
                  className="mt-0.5 rounded text-rose-600 focus:ring-rose-500"
                />
                <span className="leading-snug">
                  I confirm stopping/deleting this recurring task from the selected date. <strong className="font-semibold text-gray-800">All past records will remain safely preserved.</strong>
                </span>
              </label>
              {confirmCheckError && (
                <p className="mt-1.5 ml-1 text-xs font-semibold text-red-600">
                  {confirmCheckError}
                </p>
              )}
              {deleteError && (
                <p className="mt-1.5 ml-1 text-xs font-semibold text-red-600">
                  {deleteError}
                </p>
              )}
            </div>

            <DialogFooter className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStoppingTask(null)}
                disabled={isDeleting}
                className="h-9 px-4 rounded-xl text-xs font-semibold text-gray-700"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="h-9 px-5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
              >
                {isDeleting ? 'Processing...' : 'Confirm Deletion'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 3. Bulk Delete Confirmation Modal */}
      {bulkDeleteDialogOpen && (
        <Dialog open={bulkDeleteDialogOpen} onOpenChange={(open) => { if (!open && !isBulkProcessing) setBulkDeleteDialogOpen(false); }}>
          <DialogContent className="max-w-md w-[95vw] p-6 rounded-3xl bg-white shadow-2xl border border-gray-100 text-gray-800">
            <DialogHeader className="space-y-1">
              <DialogTitle className="text-lg font-bold text-rose-600 flex items-center gap-2">
                <Trash2 className="h-5 w-5" />
                Delete {selectedTaskIds.size} Selected Task{selectedTaskIds.size === 1 ? '' : 's'}?
              </DialogTitle>
              <p className="text-xs text-gray-500">
                All {selectedTaskIds.size} selected recurring task{selectedTaskIds.size === 1 ? '' : 's'} will be deleted and removed from Recurring Tasks Management. If you only want to pause them temporarily, use <strong>Deactivate</strong> instead.
              </p>
            </DialogHeader>

            <DialogFooter className="flex items-center justify-end gap-2 pt-4 border-t border-gray-100 mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setBulkDeleteDialogOpen(false)}
                disabled={isBulkProcessing}
                className="h-9 px-4 rounded-xl text-xs font-semibold text-gray-700"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => handleBulkAction('DELETE')}
                disabled={isBulkProcessing}
                className="h-9 px-5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
              >
                {isBulkProcessing ? 'Deleting...' : `Delete (${selectedTaskIds.size})`}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
