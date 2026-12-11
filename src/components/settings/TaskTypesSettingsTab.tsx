'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Building2,
  ListChecks,
  Plus,
  RotateCcw,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface DepartmentTaskTypeItem {
  departmentId: string;
  departmentName: string;
  taskTypes: string[];
  defaultTaskTypes: string[];
  isCustomized: boolean;
  updatedByName: string | null;
  updatedAt: string | null;
}

interface TaskTypesSettingsTabProps {
  initialDepartments?: DepartmentTaskTypeItem[];
}

export default function TaskTypesSettingsTab({ initialDepartments = [] }: TaskTypesSettingsTabProps) {
  const router = useRouter();
  const [departments, setDepartments] = useState<DepartmentTaskTypeItem[]>(initialDepartments);
  const [selectedDeptId, setSelectedDeptId] = useState<string>(
    () => initialDepartments[0]?.departmentId || ''
  );
  const [newTaskType, setNewTaskType] = useState('');
  const [loading, setLoading] = useState(initialDepartments.length === 0);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadTaskTypes = useCallback(async () => {
    if (initialDepartments.length === 0) {
      setLoading(true);
    }
    try {
      const res = await fetch('/api/settings/task-types', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load task types');
      }
      const list: DepartmentTaskTypeItem[] = Array.isArray(data.departments) ? data.departments : [];
      setDepartments(list);
      setSelectedDeptId((prev) => {
        if (prev && list.some((d) => d.departmentId === prev)) return prev;
        return list[0]?.departmentId || '';
      });
    } catch (err: unknown) {
      if (initialDepartments.length === 0) {
        const message = err instanceof Error ? err.message : 'Failed to load task types';
        setFeedback({ type: 'error', message });
      }
    } finally {
      setLoading(false);
    }
  }, [initialDepartments.length]);

  useEffect(() => {
    loadTaskTypes();
  }, [loadTaskTypes]);

  const activeDept = departments.find((d) => d.departmentId === selectedDeptId) || departments[0] || null;

  const persistTaskTypes = async (departmentId: string, nextList: string[], successMsg: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/settings/task-types', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ departmentId, taskTypes: nextList }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update task types');
      }
      if (data.config) {
        setDepartments((prev) =>
          prev.map((d) => (d.departmentId === departmentId ? data.config : d))
        );
      }
      setFeedback({ type: 'success', message: successMsg });
      router.refresh();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update task types';
      setFeedback({ type: 'error', message });
    } finally {
      setSaving(false);
    }
  };

  const handleAddTaskType = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeDept || saving) return;

    const cleaned = newTaskType.replace(/\s+/g, ' ').trim();
    if (!cleaned) {
      setFeedback({ type: 'error', message: 'Please enter a task type name.' });
      return;
    }
    if (cleaned.toLowerCase() === 'custom') {
      setFeedback({ type: 'error', message: '"Custom" is already built into the dropdown automatically.' });
      return;
    }
    if (activeDept.taskTypes.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      setFeedback({ type: 'error', message: `"${cleaned}" already exists in ${activeDept.departmentName}.` });
      return;
    }

    const nextList = [...activeDept.taskTypes, cleaned];
    setNewTaskType('');
    await persistTaskTypes(
      activeDept.departmentId,
      nextList,
      `Added "${cleaned}" to ${activeDept.departmentName}.`
    );
  };

  const handleRemoveTaskType = async (valueToRemove: string) => {
    if (!activeDept || saving) return;
    const nextList = activeDept.taskTypes.filter((t) => t !== valueToRemove);
    await persistTaskTypes(
      activeDept.departmentId,
      nextList,
      `Removed "${valueToRemove}" from ${activeDept.departmentName}.`
    );
  };

  const handleResetDefaults = async () => {
    if (!activeDept || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/settings/task-types?departmentId=${encodeURIComponent(activeDept.departmentId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to reset defaults');
      }
      if (data.config) {
        setDepartments((prev) =>
          prev.map((d) => (d.departmentId === activeDept.departmentId ? data.config : d))
        );
      }
      setFeedback({ type: 'success', message: `Restored default task types for ${activeDept.departmentName}.` });
      router.refresh();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to reset defaults';
      setFeedback({ type: 'error', message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="glass-card-static border-0 rounded-2xl overflow-hidden shadow-lg bg-white/80 backdrop-blur-xl">
      <CardHeader className="border-b border-gray-100 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg font-black text-gray-900 flex items-center gap-2">
              <ListChecks className="h-5 w-5 text-[#CC9630]" />
              <span>Department Task Type Dropdown Values</span>
            </CardTitle>
            <p className="text-xs text-gray-600 font-medium mt-1">
              Add or remove Task Type dropdown options shown in Assign Task &amp; Edit Task for each department.
            </p>
          </div>
          {saving && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Saving...
            </span>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-6 space-y-6">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs font-bold text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin text-[#CC9630]" />
            Loading department task types...
          </div>
        ) : departments.length === 0 ? (
          <div className="space-y-3">
            {feedback && (
              <div
                className={cn(
                  'flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold border',
                  feedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                )}
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{feedback.message}</span>
              </div>
            )}
            <div className="py-12 text-center text-xs font-semibold text-gray-500 bg-gray-50/70 rounded-2xl border border-dashed border-gray-200">
              No accessible departments found for your role.
            </div>
          </div>
        ) : (
          <>
            {/* Department Selector Buttons */}
            <div className="space-y-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500 block">
                Select Department
              </span>
              <div className="flex flex-wrap gap-2">
                {departments.map((dept) => {
                  const isSelected = activeDept?.departmentId === dept.departmentId;
                  return (
                    <button
                      key={dept.departmentId}
                      type="button"
                      onClick={() => {
                        setSelectedDeptId(dept.departmentId);
                        setFeedback(null);
                        setNewTaskType('');
                      }}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer',
                        isSelected
                          ? 'bg-gradient-to-r from-[#FF7A18] to-[#EA580C] text-white border-transparent shadow-sm'
                          : 'bg-white text-gray-800 border-gray-200 hover:border-amber-300 hover:bg-amber-50/50'
                      )}
                    >
                      <Building2 className={cn('h-3.5 w-3.5', isSelected ? 'text-white' : 'text-[#CC9630]')} />
                      <span>{dept.departmentName}</span>
                      <span
                        className={cn(
                          'px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none',
                          isSelected ? 'bg-black/20 text-white' : 'bg-amber-100 text-amber-800'
                        )}
                      >
                        {dept.taskTypes.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {activeDept && (
              <div className="rounded-2xl border border-gray-200/80 bg-white/90 p-5 space-y-5 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
                      <span>{activeDept.departmentName} — Task Types</span>
                      {activeDept.isCustomized ? (
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          Customized
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 border border-gray-200">
                          Default
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      These options appear in the <strong>Task Type</strong> dropdown for {activeDept.departmentName}. (&ldquo;Custom&rdquo; is always included automatically.)
                    </p>
                  </div>

                  {activeDept.isCustomized && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={saving}
                      onClick={handleResetDefaults}
                      className="h-8 px-3 rounded-xl text-xs font-bold text-gray-700 border-gray-200 hover:bg-gray-100 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                      Reset to Defaults
                    </Button>
                  )}
                </div>

                {/* Add New Task Type */}
                <form onSubmit={handleAddTaskType} className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={newTaskType}
                    onChange={(e) => {
                      setNewTaskType(e.target.value);
                      if (feedback?.type === 'error') setFeedback(null);
                    }}
                    placeholder={`Add new task type for ${activeDept.departmentName}...`}
                    maxLength={80}
                    disabled={saving}
                    className="h-10 text-xs rounded-xl border-gray-200 bg-white focus-visible:ring-[#CC9630]"
                  />
                  <Button
                    type="submit"
                    disabled={saving || !newTaskType.trim()}
                    className="h-10 px-4 rounded-xl text-xs font-bold bg-[#CC9630] hover:bg-[#B3832A] text-white shrink-0 cursor-pointer"
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Add Task Type
                  </Button>
                </form>

                {feedback && (
                  <div
                    className={cn(
                      'flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold border',
                      feedback.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    )}
                  >
                    {feedback.type === 'success' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                    )}
                    <span>{feedback.message}</span>
                  </div>
                )}

                {/* Current Dropdown Values */}
                {activeDept.taskTypes.length === 0 ? (
                  <div className="py-8 text-center text-xs font-medium text-gray-500 bg-gray-50/70 rounded-xl border border-dashed border-gray-200">
                    No preset task types configured for {activeDept.departmentName}. Add one above or users will only see &ldquo;Custom&rdquo;.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {activeDept.taskTypes.map((typeName) => (
                      <div
                        key={typeName}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50/70 hover:bg-amber-50/40 hover:border-amber-200 transition-colors"
                      >
                        <span className="text-xs font-bold text-gray-800 truncate" title={typeName}>
                          {typeName}
                        </span>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleRemoveTaskType(typeName)}
                          className="p-1 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0 cursor-pointer disabled:opacity-40"
                          title={`Remove "${typeName}"`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
