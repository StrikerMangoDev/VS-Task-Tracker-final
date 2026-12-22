'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  addMonths,
  format,
  getDay,
  getDaysInMonth,
  startOfMonth,
  subMonths,
} from 'date-fns';
import {
  Bot,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  GraduationCap,
  List,
  Mail,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Star,
  Trash2,
  User,
  Video,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type {
  AutomationChecklistRecord,
  WebinarAccessScope,
  WebinarCalendarEventRecord,
  WebinarEventStatus,
  WebinarEventType,
  WebinarMailSendMode,
  WebinarSection,
  WebinarTaskOwner,
} from '@/lib/webinar-calendar';

interface PortalUserOption {
  id: string;
  name: string;
  email: string;
}

interface WebinarCalendarClientProps {
  initialEvents: WebinarCalendarEventRecord[];
  initialChecklists?: AutomationChecklistRecord[];
  initialUnseenIds?: string[];
  portalUsers?: PortalUserOption[];
  currentUserEmail?: string | null;
  canEdit: boolean;
  canTickAutomation?: boolean;
  allowedScope?: WebinarAccessScope;
  allowedSections?: WebinarSection[];
}

const DEFAULT_AUTOMATION_ITEMS = [
  'Landing page next webinar Date update',
  'Payment link (97/99) date update',
  'Whatsapp group update in landing page',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const STATUS_BADGE_STYLES: Record<WebinarEventStatus, string> = {
  SCHEDULED: 'bg-sky-100 text-sky-800 border-sky-200',
  LIVE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  COMPLETED: 'bg-slate-100 text-slate-700 border-slate-200',
  CANCELLED: 'bg-rose-100 text-rose-700 border-rose-200',
};

const TYPE_META: Record<
  WebinarEventType,
  { label: string; pillClass: string; badgeClass: string; dotClass: string }
> = {
  WEBINAR: {
    label: 'Webinar',
    pillClass: 'bg-amber-100/95 text-amber-950 border-amber-300/80 hover:bg-amber-200/80',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  ADVANCE_CLASS: {
    label: 'Advance Class',
    pillClass: 'bg-violet-100/95 text-violet-950 border-violet-300/80 hover:bg-violet-200/80',
    badgeClass: 'bg-violet-100 text-violet-900 border-violet-200',
    dotClass: 'bg-violet-600',
  },
};

function mergeTaskOwnerEmails(
  current: WebinarTaskOwner[],
  rawInput: string,
  portalUsers: PortalUserOption[]
): { owners: WebinarTaskOwner[]; invalidEmail: string | null } {
  const raw = rawInput.trim();
  if (!raw) return { owners: current, invalidEmail: null };
  const entries = raw.split(/[,\s;]+/).map((s) => s.trim()).filter(Boolean);
  const invalid = entries.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (invalid) return { owners: current, invalidEmail: invalid };
  const next = [...current];
  const seen = new Set(next.map((o) => o.email.toLowerCase()));
  for (const email of entries) {
    if (seen.has(email.toLowerCase())) continue;
    seen.add(email.toLowerCase());
    const matchedUser = portalUsers.find((u) => u.email.toLowerCase() === email.toLowerCase());
    next.push(
      matchedUser
        ? { type: 'USER', userId: matchedUser.id, name: matchedUser.name, email: matchedUser.email }
        : { type: 'EMAIL', userId: null, name: null, email }
    );
  }
  return { owners: next, invalidEmail: null };
}

function formatTimeRange(startTime?: string | null, endTime?: string | null): string {
  const fmt = (t: string) => {
    const [hStr, mStr] = t.split(':');
    const h = Number(hStr);
    const m = Number(mStr);
    if (isNaN(h) || isNaN(m)) return t;
    const ampm = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${hour12}:${String(m).padStart(2, '0')} ${ampm}`;
  };
  if (startTime && endTime) return `${fmt(startTime)} – ${fmt(endTime)}`;
  if (startTime) return fmt(startTime);
  return 'Time TBA';
}

function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDaysToDateStr(dateStr: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface ExpandedDayEntry {
  event: WebinarCalendarEventRecord;
  dayIndex: number;
  totalDays: number;
}

function expandEventDates(ev: WebinarCalendarEventRecord): Array<{ dateStr: string; dayIndex: number; totalDays: number }> {
  const start = ev.eventDate;
  const end = ev.endDate && ev.endDate >= start ? ev.endDate : start;
  const startMs = new Date(`${start}T00:00:00`).getTime();
  const endMs = new Date(`${end}T00:00:00`).getTime();
  if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) {
    return [{ dateStr: start, dayIndex: 1, totalDays: 1 }];
  }
  const diffDays = Math.min(Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1, 60);
  const res: Array<{ dateStr: string; dayIndex: number; totalDays: number }> = [];
  for (let i = 0; i < diffDays; i++) {
    res.push({
      dateStr: addDaysToDateStr(start, i),
      dayIndex: i + 1,
      totalDays: diffDays,
    });
  }
  return res;
}

function formatDateRangeLabel(ev: Pick<WebinarCalendarEventRecord, 'eventDate' | 'endDate'>): string {
  const start = new Date(`${ev.eventDate}T00:00:00`);
  if (!ev.endDate || ev.endDate <= ev.eventDate) {
    return format(start, 'dd MMM yyyy');
  }
  const end = new Date(`${ev.endDate}T00:00:00`);
  const totalDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return `${format(start, 'dd MMM')} – ${format(end, 'dd MMM yyyy')} (${totalDays} Days)`;
}

export default function WebinarCalendarClient({
  initialEvents,
  initialChecklists = [],
  initialUnseenIds = [],
  portalUsers = [],
  currentUserEmail = null,
  canEdit,
  canTickAutomation,
  allowedSections = ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'],
}: WebinarCalendarClientProps) {
  const canTick = Boolean(canTickAutomation ?? canEdit);
  const router = useRouter();
  const hasWebinar = allowedSections.includes('WEBINAR');
  const hasAdvance = allowedSections.includes('ADVANCE_CLASS');
  const hasAutomation = allowedSections.includes('AUTOMATION');
  const allowedCount = [hasWebinar, hasAdvance, hasAutomation].filter(Boolean).length;

  const [events, setEvents] = useState<WebinarCalendarEventRecord[]>(initialEvents);
  const [checklists, setChecklists] = useState<AutomationChecklistRecord[]>(initialChecklists);
  const [unseenIds, setUnseenIds] = useState<Set<string>>(() => new Set(initialUnseenIds));

  useEffect(() => {
    setUnseenIds(new Set(initialUnseenIds));
  }, [initialUnseenIds]);

  useEffect(() => {
    const syncUnseen = () => {
      fetch('/api/webinar-calendar/unseen', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && Array.isArray(data.entityIds)) {
            setUnseenIds(new Set(data.entityIds));
          }
        })
        .catch(() => {});
    };
    const handleEvent = (e: Event) => {
      const custom = e as CustomEvent<{ count?: number }>;
      if (custom.detail?.count === undefined) {
        syncUnseen();
      }
    };
    window.addEventListener('mtt:webinar-unseen-updated', handleEvent);
    return () => window.removeEventListener('mtt:webinar-unseen-updated', handleEvent);
  }, []);

  const markEntitySeen = useCallback((entityId: string) => {
    setUnseenIds((prev) => {
      if (!prev.has(entityId)) return prev;
      const next = new Set(prev);
      next.delete(entityId);
      window.dispatchEvent(
        new CustomEvent('mtt:webinar-unseen-updated', { detail: { count: next.size } })
      );
      return next;
    });

    fetch('/api/webinar-calendar/unseen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entityId }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.entityIds)) {
          setUnseenIds(new Set(data.entityIds));
          window.dispatchEvent(
            new CustomEvent('mtt:webinar-unseen-updated', { detail: { count: data.count } })
          );
        }
      })
      .catch(() => {});
  }, []);

  const openEventDetails = useCallback(
    (ev: WebinarCalendarEventRecord) => {
      markEntitySeen(ev.id);
      setViewingEvent(ev);
    },
    [markEntitySeen]
  );

  const openChecklistModal = useCallback(
    (checklistId: string) => {
      markEntitySeen(checklistId);
      const found = checklists.find((c) => c.id === checklistId);
      setChecklistOwners(Array.isArray(found?.taskOwners) ? found.taskOwners : []);
      setChecklistPortalUserId('');
      setChecklistCustomEmail('');
      setChecklistOwnerError(null);
      setActiveChecklistId(checklistId);
    },
    [markEntitySeen, checklists]
  );
  const [viewMode, setViewMode] = useState<'CALENDAR' | 'LIST'>('CALENDAR');
  const [typeFilter, setTypeFilter] = useState<'ALL' | WebinarSection>(() => {
    if (allowedCount > 1) return 'ALL';
    if (hasWebinar) return 'WEBINAR';
    if (hasAdvance) return 'ADVANCE_CLASS';
    return 'AUTOMATION';
  });
  const [listScope, setListScope] = useState<'UPCOMING' | 'ALL'>('UPCOMING');
  const [listDateFrom, setListDateFrom] = useState<string>('');
  const [listDateTo, setListDateTo] = useState<string>('');
  const [listDatePopoverOpen, setListDatePopoverOpen] = useState(false);
  const [awaitingListEndPick, setAwaitingListEndPick] = useState(false);
  const [listPickerMonth, setListPickerMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [searchQuery, setSearchQuery] = useState('');
  const [currentMonth, setCurrentMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Add / Edit modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<WebinarCalendarEventRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formType, setFormType] = useState<WebinarSection>(
    hasWebinar ? 'WEBINAR' : hasAdvance ? 'ADVANCE_CLASS' : 'AUTOMATION'
  );
  const [formTitle, setFormTitle] = useState('Vastu');
  const [formDate, setFormDate] = useState(() => getTodayStr());
  const [formEndDate, setFormEndDate] = useState(() => addDaysToDateStr(getTodayStr(), 2));
  const [formStartTime, setFormStartTime] = useState('');
  const [formEndTime, setFormEndTime] = useState('');
  const [formTrainer, setFormTrainer] = useState('');
  const [formHostMode, setFormHostMode] = useState<'Acharya Pankaj Ji' | 'BY_TEAM_MEMBER'>('Acharya Pankaj Ji');
  const [formCustomHost, setFormCustomHost] = useState('');
  const [formLeadSourceMode, setFormLeadSourceMode] = useState<'Ad Data' | 'Old Lead'>('Ad Data');
  const [formCustomLeadSource, setFormCustomLeadSource] = useState('');
  const [formStatus, setFormStatus] = useState<WebinarEventStatus>('SCHEDULED');
  const [formLink, setFormLink] = useState('');
  const [formRecordingLink, setFormRecordingLink] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formTaskOwners, setFormTaskOwners] = useState<WebinarTaskOwner[]>([]);
  const [formSelectedPortalUserId, setFormSelectedPortalUserId] = useState('');
  const [formCustomOwnerEmail, setFormCustomOwnerEmail] = useState('');
  const [formMailSendMode, setFormMailSendMode] = useState<WebinarMailSendMode>('IMMEDIATE');
  const [formMailScheduleDate, setFormMailScheduleDate] = useState(() => getTodayStr());
  const [formMailScheduleTime, setFormMailScheduleTime] = useState('10:00');
  const [formResendMail, setFormResendMail] = useState(false);
  const [formAutoItems, setFormAutoItems] = useState<
    Array<{ key: string; label: string; isDefault: boolean; isCompleted: boolean }>
  >(() =>
    DEFAULT_AUTOMATION_ITEMS.map((label, idx) => ({
      key: `def-${idx}`,
      label,
      isDefault: true,
      isCompleted: false,
    }))
  );
  const [formAutoNewItem, setFormAutoNewItem] = useState('');

  // Detail viewer modal state
  const [viewingEvent, setViewingEvent] = useState<WebinarCalendarEventRecord | null>(null);

  // Automation checklist modal & item action state
  const [activeChecklistId, setActiveChecklistId] = useState<string | null>(null);
  const [newItemLabel, setNewItemLabel] = useState('');
  const [addingItem, setAddingItem] = useState(false);
  const [togglingItemId, setTogglingItemId] = useState<string | null>(null);
  const [resettingChecklist, setResettingChecklist] = useState(false);
  const [checklistOwners, setChecklistOwners] = useState<WebinarTaskOwner[]>([]);
  const [checklistPortalUserId, setChecklistPortalUserId] = useState('');
  const [checklistCustomEmail, setChecklistCustomEmail] = useState('');
  const [checklistOwnerError, setChecklistOwnerError] = useState<string | null>(null);
  const [savingChecklistOwners, setSavingChecklistOwners] = useState(false);

  const todayStr = getTodayStr();

  const filteredEvents = useMemo(() => {
    if (typeFilter === 'AUTOMATION') return [];
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (!allowedSections.includes(ev.eventType)) return false;
      if (typeFilter === 'WEBINAR' || typeFilter === 'ADVANCE_CLASS') {
        if (ev.eventType !== typeFilter) return false;
      }
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        (ev.trainerName || '').toLowerCase().includes(q) ||
        (ev.notes || '').toLowerCase().includes(q)
      );
    });
  }, [events, allowedSections, typeFilter, searchQuery]);

  const filteredChecklists = useMemo(() => {
    if (!hasAutomation) return [];
    if (typeFilter === 'WEBINAR' || typeFilter === 'ADVANCE_CLASS') return [];
    const q = searchQuery.trim().toLowerCase();
    return checklists.filter((cl) => {
      if (!q) return true;
      return (
        cl.title.toLowerCase().includes(q) ||
        cl.items.some((item) => item.label.toLowerCase().includes(q))
      );
    });
  }, [hasAutomation, checklists, typeFilter, searchQuery]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, ExpandedDayEntry[]>();
    for (const ev of filteredEvents) {
      for (const { dateStr, dayIndex, totalDays } of expandEventDates(ev)) {
        const list = map.get(dateStr) || [];
        list.push({ event: ev, dayIndex, totalDays });
        map.set(dateStr, list);
      }
    }
    return map;
  }, [filteredEvents]);

  const checklistsByDate = useMemo(() => {
    const map = new Map<string, AutomationChecklistRecord[]>();
    for (const cl of filteredChecklists) {
      if (!cl.targetDate) continue;
      const list = map.get(cl.targetDate) || [];
      list.push(cl);
      map.set(cl.targetDate, list);
    }
    return map;
  }, [filteredChecklists]);

  const monthKey = format(currentMonth, 'yyyy-MM');
  const monthStartStr = `${monthKey}-01`;
  const monthEndStr = `${monthKey}-${String(getDaysInMonth(currentMonth)).padStart(2, '0')}`;

  const panelEvents = useMemo<ExpandedDayEntry[]>(() => {
    if (selectedDate) {
      return eventsByDate.get(selectedDate) || [];
    }
    return filteredEvents
      .filter((ev) => {
        const endStr = ev.endDate && ev.endDate >= ev.eventDate ? ev.endDate : ev.eventDate;
        return endStr >= monthStartStr && ev.eventDate <= monthEndStr;
      })
      .map((ev) => ({
        event: ev,
        dayIndex: 1,
        totalDays: expandEventDates(ev).length,
      }));
  }, [selectedDate, eventsByDate, filteredEvents, monthStartStr, monthEndStr]);

  const panelChecklists = useMemo(() => {
    if (selectedDate) {
      return checklistsByDate.get(selectedDate) || [];
    }
    return filteredChecklists.filter(
      (cl) => cl.targetDate && cl.targetDate >= monthStartStr && cl.targetDate <= monthEndStr
    );
  }, [selectedDate, checklistsByDate, filteredChecklists, monthStartStr, monthEndStr]);

  const listRows = useMemo(() => {
    type Row =
      | { kind: 'EVENT'; sortDate: string; sortTime: string; event: WebinarCalendarEventRecord }
      | { kind: 'AUTOMATION'; sortDate: string; sortTime: string; checklist: AutomationChecklistRecord };

    const hasDateFilter = Boolean(listDateFrom || listDateTo);
    const rows: Row[] = [];
    for (const ev of filteredEvents) {
      const effectiveEnd = ev.endDate && ev.endDate >= ev.eventDate ? ev.endDate : ev.eventDate;
      if (!hasDateFilter && listScope === 'UPCOMING' && (effectiveEnd < todayStr || ev.status === 'CANCELLED')) {
        continue;
      }
      if (listDateFrom && effectiveEnd < listDateFrom) continue;
      if (listDateTo && ev.eventDate > listDateTo) continue;
      rows.push({
        kind: 'EVENT',
        sortDate: ev.eventDate,
        sortTime: ev.startTime || '99:99',
        event: ev,
      });
    }
    for (const cl of filteredChecklists) {
      if (!cl.targetDate) continue;
      if (!hasDateFilter && listScope === 'UPCOMING' && cl.targetDate < todayStr) {
        continue;
      }
      if (listDateFrom && cl.targetDate < listDateFrom) continue;
      if (listDateTo && cl.targetDate > listDateTo) continue;
      rows.push({
        kind: 'AUTOMATION',
        sortDate: cl.targetDate,
        sortTime: cl.scheduledTime || '14:00',
        checklist: cl,
      });
    }
    return rows.sort((a, b) =>
      a.sortDate === b.sortDate
        ? a.sortTime.localeCompare(b.sortTime)
        : a.sortDate.localeCompare(b.sortDate)
    );
  }, [filteredEvents, filteredChecklists, listScope, listDateFrom, listDateTo, todayStr]);

  const counts = useMemo(() => {
    const webinars = hasWebinar ? events.filter((e) => e.eventType === 'WEBINAR').length : 0;
    const classes = hasAdvance ? events.filter((e) => e.eventType === 'ADVANCE_CLASS').length : 0;
    const automations = hasAutomation ? checklists.length : 0;
    return {
      total: webinars + classes + automations,
      webinars,
      classes,
      automations,
    };
  }, [events, checklists, hasWebinar, hasAdvance, hasAutomation]);

  const activeChecklist = useMemo(
    () => checklists.find((c) => c.id === activeChecklistId) || null,
    [checklists, activeChecklistId]
  );

  const accessSummaryLabel = useMemo(() => {
    const parts: string[] = [];
    if (hasWebinar) parts.push('Webinar');
    if (hasAdvance) parts.push('Advance Class');
    if (hasAutomation) parts.push('Automation');
    return parts.join(' + ') || 'Calendar';
  }, [hasWebinar, hasAdvance, hasAutomation]);

  const openCreateModal = (dateStr?: string) => {
    if (!canEdit || allowedCount === 0) return;
    const nextType: WebinarSection =
      typeFilter === 'ADVANCE_CLASS' && hasAdvance
        ? 'ADVANCE_CLASS'
        : typeFilter === 'AUTOMATION' && hasAutomation
          ? 'AUTOMATION'
          : hasWebinar
            ? 'WEBINAR'
            : hasAdvance
              ? 'ADVANCE_CLASS'
              : 'AUTOMATION';
    const startDate = dateStr || selectedDate || todayStr;
    setEditingEvent(null);
    setFormError(null);
    setFormType(nextType);
    setFormTitle(nextType === 'WEBINAR' ? 'Vastu' : '');
    setFormDate(startDate);
    setFormEndDate(nextType === 'WEBINAR' ? addDaysToDateStr(startDate, 2) : startDate);
    setFormStartTime(nextType === 'AUTOMATION' ? '14:00' : '');
    setFormEndTime('');
    setFormTrainer('');
    setFormHostMode('Acharya Pankaj Ji');
    setFormCustomHost('');
    setFormLeadSourceMode('Ad Data');
    setFormCustomLeadSource('');
    setFormStatus('SCHEDULED');
    setFormLink('');
    setFormRecordingLink('');
    setFormNotes('');
    setFormTaskOwners([]);
    setFormSelectedPortalUserId('');
    setFormCustomOwnerEmail('');
    setFormMailSendMode('IMMEDIATE');
    setFormMailScheduleDate(startDate || todayStr);
    setFormMailScheduleTime('10:00');
    setFormResendMail(false);
    setFormAutoItems(
      DEFAULT_AUTOMATION_ITEMS.map((label, idx) => ({
        key: `def-${idx}-${Date.now()}`,
        label,
        isDefault: true,
        isCompleted: false,
      }))
    );
    setFormAutoNewItem('');
    setIsModalOpen(true);
  };

  const openEditModal = (ev: WebinarCalendarEventRecord) => {
    if (!canEdit) return;
    setViewingEvent(null);
    setEditingEvent(ev);
    setFormError(null);
    setFormType(ev.eventType);
    setFormTitle(ev.title);
    setFormDate(ev.eventDate);
    setFormEndDate(
      ev.endDate && ev.endDate >= ev.eventDate
        ? ev.endDate
        : ev.eventType === 'WEBINAR'
          ? addDaysToDateStr(ev.eventDate, 2)
          : ev.eventDate
    );
    setFormStartTime(ev.startTime || '');
    setFormEndTime(ev.endTime || '');
    setFormTrainer(ev.trainerName || '');
    if (ev.eventType === 'ADVANCE_CLASS') {
      if (ev.trainerName && ev.trainerName !== 'Acharya Pankaj Ji') {
        setFormHostMode('BY_TEAM_MEMBER');
        setFormCustomHost(ev.trainerName);
      } else {
        setFormHostMode('Acharya Pankaj Ji');
        setFormCustomHost('');
      }
      setFormRecordingLink(ev.recordingLink || '');
    } else {
      setFormHostMode('Acharya Pankaj Ji');
      setFormCustomHost('');
      setFormRecordingLink('');
    }
    if (ev.eventType === 'WEBINAR' && ev.leadSource) {
      if (ev.leadSource.startsWith('Old Lead:')) {
        setFormLeadSourceMode('Old Lead');
        setFormCustomLeadSource(ev.leadSource.slice('Old Lead:'.length).trim());
      } else if (ev.leadSource === 'Old Lead') {
        setFormLeadSourceMode('Old Lead');
        setFormCustomLeadSource('');
      } else if (ev.leadSource === 'Ad Data') {
        setFormLeadSourceMode('Ad Data');
        setFormCustomLeadSource('');
      } else {
        setFormLeadSourceMode('Old Lead');
        setFormCustomLeadSource(ev.leadSource);
      }
    } else {
      setFormLeadSourceMode('Ad Data');
      setFormCustomLeadSource('');
    }
    setFormStatus(ev.status);
    setFormLink(ev.meetingLink || '');
    setFormNotes(ev.notes || '');
    setFormTaskOwners(Array.isArray(ev.taskOwners) ? ev.taskOwners : []);
    setFormSelectedPortalUserId('');
    setFormCustomOwnerEmail('');
    setFormMailSendMode(ev.mailSendMode === 'SCHEDULED' ? 'SCHEDULED' : 'IMMEDIATE');
    setFormMailScheduleDate(ev.mailScheduleDate || ev.eventDate || todayStr);
    setFormMailScheduleTime(ev.mailScheduleTime || '10:00');
    setFormResendMail(false);
    setIsModalOpen(true);
  };

  const handleAddPortalTaskOwner = (userId: string) => {
    setFormSelectedPortalUserId('');
    const found = portalUsers.find((u) => u.id === userId);
    if (!found || !found.email) return;
    const emailLower = found.email.trim().toLowerCase();
    setFormTaskOwners((prev) => {
      if (prev.some((o) => o.email.toLowerCase() === emailLower)) return prev;
      return [
        ...prev,
        {
          type: 'USER',
          userId: found.id,
          name: found.name,
          email: found.email.trim(),
        },
      ];
    });
  };

  const handleAddCustomOwnerEmail = () => {
    const merged = mergeTaskOwnerEmails(formTaskOwners, formCustomOwnerEmail, portalUsers);
    if (merged.invalidEmail) {
      setFormError(`Invalid email address: ${merged.invalidEmail}`);
      return;
    }
    setFormError(null);
    setFormTaskOwners(merged.owners);
    setFormCustomOwnerEmail('');
  };

  const handleRemoveTaskOwner = (email: string) => {
    const target = email.toLowerCase();
    setFormTaskOwners((prev) => prev.filter((o) => o.email.toLowerCase() !== target));
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setFormError(null);

    const ownerMerge = mergeTaskOwnerEmails(formTaskOwners, formCustomOwnerEmail, portalUsers);
    if (ownerMerge.invalidEmail) {
      setFormError(`Invalid task owner email: ${ownerMerge.invalidEmail}`);
      return;
    }
    const finalOwners = ownerMerge.owners;

    if (formType === 'AUTOMATION') {
      if (!formTitle.trim()) {
        setFormError('Automation checklist title is required.');
        return;
      }
      if (!formDate) {
        setFormError('Date is required.');
        return;
      }
      if (finalOwners.length > 0 && formDate < todayStr) {
        setFormError('Automation date cannot be in the past when scheduling Task Owner Outlook mail.');
        return;
      }
      if (formAutoItems.length === 0) {
        setFormError('Please keep at least one automation checklist item.');
        return;
      }
      setSaving(true);
      try {
        const res = await fetch('/api/webinar-calendar/automation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'CREATE_CHECKLIST',
            title: formTitle.trim(),
            targetDate: formDate,
            scheduledTime: formStartTime.trim() || '14:00',
            taskOwners: finalOwners,
            items: formAutoItems.map((i) => ({
              label: i.label,
              isDefault: i.isDefault,
              isCompleted: i.isCompleted,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to create automation checklist');

        setChecklists((prev) => [data.checklist, ...prev]);
        setIsModalOpen(false);
        router.refresh();
      } catch (err: unknown) {
        setFormError(err instanceof Error ? err.message : 'Failed to create automation checklist');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!formTitle.trim()) {
      setFormError(formType === 'WEBINAR' ? 'Webinar selection is required.' : 'Batch name is required.');
      return;
    }
    if (!formDate) {
      setFormError(formType === 'WEBINAR' ? 'Start date is required.' : 'Advance Class date is required.');
      return;
    }
    const resolvedEndDate =
      formType === 'WEBINAR'
        ? formEndDate && formEndDate >= formDate
          ? formEndDate
          : addDaysToDateStr(formDate, 2)
        : null;
    if (formType === 'WEBINAR' && formEndDate && formEndDate < formDate) {
      setFormError('End date cannot be earlier than start date.');
      return;
    }

    if (formType === 'ADVANCE_CLASS' && formHostMode === 'BY_TEAM_MEMBER' && !formCustomHost.trim()) {
      setFormError('Please enter team member host name.');
      return;
    }

    if (finalOwners.length > 0 && formMailSendMode === 'SCHEDULED') {
      if (!formMailScheduleDate) {
        setFormError('Please select a schedule date for Outlook mail.');
        return;
      }
      if (formMailScheduleDate < todayStr) {
        setFormError('Scheduled mail date cannot be in the past.');
        return;
      }
    }

    const resolvedTrainerName =
      formType === 'ADVANCE_CLASS'
        ? formHostMode === 'Acharya Pankaj Ji'
          ? 'Acharya Pankaj Ji'
          : formCustomHost.trim() || null
        : formTrainer.trim() || null;

    const resolvedLeadSource =
      formType === 'WEBINAR'
        ? formLeadSourceMode === 'Old Lead'
          ? formCustomLeadSource.trim()
            ? `Old Lead: ${formCustomLeadSource.trim()}`
            : 'Old Lead'
          : 'Ad Data'
        : null;

    setSaving(true);
    try {
      const payload = {
        ...(editingEvent ? { id: editingEvent.id } : {}),
        eventType: formType,
        title: formTitle.trim(),
        eventDate: formDate,
        endDate: resolvedEndDate,
        startTime: formStartTime.trim() || null,
        endTime: formEndTime.trim() || null,
        trainerName: resolvedTrainerName,
        status: formStatus,
        meetingLink: formLink.trim() || null,
        recordingLink: formType === 'ADVANCE_CLASS' ? formRecordingLink.trim() || null : null,
        leadSource: resolvedLeadSource,
        notes: formNotes.trim() || null,
        taskOwners: finalOwners,
        mailSendMode: finalOwners.length > 0 ? formMailSendMode : 'NONE',
        mailScheduleDate:
          finalOwners.length > 0 && formMailSendMode === 'SCHEDULED' ? formMailScheduleDate : null,
        mailScheduleTime:
          finalOwners.length > 0 && formMailSendMode === 'SCHEDULED' ? (formMailScheduleTime || '10:00') : null,
        ...(editingEvent && formResendMail ? { resendMail: true } : {}),
      };

      const res = await fetch('/api/webinar-calendar/events', {
        method: editingEvent ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save event');

      const saved: WebinarCalendarEventRecord = data.event;
      setEvents((prev) => {
        const next = editingEvent
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [...prev, saved];
        return [...next].sort((a, b) =>
          a.eventDate === b.eventDate
            ? (a.startTime || '99:99').localeCompare(b.startTime || '99:99')
            : a.eventDate.localeCompare(b.eventDate)
        );
      });
      if (Array.isArray(data.automationChecklists)) {
        setChecklists(data.automationChecklists);
      }
      setIsModalOpen(false);
      router.refresh();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save event');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEvent = async (ev: WebinarCalendarEventRecord) => {
    if (!canEdit) return;
    if (!confirm(`Delete "${ev.title}" (${ev.eventDate})?`)) return;

    try {
      const res = await fetch(`/api/webinar-calendar/events?id=${encodeURIComponent(ev.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete event');

      setEvents((prev) => prev.filter((item) => item.id !== ev.id));
      if (Array.isArray(data.automationChecklists)) {
        setChecklists(data.automationChecklists);
      }
      if (viewingEvent?.id === ev.id) setViewingEvent(null);
      router.refresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleToggleChecklistItem = async (
    checklistId: string,
    itemId: string,
    currentCompleted: boolean
  ) => {
    if (!canTick || togglingItemId === itemId) return;
    setTogglingItemId(itemId);
    try {
      const res = await fetch('/api/webinar-calendar/automation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'TOGGLE_ITEM',
          itemId,
          isCompleted: !currentCompleted,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update checklist item');

      setChecklists((prev) =>
        prev.map((c) =>
          c.id === checklistId
            ? { ...c, items: c.items.map((i) => (i.id === itemId ? data.item : i)) }
            : c
        )
      );
      router.refresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to update item');
    } finally {
      setTogglingItemId(null);
    }
  };

  const handleAddChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !activeChecklist) return;
    const label = newItemLabel.trim();
    if (!label) return;
    setAddingItem(true);
    try {
      const res = await fetch('/api/webinar-calendar/automation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ADD_ITEM',
          checklistId: activeChecklist.id,
          label,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add checklist item');

      setChecklists((prev) =>
        prev.map((c) =>
          c.id === activeChecklist.id ? { ...c, items: [...c.items, data.item] } : c
        )
      );
      setNewItemLabel('');
      router.refresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to add item');
    } finally {
      setAddingItem(false);
    }
  };

  const handleDeleteChecklistItem = async (checklistId: string, itemId: string) => {
    if (!canEdit) return;
    if (!confirm('Remove this checklist item?')) return;
    try {
      const res = await fetch(
        `/api/webinar-calendar/automation?itemId=${encodeURIComponent(itemId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove item');

      setChecklists((prev) =>
        prev.map((c) =>
          c.id === checklistId
            ? { ...c, items: c.items.filter((i) => i.id !== itemId) }
            : c
        )
      );
      router.refresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to remove item');
    }
  };

  const handleResetChecklist = async (checklist: AutomationChecklistRecord) => {
    if (!canEdit) return;
    if (!confirm(`Reset all checks in "${checklist.title}"?`)) return;
    setResettingChecklist(true);
    try {
      const res = await fetch('/api/webinar-calendar/automation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'RESET_CHECKLIST', checklistId: checklist.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reset checklist');

      setChecklists((prev) =>
        prev.map((c) =>
          c.id === checklist.id
            ? {
                ...c,
                items: c.items.map((item) => ({
                  ...item,
                  isCompleted: false,
                  checkedById: null,
                  checkedByName: null,
                  checkedAt: null,
                })),
              }
            : c
        )
      );
      router.refresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setResettingChecklist(false);
    }
  };

  const handleDeleteChecklist = async (checklist: AutomationChecklistRecord) => {
    if (!canEdit) return;
    if (!confirm(`Delete "${checklist.title}"?`)) return;
    try {
      const res = await fetch(
        `/api/webinar-calendar/automation?checklistId=${encodeURIComponent(checklist.id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete checklist');

      setChecklists((prev) => prev.filter((c) => c.id !== checklist.id));
      if (activeChecklistId === checklist.id) setActiveChecklistId(null);
      router.refresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleAddChecklistPortalOwner = (userId: string) => {
    setChecklistPortalUserId('');
    const found = portalUsers.find((u) => u.id === userId);
    if (!found || !found.email) return;
    setChecklistOwnerError(null);
    setChecklistOwners((prev) => {
      const lower = found.email.trim().toLowerCase();
      if (prev.some((o) => o.email.toLowerCase() === lower)) return prev;
      return [...prev, { type: 'USER', userId: found.id, name: found.name, email: found.email.trim() }];
    });
  };

  const handleAddChecklistCustomEmail = () => {
    const merged = mergeTaskOwnerEmails(checklistOwners, checklistCustomEmail, portalUsers);
    if (merged.invalidEmail) {
      setChecklistOwnerError(`Invalid email address: ${merged.invalidEmail}`);
      return;
    }
    setChecklistOwnerError(null);
    setChecklistOwners(merged.owners);
    setChecklistCustomEmail('');
  };

  const handleSaveChecklistOwners = async () => {
    if (!canEdit || !activeChecklist) return;
    const merged = mergeTaskOwnerEmails(checklistOwners, checklistCustomEmail, portalUsers);
    if (merged.invalidEmail) {
      setChecklistOwnerError(`Invalid email address: ${merged.invalidEmail}`);
      return;
    }
    setChecklistOwnerError(null);
    setSavingChecklistOwners(true);
    try {
      const res = await fetch('/api/webinar-calendar/automation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_TASK_OWNERS',
          checklistId: activeChecklist.id,
          taskOwners: merged.owners,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save task owners');

      setChecklistOwners(data.checklist.taskOwners || []);
      setChecklistCustomEmail('');
      setChecklists((prev) =>
        prev.map((c) => (c.id === activeChecklist.id ? data.checklist : c))
      );
      router.refresh();
    } catch (err: unknown) {
      setChecklistOwnerError(err instanceof Error ? err.message : 'Failed to save task owners');
    } finally {
      setSavingChecklistOwners(false);
    }
  };

  const daysInMonth = getDaysInMonth(currentMonth);
  const firstDayOffset = getDay(startOfMonth(currentMonth));
  const weekRows = Math.ceil((firstDayOffset + daysInMonth) / 7);
  const yearNum = currentMonth.getFullYear();
  const monthIdx = currentMonth.getMonth();

  return (
    <div
      className={
        viewMode === 'CALENDAR'
          ? 'w-full xl:h-full xl:overflow-hidden flex flex-col gap-2.5'
          : 'w-full space-y-3 pb-4'
      }
    >
      {/* Header Banner */}
      <div className="shrink-0 glass-card-static rounded-2xl p-3 sm:px-4 sm:py-3 border border-white/60">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-2xl bg-gradient-to-br from-[#DE5B49] to-[#CC9630] text-white shadow-md shrink-0">
              <CalendarDays className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-black">
                  Webinar &amp; Advance Class Calendar
                </h1>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    canEdit
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : 'bg-sky-100 text-sky-800 border-sky-200'
                  }`}
                >
                  {canEdit ? <Pencil className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {canEdit
                    ? 'Edit Access'
                    : canTick
                      ? 'View + Tick Access'
                      : 'View Only'}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-amber-50 text-amber-950 border-amber-200">
                  {accessSummaryLabel}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-black/70 font-semibold mt-0.5">
                Track upcoming Webinars (with automatic Day 1 2:00 PM Automation Checklist) and Advance Classes.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Switcher */}
            <div className="inline-flex rounded-xl bg-black/5 p-1 border border-black/10">
              <button
                type="button"
                onClick={() => setViewMode('CALENDAR')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewMode === 'CALENDAR'
                    ? 'bg-white text-black shadow-sm'
                    : 'text-black/65 hover:text-black'
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5 text-[#DE5B49]" />
                Calendar Grid
              </button>
              <button
                type="button"
                onClick={() => setViewMode('LIST')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewMode === 'LIST'
                    ? 'bg-white text-black shadow-sm'
                    : 'text-black/65 hover:text-black'
                }`}
              >
                <List className="h-3.5 w-3.5 text-[#A47148]" />
                Upcoming List
              </button>
            </div>

            {canEdit && (
              <Button
                type="button"
                onClick={() => openCreateModal(selectedDate || undefined)}
                className="rounded-xl bg-gradient-to-r from-[#DE5B49] to-[#CC9630] hover:opacity-95 text-white font-bold shadow-md cursor-pointer"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Add Session
              </Button>
            )}
          </div>
        </div>

        {/* Filters Row */}
        <div
          className={`mt-2.5 pt-2.5 border-t border-black/10 flex flex-col sm:flex-row sm:items-center gap-2.5 ${
            allowedCount > 1 ? 'justify-between' : 'justify-end'
          }`}
        >
          {allowedCount > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTypeFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  typeFilter === 'ALL'
                    ? 'bg-black text-white border-black shadow-sm'
                    : 'bg-white/75 text-black/80 border-black/10 hover:bg-white'
                }`}
              >
                All ({counts.total})
              </button>
              {hasWebinar && (
                <button
                  type="button"
                  onClick={() => setTypeFilter('WEBINAR')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    typeFilter === 'WEBINAR'
                      ? 'bg-amber-600 text-white border-amber-700 shadow-sm'
                      : 'bg-amber-50/90 text-amber-950 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <Video className="h-3.5 w-3.5" />
                  Webinar ({counts.webinars})
                </button>
              )}
              {hasAdvance && (
                <button
                  type="button"
                  onClick={() => setTypeFilter('ADVANCE_CLASS')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    typeFilter === 'ADVANCE_CLASS'
                      ? 'bg-violet-600 text-white border-violet-700 shadow-sm'
                      : 'bg-violet-50/90 text-violet-950 border-violet-200 hover:bg-violet-100'
                  }`}
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  Advance Class ({counts.classes})
                </button>
              )}
              {hasAutomation && (
                <button
                  type="button"
                  onClick={() => setTypeFilter('AUTOMATION')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    typeFilter === 'AUTOMATION'
                      ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm'
                      : 'bg-emerald-50/90 text-emerald-950 border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  <Bot className="h-3.5 w-3.5" />
                  Automation ({counts.automations})
                </button>
              )}
            </div>
          )}

          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-black/45 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, trainer..."
              className="pl-9 h-9 rounded-xl bg-white/80 border-black/15 text-xs font-semibold text-black"
            />
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {viewMode === 'CALENDAR' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_325px] gap-3.5 items-stretch">
          {/* Monthly Grid */}
          <div className="min-w-0 xl:h-full xl:overflow-hidden flex flex-col glass-card-static rounded-2xl p-3.5 border border-white/60">
            <div className="shrink-0 flex items-center justify-between mb-2">
              <h2 className="text-lg font-black text-black">
                {format(currentMonth, 'MMMM yyyy')}
              </h2>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setCurrentMonth((m) => subMonths(m, 1));
                    setSelectedDate(null);
                  }}
                  className="h-8 w-8 p-0 rounded-xl bg-white/80 border-black/15 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4 text-black" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const now = new Date();
                    setCurrentMonth(startOfMonth(now));
                    setSelectedDate(null);
                  }}
                  className="h-8 px-3 rounded-xl bg-white/80 border-black/15 text-xs font-bold text-black cursor-pointer"
                >
                  Today
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setCurrentMonth((m) => addMonths(m, 1));
                    setSelectedDate(null);
                  }}
                  className="h-8 w-8 p-0 rounded-xl bg-white/80 border-black/15 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4 text-black" />
                </Button>
              </div>
            </div>

            <div className="shrink-0 grid grid-cols-7 gap-1.5 mb-1.5">
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="text-center text-[11px] font-extrabold uppercase tracking-wide text-black/60 py-1"
                >
                  {day}
                </div>
              ))}
            </div>

            <div
              className={`flex-1 min-h-0 grid grid-cols-7 auto-rows-fr gap-1.5 ${
                weekRows >= 6 ? 'xl:grid-rows-6' : 'xl:grid-rows-5'
              }`}
            >
              {Array.from({ length: firstDayOffset }).map((_, idx) => (
                <div
                  key={`empty-${idx}`}
                  className="min-h-[76px] xl:min-h-0 rounded-xl bg-white/25 border border-black/5"
                />
              ))}

              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const dateStr = `${yearNum}-${String(monthIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                const dayEvents = eventsByDate.get(dateStr) || [];
                const dayChecklists = checklistsByDate.get(dateStr) || [];
                const totalCellEntries = dayEvents.length + dayChecklists.length;
                const isToday = dateStr === todayStr;
                const isSelected = dateStr === selectedDate;

                return (
                  <div
                    key={dateStr}
                    onClick={() =>
                      setSelectedDate((prev) => (prev === dateStr ? null : dateStr))
                    }
                    className={`group min-h-[76px] xl:min-h-0 overflow-hidden rounded-xl p-1.5 border transition-all cursor-pointer flex flex-col ${
                      isSelected
                        ? 'bg-white border-[#DE5B49] ring-2 ring-[#DE5B49]/25 shadow-sm'
                        : isToday
                          ? 'bg-amber-50/90 border-amber-400'
                          : 'bg-white/75 border-black/10 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between px-1 mb-1">
                      <span
                        className={`text-sm font-black leading-none ${
                          isToday
                            ? 'px-2 py-0.5 rounded-md bg-[#DE5B49] text-white shadow-xs'
                            : 'text-black/90'
                        }`}
                      >
                        {dayNum}
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(dateStr);
                            openCreateModal(dateStr);
                          }}
                          title="Add session on this date"
                          className="opacity-0 group-hover:opacity-100 h-5 w-5 rounded-md bg-black/10 hover:bg-[#DE5B49] hover:text-white flex items-center justify-center transition-all cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-1 flex-1 overflow-hidden">
                      {dayEvents.slice(0, 3).map(({ event: ev, dayIndex, totalDays }) => {
                        const meta = TYPE_META[ev.eventType];
                        const isUnseen = unseenIds.has(ev.id);
                        return (
                          <button
                            key={`${ev.id}-${dayIndex}`}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDate(dateStr);
                              openEventDetails(ev);
                            }}
                            title={`${meta.label}: ${ev.title}`}
                            className={`w-full text-left px-1.5 py-1 rounded-md border text-[10px] leading-tight transition-colors cursor-pointer ${
                              meta.pillClass
                            } ${ev.status === 'CANCELLED' ? 'opacity-55 line-through' : ''} ${
                              isUnseen ? 'ring-1 ring-amber-400' : ''
                            }`}
                          >
                            <div className="font-extrabold flex items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-1 truncate">
                                {isUnseen && (
                                  <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500 shrink-0" />
                                )}
                                <span>{meta.label}</span>
                              </span>
                              {totalDays > 1 && <span className="text-[9px] opacity-80">D{dayIndex}</span>}
                            </div>
                            <div className="font-semibold truncate opacity-90">
                              {ev.title}
                              {ev.startTime ? ` • ${formatTimeRange(ev.startTime)}` : ''}
                            </div>
                          </button>
                        );
                      })}

                      {dayChecklists.slice(0, Math.max(1, 3 - dayEvents.length)).map((cl) => {
                        const done = cl.items.filter((i) => i.isCompleted).length;
                        const total = cl.items.length;
                        const shortLabel = cl.title.replace(/\s*Automation$/i, '');
                        const isUnseen = unseenIds.has(cl.id);
                        return (
                          <button
                            key={cl.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDate(dateStr);
                              openChecklistModal(cl.id);
                            }}
                            title={`Automation: ${cl.title} (${formatTimeRange(cl.scheduledTime)})`}
                            className={`w-full text-left px-1.5 py-1 rounded-md border text-[10px] leading-tight transition-colors cursor-pointer bg-emerald-100/95 text-emerald-950 border-emerald-300/80 hover:bg-emerald-200/80 ${
                              isUnseen ? 'ring-1 ring-amber-400' : ''
                            }`}
                          >
                            <div className="font-extrabold flex items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-1 truncate">
                                {isUnseen && (
                                  <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500 shrink-0" />
                                )}
                                <span>Automation</span>
                              </span>
                              <span className="text-[9px] opacity-80">{done}/{total}</span>
                            </div>
                            <div className="font-semibold truncate opacity-90">
                              {formatTimeRange(cl.scheduledTime)} • {shortLabel}
                            </div>
                          </button>
                        );
                      })}

                      {totalCellEntries > 3 && (
                        <div className="text-[10px] font-bold text-black/60 px-1">
                          +{totalCellEntries - 3} more
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Month / Selected Date Details Panel (Independent Internal Scroll) */}
          <div className="xl:relative min-h-0">
            <div className="xl:absolute xl:inset-0 flex flex-col glass-card-static rounded-2xl p-3.5 border border-white/60 overflow-hidden">
              <div className="shrink-0 flex items-center justify-between gap-2 border-b border-black/10 pb-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-black/55">
                      {selectedDate ? 'Selected Date' : 'Full Month'}
                    </p>
                    {selectedDate && (
                      <button
                        type="button"
                        onClick={() => setSelectedDate(null)}
                        className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-950 border border-amber-200 hover:bg-amber-200 cursor-pointer"
                      >
                        All Month
                      </button>
                    )}
                  </div>
                  <h3 className="text-base font-black text-black truncate">
                    {selectedDate
                      ? format(new Date(`${selectedDate}T00:00:00`), 'EEE, dd MMM yyyy')
                      : format(currentMonth, 'MMMM yyyy')}
                  </h3>
                </div>
                {canEdit && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => openCreateModal(selectedDate || undefined)}
                    className="rounded-xl bg-black text-white hover:bg-black/85 text-xs font-bold cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Add
                  </Button>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pt-3 pr-1 space-y-2.5">
                {panelEvents.length === 0 && panelChecklists.length === 0 ? (
                  <div className="py-10 text-center space-y-2">
                    <CalendarDays className="h-8 w-8 text-black/25 mx-auto" />
                    <p className="text-xs font-bold text-black/55">
                      {selectedDate
                        ? 'No webinars, advance classes, or automation tasks on this date.'
                        : `No webinars, advance classes, or automation tasks in ${format(currentMonth, 'MMMM yyyy')}.`}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                {panelEvents.map(({ event: ev, dayIndex, totalDays }) => {
                  const meta = TYPE_META[ev.eventType];
                  const isUnseen = unseenIds.has(ev.id);
                  return (
                    <div
                      key={`${ev.id}-detail-${dayIndex}`}
                      onClick={() => openEventDetails(ev)}
                      className={`p-3 rounded-xl bg-white/85 border transition-all cursor-pointer space-y-2 ${
                        isUnseen
                          ? 'border-amber-400 ring-2 ring-amber-400/35 shadow-sm'
                          : 'border-black/10 hover:border-[#DE5B49]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${meta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </span>
                          {totalDays > 1 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-900 border border-amber-200">
                              {selectedDate ? `Day ${dayIndex} / ${totalDays}` : `${totalDays} Days`}
                            </span>
                          )}
                        </div>
                        {isUnseen && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-500 animate-pulse" />
                            New
                          </span>
                        )}
                      </div>

                      <h4 className="font-extrabold text-[15px] text-black leading-snug">
                        {ev.title}
                      </h4>

                      <div className="space-y-2 text-xs text-black/85 font-semibold">
                        {totalDays === 1 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {!selectedDate && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200/90 text-xs font-extrabold text-amber-950">
                                <CalendarDays className="h-3.5 w-3.5 text-[#A47148] shrink-0" />
                                <span>
                                  {format(new Date(`${ev.eventDate}T00:00:00`), 'EEE, dd MMM yyyy')}
                                </span>
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/[0.04] border border-black/10 text-xs font-extrabold text-black/85">
                              <Clock className="h-3.5 w-3.5 text-[#A47148] shrink-0" />
                              <span>{formatTimeRange(ev.startTime, ev.endTime)}</span>
                            </span>
                          </div>
                        )}
                        {totalDays > 1 && (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/[0.04] border border-black/10 text-xs font-extrabold text-black/85">
                            <Clock className="h-3.5 w-3.5 text-[#A47148] shrink-0" />
                            <span>{formatTimeRange(ev.startTime, ev.endTime)}</span>
                          </div>
                        )}
                        {ev.trainerName && (
                          <div className="flex items-center gap-1.5 text-xs font-bold text-black/80">
                            <User className="h-3.5 w-3.5 text-[#A47148] shrink-0" />
                            <span>
                              {ev.eventType === 'ADVANCE_CLASS' ? `Host: ${ev.trainerName}` : ev.trainerName}
                            </span>
                          </div>
                        )}
                        {ev.eventType === 'WEBINAR' && ev.leadSource && (
                          <div className="p-2.5 rounded-xl bg-orange-50/90 border border-orange-200/90">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-700 mb-0.5">
                              Lead Source
                            </div>
                            <div className="text-xs font-extrabold text-orange-950 break-words">
                              {ev.leadSource}
                            </div>
                          </div>
                        )}
                        {totalDays > 1 && (
                          <div className="pt-0.5">
                            <div className="grid grid-cols-1 gap-1.5 p-2.5 rounded-xl bg-amber-50/90 border border-amber-200/90">
                              {expandEventDates(ev).map((day) => {
                                const isCurrentDay = Boolean(selectedDate && day.dateStr === selectedDate);
                                return (
                                  <div
                                    key={`${ev.id}-sched-${day.dayIndex}`}
                                    className={`flex items-center justify-between gap-2 text-xs px-2.5 py-1 rounded-lg ${
                                      isCurrentDay
                                        ? 'bg-amber-600 text-white font-extrabold shadow-xs'
                                        : 'text-amber-950 font-extrabold'
                                    }`}
                                  >
                                    <span className="shrink-0">Day {day.dayIndex} Date</span>
                                    <span className="text-right">
                                      {format(new Date(`${day.dateStr}T00:00:00`), 'EEE, dd MMM yyyy')}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        {ev.notes && (
                          <p className="text-[11px] text-black/65 line-clamp-2 pt-0.5">
                            {ev.notes}
                          </p>
                        )}
                        {ev.taskOwners && ev.taskOwners.length > 0 && (
                          <div className="pt-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-black/55">
                                Task Owners:
                              </span>
                              {ev.taskOwners.map((owner) => (
                                <span
                                  key={owner.email}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-900"
                                >
                                  <Mail className="h-2.5 w-2.5 shrink-0" />
                                  {owner.name || owner.email}
                                </span>
                              ))}
                            </div>
                            <div className="text-[10px] font-bold text-black/65">
                              {ev.mailSentAt
                                ? `Outlook Mail Sent (${format(new Date(ev.mailSentAt), 'dd MMM, hh:mm a')})`
                                : ev.mailSendMode === 'SCHEDULED' && ev.mailScheduleDate
                                  ? `Mail Scheduled: ${format(new Date(`${ev.mailScheduleDate}T00:00:00`), 'dd MMM yyyy')}, ${formatTimeRange(ev.mailScheduleTime)}`
                                  : 'Outlook Mail Pending'}
                            </div>
                          </div>
                        )}
                      </div>

                      {(ev.meetingLink || ev.recordingLink || canEdit) && (
                        <div
                          className="pt-2 border-t border-black/10 flex items-center justify-between gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex flex-wrap items-center gap-3">
                            {ev.meetingLink && (
                              <a
                                href={ev.meetingLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-bold text-[#DE5B49] hover:underline"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Join / Link
                              </a>
                            )}
                            {ev.recordingLink && (
                              <a
                                href={ev.recordingLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-bold text-violet-700 hover:underline"
                              >
                                <Video className="h-3.5 w-3.5" />
                                Recording
                              </a>
                            )}
                          </div>
                          {canEdit && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(ev)}
                                className="p-1.5 rounded-lg hover:bg-black/5 text-black/70 hover:text-black cursor-pointer"
                                title="Edit"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteEvent(ev)}
                                className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {panelChecklists.map((cl) => {
                  const done = cl.items.filter((i) => i.isCompleted).length;
                  const total = cl.items.length;
                  const isUnseen = unseenIds.has(cl.id);
                  return (
                    <div
                      key={cl.id}
                      onClick={() => markEntitySeen(cl.id)}
                      className={`p-3 rounded-xl bg-emerald-50/75 border space-y-2.5 transition-all ${
                        isUnseen
                          ? 'border-amber-400 ring-2 ring-amber-400/35 shadow-sm cursor-pointer'
                          : 'border-emerald-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border bg-emerald-100 text-emerald-900 border-emerald-200 whitespace-nowrap shrink-0">
                            <Bot className="h-3 w-3" />
                            Automation
                          </span>
                          {isUnseen && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-500 animate-pulse" />
                              New
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border whitespace-nowrap shrink-0 ${
                            total > 0 && done === total
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-amber-100 text-amber-900 border-amber-200'
                          }`}
                        >
                          {done}/{total} Done
                        </span>
                      </div>

                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-emerald-200/90 text-xs font-extrabold text-emerald-950 shadow-2xs">
                        <CalendarDays className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                        <span>
                          {!selectedDate && cl.targetDate
                            ? `${format(new Date(`${cl.targetDate}T00:00:00`), 'EEE, dd MMM yyyy')} • ${formatTimeRange(cl.scheduledTime)}`
                            : formatTimeRange(cl.scheduledTime)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h4 className="font-extrabold text-[15px] text-black leading-snug">
                          {cl.title}
                        </h4>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openChecklistModal(cl.id);
                          }}
                          className="text-xs font-extrabold text-emerald-800 hover:underline cursor-pointer shrink-0"
                        >
                          {canEdit ? '+ Add / Manage' : 'View All'}
                        </button>
                      </div>

                      <div className="space-y-1.5 pt-1">
                        {cl.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            disabled={!canTick || togglingItemId === item.id}
                            onClick={() =>
                              handleToggleChecklistItem(cl.id, item.id, item.isCompleted)
                            }
                            className={`w-full flex items-start gap-2 text-left p-2 rounded-lg bg-white/90 border border-emerald-200/70 transition-all ${
                              canTick ? 'hover:border-emerald-400 cursor-pointer' : 'cursor-default'
                            }`}
                          >
                            <span
                              className={`mt-0.5 h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                                item.isCompleted
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'bg-white border-black/30 text-transparent'
                              }`}
                            >
                              <Check className="h-3 w-3 stroke-[3]" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-xs font-bold leading-snug ${
                                  item.isCompleted ? 'line-through text-black/50' : 'text-black'
                                }`}
                              >
                                {item.label}
                              </div>
                              {item.isCompleted && item.checkedByName && (
                                <div className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                                  Done by {item.checkedByName}
                                </div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>

                      {cl.taskOwners && cl.taskOwners.length > 0 && (
                        <div className="pt-1 border-t border-emerald-200/80 space-y-1">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-950/65">
                              Task Owners:
                            </span>
                            {cl.taskOwners.map((owner) => (
                              <span
                                key={owner.email}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-900"
                              >
                                <Mail className="h-2.5 w-2.5 shrink-0" />
                                {owner.name || owner.email}
                              </span>
                            ))}
                          </div>
                          <div className="text-[10px] font-bold text-emerald-900/75">
                            {cl.mailSentAt
                              ? `Outlook Mail Sent (${format(new Date(cl.mailSentAt), 'dd MMM, hh:mm a')})`
                              : cl.mailScheduleDate
                                ? `Mail Scheduled: ${format(new Date(`${cl.mailScheduleDate}T00:00:00`), 'dd MMM yyyy')}, 11:00 AM`
                                : 'Mail Scheduled: 11:00 AM'}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Upcoming & All List View */
        <div className="glass-card-static rounded-2xl p-4 sm:p-5 border border-white/60 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <h2 className="text-base font-black text-black">
              {listDateFrom || listDateTo
                ? 'Filtered Schedule'
                : listScope === 'UPCOMING'
                  ? 'Upcoming Schedule'
                  : 'All Scheduled History'}{' '}
              ({listRows.length})
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              {/* Single Date Range Filter (From – To in one picker) */}
              <div className="flex items-center gap-1.5">
                <Popover
                  open={listDatePopoverOpen}
                  onOpenChange={(open) => {
                    setListDatePopoverOpen(open);
                    if (!open) setAwaitingListEndPick(false);
                  }}
                >
                  <PopoverTrigger
                    type="button"
                    className="h-8 px-3 rounded-xl bg-white/85 border border-black/15 text-xs font-bold text-black flex items-center gap-2 hover:bg-amber-50/70 transition-colors cursor-pointer"
                  >
                    <CalendarDays className="h-3.5 w-3.5 text-[#A47148] shrink-0" />
                    <span className="whitespace-nowrap">
                      {listDateFrom && listDateTo
                        ? listDateFrom === listDateTo
                          ? format(new Date(`${listDateFrom}T00:00:00`), 'dd MMM yyyy')
                          : `${format(new Date(`${listDateFrom}T00:00:00`), 'dd MMM')} – ${format(new Date(`${listDateTo}T00:00:00`), 'dd MMM yyyy')}`
                        : listDateFrom
                          ? `From ${format(new Date(`${listDateFrom}T00:00:00`), 'dd MMM yyyy')}`
                          : 'Filter by Date'}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-black/50 shrink-0" />
                  </PopoverTrigger>
                  <PopoverContent
                    align="end"
                    className="w-72 p-4 bg-[#FFFDF8] border border-[#D4AF37]/40 shadow-2xl rounded-2xl z-[120]"
                  >
                    <div className="flex flex-wrap gap-1.5 mb-3 pb-3 border-b border-amber-100">
                      <button
                        type="button"
                        onClick={() => {
                          setListDateFrom(todayStr);
                          setListDateTo(todayStr);
                          setAwaitingListEndPick(false);
                          setListDatePopoverOpen(false);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          listDateFrom === todayStr && listDateTo === todayStr
                            ? 'bg-[#A47148] text-white'
                            : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
                        }`}
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setListDateFrom(todayStr);
                          setListDateTo(addDaysToDateStr(todayStr, 6));
                          setAwaitingListEndPick(false);
                          setListDatePopoverOpen(false);
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer transition-colors"
                      >
                        Next 7 Days
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const monthStart = `${todayStr.slice(0, 7)}-01`;
                          const dInM = getDaysInMonth(new Date(`${todayStr}T00:00:00`));
                          const monthEnd = `${todayStr.slice(0, 7)}-${String(dInM).padStart(2, '0')}`;
                          setListDateFrom(monthStart);
                          setListDateTo(monthEnd);
                          setAwaitingListEndPick(false);
                          setListDatePopoverOpen(false);
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer transition-colors"
                      >
                        This Month
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setListDateFrom('');
                          setListDateTo('');
                          setAwaitingListEndPick(false);
                          setListDatePopoverOpen(false);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          !listDateFrom && !listDateTo
                            ? 'bg-[#2A2B2E] text-white'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                      >
                        All Dates
                      </button>
                    </div>

                    <div className="select-none">
                      <div className="flex justify-between items-center mb-2.5">
                        <button
                          type="button"
                          onClick={() => setListPickerMonth((m) => subMonths(m, 1))}
                          className="w-7 h-7 flex items-center justify-center hover:bg-amber-50 rounded-full text-gray-600 cursor-pointer"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <span className="text-xs font-extrabold text-gray-900">
                          {format(listPickerMonth, 'MMMM yyyy')}
                        </span>
                        <button
                          type="button"
                          onClick={() => setListPickerMonth((m) => addMonths(m, 1))}
                          className="w-7 h-7 flex items-center justify-center hover:bg-amber-50 rounded-full text-gray-600 cursor-pointer"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-gray-400 mb-1 uppercase">
                        <div>Su</div><div>Mo</div><div>Tu</div><div>We</div><div>Th</div><div>Fr</div><div>Sa</div>
                      </div>
                      <div className="grid grid-cols-7 gap-1 place-items-center">
                        {(() => {
                          const pYear = listPickerMonth.getFullYear();
                          const pMonth = listPickerMonth.getMonth();
                          const offset = getDay(startOfMonth(listPickerMonth));
                          const totalDays = getDaysInMonth(listPickerMonth);
                          const cells: React.ReactNode[] = [];
                          for (let i = 0; i < offset; i++) {
                            cells.push(<div key={`lp-empty-${i}`} className="w-8 h-8" />);
                          }
                          for (let d = 1; d <= totalDays; d++) {
                            const dayStr = `${pYear}-${String(pMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                            const isFrom = Boolean(listDateFrom && dayStr === listDateFrom);
                            const isTo = Boolean(listDateTo && dayStr === listDateTo);
                            const isSelected = isFrom || isTo;
                            const isBetween = Boolean(listDateFrom && listDateTo && dayStr > listDateFrom && dayStr < listDateTo);
                            const isTodayCell = dayStr === todayStr;
                            cells.push(
                              <button
                                key={`lp-${dayStr}`}
                                type="button"
                                onClick={() => {
                                  if (!awaitingListEndPick || !listDateFrom) {
                                    setListDateFrom(dayStr);
                                    setListDateTo(dayStr);
                                    setAwaitingListEndPick(true);
                                  } else {
                                    if (dayStr < listDateFrom) {
                                      setListDateTo(listDateFrom);
                                      setListDateFrom(dayStr);
                                    } else {
                                      setListDateTo(dayStr);
                                    }
                                    setAwaitingListEndPick(false);
                                    setListDatePopoverOpen(false);
                                  }
                                }}
                                className={`w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#DE5B49] text-white shadow-xs font-black'
                                    : isBetween
                                      ? 'bg-amber-100 text-amber-950 font-extrabold'
                                      : isTodayCell
                                        ? 'border border-[#DE5B49] text-[#DE5B49] hover:bg-amber-50'
                                        : 'text-gray-800 hover:bg-amber-50'
                                }`}
                              >
                                {d}
                              </button>
                            );
                          }
                          return cells;
                        })()}
                      </div>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-amber-100 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-gray-600 font-semibold truncate">
                        {awaitingListEndPick && listDateFrom
                          ? `From ${format(new Date(`${listDateFrom}T00:00:00`), 'dd MMM')} → select end date`
                          : listDateFrom && listDateTo
                            ? `${format(new Date(`${listDateFrom}T00:00:00`), 'dd MMM')} → ${format(new Date(`${listDateTo}T00:00:00`), 'dd MMM yyyy')}`
                            : 'Click start & end date'}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setListDatePopoverOpen(false)}
                        className="h-6 px-2 text-[11px] font-bold cursor-pointer"
                      >
                        Done
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>
                {(listDateFrom || listDateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setListDateFrom('');
                      setListDateTo('');
                      setAwaitingListEndPick(false);
                    }}
                    className="h-8 px-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-[11px] font-extrabold cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Category Filter (only when user has access to >1 category) */}
              {allowedCount > 1 && (
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as 'ALL' | WebinarSection)}
                  className="h-8 px-2.5 rounded-xl bg-white/80 border border-black/15 text-xs font-bold text-black focus:outline-none cursor-pointer"
                  aria-label="Filter by category"
                >
                  <option value="ALL">All Categories</option>
                  {hasWebinar && <option value="WEBINAR">Webinar</option>}
                  {hasAdvance && <option value="ADVANCE_CLASS">Advance Class</option>}
                  {hasAutomation && <option value="AUTOMATION">Automation</option>}
                </select>
              )}

              <div className="inline-flex rounded-xl bg-black/5 p-1 border border-black/10">
                <button
                  type="button"
                  onClick={() => setListScope('UPCOMING')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    listScope === 'UPCOMING' && !listDateFrom && !listDateTo
                      ? 'bg-white text-black shadow-sm'
                      : 'text-black/60'
                  }`}
                >
                  Upcoming Only
                </button>
                <button
                  type="button"
                  onClick={() => setListScope('ALL')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    listScope === 'ALL' && !listDateFrom && !listDateTo
                      ? 'bg-white text-black shadow-sm'
                      : 'text-black/60'
                  }`}
                >
                  All History
                </button>
              </div>
            </div>
          </div>

          {listRows.length === 0 ? (
            <div className="py-12 text-center text-sm font-bold text-black/55">
              No matching entries found.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-black/10 bg-white/80">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-black/10 bg-black/[0.03] text-[11px] font-extrabold uppercase tracking-wider text-black/65">
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">
                      {hasWebinar && !hasAdvance && !hasAutomation
                        ? 'Webinar'
                        : !hasWebinar && hasAdvance && !hasAutomation
                          ? 'Batch Name'
                          : 'Webinar / Batch / Automation'}
                    </th>
                    {hasWebinar && <th className="py-3 px-4">Lead Source</th>}
                    <th className="py-3 px-4">Owner / Trainer</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 text-xs font-semibold text-black">
                  {listRows.map((row) => {
                    if (row.kind === 'AUTOMATION') {
                      const cl = row.checklist;
                      const done = cl.items.filter((i) => i.isCompleted).length;
                      const total = cl.items.length;
                      const allDone = total > 0 && done === total;

                      const isUnseen = unseenIds.has(cl.id);

                      return (
                        <tr
                          key={`auto-${cl.id}`}
                          onClick={() => openChecklistModal(cl.id)}
                          className={`transition-colors cursor-pointer ${
                            isUnseen ? 'bg-amber-50/60 hover:bg-amber-50' : 'hover:bg-white'
                          }`}
                        >
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-extrabold">
                              {cl.targetDate
                                ? format(new Date(`${cl.targetDate}T00:00:00`), 'dd MMM yyyy')
                                : 'Unscheduled'}
                            </div>
                            <div className="text-[11px] text-emerald-700 font-bold">
                              {formatTimeRange(cl.scheduledTime)}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-emerald-100 text-emerald-900 border-emerald-200">
                              <Bot className="h-3 w-3" />
                              Automation
                            </span>
                          </td>
                          <td className="py-3 px-4 max-w-xs">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openChecklistModal(cl.id);
                              }}
                              className="font-extrabold text-left hover:text-emerald-700 cursor-pointer inline-flex items-center gap-1.5"
                            >
                              {isUnseen && (
                                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500 shrink-0 animate-pulse" />
                              )}
                              <span>{cl.title}</span>
                            </button>
                            <p className="text-[11px] text-black/60 truncate max-w-xs mt-0.5">
                              {cl.webinarEventId ? 'Auto Day 1 (2:00 PM) Webinar Checklist' : 'Custom Automation Checklist'}
                            </p>
                          </td>
                          {hasWebinar && (
                            <td className="py-3 px-4 whitespace-nowrap text-black/40">—</td>
                          )}
                          <td className="py-3 px-4 text-black/75">
                            <div>Automation Team</div>
                            {cl.taskOwners && cl.taskOwners.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {cl.taskOwners.map((o) => (
                                  <span
                                    key={o.email}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-900"
                                  >
                                    {o.name || o.email}
                                  </span>
                                ))}
                                <span className="text-[10px] font-semibold text-emerald-700 w-full">
                                  {cl.mailSentAt ? 'Mail Sent' : 'Mail: 11:00 AM'}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                allDone
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                  : 'bg-amber-100 text-amber-900 border-amber-200'
                              }`}
                            >
                              {done}/{total} {allDone ? 'COMPLETED' : 'PENDING'}
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openChecklistModal(cl.id);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Checklist
                              </button>
                              {canEdit && !cl.webinarEventId && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteChecklist(cl);
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                                  title="Delete"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    const ev = row.event;
                    const meta = TYPE_META[ev.eventType];
                    const isUnseen = unseenIds.has(ev.id);
                    return (
                      <tr
                        key={ev.id}
                        onClick={() => openEventDetails(ev)}
                        className={`transition-colors cursor-pointer ${
                          isUnseen ? 'bg-amber-50/60 hover:bg-amber-50' : 'hover:bg-white'
                        }`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-extrabold">
                            {formatDateRangeLabel(ev)}
                          </div>
                          <div className="text-[11px] text-black/60">
                            {formatTimeRange(ev.startTime, ev.endTime)}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEventDetails(ev);
                            }}
                            className="font-extrabold text-sm text-left hover:text-[#DE5B49] cursor-pointer inline-flex items-center gap-1.5"
                          >
                            {isUnseen && (
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500 shrink-0 animate-pulse" />
                            )}
                            <span>{ev.title}</span>
                          </button>
                          {ev.notes && (
                            <p className="text-[11px] text-black/60 truncate max-w-xs mt-0.5">
                              {ev.notes}
                            </p>
                          )}
                        </td>
                        {hasWebinar && (
                          <td className="py-3 px-4">
                            {ev.eventType === 'WEBINAR' && ev.leadSource ? (
                              <span className="inline-flex items-center px-3 py-1 rounded-xl bg-orange-50 border border-orange-200 text-xs font-extrabold text-orange-950 whitespace-nowrap">
                                {ev.leadSource}
                              </span>
                            ) : (
                              <span className="text-black/40">—</span>
                            )}
                          </td>
                        )}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div>{ev.trainerName || <span className="text-black/40">—</span>}</div>
                          {ev.taskOwners && ev.taskOwners.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {ev.taskOwners.slice(0, 2).map((o) => (
                                <span
                                  key={o.email}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-900"
                                >
                                  <Mail className="h-2.5 w-2.5 shrink-0" />
                                  {o.name || o.email}
                                </span>
                              ))}
                              {ev.taskOwners.length > 2 && (
                                <span className="text-[10px] font-bold text-indigo-800">
                                  +{ev.taskOwners.length - 2} more
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="text-[11px] font-bold text-black/60">
                            {ev.eventType === 'WEBINAR' ? '3 Days' : 'Single Day'}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-right">
                          <div
                            className="inline-flex items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {ev.meetingLink && (
                              <a
                                href={ev.meetingLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => markEntitySeen(ev.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Link
                              </a>
                            )}
                            {ev.recordingLink && (
                              <a
                                href={ev.recordingLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => markEntitySeen(ev.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-[11px] font-bold text-violet-900 hover:bg-violet-100"
                              >
                                <Video className="h-3 w-3" />
                                Recording
                              </a>
                            )}
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    markEntitySeen(ev.id);
                                    openEditModal(ev);
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-black/5 text-black/70 hover:text-black cursor-pointer"
                                  title="Edit"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEvent(ev)}
                                  className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                                  title="Delete"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Automation Checklist Detail & Tick Modal */}
      <Dialog
        open={Boolean(activeChecklist)}
        onOpenChange={(open) => {
          if (!open) {
            setActiveChecklistId(null);
            setNewItemLabel('');
          }
        }}
      >
        <DialogContent className="max-w-lg w-[95vw] max-h-[90vh] overflow-y-auto p-6 rounded-3xl !bg-white/95 backdrop-blur-2xl border-2 border-white/80 text-black">
          {activeChecklist && (() => {
            const done = activeChecklist.items.filter((i) => i.isCompleted).length;
            const total = activeChecklist.items.length;
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;

            return (
              <>
                <DialogHeader className="pb-3 border-b border-black/10">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border bg-emerald-100 text-emerald-900 border-emerald-200">
                      <Bot className="h-3.5 w-3.5" />
                      Automation Checklist
                    </span>
                    {activeChecklist.targetDate && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                        {format(new Date(`${activeChecklist.targetDate}T00:00:00`), 'dd MMM yyyy')} •{' '}
                        {formatTimeRange(activeChecklist.scheduledTime)}
                      </span>
                    )}
                  </div>
                  <DialogTitle className="text-lg font-black text-black">
                    {activeChecklist.title}
                  </DialogTitle>
                </DialogHeader>

                <div className="space-y-4 py-2">
                  {/* Progress Bar */}
                  <div className="p-3 rounded-2xl bg-black/[0.03] border border-black/10 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-extrabold text-black">
                      <span>Progress</span>
                      <span>
                        {done} / {total} Completed ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-black/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Task Owners & Fixed 11:00 AM Outlook Mail */}
                  <div className="p-3.5 rounded-2xl bg-indigo-50/75 border border-indigo-200/90 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 text-indigo-700" />
                        <span>Task Owners &amp; Outlook Mail</span>
                      </span>
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-900">
                        {activeChecklist.mailSentAt
                          ? `Sent ${format(new Date(activeChecklist.mailSentAt), 'dd MMM, hh:mm a')}`
                          : activeChecklist.targetDate
                            ? `Auto-triggers ${format(new Date(`${activeChecklist.targetDate}T00:00:00`), 'dd MMM')} at 11:00 AM`
                            : 'Auto-triggers at 11:00 AM'}
                      </span>
                    </div>

                    {canEdit ? (
                      <>
                        <select
                          value={checklistPortalUserId}
                          onChange={(e) => handleAddChecklistPortalOwner(e.target.value)}
                          className="w-full h-9 px-3 rounded-xl bg-white border border-indigo-200 text-xs font-bold text-black focus:outline-none"
                        >
                          <option value="">Select team member to add as Task Owner...</option>
                          {portalUsers.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.email})
                            </option>
                          ))}
                        </select>

                        <div className="flex gap-2">
                          <Input
                            type="email"
                            value={checklistCustomEmail}
                            onChange={(e) => setChecklistCustomEmail(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddChecklistCustomEmail();
                              }
                            }}
                            placeholder="External email (without portal account)..."
                            className="flex-1 h-9 rounded-xl bg-white border-indigo-200 text-xs font-semibold text-black"
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={handleAddChecklistCustomEmail}
                            disabled={!checklistCustomEmail.trim()}
                            className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shrink-0"
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" />
                            Add
                          </Button>
                        </div>

                        {checklistOwners.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {checklistOwners.map((owner) => (
                              <span
                                key={owner.email}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-indigo-300 text-[11px] font-bold text-indigo-950"
                              >
                                <span className="truncate max-w-[220px]">
                                  {owner.name ? `${owner.name} (${owner.email})` : owner.email}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setChecklistOwners((prev) =>
                                      prev.filter((o) => o.email.toLowerCase() !== owner.email.toLowerCase())
                                    )
                                  }
                                  className="text-indigo-500 hover:text-rose-600 cursor-pointer"
                                  title="Remove owner"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}

                        {checklistOwnerError && (
                          <p className="text-[11px] font-bold text-rose-700">{checklistOwnerError}</p>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <p className="text-[10px] font-bold text-indigo-900/80">
                            Mail triggers only on Automation Date at 11:00 AM IST{currentUserEmail ? ` from ${currentUserEmail}` : ''}.
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            disabled={savingChecklistOwners}
                            onClick={handleSaveChecklistOwners}
                            className="h-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shrink-0"
                          >
                            {savingChecklistOwners ? 'Saving...' : 'Save Owners'}
                          </Button>
                        </div>
                      </>
                    ) : checklistOwners.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {checklistOwners.map((owner) => (
                          <span
                            key={owner.email}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-indigo-200 text-[11px] font-bold text-indigo-950"
                          >
                            {owner.name ? `${owner.name} (${owner.email})` : owner.email}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] font-semibold text-black/55">
                        No Task Owners assigned yet.
                      </p>
                    )}
                  </div>

                  {/* Add Custom Checklist Item */}
                  {canEdit && (
                    <form onSubmit={handleAddChecklistItem} className="flex gap-2">
                      <Input
                        value={newItemLabel}
                        onChange={(e) => setNewItemLabel(e.target.value)}
                        placeholder="Add custom checklist item..."
                        className="flex-1 rounded-xl bg-white border-black/20 text-xs font-semibold text-black"
                      />
                      <Button
                        type="submit"
                        disabled={addingItem || !newItemLabel.trim()}
                        className="rounded-xl bg-gradient-to-r from-[#DE5B49] to-[#CC9630] text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" />
                        Add
                      </Button>
                    </form>
                  )}

                  {/* Checklist Items */}
                  <div className="max-h-72 overflow-y-auto divide-y divide-black/10 rounded-2xl border border-black/10 bg-white">
                    {activeChecklist.items.map((item) => (
                      <div
                        key={item.id}
                        className={`flex items-start justify-between gap-2 px-3.5 py-2.5 ${
                          item.isCompleted ? 'bg-emerald-50/50' : ''
                        }`}
                      >
                        <button
                          type="button"
                          disabled={!canTick || togglingItemId === item.id}
                          onClick={() =>
                            handleToggleChecklistItem(activeChecklist.id, item.id, item.isCompleted)
                          }
                          className={`flex items-start gap-2.5 text-left flex-1 min-w-0 ${
                            canTick ? 'cursor-pointer' : 'cursor-default'
                          }`}
                        >
                          <span
                            className={`mt-0.5 h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                              item.isCompleted
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-black/30 text-transparent'
                            }`}
                          >
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-xs font-bold ${
                                  item.isCompleted ? 'line-through text-black/50' : 'text-black'
                                }`}
                              >
                                {item.label}
                              </span>
                              <span
                                className={`px-1.5 py-0.2 rounded-full text-[9px] font-extrabold border ${
                                  item.isDefault
                                    ? 'bg-amber-50 text-amber-900 border-amber-200'
                                    : 'bg-sky-50 text-sky-800 border-sky-200'
                                }`}
                              >
                                {item.isDefault ? 'Default' : 'Custom'}
                              </span>
                            </div>
                            {item.isCompleted && item.checkedByName && (
                              <p className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                                Checked by {item.checkedByName}
                                {item.checkedAt
                                  ? ` • ${format(new Date(item.checkedAt), 'dd MMM, hh:mm a')}`
                                  : ''}
                              </p>
                            )}
                          </div>
                        </button>

                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleDeleteChecklistItem(activeChecklist.id, item.id)}
                            className="p-1 rounded-md hover:bg-rose-50 text-rose-600 cursor-pointer shrink-0"
                            title="Delete item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <DialogFooter className="gap-2">
                  {canEdit && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleResetChecklist(activeChecklist)}
                      disabled={resettingChecklist || done === 0}
                      className="rounded-xl text-xs font-bold cursor-pointer"
                    >
                      <RotateCcw className={`h-3.5 w-3.5 mr-1 ${resettingChecklist ? 'animate-spin' : ''}`} />
                      Reset All
                    </Button>
                  )}
                  {canEdit && !activeChecklist.webinarEventId && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleDeleteChecklist(activeChecklist)}
                      className="rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                      Delete
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setActiveChecklistId(null)}
                    className="rounded-xl font-bold cursor-pointer"
                  >
                    Close
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* View Event Detail Dialog */}
      <Dialog open={Boolean(viewingEvent)} onOpenChange={(open) => !open && setViewingEvent(null)}>
        <DialogContent className="max-w-lg w-[95vw] p-6 rounded-3xl !bg-white/95 backdrop-blur-2xl border-2 border-white/80 text-black">
          {viewingEvent && (
            <>
              <DialogHeader className="pb-3 border-b border-black/10">
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${TYPE_META[viewingEvent.eventType].badgeClass}`}
                  >
                    {TYPE_META[viewingEvent.eventType].label}
                  </span>
                </div>
                <DialogTitle className="text-lg font-black text-black">
                  {viewingEvent.title}
                </DialogTitle>
              </DialogHeader>

              {viewingEvent.eventType === 'ADVANCE_CLASS' ? (
                <div className="space-y-3 py-2 text-xs font-semibold text-black/80">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-violet-50/70 border border-violet-200/70">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-violet-700 mb-1">
                        Batch Name
                      </div>
                      <div className="text-xs font-bold text-black break-words">
                        {viewingEvent.title || '—'}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#A47148] mb-1 flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" />
                        <span>Advance Class Date</span>
                      </div>
                      <div className="text-xs font-bold text-black">
                        {formatDateRangeLabel(viewingEvent)}
                      </div>
                      <div className="text-[11px] text-black/65 mt-0.5 flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#A47148]" />
                        <span>{formatTimeRange(viewingEvent.startTime, viewingEvent.endTime)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-black/[0.025] border border-black/10">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-black/55 mb-1 flex items-center gap-1">
                      <User className="h-3 w-3 text-[#A47148]" />
                      <span>Host Name</span>
                    </div>
                    <div className={`text-xs font-bold ${viewingEvent.trainerName ? 'text-black' : 'text-black/40 italic'}`}>
                      {viewingEvent.trainerName || 'Not specified'}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-black/[0.025] border border-black/10 space-y-1.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-black/55 flex items-center gap-1">
                      <ExternalLink className="h-3 w-3 text-[#A47148]" />
                      <span>Meeting Link</span>
                    </div>
                    {viewingEvent.meetingLink ? (
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <a
                          href={viewingEvent.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-bold text-amber-800 hover:underline break-all"
                        >
                          {viewingEvent.meetingLink}
                        </a>
                        <a
                          href={viewingEvent.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold hover:bg-amber-100 shrink-0"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Open
                        </a>
                      </div>
                    ) : (
                      <div className="text-xs font-semibold text-black/40 italic">Not added yet</div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-black/[0.025] border border-black/10 space-y-1.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-black/55 flex items-center gap-1">
                      <Video className="h-3 w-3 text-violet-600" />
                      <span>Recording Link</span>
                    </div>
                    {viewingEvent.recordingLink ? (
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <a
                          href={viewingEvent.recordingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-bold text-violet-800 hover:underline break-all"
                        >
                          {viewingEvent.recordingLink}
                        </a>
                        <a
                          href={viewingEvent.recordingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-violet-900 text-[11px] font-bold hover:bg-violet-100 shrink-0"
                        >
                          <Video className="h-3 w-3" />
                          Open
                        </a>
                      </div>
                    ) : (
                      <div className="text-xs font-semibold text-black/40 italic">Not added yet</div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-black/[0.025] border border-black/10">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-black/55 mb-1">
                      Notes / Batch Details
                    </div>
                    <div className={`text-xs whitespace-pre-wrap break-words ${viewingEvent.notes ? 'text-black/85 font-semibold' : 'text-black/40 italic'}`}>
                      {viewingEvent.notes || 'No notes / batch details added'}
                    </div>
                  </div>

                  {viewingEvent.taskOwners && viewingEvent.taskOwners.length > 0 && (
                    <div className="p-3 rounded-xl bg-indigo-50/75 border border-indigo-200/80 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-800 flex items-center gap-1">
                          <Mail className="h-3 w-3" />
                          Task Owners ({viewingEvent.taskOwners.length})
                        </span>
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-900">
                          {viewingEvent.mailSentAt
                            ? `Sent ${format(new Date(viewingEvent.mailSentAt), 'dd MMM, hh:mm a')}`
                            : viewingEvent.mailSendMode === 'SCHEDULED' && viewingEvent.mailScheduleDate
                              ? `Scheduled: ${format(new Date(`${viewingEvent.mailScheduleDate}T00:00:00`), 'dd MMM yyyy')}, ${formatTimeRange(viewingEvent.mailScheduleTime)}`
                              : 'Pending'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {viewingEvent.taskOwners.map((o) => (
                          <span
                            key={o.email}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-[11px] font-bold text-indigo-950"
                          >
                            {o.name ? `${o.name} (${o.email})` : o.email}
                          </span>
                        ))}
                      </div>
                      {viewingEvent.mailSenderEmail && (
                        <div className="text-[10px] font-semibold text-indigo-900/75">
                          Mail Trigger From: {viewingEvent.mailSenderEmail}
                        </div>
                      )}
                      {viewingEvent.mailLastError && !viewingEvent.mailSentAt && (
                        <div className="text-[10px] font-bold text-rose-700">
                          Mail Error: {viewingEvent.mailLastError}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3 py-2 text-xs font-semibold text-black/80">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-[#A47148]" />
                    <span>{formatDateRangeLabel(viewingEvent)}</span>
                  </div>
                  {expandEventDates(viewingEvent).length > 1 && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/80 space-y-1">
                      {expandEventDates(viewingEvent).map((day) => (
                        <div
                          key={`modal-sched-${day.dayIndex}`}
                          className="flex items-center justify-between text-[11px] font-bold text-amber-950"
                        >
                          <span>Day {day.dayIndex} Date</span>
                          <span>{format(new Date(`${day.dateStr}T00:00:00`), 'EEEE, dd MMM yyyy')}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[#A47148]" />
                    <span>{formatTimeRange(viewingEvent.startTime, viewingEvent.endTime)}</span>
                  </div>
                  {viewingEvent.trainerName && (
                    <div className="flex items-center gap-2">
                      <User className="h-4 w-4 text-[#A47148]" />
                      <span>Trainer / Host: {viewingEvent.trainerName}</span>
                    </div>
                  )}
                  {viewingEvent.leadSource && (
                    <div className="p-3 rounded-xl bg-orange-50/90 border border-orange-200/90">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-700 mb-0.5">
                        Lead Source
                      </div>
                      <div className="text-sm font-black text-orange-950 break-words">
                        {viewingEvent.leadSource}
                      </div>
                    </div>
                  )}
                  {viewingEvent.meetingLink && (
                    <div className="pt-1 flex flex-wrap gap-2">
                      <a
                        href={viewingEvent.meetingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold hover:bg-amber-100"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Session / Meeting Link
                      </a>
                    </div>
                  )}
                  {viewingEvent.notes && (
                    <div className="p-3 rounded-xl bg-black/[0.03] border border-black/10 text-xs whitespace-pre-wrap">
                      {viewingEvent.notes}
                    </div>
                  )}
                  {viewingEvent.taskOwners && viewingEvent.taskOwners.length > 0 && (
                    <div className="p-3 rounded-xl bg-indigo-50/75 border border-indigo-200/80 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-800 flex items-center gap-1">
                          <Mail className="h-3 w-3" />
                          Task Owners ({viewingEvent.taskOwners.length})
                        </span>
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-900">
                          {viewingEvent.mailSentAt
                            ? `Sent ${format(new Date(viewingEvent.mailSentAt), 'dd MMM, hh:mm a')}`
                            : viewingEvent.mailSendMode === 'SCHEDULED' && viewingEvent.mailScheduleDate
                              ? `Scheduled: ${format(new Date(`${viewingEvent.mailScheduleDate}T00:00:00`), 'dd MMM yyyy')}, ${formatTimeRange(viewingEvent.mailScheduleTime)}`
                              : 'Pending'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {viewingEvent.taskOwners.map((o) => (
                          <span
                            key={o.email}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-[11px] font-bold text-indigo-950"
                          >
                            {o.name ? `${o.name} (${o.email})` : o.email}
                          </span>
                        ))}
                      </div>
                      {viewingEvent.mailSenderEmail && (
                        <div className="text-[10px] font-semibold text-indigo-900/75">
                          Mail Trigger From: {viewingEvent.mailSenderEmail}
                        </div>
                      )}
                      {viewingEvent.mailLastError && !viewingEvent.mailSentAt && (
                        <div className="text-[10px] font-bold text-rose-700">
                          Mail Error: {viewingEvent.mailLastError}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <DialogFooter className="gap-2">
                {canEdit && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleDeleteEvent(viewingEvent)}
                      className="rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50 font-bold cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                      Delete
                    </Button>
                    <Button
                      type="button"
                      onClick={() => openEditModal(viewingEvent)}
                      className="rounded-xl bg-gradient-to-r from-[#DE5B49] to-[#CC9630] text-white font-bold cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5 mr-1.5" />
                      Edit Session
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setViewingEvent(null)}
                  className="rounded-xl font-bold cursor-pointer"
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Create / Edit Modal */}
      <Dialog open={isModalOpen} onOpenChange={(open) => !open && setIsModalOpen(false)}>
        <DialogContent className="max-w-lg w-[95vw] max-h-[90vh] overflow-y-auto p-6 rounded-3xl !bg-white/95 backdrop-blur-2xl border-2 border-white/80 text-black">
          <DialogHeader className="pb-3 border-b border-black/10">
            <DialogTitle className="text-lg font-black text-black">
              {editingEvent ? 'Edit Session' : 'Add Webinar / Advance Class'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveEvent} className="space-y-4 pt-2">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-extrabold text-black">Session Type *</label>
              <div
                className={`grid gap-2 ${
                  !editingEvent && allowedCount === 3
                    ? 'grid-cols-3'
                    : (!editingEvent && allowedCount === 2) || (editingEvent && hasWebinar && hasAdvance)
                      ? 'grid-cols-2'
                      : 'grid-cols-1'
                }`}
              >
                {hasWebinar && (
                  <button
                    type="button"
                    onClick={() => {
                      setFormType('WEBINAR');
                      if (formTitle !== 'Vastu' && formTitle !== 'Astro') {
                        setFormTitle('Vastu');
                      }
                      if (formDate) {
                        setFormEndDate(addDaysToDateStr(formDate, 2));
                      }
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                      formType === 'WEBINAR'
                        ? 'bg-amber-600 text-white border-amber-700 shadow-sm'
                        : 'bg-white text-black border-black/15 hover:bg-amber-50'
                    }`}
                  >
                    <Video className="h-3.5 w-3.5 shrink-0" />
                    Webinar (3d)
                  </button>
                )}
                {hasAdvance && (
                  <button
                    type="button"
                    onClick={() => {
                      setFormType('ADVANCE_CLASS');
                      if (!editingEvent && (formTitle === 'Vastu' || formTitle === 'Astro')) {
                        setFormTitle('');
                      }
                      if (formDate) {
                        setFormEndDate(formDate);
                      }
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                      formType === 'ADVANCE_CLASS'
                        ? 'bg-violet-600 text-white border-violet-700 shadow-sm'
                        : 'bg-white text-black border-black/15 hover:bg-violet-50'
                    }`}
                  >
                    <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                    Advance Class
                  </button>
                )}
                {!editingEvent && hasAutomation && (
                  <button
                    type="button"
                    onClick={() => {
                      setFormType('AUTOMATION');
                      if (formTitle === 'Vastu' || formTitle === 'Astro') {
                        setFormTitle('');
                      }
                      if (!formStartTime) {
                        setFormStartTime('14:00');
                      }
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                      formType === 'AUTOMATION'
                        ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm'
                        : 'bg-white text-black border-black/15 hover:bg-emerald-50'
                    }`}
                  >
                    <Bot className="h-3.5 w-3.5 shrink-0" />
                    Automation
                  </button>
                )}
              </div>
            </div>

            {formType === 'WEBINAR' ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-black">Webinar *</label>
                  <select
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-black/20 text-xs font-bold text-black focus:outline-none"
                    required
                  >
                    <option value="Vastu">Vastu</option>
                    <option value="Astro">Astro</option>
                    {formTitle && formTitle !== 'Vastu' && formTitle !== 'Astro' && (
                      <option value={formTitle}>{formTitle}</option>
                    )}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-black">Lead Source</label>
                  <select
                    value={formLeadSourceMode}
                    onChange={(e) => {
                      const mode = e.target.value === 'Old Lead' ? 'Old Lead' : 'Ad Data';
                      setFormLeadSourceMode(mode);
                      if (mode !== 'Old Lead') {
                        setFormCustomLeadSource('');
                      }
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-black/20 text-xs font-bold text-black focus:outline-none"
                  >
                    <option value="Ad Data">Ad Data</option>
                    <option value="Old Lead">Old Lead</option>
                  </select>
                  {formLeadSourceMode === 'Old Lead' && (
                    <Input
                      value={formCustomLeadSource}
                      onChange={(e) => setFormCustomLeadSource(e.target.value)}
                      placeholder="e.g. Old Vastu Jan-Jun data"
                      className="rounded-xl bg-white border-black/20 font-semibold text-black"
                    />
                  )}
                </div>
              </div>
            ) : formType === 'ADVANCE_CLASS' ? (
              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-black">Batch Name *</label>
                <Input
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Enter batch name (e.g. Advance Vastu Batch Dec 2026)"
                  className="rounded-xl bg-white border-black/20 font-semibold text-black"
                  required
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-black">Automation Title *</label>
                <Input
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Custom Webinar / Batch Automation"
                  className="rounded-xl bg-white border-black/20 font-semibold text-black"
                  required
                />
              </div>
            )}

            <div className={formType === 'WEBINAR' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'grid grid-cols-1 gap-3'}>
              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-black">
                  {formType === 'WEBINAR'
                    ? 'Start Date (Day 1) *'
                    : formType === 'ADVANCE_CLASS'
                      ? 'Advance Class Date *'
                      : 'Automation Date *'}
                </label>
                <Input
                  type="date"
                  value={formDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setFormDate(nextStart);
                    if (nextStart) {
                      if (formType === 'WEBINAR') {
                        setFormEndDate(addDaysToDateStr(nextStart, 2));
                      } else {
                        setFormEndDate(nextStart);
                      }
                    }
                  }}
                  className="rounded-xl bg-white border-black/20 font-semibold text-black"
                  required
                />
              </div>
              {formType === 'WEBINAR' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-black">
                    End Date (Day 3 Auto)
                  </label>
                  <Input
                    type="date"
                    min={formDate || undefined}
                    value={formEndDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    className="rounded-xl bg-white border-black/20 font-semibold text-black"
                  />
                </div>
              )}
            </div>

            {formType === 'WEBINAR' && formDate && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/80 space-y-1.5 text-[11px] font-bold text-amber-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>3-Day Webinar Schedule:</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-amber-200">
                      Day 1: {format(new Date(`${formDate}T00:00:00`), 'dd MMM')}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-amber-200">
                      Day 2: {format(new Date(`${addDaysToDateStr(formDate, 1)}T00:00:00`), 'dd MMM')}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-amber-200">
                      Day 3: {format(new Date(`${(formEndDate && formEndDate >= formDate ? formEndDate : addDaysToDateStr(formDate, 2))}T00:00:00`), 'dd MMM')}
                    </span>
                  </div>
                </div>
                <p className="text-[10px] text-emerald-800 font-bold">
                  Day 1 ({format(new Date(`${formDate}T00:00:00`), 'dd MMM')}) at 2:00 PM Automation Checklist will be created automatically.
                </p>
              </div>
            )}

            {formType === 'AUTOMATION' ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-black">Scheduled Time</label>
                  <Input
                    type="time"
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    className="rounded-xl bg-white border-black/20 font-semibold text-black"
                  />
                </div>

                <div className="space-y-2 p-3 rounded-2xl bg-emerald-50/75 border border-emerald-200">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-black">
                      Automation Checklist Items ({formAutoItems.filter((i) => i.isCompleted).length}/
                      {formAutoItems.length})
                    </label>
                    <span className="text-[10px] font-bold text-emerald-800">
                      Tick or add custom items
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {formAutoItems.map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white border border-emerald-200/80"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setFormAutoItems((prev) =>
                              prev.map((x) =>
                                x.key === item.key ? { ...x, isCompleted: !x.isCompleted } : x
                              )
                            )
                          }
                          className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <span
                            className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                              item.isCompleted
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-black/30 text-transparent'
                            }`}
                          >
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                          <span
                            className={`text-xs font-bold truncate ${
                              item.isCompleted ? 'line-through text-black/50' : 'text-black'
                            }`}
                          >
                            {item.label}
                          </span>
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[9px] font-extrabold border shrink-0 ${
                              item.isDefault
                                ? 'bg-amber-50 text-amber-900 border-amber-200'
                                : 'bg-sky-50 text-sky-800 border-sky-200'
                            }`}
                          >
                            {item.isDefault ? 'Default' : 'Custom'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setFormAutoItems((prev) => prev.filter((x) => x.key !== item.key))
                          }
                          className="p-1 rounded-md hover:bg-rose-50 text-rose-600 cursor-pointer shrink-0"
                          title="Remove item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2 pt-1">
                    <Input
                      value={formAutoNewItem}
                      onChange={(e) => setFormAutoNewItem(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const lbl = formAutoNewItem.trim();
                          if (!lbl) return;
                          setFormAutoItems((prev) => [
                            ...prev,
                            {
                              key: `cust-${Date.now()}-${Math.random()}`,
                              label: lbl,
                              isDefault: false,
                              isCompleted: false,
                            },
                          ]);
                          setFormAutoNewItem('');
                        }
                      }}
                      placeholder="Add new checklist item..."
                      className="flex-1 h-9 rounded-xl bg-white border-black/20 text-xs font-semibold text-black"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={!formAutoNewItem.trim()}
                      onClick={() => {
                        const lbl = formAutoNewItem.trim();
                        if (!lbl) return;
                        setFormAutoItems((prev) => [
                          ...prev,
                          {
                            key: `cust-${Date.now()}-${Math.random()}`,
                            label: lbl,
                            isDefault: false,
                            isCompleted: false,
                          },
                        ]);
                        setFormAutoNewItem('');
                      }}
                      className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      Add
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-black">Start Time</label>
                    <Input
                      type="time"
                      value={formStartTime}
                      onChange={(e) => setFormStartTime(e.target.value)}
                      className="rounded-xl bg-white border-black/20 font-semibold text-black"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-black">End Time</label>
                    <Input
                      type="time"
                      value={formEndTime}
                      onChange={(e) => setFormEndTime(e.target.value)}
                      className="rounded-xl bg-white border-black/20 font-semibold text-black"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  {formType === 'ADVANCE_CLASS' ? (
                    <div className="space-y-1.5">
                      <label className="text-xs font-extrabold text-black">Host Name</label>
                      <select
                        value={formHostMode}
                        onChange={(e) =>
                          setFormHostMode(
                            e.target.value === 'BY_TEAM_MEMBER'
                              ? 'BY_TEAM_MEMBER'
                              : 'Acharya Pankaj Ji'
                          )
                        }
                        className="w-full h-10 px-3 rounded-xl bg-white border border-black/20 text-xs font-bold text-black focus:outline-none"
                      >
                        <option value="Acharya Pankaj Ji">Acharya Pankaj Ji</option>
                        <option value="BY_TEAM_MEMBER">By Team Member</option>
                      </select>
                      {formHostMode === 'BY_TEAM_MEMBER' && (
                        <Input
                          value={formCustomHost}
                          onChange={(e) => setFormCustomHost(e.target.value)}
                          placeholder="Enter team member name..."
                          className="mt-1.5 rounded-xl bg-white border-black/20 font-semibold text-black"
                        />
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label className="text-xs font-extrabold text-black">Trainer / Speaker</label>
                      <Input
                        value={formTrainer}
                        onChange={(e) => setFormTrainer(e.target.value)}
                        placeholder="Trainer or coach name"
                        className="rounded-xl bg-white border-black/20 font-semibold text-black"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-black">
                    Meeting / YouTube / Class Link
                  </label>
                  <Input
                    type="url"
                    value={formLink}
                    onChange={(e) => setFormLink(e.target.value)}
                    placeholder="https://zoom.us/..."
                    className="rounded-xl bg-white border-black/20 font-semibold text-black"
                  />
                </div>

                {formType === 'ADVANCE_CLASS' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-black">Recording Link</label>
                    <Input
                      type="url"
                      value={formRecordingLink}
                      onChange={(e) => setFormRecordingLink(e.target.value)}
                      placeholder="https://..."
                      className="rounded-xl bg-white border-black/20 font-semibold text-black"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-black">Notes / Batch Details</label>
                  <Textarea
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Optional topic agenda, batch notes, or instructions..."
                    rows={3}
                    className="rounded-xl bg-white border-black/20 font-semibold text-black"
                  />
                </div>
              </>
            )}

            {/* Task Owners & Scheduled Outlook Mail */}
            <div className="space-y-3 p-3.5 rounded-2xl bg-indigo-50/75 border border-indigo-200/90">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-indigo-700" />
                  <span>Task Owner &amp; Outlook Mail</span>
                </label>
                {currentUserEmail && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-900">
                    From: {currentUserEmail}
                  </span>
                )}
              </div>

              {/* Select Portal User */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-black/70 block">
                  Add Portal User (Team Member)
                </span>
                <select
                  value={formSelectedPortalUserId}
                  onChange={(e) => handleAddPortalTaskOwner(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-white border border-indigo-200 text-xs font-bold text-black focus:outline-none"
                >
                  <option value="">Select team member to add as Task Owner...</option>
                  {portalUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.email})
                    </option>
                  ))}
                </select>
              </div>

              {/* Add Custom / External Email (Non-portal recipients) */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-black/70 block">
                  Add External Email (Without Portal Account)
                </span>
                <div className="flex gap-2">
                  <Input
                    type="email"
                    value={formCustomOwnerEmail}
                    onChange={(e) => setFormCustomOwnerEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomOwnerEmail();
                      }
                    }}
                    placeholder="e.g. partner@company.com"
                    className="flex-1 h-9 rounded-xl bg-white border-indigo-200 text-xs font-semibold text-black"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleAddCustomOwnerEmail}
                    disabled={!formCustomOwnerEmail.trim()}
                    className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Add
                  </Button>
                </div>
              </div>

              {/* Selected Owners Chips */}
              {formTaskOwners.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {formTaskOwners.map((owner) => (
                    <span
                      key={owner.email}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-indigo-300 text-[11px] font-bold text-indigo-950 shadow-2xs"
                    >
                      <span className="truncate max-w-[220px]">
                        {owner.name ? `${owner.name} (${owner.email})` : owner.email}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTaskOwner(owner.email)}
                        className="text-indigo-500 hover:text-rose-600 cursor-pointer"
                        title="Remove owner"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Mail Delivery Timing */}
              {formTaskOwners.length > 0 && formType === 'AUTOMATION' && (
                <div className="pt-2 border-t border-indigo-200/80">
                  <div className="p-2.5 rounded-xl bg-white/90 border border-indigo-200 flex items-start gap-2 text-[11px] font-bold text-indigo-950">
                    <Clock className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
                    <span>
                      Outlook mail sirf Automation Date (
                      {formDate ? format(new Date(`${formDate}T00:00:00`), 'dd MMM yyyy') : 'selected date'}
                      ) ko <strong>11:00 AM</strong> par automatic trigger hoga (na pehle, na baad me).
                    </span>
                  </div>
                </div>
              )}

              {formTaskOwners.length > 0 && formType !== 'AUTOMATION' && (
                <div className="pt-2 border-t border-indigo-200/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-extrabold text-indigo-950">
                      Outlook Mail Trigger Time
                    </span>
                    {editingEvent?.mailSentAt && !formResendMail && (
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300">
                        Sent on {format(new Date(editingEvent.mailSentAt), 'dd MMM yyyy, hh:mm a')}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFormMailSendMode('IMMEDIATE');
                        if (editingEvent?.mailSentAt) setFormResendMail(true);
                      }}
                      className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                        formMailSendMode === 'IMMEDIATE'
                          ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                          : 'bg-white text-black border-indigo-200 hover:bg-indigo-50'
                      }`}
                    >
                      <Send className="h-3.5 w-3.5 shrink-0" />
                      Send Immediately
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormMailSendMode('SCHEDULED');
                        if (!formMailScheduleDate) setFormMailScheduleDate(formDate || todayStr);
                        if (editingEvent?.mailSentAt) setFormResendMail(true);
                      }}
                      className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                        formMailSendMode === 'SCHEDULED'
                          ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                          : 'bg-white text-black border-indigo-200 hover:bg-indigo-50'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      Schedule Date &amp; Time
                    </button>
                  </div>

                  {formMailSendMode === 'SCHEDULED' && (
                    <div className="space-y-2 p-2.5 rounded-xl bg-white/90 border border-indigo-200">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] font-extrabold text-black">
                            Schedule Date *
                          </label>
                          <Input
                            type="date"
                            min={todayStr}
                            value={formMailScheduleDate}
                            onChange={(e) => setFormMailScheduleDate(e.target.value)}
                            className="h-9 rounded-xl bg-white border-black/20 text-xs font-bold text-black"
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-extrabold text-black">
                            Schedule Time *
                          </label>
                          <Input
                            type="time"
                            value={formMailScheduleTime}
                            onChange={(e) => setFormMailScheduleTime(e.target.value)}
                            className="h-9 rounded-xl bg-white border-black/20 text-xs font-bold text-black"
                            required
                          />
                        </div>
                      </div>
                      <p className="text-[10px] font-bold text-indigo-800">
                        Outlook mail sirf selected date par hi trigger hoga (na usse pehle, na baad me).
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsModalOpen(false)}
                disabled={saving}
                className="rounded-xl font-bold cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-gradient-to-r from-[#DE5B49] to-[#CC9630] hover:opacity-95 text-white font-bold shadow-md cursor-pointer"
              >
                {saving ? 'Saving...' : editingEvent ? 'Update Session' : 'Save Session'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
