'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { 
  Award, 
  Target, 
  Sparkles, 
  ShieldCheck, 
  TrendingUp, 
  Clock, 
  Users, 
  Brain, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  FileText, 
  Calculator, 
  RotateCcw, 
  UserCheck, 
  Briefcase, 
  Plus, 
  Trash2, 
  Calendar, 
  Layers, 
  Loader2
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useTheme } from '@/lib/theme';
import {
  isGlobalPointAdminRole,
  isGlobalPointViewRole,
  isManagerPointViewRole,
} from '@/lib/points/roles';
import { DailyPointsCalendar } from './DailyPointsCalendar';

interface UserInfo {
  id: string;
  name: string;
  email: string;
  role: string;
  departmentName: string;
}

interface TeamMember {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  role: { name: string };
  department?: { id: string; name: string } | null;
  managerId?: string | null;
  manager?: { id: string; name: string; role?: { name: string } } | null;
}

interface ApiPointRecord {
  id: string;
  userId: string;
  parameterId: number;
  parameterName: string;
  pointsDeducted: number;
  reason: string;
  date: string;
  recordedByName: string;
  status?: 'PENDING' | 'APPROVED' | 'REJECTED';
  verifiedById?: string | null;
  verifiedByName?: string | null;
  verifiedAt?: string | null;
  rejectionReason?: string | null;
}

interface DeductionRecord {
  id: string;
  memberId: string;
  memberName: string;
  parameterId: number;
  parameterName: string;
  pointsDeducted: number;
  reason: string;
  date: string;
  recordedBy: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  verifiedById?: string | null;
  verifiedByName?: string | null;
  verifiedAt?: string | null;
  rejectionReason?: string | null;
}

const PARAMETERS = [
  {
    id: 1,
    name: 'Work Quality',
    points: 15,
    icon: ShieldCheck,
    color: 'from-blue-500 to-indigo-600',
    lightBg: 'bg-blue-50 text-blue-700 border-blue-200',
    criteria: 'Accuracy, attention to detail and quality of work.',
    guideline: 'Deductions apply for repeated quality errors, careless submissions, or lack of attention to details.'
  },
  {
    id: 2,
    name: 'Productivity',
    points: 10,
    icon: TrendingUp,
    color: 'from-emerald-500 to-teal-600',
    lightBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    criteria: 'Work efficiency and output during office hours.',
    guideline: 'Deductions apply for uncoordinated idle time, prolonged task lag, or low office hour output.'
  },
  {
    id: 3,
    name: 'Attendance & Punctuality',
    points: 10,
    icon: Clock,
    color: 'from-amber-500 to-orange-600',
    lightBg: 'bg-amber-50 text-amber-700 border-amber-200',
    criteria: 'Regular attendance, on-time arrival and proper punch-in/punch-out.',
    guideline: 'Deductions apply for repeated late arrivals, unapproved leaves, or improper check-in/out timestamps.'
  },
  {
    id: 4,
    name: 'Communication & Team Collaboration',
    points: 10,
    icon: Users,
    color: 'from-purple-500 to-violet-600',
    lightBg: 'bg-purple-50 text-purple-700 border-purple-200',
    criteria: 'Clear communication, teamwork and coordination.',
    guideline: 'Deductions apply for lack of task updates, poor coordination with peers/leads, or failure to communicate.'
  },
  {
    id: 5,
    name: 'Problem Solving',
    points: 10,
    icon: Brain,
    color: 'from-cyan-500 to-sky-600',
    lightBg: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    criteria: 'Ability to identify issues and find solutions.',
    guideline: 'Deductions apply when blockers are left ignored without proactive attempts to troubleshoot or resolve.'
  },
  {
    id: 6,
    name: 'Initiative & Ownership',
    points: 20,
    icon: Sparkles,
    color: 'from-rose-500 to-pink-600',
    lightBg: 'bg-rose-50 text-rose-700 border-rose-200',
    criteria: 'Taking responsibility, following up on tasks and working without constant reminders.',
    guideline: 'Deductions apply when tasks stall due to passivity or waiting for constant follow-ups from manager.'
  },
  {
    id: 7,
    name: 'Target Achievement',
    points: 25,
    icon: Target,
    color: 'from-amber-600 to-yellow-600',
    lightBg: 'bg-amber-50 text-amber-800 border-amber-200',
    criteria: 'Completing assigned targets within the given deadlines.',
    guideline: 'Deductions apply for unfulfilled numeric targets, missed milestones, or delays past due date.'
  }
];

const RATING_TIERS = [
  {
    range: '85 – 100',
    rating: 'Excellent',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    barColor: 'bg-emerald-500',
    desc: 'Outstanding performance, proactive ownership, and high consistency.',
    min: 85,
    max: 100
  },
  {
    range: '75 – 84',
    rating: 'Very Good',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
    barColor: 'bg-blue-500',
    desc: 'Strong performance exceeding normal benchmarks on majority of tasks.',
    min: 75,
    max: 84
  },
  {
    range: '65 – 74',
    rating: 'Good',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
    barColor: 'bg-amber-500',
    desc: 'Meets expectations and standard operational guidelines reliably.',
    min: 65,
    max: 74
  },
  {
    range: '55 – 64',
    rating: 'Needs Improvement',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-300',
    barColor: 'bg-orange-500',
    desc: 'Below standard in multiple parameters; requires focused coaching & follow-up.',
    min: 55,
    max: 64
  },
  {
    range: 'Below 55',
    rating: 'Poor Performance',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    barColor: 'bg-rose-500',
    desc: 'Significant underperformance; immediate manager review and corrective action needed.',
    min: 0,
    max: 54
  }
];

