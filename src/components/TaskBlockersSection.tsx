'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { 
  AlertTriangle, 
  Link2, 
  UserPlus, 
  Search, 
  Plus, 
  Check, 
  RotateCcw, 
  MessageSquare, 
  ShieldAlert, 
  Trash2, 
  CheckCircle2, 
  Clock, 
  User, 
  X,
  Loader2,
  ChevronDown,
  Mail
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useTheme } from '@/lib/theme';

export interface TaskBlocker {
  id: string;
  type: 'BLOCKER' | 'DEPENDENCY';
  taggedUserId: string;
  taggedUserName: string;
  taggedUserEmail?: string | null;
  taggedUserRole?: string;
  taggedUserDepartment?: string;
  taggedUserAvatar?: string | null;
  isExternal?: boolean;
  reason: string;
  status: 'OPEN' | 'RESOLVED';
  createdAt: string;
  createdById: string;
  createdByName: string;
  resolvedAt?: string | null;
  resolvedById?: string | null;
  resolvedByName?: string | null;
}

export function parseBlockersFromDesc(desc: string = ''): TaskBlocker[] {
  if (!desc) return [];
  const match = desc.match(/BLOCKERS_DATA:([A-Za-z0-9+/=]+)/);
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
  } catch (err) {
    return [];
  }
}

interface TaskBlockersSectionProps {
  task: {
    id: string;
    title?: string;
    description?: string;
    assignedToId?: string | null;
    assignedTo?: { id: string; name: string } | null;
  };
  effectiveReadOnly?: boolean;
  currentUserId?: string;
  onUpdate?: (updatedTask?: any) => void;
}

