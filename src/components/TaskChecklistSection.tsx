'use client';

import React, { useState } from 'react';
import { 
  CheckSquare, 
  Square, 
  Plus, 
  Trash2, 
  User, 
  ListChecks, 
  Loader2,
  CheckCircle2
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

export interface TaskChecklistItem {
  id: string;
  text: string;
  completed: boolean;
  assignedToId?: string;
  assignedToName?: string;
  completedById?: string;
  completedByName?: string;
  completedAt?: string;
}

export function parseChecklistFromDesc(desc: string = ''): TaskChecklistItem[] {
  if (!desc) return [];
  const match = desc.match(/CHECKLIST_DATA:([A-Za-z0-9+/=]+)/);
  if (!match) return [];
  try {
    const raw = match[1];
    if (typeof window !== 'undefined' && window.atob) {
      try {
        return JSON.parse(decodeURIComponent(escape(window.atob(raw))));
      } catch {
        return JSON.parse(window.atob(raw));
      }
    } else {
      return JSON.parse(Buffer.from(raw, 'base64').toString('utf-8'));
    }
  } catch {
    return [];
  }
}

export function encodeChecklistIntoDesc(desc: string = '', items: TaskChecklistItem[]): string {
  const cleanDesc = desc
    .replace(/\s*\|\s*CHECKLIST_DATA:[A-Za-z0-9+/=]+/g, '')
    .replace(/CHECKLIST_DATA:[A-Za-z0-9+/=]+\s*\|\s*/g, '')
    .replace(/CHECKLIST_DATA:[A-Za-z0-9+/=]+/g, '')
    .trim();

  if (!items || items.length === 0) return cleanDesc;

  let base64 = '';
  if (typeof window !== 'undefined' && window.btoa) {
    try {
      base64 = window.btoa(unescape(encodeURIComponent(JSON.stringify(items))));
    } catch {
      base64 = window.btoa(JSON.stringify(items));
    }
  } else {
    base64 = Buffer.from(JSON.stringify(items), 'utf-8').toString('base64');
  }

  return cleanDesc ? `${cleanDesc} | CHECKLIST_DATA:${base64}` : `CHECKLIST_DATA:${base64}`;
}

/**
 * TaskKeyPointsEditor: Used in Assign Task modal to add/edit key points before creating task
 */
export function TaskKeyPointsEditor({
  items = [],
  onChange,
  assignees = []
}: {
  items: TaskChecklistItem[];
  onChange: (items: TaskChecklistItem[]) => void;
  assignees?: Array<{ id: string; name: string }>;
}) {
  const [newText, setNewText] = useState('');
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>('all');

  const handleAddItem = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newText.trim()) return;

    const assignedUser = assignees.find(a => a.id === selectedAssigneeId);

    const newItem: TaskChecklistItem = {
      id: `kp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      text: newText.trim(),
      completed: false,
      assignedToId: selectedAssigneeId === 'all' ? undefined : selectedAssigneeId,
      assignedToName: selectedAssigneeId === 'all' ? undefined : assignedUser?.name
    };

    onChange([...items, newItem]);
    setNewText('');
  };

  const handleRemoveItem = (id: string) => {
    onChange(items.filter(item => item.id !== id));
  };

  const handleUpdateItemAssignee = (itemId: string, assigneeId: string) => {
    const assignedUser = assignees.find(a => a.id === assigneeId);
    onChange(
      items.map(it => {
        if (it.id !== itemId) return it;
        return {
          ...it,
          assignedToId: assigneeId === 'all' ? undefined : assigneeId,
          assignedToName: assigneeId === 'all' ? undefined : assignedUser?.name
        };
      })
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
          <ListChecks className="h-4 w-4 text-[#CC9630]" />
          <span>Key Points / Checklist (Optional)</span>
        </label>
        {items.length > 0 && (
          <span className="text-[11px] font-bold text-amber-900 bg-amber-100/90 px-2.5 py-0.5 rounded-full border border-amber-300">
            {items.length} {items.length === 1 ? 'Key Point' : 'Key Points'}
          </span>
        )}
      </div>

      {/* Input row to add new key point */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          placeholder="e.g. Design landing banner, Setup API, Testing..."
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddItem();
            }
          }}
          className="flex-1 h-10 px-3 bg-white/70 hover:bg-white/90 focus:bg-white text-xs font-medium text-gray-900 border border-gray-300/80 focus:ring-2 focus:ring-amber-500/30 rounded-xl transition-all"
        />

        {/* If multiple assignees selected, allow tagging a specific member for this key point */}
        {assignees.length > 1 && (
          <select
            value={selectedAssigneeId}
            onChange={(e) => setSelectedAssigneeId(e.target.value)}
            className="h-10 px-2.5 bg-white/70 hover:bg-white/90 text-xs font-semibold text-gray-700 border border-gray-300/80 rounded-xl focus:ring-2 focus:ring-amber-500/30 cursor-pointer sm:w-44"
          >
            <option value="all">Assign To: Anyone / All</option>
            {assignees.map(a => (
              <option key={a.id} value={a.id}>
                For: {a.name}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={() => handleAddItem()}
          disabled={!newText.trim()}
          className="h-10 px-4 bg-[#CC9630] hover:bg-[#B3832A] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Point</span>
        </button>
      </div>

      {/* List of added key points */}
      {items.length > 0 && (
        <div className="space-y-1.5 bg-amber-50/40 p-3 rounded-2xl border border-amber-200/60 max-h-48 overflow-y-auto">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 p-2 bg-white rounded-xl border border-amber-200/50 shadow-2xs text-xs group"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="w-5 h-5 rounded-md bg-amber-100 text-amber-900 font-bold text-[10px] flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <span className="font-medium text-gray-800 truncate">{item.text}</span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {assignees.length > 1 && (
                  <select
                    value={item.assignedToId || 'all'}
                    onChange={(e) => handleUpdateItemAssignee(item.id, e.target.value)}
                    className="h-7 text-[10px] font-bold px-2 rounded-lg bg-gray-50 border border-gray-200 text-gray-700 cursor-pointer hover:bg-gray-100"
                  >
                    <option value="all">Anyone / Shared</option>
                    {assignees.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}
                {item.assignedToName && assignees.length <= 1 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 flex items-center gap-1">
                    <User className="h-2.5 w-2.5" /> {item.assignedToName}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleRemoveItem(item.id)}
                  className="h-6 w-6 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-all cursor-pointer"
                  title="Remove Key Point"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * TaskChecklistInteractiveView: Interactive checklist shown in TaskTimerRow / View Details
 * Allows assignees to check / tick off items live!
 */
export function TaskChecklistInteractiveView({
  taskId,
  initialItems = [],
  currentUserId,
  currentUserName,
  isReadOnly = false,
  onUpdate
}: {
  taskId: string;
  initialItems: TaskChecklistItem[];
  currentUserId?: string;
  currentUserName?: string;
  isReadOnly?: boolean;
  onUpdate?: (updatedTask?: any) => void;
}) {
  const [items, setItems] = useState<TaskChecklistItem[]>(initialItems);
  const [loadingItemId, setLoadingItemId] = useState<string | null>(null);

  React.useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  if (!items || items.length === 0) return null;

  const completedCount = items.filter(it => it.completed).length;
  const progressPercent = Math.round((completedCount / items.length) * 100);

  const handleToggleItem = async (itemId: string) => {
    if (isReadOnly) return;
    setLoadingItemId(itemId);

    // Optimistic UI update
    const previousItems = [...items];
    const updated = items.map(it => {
      if (it.id !== itemId) return it;
      const willBeCompleted = !it.completed;
      return {
        ...it,
        completed: willBeCompleted,
        completedByName: willBeCompleted ? (currentUserName || 'Member') : undefined,
        completedById: willBeCompleted ? currentUserId : undefined,
        completedAt: willBeCompleted ? new Date().toISOString() : undefined
      };
    });
    setItems(updated);

    try {
      const res = await fetch(`/api/tasks/${taskId}/checklist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'TOGGLE',
          itemId
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update checklist item');

      if (data.checklist) {
        setItems(data.checklist);
      }
      if (onUpdate && data.task) {
        onUpdate(data.task);
      }
    } catch (err: any) {
      console.error(err);
      // Revert optimistic update
      setItems(previousItems);
      alert(err.message || 'Failed to toggle checklist item');
    } finally {
      setLoadingItemId(null);
    }
  };

  return (
    <div className="bg-gradient-to-r from-amber-50/70 via-amber-50/30 to-white border border-amber-200/80 rounded-2xl p-5 shadow-xs space-y-3">
      {/* Header with Progress */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-[#CC9630]" />
          <h4 className="text-xs font-black uppercase tracking-wider text-[#A47148]">
            Key Points & Checklist
          </h4>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-gray-700">
            {completedCount} / {items.length} Done ({progressPercent}%)
          </span>
          {completedCount === items.length && items.length > 0 && (
            <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
              <CheckCircle2 className="h-3 w-3" /> All Done!
            </span>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-2 w-full bg-amber-100 rounded-full overflow-hidden">
        <div 
          className="h-full bg-[#CC9630] transition-all duration-300 rounded-full"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Checklist items */}
      <div className="space-y-1.5 pt-1">
        {items.map((it) => {
          const isLoading = loadingItemId === it.id;
          return (
            <div
              key={it.id}
              onClick={() => !isLoading && handleToggleItem(it.id)}
              className={cn(
                "flex items-start justify-between gap-3 p-3 rounded-xl border transition-all select-none",
                isReadOnly ? "cursor-default" : "cursor-pointer",
                it.completed
                  ? "bg-emerald-50/50 border-emerald-200/70"
                  : "bg-white hover:bg-amber-50/30 border-gray-200/80"
              )}
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  disabled={isReadOnly || isLoading}
                  className="mt-0.5 shrink-0 focus:outline-none"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleItem(it.id);
                  }}
                >
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 text-[#CC9630] animate-spin" />
                  ) : it.completed ? (
                    <CheckSquare className="h-4 w-4 text-emerald-600 fill-emerald-100" />
                  ) : (
                    <Square className="h-4 w-4 text-gray-400 hover:text-[#CC9630]" />
                  )}
                </button>
                <div className="min-w-0">
                  <p className={cn(
                    "text-xs font-semibold leading-relaxed",
                    it.completed ? "text-emerald-900 line-through decoration-emerald-500/70" : "text-gray-900"
                  )}>
                    {it.text}
                  </p>
                  {it.completed && it.completedByName && (
                    <span className="text-[10px] text-emerald-700 font-medium block mt-0.5">
                      ✓ Completed by {it.completedByName} {it.completedAt ? `at ${format(new Date(it.completedAt), 'hh:mm a, dd MMM')}` : ''}
                    </span>
                  )}
                </div>
              </div>

              {it.assignedToName && (
                <span className={cn(
                  "text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 border flex items-center gap-1",
                  it.completed
                    ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                    : "bg-blue-50 text-blue-800 border-blue-200"
                )}>
                  <User className="h-2.5 w-2.5" />
                  <span>{it.assignedToName}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