export default function PointsClient({
  currentUser,
  teamMembers = []
}: {
  currentUser: UserInfo;
  teamMembers?: TeamMember[];
}) {
  const { isSimple } = useTheme();
  const [activeTab, setActiveTab] = useState<'calendar' | 'policy' | 'calculator' | 'guidelines' | 'team'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      if (tabParam === 'team' || tabParam === 'policy' || tabParam === 'calculator' || tabParam === 'guidelines') {
        return tabParam;
      }
    }
    return 'calendar';
  });

  useEffect(() => {
    const handleSwitchTab = (e: Event) => {
      const custom = e as CustomEvent;
      if (custom.detail === 'team') {
        setActiveTab('team');
      }
    };
    window.addEventListener('switch-points-tab', handleSwitchTab);
    return () => window.removeEventListener('switch-points-tab', handleSwitchTab);
  }, []);

  useEffect(() => {
    if (activeTab === 'team' && typeof window !== 'undefined' && window.location.hash.includes('pending-approvals')) {
      const timer = setTimeout(() => {
        const el = document.getElementById('pending-approvals');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [activeTab]);

  const currentMonthStr = format(new Date(), 'MMMM yyyy');

  const isGlobalView = isGlobalPointViewRole(currentUser.role);
  const isGlobalAdmin = isGlobalPointAdminRole(currentUser.role);
  const isManagerOrAdmin = isGlobalView || isManagerPointViewRole(currentUser.role);
  const isTeamMember = !isManagerOrAdmin;
  const isDataAnalyst = currentUser.role === 'DATA_ANALYST';
  const storageKey = `mtt_performance_deductions_${currentUser.id}`;

  // Authorization check: Only the designated reporting manager (or global admin/CEO) can cut/deduct points
  const canDeductForMember = useCallback((member: TeamMember) => {
    if (isGlobalAdmin) return true;
    return Boolean(member.managerId && member.managerId === currentUser.id);
  }, [isGlobalAdmin, currentUser.id]);

  // Members that current user is authorized to deduct points for
  const manageableMembers = useMemo(() => {
    return teamMembers.filter(m => canDeductForMember(m));
  }, [teamMembers, canDeductForMember]);

  // Calculator State (Deductions per parameter)
  const [deductions, setDeductions] = useState<Record<number, number>>({
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
    6: 0,
    7: 0
  });

  const totalDeducted = useMemo(() => {
    return Object.values(deductions).reduce((sum, val) => sum + (Number(val) || 0), 0);
  }, [deductions]);

  const calculatedScore = Math.max(0, 100 - totalDeducted);

  const currentTier = useMemo(() => {
    return RATING_TIERS.find(t => calculatedScore >= t.min && calculatedScore <= t.max) || RATING_TIERS[4];
  }, [calculatedScore]);

  // Recorded Deductions State (initialized with per-user local storage cache if available)
  const [records, setRecords] = useState<DeductionRecord[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(storageKey);
        if (stored) {
          const parsed = JSON.parse(stored) as DeductionRecord[];
          return isTeamMember ? parsed.filter(r => r.memberId === currentUser.id) : parsed;
        }
      } catch {}
    }
    return [];
  });
  const [submittingDeduction, setSubmittingDeduction] = useState(false);

  // Synchronize records with the database on mount
  useEffect(() => {
    let isMounted = true;
    async function syncRecords() {
      try {
        const res = await fetch('/api/points?all=true', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data.records && Array.isArray(data.records) && isMounted) {
          const scopedApiRecords = isTeamMember
            ? (data.records as ApiPointRecord[]).filter((r) => r.userId === currentUser.id)
            : (data.records as ApiPointRecord[]);

          const mapped: DeductionRecord[] = scopedApiRecords.map((r) => ({
            id: r.id,
            memberId: r.userId,
            memberName: teamMembers.find(m => m.id === r.userId)?.name || (r.userId === currentUser.id ? currentUser.name : r.userId),
            parameterId: r.parameterId,
            parameterName: r.parameterName,
            pointsDeducted: r.pointsDeducted,
            reason: r.reason,
            date: r.date,
            recordedBy: r.recordedByName,
            status: r.status || 'APPROVED',
            verifiedById: r.verifiedById,
            verifiedByName: r.verifiedByName,
            verifiedAt: r.verifiedAt,
            rejectionReason: r.rejectionReason
          }));
          setRecords(mapped);
          try {
            localStorage.setItem(storageKey, JSON.stringify(mapped));
          } catch {}
        }
      } catch {}
    }
    syncRecords();
    return () => {
      isMounted = false;
    };
  }, [teamMembers, currentUser.id, currentUser.name, isTeamMember, storageKey]);

  const saveRecords = (newRecords: DeductionRecord[]) => {
    setRecords(newRecords);
    try {
      localStorage.setItem(storageKey, JSON.stringify(newRecords));
    } catch {}
  };

  // Toast state for on-screen feedback
  const [toastMessage, setToastMessage] = useState<{ text: string; type?: 'success' | 'error' } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  // Add Deduction Modal State (for Manager)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState(
    manageableMembers[0]?.id || teamMembers[0]?.id || ''
  );
  const [deductionDate, setDeductionDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [deductionPoints, setDeductionPoints] = useState<number>(1);
  const [deductionReason, setDeductionReason] = useState('');

  const currentMemberId = manageableMembers.some(m => m.id === selectedMemberId)
    ? selectedMemberId
    : (manageableMembers[0]?.id || teamMembers[0]?.id || '');

  const handleOpenDeductModal = (memberId: string, dateStr?: string) => {
    setSelectedMemberId(memberId);
    if (dateStr) {
      setDeductionDate(dateStr);
    } else {
      setDeductionDate(format(new Date(), 'yyyy-MM-dd'));
    }
    setDeductionPoints(1);
    setDeductionReason('');
    setIsAddModalOpen(true);
  };

  const handleRecordDeduction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deductionReason.trim()) {
      showToast('A valid reason is mandatory for point deduction.', 'error');
      return;
    }
    if (deductionReason.trim().length < 3) {
      showToast('Please specify a valid detailed reason for deduction.', 'error');
      return;
    }
    if (deductionPoints < 1 || deductionPoints > 5) {
      showToast('Points deducted must be between 1 and 5 points.', 'error');
      return;
    }
    const member = teamMembers.find(m => m.id === currentMemberId);
    if (!member) return;

    // Strict rule: Only designated Reporting Manager can deduct points
    if (!canDeductForMember(member)) {
      showToast(`Permission Denied: Only ${member.name}'s assigned Reporting Manager (${member.manager?.name || 'Assigned Manager'}) can deduct their points.`, 'error');
      return;
    }

    setSubmittingDeduction(true);
    try {
      const res = await fetch('/api/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: member.id,
          parameterId: 1,
          parameterName: 'Point Deduction',
          pointsDeducted: Number(deductionPoints),
          reason: deductionReason.trim(),
          date: deductionDate
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Failed to record deduction', 'error');
        setSubmittingDeduction(false);
        return;
      }

      const newRecord: DeductionRecord = {
        id: data.deduction.id,
        memberId: member.id,
        memberName: member.name,
        parameterId: 1,
        parameterName: 'Point Deduction',
        pointsDeducted: Number(deductionPoints),
        reason: deductionReason.trim(),
        date: data.deduction.date,
        recordedBy: data.deduction.recordedByName || currentUser.name,
        status: data.deduction.status || 'PENDING',
        verifiedById: data.deduction.verifiedById || null,
        verifiedByName: data.deduction.verifiedByName || null,
        verifiedAt: data.deduction.verifiedAt || null,
        rejectionReason: null
      };

      const updated = [newRecord, ...records];
      saveRecords(updated);
      setIsAddModalOpen(false);
      setDeductionReason('');
      
      // Dispatch update event for Header points badge & approvals widget
      window.dispatchEvent(new Event('points-updated'));
      showToast('Deduction submitted! Sent to Super Admin for verification.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error recording deduction';
      showToast(msg, 'error');
    } finally {
      setSubmittingDeduction(false);
    }
  };

  // Super Admin check
  const isSuperAdmin = isGlobalAdmin;
  const canShowActionColumn = isSuperAdmin || manageableMembers.length > 0;

  // Verification Modal State (Replaces native browser alert/confirm)
  const [verifyModal, setVerifyModal] = useState<{
    record: DeductionRecord;
    action: 'APPROVE' | 'REJECT';
  } | null>(null);
  const [verifyingAction, setVerifyingAction] = useState(false);

  // Delete Modal State (Replaces native browser confirm)
  const [deleteModalRecord, setDeleteModalRecord] = useState<DeductionRecord | null>(null);
  const [deletingRecord, setDeletingRecord] = useState(false);

  const handleDeleteRecord = (id: string) => {
    const rec = records.find(r => r.id === id);
    if (!rec) return;
    const canDelete = isSuperAdmin || manageableMembers.some(m => m.id === rec.memberId);
    if (!canDelete) {
      showToast('Permission Denied: You cannot delete this deduction record.', 'error');
      return;
    }
    setDeleteModalRecord(rec);
  };

  const executeDeleteRecord = async () => {
    if (!deleteModalRecord) return;
    setDeletingRecord(true);
    try {
      await fetch(`/api/points?id=${deleteModalRecord.id}`, { method: 'DELETE' });
      saveRecords(records.filter(r => r.id !== deleteModalRecord.id));
      window.dispatchEvent(new Event('points-updated'));
      showToast('Record removed successfully', 'success');
      setDeleteModalRecord(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to remove record';
      showToast(msg, 'error');
    } finally {
      setDeletingRecord(false);
    }
  };

  // Pending records awaiting verification
  const pendingRecords = useMemo(() => {
    return records.filter(r => r.status === 'PENDING');
  }, [records]);

  // Calculate Member Totals (Strict Rule: Only APPROVED deductions subtract from score!)
  const memberPointMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of teamMembers) {
      map.set(m.id, 100);
    }
    for (const r of records) {
      if (r.status === 'APPROVED' || !r.status) {
        const current = map.get(r.memberId) ?? 100;
        map.set(r.memberId, Math.max(0, current - r.pointsDeducted));
      }
    }
    return map;
  }, [teamMembers, records]);

  // Pending deductions per member (awaiting Super Admin)
  const memberPendingMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of records) {
      if (r.status === 'PENDING') {
        const current = map.get(r.memberId) ?? 0;
        map.set(r.memberId, Number((current + r.pointsDeducted).toFixed(2)));
      }
    }
    return map;
  }, [records]);

  // Super Admin Verification (Approve or Deny) - Opens On-Screen Popup Modal
  const handleVerifyRecord = (id: string, action: 'APPROVE' | 'REJECT') => {
    const rec = records.find(r => r.id === id);
    if (rec) {
      setVerifyModal({ record: rec, action });
    }
  };

  // Execute Verification from On-Screen Modal
  const executeVerifyRecord = async () => {
    if (!verifyModal) return;
    const { record, action } = verifyModal;
    const isApprove = action === 'APPROVE';
    setVerifyingAction(true);

    try {
      const res = await fetch('/api/points', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: record.id, action })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Failed to update record', 'error');
        setVerifyingAction(false);
        return;
      }

      const updated = records.map(r => r.id === record.id ? {
        ...r,
        status: (isApprove ? 'APPROVED' : 'REJECTED') as 'APPROVED' | 'REJECTED',
        verifiedByName: currentUser.name,
        verifiedAt: new Date().toISOString()
      } : r);

      saveRecords(updated);
      window.dispatchEvent(new Event('points-updated'));
      setVerifyModal(null);
      showToast(isApprove ? 'Deduction Verified & Approved' : 'Deduction Denied (Points Not Deducted)', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error verifying deduction';
      showToast(msg, 'error');
    } finally {
      setVerifyingAction(false);
    }
  };

  return (
    <div className="space-y-6 max-w-[1700px] mx-auto pb-16 px-2 sm:px-4">
      {/* On-screen Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] animate-in fade-in slide-in-from-top-4 duration-300 pointer-events-none">
          <div className={cn(
            "px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-sm font-extrabold border backdrop-blur-md transition-all",
            toastMessage.type === 'error'
              ? "bg-rose-600 text-white border-rose-400 shadow-rose-600/30"
              : "bg-emerald-600 text-white border-emerald-400 shadow-emerald-600/30"
          )}>
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>{toastMessage.text}</span>
          </div>
        </div>
      )}

      {/* Top Main Hero Banner */}
      <div className={cn(
        "relative rounded-3xl p-6 sm:p-8 overflow-hidden transition-all shadow-sm border",
        isSimple 
          ? "bg-white border-[#E8E5DF]" 
          : "glass-card-static border-white/40 shadow-xl"
      )}>
        {/* Subtle Decorative Gradient Glow */}
        <div className="absolute -top-16 -right-16 w-64 h-64 bg-amber-400/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -left-16 w-64 h-64 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-100/90 text-amber-800 text-xs font-bold uppercase tracking-wider border border-amber-300/80 shadow-2xs">
              <Award className="h-3.5 w-3.5 text-amber-600" />
              <span>Official Performance Evaluation System</span>
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-gray-900 tracking-tight flex items-center gap-3">
              <span>Monthly Employee Performance Evaluation Policy</span>
            </h1>

            <p className="text-sm sm:text-base text-gray-600 leading-relaxed font-normal">
              Every employee starts each month with <strong>100 performance points</strong>. These points are evaluated based on work quality, productivity, attendance, ownership, and target completion.
            </p>

            <div className="pt-1 flex flex-wrap items-center gap-3 text-xs text-gray-500">
              <span className="flex items-center gap-1.5 font-semibold text-gray-700 bg-black/5 px-2.5 py-1 rounded-lg">
                <Calendar className="h-3.5 w-3.5 text-amber-600" />
                <span>Active Cycle: {currentMonthStr}</span>
              </span>
              <span className="flex items-center gap-1.5 font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>100 Fresh Points Every Month</span>
              </span>
            </div>
          </div>

          {/* Quick Score Highlight Card */}
          <div className="flex flex-row lg:flex-col items-center justify-center p-5 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg shadow-orange-500/20 shrink-0 w-full sm:w-auto min-w-[200px] gap-3">
            <div className="p-3 bg-white/20 rounded-xl backdrop-blur-xs">
              <Award className="h-8 w-8 text-amber-100" />
            </div>
            <div className="text-center">
              <div className="text-3xl font-black tracking-tight leading-none">100 Pts</div>
              <div className="text-xs font-semibold text-amber-100 mt-1 uppercase tracking-wider">Starting Baseline</div>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200/80 pb-3 overflow-x-auto no-scrollbar whitespace-nowrap">
        <button
          type="button"
          onClick={() => setActiveTab('calendar')}
          className={cn(
            "flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer select-none shrink-0",
            activeTab === 'calendar'
              ? "bg-amber-500 text-white shadow-md shadow-amber-500/20"
              : "bg-white/60 text-gray-600 hover:bg-white hover:text-gray-900 border border-gray-200/70"
          )}
        >
          <Calendar className="h-4 w-4" />
          <span>Daily Points Calendar</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('policy')}
          className={cn(
            "flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer select-none shrink-0",
            activeTab === 'policy'
              ? "bg-amber-500 text-white shadow-md shadow-amber-500/20"
              : "bg-white/60 text-gray-600 hover:bg-white hover:text-gray-900 border border-gray-200/70"
          )}
        >
          <Layers className="h-4 w-4" />
          <span>Point Distribution & Criteria</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('calculator')}
          className={cn(
            "flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer select-none shrink-0",
            activeTab === 'calculator'
              ? "bg-amber-500 text-white shadow-md shadow-amber-500/20"
              : "bg-white/60 text-gray-600 hover:bg-white hover:text-gray-900 border border-gray-200/70"
          )}
        >
          <Calculator className="h-4 w-4" />
          <span>Evaluation Simulator & Score Rating</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('guidelines')}
          className={cn(
            "flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer select-none shrink-0",
            activeTab === 'guidelines'
              ? "bg-amber-500 text-white shadow-md shadow-amber-500/20"
              : "bg-white/60 text-gray-600 hover:bg-white hover:text-gray-900 border border-gray-200/70"
          )}
        >
          <FileText className="h-4 w-4" />
          <span>Manager Responsibilities & Rules</span>
        </button>

        {teamMembers.length > 0 && (
          <button
            type="button"
            onClick={() => setActiveTab('team')}
            className={cn(
              "flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer select-none shrink-0",
              activeTab === 'team'
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                : "bg-white/60 text-indigo-700 hover:bg-white border border-indigo-200"
            )}
          >
            <UserCheck className="h-4 w-4" />
            <span>
              {isTeamMember
                ? `My Point Deductions (${records.length})`
                : `Team Evaluations & Records (${teamMembers.length})`}
            </span>
            {pendingRecords.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black shrink-0 animate-pulse">
                {pendingRecords.length} pending
              </span>
            )}
          </button>
        )}
      </div>

      {/* TAB 0: DAILY POINTS CALENDAR VIEW */}
      {activeTab === 'calendar' && (
        <DailyPointsCalendar
          currentUser={currentUser}
          teamMembers={teamMembers}
          records={records}
          isManagerOrAdmin={isManagerOrAdmin}
          isSuperAdmin={isSuperAdmin}
          canDeductForMember={canDeductForMember}
          onOpenDeductModal={handleOpenDeductModal}
          onDeleteRecord={handleDeleteRecord}
          onVerifyRecord={handleVerifyRecord}
        />
      )}

      {/* TAB 1: POLICY & POINT DISTRIBUTION */}
      {activeTab === 'policy' && (
        <div className="space-y-8 animate-in fade-in duration-200">
          {/* Section 2 & 3: Parameters Grid */}
          <div>
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-gray-900 flex items-center gap-2">
                  <span className="w-2.5 h-6 rounded-full bg-amber-500 inline-block" />
                  <span>2. Performance Point Distribution & Evaluation Criteria</span>
                </h2>
                <p className="text-xs text-gray-500 mt-1">
                  100 points are allocated across 7 parameters reflecting work discipline, productivity, and ownership.
                </p>
              </div>
              <span className="text-xs font-bold px-3 py-1 bg-amber-100 text-amber-800 rounded-lg shrink-0">
                Total: 100 Points
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {PARAMETERS.map((param) => {
                const IconComponent = param.icon;
                return (
                  <div
                    key={param.id}
                    className={cn(
                      "rounded-2xl p-5 border flex flex-col justify-between transition-all hover:shadow-md group",
                      isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/50"
                    )}
                  >
                    <div>
                      {/* Top Bar with Number & Badge */}
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-black text-gray-400">#{param.id}</span>
                        <span className={cn("text-xs font-black px-2.5 py-1 rounded-lg border", param.lightBg)}>
                          {param.points} Points
                        </span>
                      </div>

                      {/* Icon & Title */}
                      <div className="flex items-center gap-3 mb-2.5">
                        <div className={cn("p-2.5 rounded-xl text-white bg-gradient-to-br shadow-sm", param.color)}>
                          <IconComponent className="h-5 w-5" />
                        </div>
                        <h3 className="font-bold text-gray-900 text-base leading-snug">
                          {param.name}
                        </h3>
                      </div>

                      {/* Criteria */}
                      <p className="text-xs font-medium text-gray-700 mb-3 leading-relaxed">
                        <span className="font-bold text-gray-900">Criteria:</span> {param.criteria}
                      </p>
                    </div>

                    {/* Deduction Guideline */}
                    <div className="pt-3 border-t border-gray-100 text-[11px] text-gray-500 italic leading-snug">
                      <span className="font-semibold text-amber-700 not-italic">When deducted:</span> {param.guideline}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 6: Monthly Final Score & Rating Tiers */}
          <div className={cn(
            "rounded-3xl p-6 sm:p-7 border",
            isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/50"
          )}>
            <div className="mb-4">
              <h2 className="text-lg sm:text-xl font-bold text-gray-900 flex items-center gap-2">
                <span className="w-2.5 h-6 rounded-full bg-emerald-500 inline-block" />
                <span>6. Monthly Final Score & Performance Rating Ladder</span>
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                The remaining points at the end of the month determine the employee&apos;s final performance score and appraisal tier.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              {RATING_TIERS.map((tier) => (
                <div 
                  key={tier.rating}
                  className="rounded-2xl p-4 border border-gray-200/80 bg-white/70 flex flex-col justify-between hover:scale-[1.02] transition-transform shadow-2xs"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-lg font-black text-gray-900">{tier.range}</span>
                      <span className="text-[10px] font-bold text-gray-400 uppercase">Points</span>
                    </div>

                    <div className={cn("inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-black uppercase tracking-wider border mb-2", tier.badgeClass)}>
                      <span>{tier.rating}</span>
                    </div>

                    <p className="text-xs text-gray-600 leading-relaxed font-normal">
                      {tier.desc}
                    </p>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-gray-100 overflow-hidden mt-3">
                    <div className={cn("h-full rounded-full", tier.barColor)} style={{ width: `${tier.max}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Purpose Box */}
          <div className="rounded-2xl p-5 bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/5 border border-amber-200/80 flex items-start gap-3.5">
            <div className="p-2 bg-amber-500 text-white rounded-xl shrink-0 mt-0.5">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-gray-900 mb-1">Purpose of the Evaluation Policy</h4>
              <p className="text-xs text-gray-700 leading-relaxed font-medium">
                This system is designed to maintain work discipline, improve productivity and ensure that every employee takes full responsibility for their work, quality, and targets without requiring continuous supervision.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INTERACTIVE EVALUATION SIMULATOR & CALCULATOR */}
      {activeTab === 'calculator' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Parameter Deductions Slider / Form */}
            <div className={cn(
              "lg:col-span-8 rounded-3xl p-6 border space-y-6",
              isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/50"
            )}>
              <div className="flex items-center justify-between border-b border-gray-200/70 pb-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                    <Calculator className="h-5 w-5 text-amber-600" />
                    <span>Point Deduction & Score Simulator</span>
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Adjust deductions across parameters to preview score outcome and performance rating tier.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setDeductions({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors cursor-pointer"
                  title="Reset to 100 Fresh Points"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset All</span>
                </button>
              </div>

              {/* Parameter Rows */}
              <div className="space-y-4">
                {PARAMETERS.map((param) => {
                  const IconComp = param.icon;
                  const currentDeduction = deductions[param.id] || 0;
                  const pointsRemaining = param.points - currentDeduction;

                  return (
                    <div 
                      key={param.id}
                      className="p-4 rounded-2xl bg-white/60 border border-gray-200/70 hover:border-amber-300/80 transition-all space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className={cn("p-2 rounded-lg text-white bg-gradient-to-br", param.color)}>
                            <IconComp className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="font-bold text-gray-900 text-sm">{param.name}</div>
                            <div className="text-[11px] text-gray-500">{param.criteria}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
                          <span className="text-xs font-bold text-gray-400">
                            Max: {param.points} pts
                          </span>
                          <span className={cn(
                            "text-xs font-black px-2.5 py-1 rounded-lg border",
                            currentDeduction > 0 
                              ? "bg-rose-50 text-rose-700 border-rose-200" 
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          )}>
                            {pointsRemaining} / {param.points} pts
                          </span>
                        </div>
                      </div>

                      {/* Deduction Slider Control */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-semibold text-gray-600">
                          <span>Deductions: <strong className="text-rose-600">-{currentDeduction} pts</strong></span>
                          <span className="text-[11px] text-gray-400">Seriousness: {currentDeduction === 0 ? 'None (Full Points)' : currentDeduction >= param.points ? 'Maximum Deduction' : 'Partial Deduction'}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={param.points}
                          step={1}
                          value={currentDeduction}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10) || 0;
                            setDeductions(prev => ({ ...prev, [param.id]: val }));
                          }}
                          className="w-full accent-amber-600 cursor-pointer h-2 bg-gray-200 rounded-lg"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Live Result Meter */}
            <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-6">
              <div className={cn(
                "rounded-3xl p-6 border text-center space-y-5 shadow-lg",
                isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/60 shadow-xl"
              )}>
                <div className="text-xs font-bold text-gray-400 uppercase tracking-widest">
                  Projected Monthly Score
                </div>

                <div className="relative inline-flex items-center justify-center">
                  <div className="w-32 h-32 rounded-full border-8 border-gray-100 flex flex-col items-center justify-center relative overflow-hidden bg-white shadow-inner">
                    <span className="text-4xl font-black text-gray-900 tracking-tight leading-none">
                      {calculatedScore}
                    </span>
                    <span className="text-[11px] font-bold text-gray-400 mt-1 uppercase">
                      / 100 Pts
                    </span>
                  </div>
                </div>

                {/* Rating Badge */}
                <div>
                  <div className={cn("inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-black uppercase tracking-wider border shadow-2xs", currentTier.badgeClass)}>
                    <Award className="h-4 w-4" />
                    <span>{currentTier.rating}</span>
                  </div>
                  <p className="text-xs text-gray-500 mt-2 px-2 font-medium">
                    {currentTier.desc}
                  </p>
                </div>

                {/* Breakdown Stats */}
                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-gray-100 text-left">
                  <div className="p-3 bg-gray-50 rounded-xl">
                    <div className="text-[10px] font-bold text-gray-400 uppercase">Starting</div>
                    <div className="text-sm font-black text-gray-800">100 Pts</div>
                  </div>
                  <div className="p-3 bg-rose-50 rounded-xl">
                    <div className="text-[10px] font-bold text-rose-500 uppercase">Deductions</div>
                    <div className="text-sm font-black text-rose-700">-{totalDeducted} Pts</div>
                  </div>
                </div>

                {/* Quick Info Box */}
                <div className="text-[11px] text-gray-500 bg-amber-50/80 p-3 rounded-xl border border-amber-200/80 text-left leading-relaxed">
                  <strong>Section 4 Policy:</strong> Points may be deducted if an employee does not meet standards. All deductions must have a valid reason and should be recorded by the manager.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: GUIDELINES & GENERAL RULES */}
      {activeTab === 'guidelines' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Section 4 & 5: Point Deduction & Manager Responsibility */}
            <div className={cn(
              "rounded-3xl p-6 sm:p-7 border space-y-4",
              isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/50"
            )}>
              <div className="flex items-center gap-2.5 pb-3 border-b border-gray-100">
                <div className="p-2.5 bg-amber-100 text-amber-800 rounded-xl">
                  <Briefcase className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 text-base">5. Manager&apos;s Responsibility</h3>
                  <p className="text-xs text-gray-500">Evaluation oversight and deduction governance</p>
                </div>
              </div>

              <p className="text-xs text-gray-600 leading-relaxed font-medium">
                The respective manager will be responsible for:
              </p>

              <ul className="space-y-2.5 text-xs text-gray-700">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong>Monitoring employee performance and attendance</strong> on a continuous daily basis.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong>Reviewing task progress and target completion</strong> against assigned deadlines.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong>Evaluating work quality, ownership and teamwork</strong> across department modules.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong>Deciding point deductions</strong> based on actual performance and issue frequency.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong>Maintaining records of deductions and their reasons</strong> with documented justification.</span>
                </li>
              </ul>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 font-semibold">
                Note: The final point evaluation will be managed by the respective manager.
              </div>
            </div>

            {/* Section 7: General Rules */}
            <div className={cn(
              "rounded-3xl p-6 sm:p-7 border space-y-4",
              isSimple ? "bg-white border-gray-200" : "glass-card-static border-white/50"
            )}>
              <div className="flex items-center gap-2.5 pb-3 border-b border-gray-100">
                <div className="p-2.5 bg-blue-100 text-blue-800 rounded-xl">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 text-base">7. General Rules & Principles</h3>
                  <p className="text-xs text-gray-500">Core guidelines applicable to all staff</p>
                </div>
              </div>

              <div className="space-y-3 text-xs text-gray-700">
                <div className="p-3.5 rounded-2xl bg-white/70 border border-gray-200 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0">1</span>
                  <div>
                    <h5 className="font-bold text-gray-900 mb-0.5">100 Fresh Points Every Month</h5>
                    <p className="text-gray-600">Every employee starts each month with 100 fresh performance points. Points do not carry forward to the next month.</p>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/70 border border-gray-200 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center shrink-0">2</span>
                  <div>
                    <h5 className="font-bold text-gray-900 mb-0.5">No Carry-Forward</h5>
                    <p className="text-gray-600">Scores reset at the start of every calendar month. Previous month scores are archived for appraisals.</p>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/70 border border-gray-200 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-800 font-bold flex items-center justify-center shrink-0">3</span>
                  <div>
                    <h5 className="font-bold text-gray-900 mb-0.5">Objective, Evidence-Based Deductions</h5>
                    <p className="text-gray-600">All deductions must be based on actual performance and recorded with clear reasoning.</p>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/70 border border-gray-200 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-purple-100 text-purple-800 font-bold flex items-center justify-center shrink-0">4</span>
                  <div>
                    <h5 className="font-bold text-gray-900 mb-0.5">Consistency Throughout Month</h5>
                    <p className="text-gray-600">Employees are expected to maintain consistent work quality and punctuality across all workdays.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: EVALUATIONS & DEDUCTION RECORDS (Scoped by role) */}
      {activeTab === 'team' && teamMembers.length > 0 && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-gray-900 flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-indigo-600" />
                <span>
                  {isTeamMember
                    ? `My Performance Points & Deductions (${currentMonthStr})`
                    : isDataAnalyst
                      ? `All Departments Performance Points (${currentMonthStr})`
                      : `Team Member Performance Points (${currentMonthStr})`}
                </span>
              </h2>
              <p className="text-xs text-gray-700 font-semibold mt-1">
                {isTeamMember
                  ? 'View your monthly point balance, deducted points, cut reasons, and verification status.'
                  : isDataAnalyst
                    ? 'Company-wide visibility across all departments showing employee scores, point deductions, and reasons.'
                    : isManagerPointViewRole(currentUser.role)
                      ? `Monitor point status and recorded deductions for your department (${currentUser.departmentName}) and yourself.`
                      : 'Monitor team point status, review recorded deductions, and manage evaluations as outlined in Section 5.'}
              </p>
            </div>

            {manageableMembers.length > 0 && (
              <button
                type="button"
                onClick={() => handleOpenDeductModal(manageableMembers[0].id)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/20 cursor-pointer self-start sm:self-auto"
              >
                <Plus className="h-4 w-4" />
                <span>Record Point Deduction</span>
              </button>
            )}
          </div>

          {/* Team Members Score Cards */}
          <div className={cn(
            "grid gap-4",
            isTeamMember ? "grid-cols-1 max-w-md" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          )}>
            {teamMembers.map((member) => {
              const currentPts = memberPointMap.get(member.id) ?? 100;
              const memberTier = RATING_TIERS.find(t => currentPts >= t.min && currentPts <= t.max) || RATING_TIERS[4];
              const memberRecords = records.filter(r => r.memberId === member.id);
              const isAllowedToDeduct = canDeductForMember(member);

              return (
                <div
                  key={member.id}
                  className="rounded-2xl p-5 border flex flex-col justify-between hover:shadow-lg transition-all bg-white/50 backdrop-blur-md border-white/60 shadow-sm"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div>
                        <h4 className="font-extrabold text-gray-950 text-base">{member.name}</h4>
                        <p className="text-xs font-bold text-gray-700">{member.department?.name || 'Department'}</p>
                      </div>

                      <div className="text-right">
                        <div className="text-2xl font-black text-gray-950">{currentPts}</div>
                        <div className="text-[10px] text-gray-600 uppercase font-black">/ 100 Pts</div>
                      </div>
                    </div>

                    {/* Reporting Manager Info */}
                    <div className="mb-3">
                      {member.manager ? (
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-900 bg-white/70 border border-amber-200/80 px-2.5 py-1 rounded-md shadow-2xs">
                          <Users className="h-3.5 w-3.5 text-[#CC9630]" />
                          <span>Reports to: <strong className="text-gray-950 font-black">{member.manager.name}</strong></span>
                        </div>
                      ) : (
                        <span className="text-[10px] text-gray-500 font-semibold italic">No manager assigned</span>
                      )}
                    </div>

                    <div className="mb-2">
                      <span className={cn("inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border", memberTier.badgeClass)}>
                        {memberTier.rating}
                      </span>
                    </div>

                    {/* Pending Verification Notice if any */}
                    {(memberPendingMap.get(member.id) || 0) > 0 && (
                      <div className="mb-3">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-black bg-amber-100/90 text-amber-950 border border-amber-300">
                          <Clock className="h-3.5 w-3.5 text-amber-700 animate-pulse" />
                          <span>⏳ {memberPendingMap.get(member.id)} pts pending verification</span>
                        </span>
                      </div>
                    )}

                    <div className="w-full h-2 rounded-full bg-gray-200/80 overflow-hidden mb-3">
                      <div className={cn("h-full rounded-full", memberTier.barColor)} style={{ width: `${currentPts}%` }} />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-gray-200/60 flex items-center justify-between text-xs">
                    <span className="text-gray-800 font-extrabold">
                      {memberRecords.length} {memberRecords.length === 1 ? 'deduction' : 'deductions'}
                    </span>
                    {isAllowedToDeduct ? (
                      <button
                        type="button"
                        onClick={() => handleOpenDeductModal(member.id)}
                        className="text-indigo-700 font-black hover:underline cursor-pointer flex items-center gap-0.5"
                      >
                        <Plus className="h-4 w-4" /> Deduct
                      </button>
                    ) : (
                      <span 
                        className="text-gray-600 text-xs font-bold flex items-center gap-1 select-none"
                        title={`Only ${member.manager?.name || 'Assigned Manager'} can cut points for this user`}
                      >
                        🔒 Manager Only
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Super Admin Verification Alert Banner if pending */}
          {!isTeamMember && pendingRecords.length > 0 && (
            <div id="pending-approvals" className="p-4 rounded-3xl bg-amber-50/80 backdrop-blur-md border border-amber-300/80 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm scroll-mt-20">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-black text-amber-950 flex items-center gap-2">
                    <span>Super Admin Verification Required</span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black">
                      {pendingRecords.length} Pending
                    </span>
                  </h4>
                  <p className="text-xs font-semibold text-amber-900 mt-0.5">
                    Reporting managers dwara add kiye gaye point deductions Super Admin ke verify karne ke baad hi deduct honge. Agar Super Admin deny kar deta hai to points cut nahi honge.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Recorded Deductions Log Table */}
          <div className="rounded-3xl p-6 bg-white/50 backdrop-blur-md border border-white/60 shadow-md">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-black text-gray-950 flex items-center gap-2">
                <FileText className="h-5 w-5 text-indigo-600" />
                <span>
                  {isTeamMember
                    ? `My Point Deduction Records (${records.length})`
                    : `Recorded Deductions History (${records.length})`}
                </span>
              </h3>
              <span className="text-xs text-gray-700 font-bold bg-white/80 px-3 py-1 rounded-lg border border-gray-200/80 shadow-2xs">
                Only Verified deductions subtract points
              </span>
            </div>

            {records.length === 0 ? (
              <div className="py-10 text-center text-gray-600 font-bold text-xs bg-white/50 rounded-2xl border border-dashed border-gray-300">
                {isTeamMember
                  ? 'No point deductions have been recorded for you this month. You currently have 100 points.'
                  : 'No point deductions have been recorded for this month. All visible members currently have 100 points.'}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-white/70 bg-white/60 backdrop-blur-xs">
                <table className="w-full text-xs text-left">
                  <thead className="bg-white/80 text-gray-950 uppercase font-black text-[11px] border-b border-gray-200/80 tracking-wider">
                    <tr>
                      <th className="py-3.5 px-4 font-black text-gray-950">Date</th>
                      <th className="py-3.5 px-4 font-black text-gray-950">Team Member</th>
                      <th className="py-3.5 px-4 text-center font-black text-gray-950">Points Deducted</th>
                      <th className="py-3.5 px-4 font-black text-gray-950">Reason / Justification</th>
                      <th className="py-3.5 px-4 font-black text-gray-950">Recorded By</th>
                      <th className="py-3.5 px-4 font-black text-gray-950">Status</th>
                      {canShowActionColumn && (
                        <th className="py-3.5 px-4 text-center font-black text-gray-950">Action</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200/70 text-gray-900 bg-white/40">
                    {records.map((r) => {
                      const canDeleteRow = isSuperAdmin || manageableMembers.some(m => m.id === r.memberId);
                      return (
                      <tr key={r.id} className="hover:bg-white/70 transition-colors">
                        <td className="py-3.5 px-4 text-gray-950 font-bold whitespace-nowrap">{r.date}</td>
                        <td className="py-3.5 px-4 font-black text-gray-950 text-xs">{r.memberName}</td>
                        <td className="py-3.5 px-4 text-center font-black text-rose-600 text-sm whitespace-nowrap">
                          -{r.pointsDeducted} pts
                        </td>
                        <td className="py-3.5 px-4 text-gray-950 font-semibold max-w-xs">{r.reason}</td>
                        <td className="py-3.5 px-4 text-gray-950 font-bold">{r.recordedBy}</td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {r.status === 'PENDING' ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black bg-amber-100 text-amber-950 border border-amber-300 shadow-2xs">
                              <Clock className="h-3.5 w-3.5 text-amber-700 animate-pulse" />
                              <span>Pending Verification</span>
                            </span>
                          ) : r.status === 'APPROVED' ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-950 border border-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                              <span>Verified & Deducted</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black bg-rose-100 text-rose-950 border border-rose-300" title={r.rejectionReason || 'Denied by Super Admin'}>
                              <XCircle className="h-3.5 w-3.5 text-rose-700" />
                              <span>Denied (No Cut)</span>
                            </span>
                          )}
                        </td>
                        {canShowActionColumn && (
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              {isSuperAdmin && r.status === 'PENDING' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleVerifyRecord(r.id, 'APPROVE')}
                                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-black shadow-xs transition-all cursor-pointer flex items-center gap-1"
                                    title="Approve & Apply Deduction"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleVerifyRecord(r.id, 'REJECT')}
                                    className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-black shadow-xs transition-all cursor-pointer flex items-center gap-1"
                                    title="Deny Deduction (Points will NOT be cut)"
                                  >
                                    <XCircle className="h-3.5 w-3.5" /> Deny
                                  </button>
                                </>
                              )}
                              {canDeleteRow && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRecord(r.id)}
                                  className="p-1.5 text-gray-600 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                  title="Delete this record"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Record Deduction Modal */}
          {isAddModalOpen && typeof document !== 'undefined' && createPortal(
            <div 
              className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
              onClick={() => setIsAddModalOpen(false)}
            >
              <div 
                className="relative w-full max-w-lg p-6 sm:p-7 rounded-3xl bg-white shadow-2xl border border-indigo-200 animate-in fade-in zoom-in-95 duration-200 my-auto max-h-[92vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <h3 className="text-lg font-bold text-gray-900 mb-1 flex items-center gap-2">
                  <Award className="h-5 w-5 text-indigo-600" />
                  <span>Record Point Deduction</span>
                </h3>
                <p className="text-xs text-gray-500 mb-4">
                  As per Section 4 of the policy, all deductions must have a valid recorded reason.
                </p>

                <form onSubmit={handleRecordDeduction} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Select Team Member *</label>
                      {manageableMembers.length === 0 ? (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 font-medium">
                          ⚠️ You are not assigned as the Reporting Manager for any team member. As per policy, only the designated Reporting Manager can cut/deduct points.
                        </div>
                      ) : (
                        <select
                          value={currentMemberId}
                          onChange={(e) => setSelectedMemberId(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                          required
                        >
                          {manageableMembers.map(m => (
                            <option key={m.id} value={m.id}>{m.name} ({m.department?.name || 'Dept'})</option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Deduction Date *</label>
                      <input
                        type="date"
                        value={deductionDate}
                        max={format(new Date(), 'yyyy-MM-dd')}
                        onChange={(e) => setDeductionDate(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                        required
                      />
                    </div>
                  </div>

                  {/* 1 to 5 Points Selector */}
                  <div className="p-3.5 bg-gradient-to-br from-amber-50/70 to-indigo-50/40 rounded-2xl border border-amber-200/80 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-black text-gray-900">
                        Points to Deduct (Choose 1 to 5 Points) *
                      </label>
                      <span className="text-xs font-black text-rose-600 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-md">
                        -{deductionPoints} {deductionPoints === 1 ? 'Point' : 'Points'}
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-2">
                      {[1, 2, 3, 4, 5].map((pts) => {
                        const isSelected = deductionPoints === pts;
                        return (
                          <button
                            key={pts}
                            type="button"
                            onClick={() => setDeductionPoints(pts)}
                            className={cn(
                              "py-2.5 px-2 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center select-none shadow-2xs",
                              isSelected
                                ? pts >= 4
                                  ? "bg-rose-600 text-white border-rose-700 shadow-md ring-2 ring-rose-400/50 scale-105"
                                  : pts >= 3
                                    ? "bg-amber-500 text-white border-amber-600 shadow-md ring-2 ring-amber-400/50 scale-105"
                                    : "bg-indigo-600 text-white border-indigo-700 shadow-md ring-2 ring-indigo-400/50 scale-105"
                                : "bg-white hover:bg-gray-50 text-gray-800 border-gray-200 hover:border-gray-300"
                            )}
                          >
                            <span className="text-base font-black">-{pts}</span>
                            <span className={cn(
                              "text-[10px] font-bold uppercase tracking-wider",
                              isSelected ? "text-white/90" : "text-gray-500"
                            )}>
                              {pts === 1 ? 'Point' : 'Points'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-black text-gray-900 mb-1">
                      Reason / Justification * (Mandatory)
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={deductionReason}
                      onChange={(e) => setDeductionReason(e.target.value)}
                      placeholder="Specify the exact valid reason for deducting points (e.g. repeated late delivery, quality defect, task blocker ignored)..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/50 resize-none min-h-[90px]"
                    />
                  </div>

                  {/* Super Admin Verification Notice */}
                  <div className="p-3 bg-amber-500/10 border border-amber-300/60 rounded-xl flex items-start gap-2.5 text-xs text-amber-950">
                    <ShieldCheck className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold block">Super Admin Verification Required</span>
                      <span className="text-[11px] text-gray-600 leading-tight block mt-0.5">
                        Jaise hi aap save karenge, yeh deduction Super Admin ke portal par verification ke liye jayegi. Super Admin dwara approve karne ke baad hi points deduct honge.
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => setIsAddModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={manageableMembers.length === 0 || submittingDeduction || !deductionReason.trim()}
                      className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow-md shadow-indigo-600/30 cursor-pointer"
                    >
                      {submittingDeduction ? 'Saving...' : 'Save Deduction Record'}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )}
        </div>
      )}

      {/* Super Admin Verification Modal (Approve / Deny) */}
      {verifyModal && typeof document !== 'undefined' && createPortal(
        <div 
          className="fixed inset-0 z-[120] overflow-y-auto flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => !verifyingAction && setVerifyModal(null)}
        >
          <div 
            className="relative w-full max-w-md p-6 sm:p-7 rounded-3xl bg-white shadow-2xl border border-gray-100 animate-in zoom-in-95 duration-200 my-auto max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Badge Icon & Title */}
            <div className="flex items-center gap-3.5 mb-4">
              <div className={cn(
                "w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-md",
                verifyModal.action === 'APPROVE'
                  ? "bg-emerald-100 text-emerald-600 border border-emerald-200 shadow-emerald-500/20"
                  : "bg-rose-100 text-rose-600 border border-rose-200 shadow-rose-500/20"
              )}>
                {verifyModal.action === 'APPROVE' ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : (
                  <XCircle className="w-6 h-6" />
                )}
              </div>
              <div>
                <h3 className="text-base font-black text-gray-950">
                  {verifyModal.action === 'APPROVE' ? 'Approve Point Deduction' : 'Deny Point Deduction'}
                </h3>
                <p className="text-xs font-semibold text-gray-500">
                  Super Admin Verification Required
                </p>
              </div>
            </div>

            {/* Prompt explanation */}
            <p className="text-xs text-gray-700 font-semibold mb-4 leading-relaxed">
              {verifyModal.action === 'APPROVE'
                ? 'Kya aap iss deduction record ko Approve karna chahte hain? Approve karne par points deduct ho jayenge.'
                : 'Kya aap iss deduction record ko Deny/Reject karna chahte hain? Deny karne par points cut nahi honge.'}
            </p>

            {/* Deduction Record Summary Box */}
            <div className="p-3.5 rounded-2xl bg-gray-50/90 border border-gray-200/80 space-y-2 mb-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-bold">Team Member:</span>
                <span className="text-gray-950 font-black">{verifyModal.record.memberName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-bold">Date:</span>
                <span className="text-gray-900 font-bold">{verifyModal.record.date}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-bold">Parameter:</span>
                <span className="text-indigo-950 font-black">{verifyModal.record.parameterName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-bold">Points:</span>
                <span className="text-rose-600 font-black text-sm">-{verifyModal.record.pointsDeducted} pts</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-bold">Recorded By:</span>
                <span className="text-gray-900 font-bold">{verifyModal.record.recordedBy}</span>
              </div>
              {verifyModal.record.reason && (
                <div className="pt-2 border-t border-gray-200/80">
                  <span className="text-gray-500 font-bold block mb-1">Reason / Justification:</span>
                  <p className="text-gray-900 font-semibold italic bg-white p-2.5 rounded-xl border border-gray-200/80">
                    &ldquo;{verifyModal.record.reason}&rdquo;
                  </p>
                </div>
              )}
            </div>

            {/* Impact Notice */}
            <div className={cn(
              "p-2.5 rounded-xl text-xs font-bold mb-5 flex items-center gap-2",
              verifyModal.action === 'APPROVE'
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : "bg-rose-50 text-rose-800 border border-rose-200"
            )}>
              {verifyModal.action === 'APPROVE' ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Points {verifyModal.record.memberName} ke monthly score se subtract ho jayenge.</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Points cut nahi honge. Record deny ho jayega.</span>
                </>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setVerifyModal(null)}
                disabled={verifyingAction}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-100 transition-all cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeVerifyRecord}
                disabled={verifyingAction}
                className={cn(
                  "px-5 py-2.5 rounded-xl text-white text-xs font-black shadow-lg transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50",
                  verifyModal.action === 'APPROVE'
                    ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/30"
                    : "bg-rose-600 hover:bg-rose-700 shadow-rose-600/30"
                )}
              >
                {verifyingAction ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Processing...</span>
                  </>
                ) : verifyModal.action === 'APPROVE' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirm & Approve (-{verifyModal.record.pointsDeducted} pts)</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4" />
                    <span>Confirm & Deny (No Cut)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Record Confirmation Modal */}
      {deleteModalRecord && typeof document !== 'undefined' && createPortal(
        <div 
          className="fixed inset-0 z-[120] overflow-y-auto flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => !deletingRecord && setDeleteModalRecord(null)}
        >
          <div 
            className="relative w-full max-w-md p-6 sm:p-7 rounded-3xl bg-white shadow-2xl border border-gray-100 animate-in zoom-in-95 duration-200 my-auto max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3.5 mb-4">
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 bg-rose-100 text-rose-600 border border-rose-200 shadow-md shadow-rose-500/20">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-gray-950">Remove Deduction Record</h3>
                <p className="text-xs font-semibold text-gray-500">Are you sure you want to remove this record?</p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-gray-50/90 border border-gray-200/80 space-y-1.5 mb-5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-bold">Team Member:</span>
                <span className="text-gray-950 font-black">{deleteModalRecord.memberName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-bold">Date:</span>
                <span className="text-gray-900 font-bold">{deleteModalRecord.date}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-bold">Parameter:</span>
                <span className="text-indigo-950 font-bold">{deleteModalRecord.parameterName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-bold">Points:</span>
                <span className="text-rose-600 font-black">-{deleteModalRecord.pointsDeducted} pts</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteModalRecord(null)}
                disabled={deletingRecord}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-100 transition-all cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeDeleteRecord}
                disabled={deletingRecord}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-lg shadow-rose-600/30 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {deletingRecord ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Removing...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Confirm & Remove</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

