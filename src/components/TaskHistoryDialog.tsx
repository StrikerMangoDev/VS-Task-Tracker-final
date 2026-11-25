'use client';

import React, { useState, useEffect } from 'react';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogFooter 
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { 
  History, 
  Calendar, 
  User, 
  Target, 
  CheckCircle2, 
  Edit3, 
  PlusCircle, 
  Trash2, 
  Clock, 
  ArrowRight,
  RefreshCw,
  Loader2,
  Tag
} from 'lucide-react';
import { format } from 'date-fns';

interface TaskHistoryItem {
  id: string;
  taskId: string;
  taskTitle?: string | null;
  departmentId?: string | null;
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

interface TaskHistoryDialogProps {
  task: any | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TaskHistoryDialog({ task, open, onOpenChange }: TaskHistoryDialogProps) {
  const [history, setHistory] = useState<TaskHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchHistory = async (taskId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}/history`);
      if (!res.ok) {
        throw new Error('Failed to fetch history');
      }
      const data = await res.json();
      setHistory(data.history || []);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Unable to load task history');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && task?.id) {
      fetchHistory(task.id);
    } else {
      setHistory([]);
    }
  }, [open, task?.id]);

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

  if (!task) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[95vw] max-h-[85vh] flex flex-col p-0 rounded-2xl bg-white border border-gray-200 shadow-2xl overflow-hidden">
        {/* Header */}
        <DialogHeader className="p-6 pb-4 border-b border-gray-100 bg-gray-50/70">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100/80 text-blue-700 flex items-center justify-center shadow-xs">
                <History className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-xl font-bold text-gray-900 flex items-center gap-2">
                  Task Change History
                </DialogTitle>
                <p className="text-xs text-gray-500 font-medium mt-0.5 truncate max-w-md" title={task.title}>
                  {task.title}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => fetchHistory(task.id)}
              disabled={loading}
              className="h-8 px-2.5 text-xs text-gray-600 border-gray-200 hover:bg-gray-100"
              title="Refresh History"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </DialogHeader>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-gray-400 gap-2">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
              <p className="text-sm font-medium">Loading change logs...</p>
            </div>
          ) : error ? (
            <div className="py-12 text-center text-rose-500 text-sm">
              <p>{error}</p>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => fetchHistory(task.id)} 
                className="mt-3 text-xs"
              >
                Try Again
              </Button>
            </div>
          ) : history.length === 0 ? (
            <div className="py-16 text-center text-gray-400 flex flex-col items-center justify-center">
              <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mb-3">
                <Clock className="h-7 w-7 text-gray-300" />
              </div>
              <h4 className="font-bold text-gray-700 text-base">No Changes Recorded Yet</h4>
              <p className="text-xs text-gray-500 max-w-sm mt-1">
                Any future modifications to this task (due date, target, assignee, status) will be tracked and displayed here in detail.
              </p>
            </div>
          ) : (
            <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-gray-200">
              {history.map((item) => {
                const badge = getActionBadge(item.action);
                const BadgeIcon = badge.icon;
                const createdDate = new Date(item.createdAt);

                return (
                  <div key={item.id} className="relative group">
                    {/* Timeline bullet dot */}
                    <div className="absolute -left-[29px] top-1.5 w-4 h-4 rounded-full border-2 border-white bg-blue-600 shadow-xs ring-4 ring-blue-50" />

                    <div className="p-4 rounded-xl border border-gray-100 bg-white hover:border-gray-300/80 hover:shadow-xs transition-all space-y-2.5">
                      {/* Top Row: Action Badge + Timestamp */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${badge.color}`}>
                          <BadgeIcon className="h-3 w-3" />
                          {badge.label}
                        </span>
                        <span className="text-[11px] font-semibold text-gray-400">
                          {format(createdDate, 'dd MMM yyyy, hh:mm a')}
                        </span>
                      </div>

                      {/* Change Description */}
                      <p className="text-sm font-semibold text-gray-800 leading-snug">
                        {item.details || 'Task details modified.'}
                      </p>

                      {/* Before / After Box (if oldValue / newValue present) */}
                      {(item.oldValue || item.newValue) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-lg bg-gray-50 text-xs border border-gray-200/70">
                          <div className="truncate">
                            <span className="text-gray-400 font-semibold block text-[10px] uppercase tracking-wider">Previous Value</span>
                            <span className="font-mono text-gray-600 block truncate" title={item.oldValue || 'None'}>
                              {item.oldValue || 'None'}
                            </span>
                          </div>
                          <div className="truncate border-t sm:border-t-0 sm:border-l sm:pl-2.5 pt-1 sm:pt-0 border-gray-200">
                            <span className="text-emerald-600 font-semibold block text-[10px] uppercase tracking-wider flex items-center gap-1">
                              <ArrowRight className="h-3 w-3" /> New Value
                            </span>
                            <span className="font-mono font-bold text-gray-900 block truncate" title={item.newValue || 'None'}>
                              {item.newValue || 'None'}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Changed By Author Footer */}
                      <div className="flex items-center justify-between text-xs pt-1 border-t border-gray-100 text-gray-500">
                        <div className="flex items-center gap-1.5">
                          <span className="text-gray-400">Changed by:</span>
                          <span className="font-bold text-gray-800">{item.userName || 'System'}</span>
                          {item.userRole && (
                            <span className="text-[10px] bg-gray-100 text-gray-600 px-1.5 py-0.2 rounded font-semibold uppercase">
                              {item.userRole.replace('_', ' ')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="p-4 border-t border-gray-100 bg-gray-50/50 flex justify-end">
          <Button 
            variant="outline" 
            onClick={() => onOpenChange(false)}
            className="px-5 font-semibold text-gray-700 hover:bg-gray-100"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