export function TaskBlockersSection({
  task,
  effectiveReadOnly = false,
  currentUserId,
  onUpdate
}: TaskBlockersSectionProps) {
  const { isSimple } = useTheme();

  const [blockers, setBlockers] = useState<TaskBlocker[]>(() => parseBlockersFromDesc(task.description || ''));
  const [portalUsers, setPortalUsers] = useState<any[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);

  // Form State
  const [isAdding, setIsAdding] = useState(false);
  const [blockerType, setBlockerType] = useState<'BLOCKER' | 'DEPENDENCY'>('BLOCKER');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [customEmail, setCustomEmail] = useState<string>('');
  const [userSearchQuery, setUserSearchQuery] = useState<string>('');
  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingActionId, setLoadingActionId] = useState<string | null>(null);

  // Sync when task.description changes from parent/API
  useEffect(() => {
    setBlockers(parseBlockersFromDesc(task.description || ''));
  }, [task.description]);

  // Fetch all active portal users for tagging
  useEffect(() => {
    let isMounted = true;
    const fetchUsers = async () => {
      setIsLoadingUsers(true);
      try {
        const res = await fetch('/api/users');
        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.users) {
            setPortalUsers(data.users);
          }
        }
      } catch (err) {
        console.error('Failed to load portal users for tagging:', err);
      } finally {
        if (isMounted) setIsLoadingUsers(false);
      }
    };
    fetchUsers();
    return () => { isMounted = false; };
  }, []);

  const openBlockers = useMemo(() => blockers.filter(b => b.status === 'OPEN'), [blockers]);
  const resolvedBlockers = useMemo(() => blockers.filter(b => b.status === 'RESOLVED'), [blockers]);

  const selectedUserObj = useMemo(() => {
    return portalUsers.find(u => u.id === selectedUserId);
  }, [portalUsers, selectedUserId]);

  const filteredUsers = useMemo(() => {
    if (!userSearchQuery.trim()) return portalUsers;
    const q = userSearchQuery.toLowerCase();
    return portalUsers.filter(u => {
      const name = (u.name || '').toLowerCase();
      const dept = (u.department?.name || '').toLowerCase();
      const role = (u.role?.name || '').toLowerCase();
      const email = (u.email || '').toLowerCase();
      return name.includes(q) || dept.includes(q) || role.includes(q) || email.includes(q);
    });
  }, [portalUsers, userSearchQuery]);

  const trimmedQuery = userSearchQuery.trim();
  const isValidTypedEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedQuery);
  const exactPortalEmailMatch = useMemo(() => {
    if (!isValidTypedEmail) return null;
    return portalUsers.find((u) => (u.email || '').trim().toLowerCase() === trimmedQuery.toLowerCase()) || null;
  }, [portalUsers, trimmedQuery, isValidTypedEmail]);

  const handleAddBlocker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId && !customEmail) {
      alert('Please select a team member or enter a valid email address to tag.');
      return;
    }
    if (!reason.trim()) {
      alert('Please enter the reason / notes explaining why this blocker or dependency is added.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}/blockers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ADD',
          type: blockerType,
          taggedUserId: selectedUserId || undefined,
          taggedEmail: !selectedUserId && customEmail ? customEmail : undefined,
          reason: reason.trim()
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add blocker/dependency');

      setBlockers(data.blockers);
      setSelectedUserId('');
      setCustomEmail('');
      setReason('');
      setUserSearchQuery('');
      setIsAdding(false);
      setIsUserDropdownOpen(false);
      if (onUpdate) onUpdate(data.task);
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to add blocker/dependency');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleResolve = async (blockerId: string) => {
    setLoadingActionId(blockerId);
    try {
      const res = await fetch(`/api/tasks/${task.id}/blockers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'TOGGLE_RESOLVE',
          blockerId
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update blocker');

      setBlockers(data.blockers);
      if (onUpdate) onUpdate(data.task);
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to update blocker');
    } finally {
      setLoadingActionId(null);
    }
  };

  const handleDeleteBlocker = async (blockerId: string) => {
    if (!confirm('Are you sure you want to remove this blocker/dependency?')) return;
    setLoadingActionId(blockerId);
    try {
      const res = await fetch(`/api/tasks/${task.id}/blockers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'DELETE',
          blockerId
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete blocker');

      setBlockers(data.blockers);
      if (onUpdate) onUpdate(data.task);
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to delete blocker');
    } finally {
      setLoadingActionId(null);
    }
  };

  return (
    <div className={cn(
      "mt-5 p-5 sm:p-6 rounded-2xl border transition-all",
      isSimple
        ? "bg-[#FAF7F0] border-[#E8E5DF]"
        : "bg-white/70 backdrop-blur-xl border border-white/70 shadow-[0_10px_30px_rgba(76,63,184,0.05),inset_0_1px_3px_rgba(255,255,255,0.8)]"
    )}>
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-gray-200/70">
        <div className="flex items-center gap-3">
          <div className={cn(
            "w-10 h-10 rounded-xl flex items-center justify-center font-bold transition-all",
            openBlockers.length > 0 
              ? "bg-rose-500/15 text-rose-700 border border-rose-300"
              : "bg-amber-500/15 text-amber-800 border border-amber-300/60"
          )}>
            {openBlockers.length > 0 ? (
              <ShieldAlert className="w-5 h-5 animate-pulse text-rose-600" />
            ) : (
              <Link2 className="w-5 h-5 text-amber-700" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-xs font-black text-gray-900 uppercase tracking-widest flex items-center gap-1.5">
                <span>Task Dependency & Blocker</span>
              </h4>
              {openBlockers.length > 0 ? (
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-600 animate-ping"></span>
                  {openBlockers.length} Active {openBlockers.length === 1 ? 'Blocker / Dependency' : 'Blockers / Dependencies'}
                </span>
              ) : blockers.length > 0 ? (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" /> All Resolved
                </span>
              ) : (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200">
                  None Active
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Tag any team member across the portal & document reasons if this task is stuck or dependent
            </p>
          </div>
        </div>

        {!effectiveReadOnly && !isAdding && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setIsAdding(true);
              setIsUserDropdownOpen(false);
            }}
            className="h-9 px-3.5 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1.5 shadow-sm transition-transform active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Dependency / Blocker</span>
          </Button>
        )}
      </div>

      {/* Adding Form */}
      {isAdding && !effectiveReadOnly && (
        <form onSubmit={handleAddBlocker} className="mt-4 p-4 sm:p-5 rounded-2xl bg-amber-50/60 border border-amber-300/80 shadow-xs animate-in fade-in zoom-in-95 duration-200">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-amber-200/80">
            <span className="text-xs font-black uppercase tracking-wider text-amber-950 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-amber-700" />
              <span>Tag Team Member & Specify Blocker Reason</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setIsAdding(false);
                setSelectedUserId('');
                setCustomEmail('');
                setReason('');
                setUserSearchQuery('');
                setIsUserDropdownOpen(false);
              }}
              className="text-gray-400 hover:text-gray-700 p-1 rounded-lg hover:bg-amber-100/60 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 1. Type Toggle: Blocker vs Dependency */}
          <div className="mb-4">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-gray-700 block mb-1.5">
              Select Classification *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setBlockerType('BLOCKER')}
                className={cn(
                  "p-3 rounded-xl border-2 text-left flex items-start gap-2.5 transition-all cursor-pointer",
                  blockerType === 'BLOCKER'
                    ? "bg-rose-50 border-rose-500 text-rose-950 shadow-xs ring-2 ring-rose-300/50"
                    : "bg-white border-gray-200 text-gray-700 hover:bg-gray-50"
                )}
              >
                <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center font-bold text-sm shrink-0">
                  🛑
                </div>
                <div>
                  <span className="font-extrabold text-xs block text-rose-900">Task Blocker</span>
                  <span className="text-[11px] text-gray-600 block leading-tight mt-0.5">
                    Work cannot proceed until this member resolves their part
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setBlockerType('DEPENDENCY')}
                className={cn(
                  "p-3 rounded-xl border-2 text-left flex items-start gap-2.5 transition-all cursor-pointer",
                  blockerType === 'DEPENDENCY'
                    ? "bg-amber-50 border-amber-500 text-amber-950 shadow-xs ring-2 ring-amber-300/50"
                    : "bg-white border-gray-200 text-gray-700 hover:bg-gray-50"
                )}
              >
                <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-sm shrink-0">
                  🔗
                </div>
                <div>
                  <span className="font-extrabold text-xs block text-amber-900">Dependency</span>
                  <span className="text-[11px] text-gray-600 block leading-tight mt-0.5">
                    Waiting for input, asset, review, or approval from this member
                  </span>
                </div>
              </button>
            </div>
          </div>

          {/* 2. Tag Member Picker (Portal Profiles OR Custom Email ID) */}
          <div className="mb-4">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-gray-700 block mb-1.5">
              Tag Team Member or Enter Email ID *
            </label>

            {/* Selected User or Custom Email Display Card */}
            {selectedUserObj ? (
              <div className="flex items-center justify-between p-2.5 px-3 rounded-xl bg-white border-2 border-emerald-500 shadow-xs mb-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {selectedUserObj.avatarUrl ? (
                    <img 
                      src={selectedUserObj.avatarUrl} 
                      alt={selectedUserObj.name} 
                      className="w-8 h-8 rounded-full object-cover border border-emerald-300 shrink-0" 
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 font-black text-xs flex items-center justify-center border border-emerald-300 shrink-0">
                      {selectedUserObj.name.substring(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-black text-gray-900 truncate">{selectedUserObj.name}</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800">
                        {selectedUserObj.role?.name || 'Member'}
                      </span>
                    </div>
                    <span className="text-[11px] text-gray-500 truncate block">
                      {selectedUserObj.department?.name ? `${selectedUserObj.department.name} Department` : selectedUserObj.email}
                      {selectedUserObj.email ? ` • ${selectedUserObj.email}` : ''}
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedUserId('');
                    setCustomEmail('');
                    setIsUserDropdownOpen(true);
                  }}
                  className="h-7 text-xs font-bold text-gray-500 hover:text-rose-600 hover:bg-rose-50"
                >
                  Change
                </Button>
              </div>
            ) : customEmail ? (
              <div className="flex items-center justify-between p-2.5 px-3 rounded-xl bg-white border-2 border-amber-500 shadow-xs mb-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-800 font-black text-xs flex items-center justify-center border border-amber-300 shrink-0">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-black text-gray-900 truncate">{customEmail}</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-900">
                        Custom Email
                      </span>
                    </div>
                    <span className="text-[11px] text-gray-500 truncate block">
                      Outlook notification will be sent directly to this email ID
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setCustomEmail('');
                    setIsUserDropdownOpen(true);
                  }}
                  className="h-7 text-xs font-bold text-gray-500 hover:text-rose-600 hover:bg-rose-50"
                >
                  Change
                </Button>
              </div>
            ) : null}

            {/* Search Input & Dropdown */}
            {((!selectedUserObj && !customEmail) || isUserDropdownOpen) && (
              <div className="relative">
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearchQuery}
                    onChange={(e) => {
                      setUserSearchQuery(e.target.value);
                      setIsUserDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && isValidTypedEmail && !exactPortalEmailMatch && filteredUsers.length === 0) {
                        e.preventDefault();
                        setSelectedUserId('');
                        setCustomEmail(trimmedQuery.toLowerCase());
                        setIsUserDropdownOpen(false);
                        setUserSearchQuery('');
                      }
                    }}
                    onFocus={() => setIsUserDropdownOpen(true)}
                    placeholder="Search portal member OR type any email ID (e.g. name@mangotreetechnology.com)..."
                    className="w-full h-10 pl-9 pr-8 text-xs font-semibold rounded-xl bg-white border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-xs"
                  />
                  {userSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setUserSearchQuery('')}
                      className="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-600 p-0.5"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Dropdown Menu */}
                {isUserDropdownOpen && (
                  <div className="absolute z-20 left-0 right-0 mt-1.5 max-h-56 overflow-y-auto rounded-xl bg-white border border-gray-200 shadow-xl p-1 divide-y divide-gray-100 animate-in fade-in slide-in-from-top-1">
                    {isValidTypedEmail && !exactPortalEmailMatch && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUserId('');
                          setCustomEmail(trimmedQuery.toLowerCase());
                          setIsUserDropdownOpen(false);
                          setUserSearchQuery('');
                        }}
                        className="w-full text-left p-2.5 rounded-lg flex items-center justify-between bg-amber-50/80 hover:bg-amber-100 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-full bg-amber-600 text-white flex items-center justify-center shrink-0">
                            <Mail className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <span className="text-xs font-black text-amber-950 block truncate">
                              Tag email: {trimmedQuery.toLowerCase()}
                            </span>
                            <span className="text-[10px] text-amber-800 block truncate">
                              No portal profile needed • Sends Outlook alert directly
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-600 text-white shrink-0">
                          Use Email
                        </span>
                      </button>
                    )}

                    {isLoadingUsers ? (
                      <div className="p-3 text-center text-xs text-gray-400 flex items-center justify-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading portal profiles...
                      </div>
                    ) : filteredUsers.length === 0 ? (
                      !isValidTypedEmail && (
                        <div className="p-3 text-center text-xs text-gray-500">
                          No matching portal profile for &quot;{userSearchQuery}&quot;. Enter a valid email address (e.g. name@company.com) to tag directly.
                        </div>
                      )
                    ) : (
                      filteredUsers.map((u: any) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setCustomEmail('');
                            setSelectedUserId(u.id);
                            setIsUserDropdownOpen(false);
                            setUserSearchQuery('');
                          }}
                          className={cn(
                            "w-full text-left p-2 rounded-lg flex items-center justify-between hover:bg-amber-50 transition-colors cursor-pointer",
                            selectedUserId === u.id ? "bg-amber-100/80 font-bold" : ""
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {u.avatarUrl ? (
                              <img src={u.avatarUrl} alt={u.name} className="w-7 h-7 rounded-full object-cover shrink-0" />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-amber-200 text-amber-900 font-black text-[11px] flex items-center justify-center shrink-0">
                                {u.name.substring(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-gray-900 block truncate">{u.name}</span>
                              <span className="text-[10px] text-gray-500 block truncate">
                                {u.department?.name || 'General'} {u.role?.name ? `• ${u.role.name}` : ''}{u.email ? ` • ${u.email}` : ''}
                              </span>
                            </div>
                          </div>
                          {selectedUserId === u.id && (
                            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3. Reason & Notes Textarea */}
          <div className="mb-4">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-gray-700 block mb-1.5">
              Reason & Notes (Why is this a blocker / dependency?) *
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Waiting for API documentation from Alfaaz, Design team needs to approve final assets, Client feedback pending..."
              className="w-full p-3 text-xs sm:text-sm font-medium rounded-xl bg-white border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-xs resize-none"
            />
          </div>

          {/* Form Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-amber-200/80">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setIsAdding(false);
                setSelectedUserId('');
                setCustomEmail('');
                setReason('');
                setUserSearchQuery('');
                setIsUserDropdownOpen(false);
              }}
              className="h-9 px-4 rounded-xl text-xs font-bold border-gray-300 text-gray-700 hover:bg-gray-100"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting || (!selectedUserId && !customEmail) || !reason.trim()}
              className="h-9 px-5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Save {blockerType === 'BLOCKER' ? 'Blocker' : 'Dependency'}</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}

      {/* List of Blockers & Dependencies */}
      <div className="mt-4 space-y-3">
        {blockers.length === 0 ? (
          <div className="py-6 px-4 text-center rounded-xl border border-dashed border-gray-300 bg-gray-50/50">
            <Link2 className="w-6 h-6 text-gray-300 mx-auto mb-1.5" />
            <p className="text-xs font-bold text-gray-600">No blockers or dependencies recorded</p>
            <p className="text-[11px] text-gray-400 mt-0.5">
              If work on this task is stuck or dependent on another team member, tag them using the button above.
            </p>
          </div>
        ) : (
          blockers.map((b) => {
            const isBlocker = b.type === 'BLOCKER';
            const isOpen = b.status === 'OPEN';
            const isLoading = loadingActionId === b.id;

            return (
              <div
                key={b.id}
                className={cn(
                  "p-4 rounded-xl border transition-all",
                  isOpen
                    ? isBlocker 
                      ? "bg-rose-50/50 border-rose-200/90 shadow-xs" 
                      : "bg-amber-50/50 border-amber-200/90 shadow-xs"
                    : "bg-gray-50/70 border-gray-200 opacity-80"
                )}
              >
                {/* Header Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      "text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full flex items-center gap-1",
                      isBlocker 
                        ? "bg-rose-100 text-rose-800 border border-rose-300" 
                        : "bg-amber-100 text-amber-900 border border-amber-300"
                    )}>
                      {isBlocker ? '🛑 Blocker' : '🔗 Dependency'}
                    </span>

                    <span className={cn(
                      "text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1",
                      isOpen
                        ? "bg-red-50 text-red-700 border border-red-200"
                        : "bg-emerald-100 text-emerald-800 border border-emerald-300"
                    )}>
                      {isOpen ? (
                        <>
                          <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-ping"></span>
                          <span>Active</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>Resolved</span>
                        </>
                      )}
                    </span>
                  </div>

                  <span className="text-[10px] font-semibold text-gray-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>Added {format(new Date(b.createdAt), 'dd MMM yyyy, hh:mm a')} by {b.createdByName}</span>
                  </span>
                </div>

                {/* Tagged Member Info & Reason */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start my-2">
                  {/* Tagged User Card */}
                  <div className="md:col-span-4 p-2.5 rounded-lg bg-white border border-gray-200/80 shadow-2xs flex items-center gap-2.5">
                    {b.taggedUserAvatar ? (
                      <img src={b.taggedUserAvatar} alt={b.taggedUserName} className="w-8 h-8 rounded-full object-cover shrink-0 border border-gray-200" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-900 font-black text-xs flex items-center justify-center shrink-0 border border-amber-300">
                        {b.taggedUserName.substring(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="text-xs font-black text-gray-900 block truncate">{b.taggedUserName}</span>
                      <span className="text-[10px] font-bold text-gray-500 block truncate">
                        {b.isExternal ? 'Custom Email • External' : `${b.taggedUserDepartment || 'General'}${b.taggedUserRole ? ` • ${b.taggedUserRole}` : ''}`}
                      </span>
                      {b.taggedUserEmail && b.taggedUserEmail.toLowerCase() !== b.taggedUserName.toLowerCase() && (
                        <span className="text-[10px] text-amber-800 font-semibold block truncate">
                          {b.taggedUserEmail}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Notes / Reason Box */}
                  <div className="md:col-span-8 p-3 rounded-lg bg-white/90 border border-gray-200/80">
                    <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-gray-500 mb-1">
                      <MessageSquare className="w-3 h-3 text-amber-600" />
                      <span>Reason & Blocker Notes</span>
                    </div>
                    <p className="text-xs font-medium text-gray-800 whitespace-pre-wrap leading-relaxed">
                      &quot;{b.reason}&quot;
                    </p>
                  </div>
                </div>

                {/* Resolution Meta & Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 mt-2 border-t border-gray-200/60">
                  <div className="text-[11px] font-semibold text-gray-500">
                    {!isOpen && b.resolvedAt && (
                      <span className="text-emerald-700 font-bold flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        Resolved on {format(new Date(b.resolvedAt), 'dd MMM yyyy, hh:mm a')} {b.resolvedByName ? `by ${b.resolvedByName}` : ''}
                      </span>
                    )}
                  </div>

                  {!effectiveReadOnly && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleToggleResolve(b.id)}
                        disabled={isLoading}
                        className={cn(
                          "h-7 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all",
                          isOpen 
                            ? "bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100" 
                            : "bg-gray-100 text-gray-700 border-gray-300 hover:bg-gray-200"
                        )}
                      >
                        {isLoading ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : isOpen ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>Mark Resolved</span>
                          </>
                        ) : (
                          <>
                            <RotateCcw className="w-3 h-3 text-gray-500" />
                            <span>Reopen</span>
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => handleDeleteBlocker(b.id)}
                        disabled={isLoading}
                        className="h-7 w-7 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                        title="Delete Blocker"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
