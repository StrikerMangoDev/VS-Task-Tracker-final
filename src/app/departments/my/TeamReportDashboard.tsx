'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { KpiCard } from '@/components/dashboard/KpiCard';
import DepartmentFilterBar from '@/components/dashboard/DepartmentFilterBar';
import { format, startOfMonth, endOfMonth, addDays, subDays } from 'date-fns';
import { Eye, Pencil, Calendar, LayoutDashboard, FileText, CheckCircle2, AlertCircle, PlusCircle, Target, Users, Play, CheckCircle, Pause, Trash2, Clock, Filter, History, ChevronDown, Check, Search, X, AlertTriangle, ClipboardList, Download, RotateCcw, Copy, Lock, Pin, ExternalLink } from 'lucide-react';

function normalizeRawDocHref(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || /^(javascript|data|vbscript):/i.test(trimmed)) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}
import { cn, adjustDueDateTime } from '@/lib/utils';
import { sumNonWorkingBreakSeconds, getIstDateString } from '@/lib/date/ist';
import { hasDataAnalystAccess } from '@/lib/auth/data-analyst';
import { useTheme } from '@/lib/theme';
import { TaskHistoryDialog } from '@/components/TaskHistoryDialog';
import { TaskBlockersSection, parseBlockersFromDesc } from '@/components/TaskBlockersSection';
import { TaskKeyPointsEditor, TaskChecklistInteractiveView, parseChecklistFromDesc, encodeChecklistIntoDesc, TaskChecklistItem } from '@/components/TaskChecklistSection';
import { downloadDepartmentReportPdf, PdfReportData, ReportPeriodType } from '@/lib/monthly-report-pdf';
import { buildTodayShortReportText, buildTodayShortReportHtml } from '@/lib/today-report-text';
import { isPermanentSalesTodayReportTask, parseSalesTodayReportMetrics } from '@/lib/sales-today-report-helpers';
import { isWebinarCalendarTask } from '@/lib/webinar-task-helpers';

function TaskTimerRow({ task, onStatusChange, modules, isReadOnly = false, currentUserId, isSales = false, isSEO = false, departmentName = '', onEditTask, onDeleteTask, onHistoryTask, onNotify }: any) {
  // Only the assigned user can start/pause/complete or fill achievements/remarks
  const isAssignedToCurrentUser = Boolean(
    currentUserId && (task.assignedToId === currentUserId || task.assignedTo?.id === currentUserId)
  );
  const effectiveReadOnly = isReadOnly || !isAssignedToCurrentUser;

  const isSalesTodayReport = isPermanentSalesTodayReportTask(task);
  const isWebinarCalTask = isWebinarCalendarTask(task);
  const isSEODepartment = isSEO || (modules || []).some((m: any) => (m.name || '').toLowerCase().includes('seo')) || (task.title || '').toLowerCase().includes('seo') || (task.description || '').toLowerCase().includes('seo');
  const isEcommerceDepartment = (modules || []).some((m: any) => (m.name || '').toLowerCase().includes('commerce')) || (task.title || '').toLowerCase().includes('commerce') || (task.description || '').toLowerCase().includes('commerce');
  const isSocialMediaOnly = !isSales && (departmentName || '').toLowerCase().includes('social');
  const isSocialDept = isSales ? false : ((departmentName || '').toLowerCase().includes('social') || (modules || []).some((m: any) => (m.name || '').toLowerCase().includes('social')) || (task.description || '').toLowerCase().includes('social'));
  const isStandardTaskDepartment = !isSocialDept && !isSales;

  const get7PMCutoff = (startedAt: Date) => {
    const cutoff = new Date(startedAt);
    if (startedAt.getHours() > 19 || (startedAt.getHours() === 19 && startedAt.getMinutes() >= 15)) {
      cutoff.setDate(cutoff.getDate() + 1);
    }
    cutoff.setHours(19, 15, 0, 0);
    return cutoff;
  };

  const [currentStatus, setCurrentStatus] = useState(task.status);
  const [currentStartedAt, setCurrentStartedAt] = useState(task.startedAt);
  const [currentTimeSpent, setCurrentTimeSpent] = useState(task.timeSpent || 0);
  const hasAutoPausedRef = React.useRef(false);

  React.useEffect(() => {
    setCurrentStatus(task.status);
    setCurrentStartedAt(task.startedAt);
    setCurrentTimeSpent(task.timeSpent || 0);
  }, [task.status, task.startedAt, task.timeSpent]);

  const [elapsed, setElapsed] = useState(() => {
    if (task.status === 'IN_PROGRESS' && task.startedAt) {
      const started = new Date(task.startedAt);
      const cutoff = get7PMCutoff(started);
      const effectiveEnd = new Date() > cutoff ? cutoff : new Date();
      return (task.timeSpent || 0) + Math.max(0, Math.floor((effectiveEnd.getTime() - started.getTime()) / 1000));
    }
    return task.timeSpent || 0;
  });

  React.useEffect(() => {
    if (currentStatus !== 'IN_PROGRESS') {
      setElapsed(currentTimeSpent || 0);
    }
  }, [currentStatus, currentTimeSpent]);

  const [isUpdating, setIsUpdating] = useState(false);
  const [remark, setRemark] = useState(task.completionRemark || '');

  const parseTaskDescription = (desc: string) => {
    const moduleMatch = desc?.match(/MODULE:([^\s|]+)/);
    const channelMatch = desc?.match(/CHANNEL:([^\s|]+)/);
    const targetMatch = desc?.match(/TARGET:(\d+)/);
    const achievedMatch = desc?.match(/ACHIEVED:(\d+)/);
    const callAchievedMatch = desc?.match(/ACHIEVED_CALL:(\d+)/);
    const amountAchievedMatch = desc?.match(/ACHIEVED_AMOUNT:(\d+)/);

    const shortTargetMatch = desc?.match(/SHORT_TARGET:(\d+)/);
    const longTargetMatch = desc?.match(/LONG_TARGET:(\d+)/);
    const postTargetMatch = desc?.match(/POST_TARGET:(\d+)/);
    const carouselTargetMatch = desc?.match(/CAROUSEL_TARGET:(\d+)/);
    const bannerTargetMatch = desc?.match(/BANNER_TARGET:(\d+)/);
    const thumbnailTargetMatch = desc?.match(/THUMBNAIL_TARGET:(\d+)/);

    const shortAchievedMatch = desc?.match(/SHORT_ACHIEVED:(\d+)/);
    const longAchievedMatch = desc?.match(/LONG_ACHIEVED:(\d+)/);
    const postAchievedMatch = desc?.match(/POST_ACHIEVED:(\d+)/);
    const carouselAchievedMatch = desc?.match(/CAROUSEL_ACHIEVED:(\d+)/);
    const bannerAchievedMatch = desc?.match(/BANNER_ACHIEVED:(\d+)/);
    const thumbnailAchievedMatch = desc?.match(/THUMBNAIL_ACHIEVED:(\d+)/);

    const isSavedMatch = desc?.includes('IS_ACHIEVED_SAVED:true');

    const descMatch = desc?.match(/DESC:([^|]+)/) || desc?.match(/DESCRIPTION:([^|]+)/);
    const description = descMatch ? descMatch[1].trim() : '';
    const rawDocMatch = desc?.match(/RAW_DOC_LINK:([^|]+)/);
    const rawDocumentLink = rawDocMatch ? rawDocMatch[1].trim() : '';
    const changesMatch = desc?.match(/CHANGES:(\d+)/);
    const changes = changesMatch ? changesMatch[1] : '0';

    const bannerTargetVal = bannerTargetMatch ? bannerTargetMatch[1] : '';
    const thumbTargetVal = thumbnailTargetMatch ? thumbnailTargetMatch[1] : '';
    const bannerAchievedVal = bannerAchievedMatch ? bannerAchievedMatch[1] : '';
    const thumbAchievedVal = thumbnailAchievedMatch ? thumbnailAchievedMatch[1] : '';

    return {
      moduleId: moduleMatch ? moduleMatch[1] : null,
      channelId: channelMatch ? channelMatch[1] : null,
      target: targetMatch ? targetMatch[1] : null,
      description,
      rawDocumentLink,
      changes,
      achieved: achievedMatch ? achievedMatch[1] : (callAchievedMatch ? callAchievedMatch[1] : ''),
      callAchieved: callAchievedMatch ? callAchievedMatch[1] : '',
      amountAchieved: amountAchievedMatch ? amountAchievedMatch[1] : '',
      shortTarget: shortTargetMatch ? shortTargetMatch[1] : '',
      longTarget: longTargetMatch ? longTargetMatch[1] : '',
      postTarget: postTargetMatch ? postTargetMatch[1] : '',
      carouselTarget: carouselTargetMatch ? carouselTargetMatch[1] : '',
      bannerTarget: bannerTargetVal,
      thumbnailTarget: thumbTargetVal,
      shortAchieved: shortAchievedMatch ? shortAchievedMatch[1] : '',
      longAchieved: longAchievedMatch ? longAchievedMatch[1] : '',
      postAchieved: postAchievedMatch ? postAchievedMatch[1] : '',
      carouselAchieved: carouselAchievedMatch ? carouselAchievedMatch[1] : '',
      bannerAchieved: bannerAchievedVal,
      thumbnailAchieved: thumbAchievedVal,
      isSaved: isSavedMatch || !!achievedMatch || !!callAchievedMatch || !!amountAchievedMatch || !!shortAchievedMatch || !!longAchievedMatch || !!postAchievedMatch || !!carouselAchievedMatch || !!bannerAchievedMatch || !!thumbnailAchievedMatch,
    };
  };

  const details = parseTaskDescription(task.description || '');

  const [achievedVal, setAchievedVal] = useState(details.achieved || '');
  const [callAchieved, setCallAchieved] = useState(details.callAchieved || '');
  const [amountAchieved, setAmountAchieved] = useState(details.amountAchieved || '');
  const [shortAchieved, setShortAchieved] = useState(details.shortAchieved || '');
  const [longAchieved, setLongAchieved] = useState(details.longAchieved || '');
  const [postAchieved, setPostAchieved] = useState(details.postAchieved || '');
  const [carouselAchieved, setCarouselAchieved] = useState(details.carouselAchieved || '');
  const [bannerAchieved, setBannerAchieved] = useState(details.bannerAchieved || '');
  const [thumbnailAchieved, setThumbnailAchieved] = useState(details.thumbnailAchieved || '');
  const [changesVal, setChangesVal] = useState(details.changes || '0');
  const [isAchievedSaved, setIsAchievedSaved] = useState(details.isSaved);
  const [isSavingAchieved, setIsSavingAchieved] = useState(false);

  React.useEffect(() => {
    setAchievedVal(details.achieved || '');
    setCallAchieved(details.callAchieved || '');
    setAmountAchieved(details.amountAchieved || '');
    setShortAchieved(details.shortAchieved || '');
    setLongAchieved(details.longAchieved || '');
    setPostAchieved(details.postAchieved || '');
    setCarouselAchieved(details.carouselAchieved || '');
    setBannerAchieved(details.bannerAchieved || '');
    setThumbnailAchieved(details.thumbnailAchieved || '');
    setChangesVal(details.changes || '0');
    setIsAchievedSaved(details.isSaved);
    if (task.completionRemark !== undefined) {
      setRemark(task.completionRemark || '');
    }
  }, [task.description, task.completionRemark]);

  const handleAction = async (action: 'START' | 'COMPLETE' | 'PAUSE') => {
    if (effectiveReadOnly) return;
    setIsUpdating(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, remark })
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to update task');
      }
      const data = await res.json();
      const updatedTask = data.task || {
        ...task,
        status: action === 'START' ? 'IN_PROGRESS' : action === 'PAUSE' ? 'PAUSED' : 'COMPLETED',
        completedAt: action === 'COMPLETE' ? new Date().toISOString() : task.completedAt,
        startedAt: action === 'START' ? new Date().toISOString() : null
      };

      setCurrentStatus(updatedTask.status);
      setCurrentStartedAt(updatedTask.startedAt);
      if (updatedTask.timeSpent !== undefined) {
        setCurrentTimeSpent(updatedTask.timeSpent);
        setElapsed(updatedTask.timeSpent);
      }
      if (onStatusChange) {
        onStatusChange(updatedTask);
      }
    } catch (err: any) {
      console.error('Task action error:', err);
      if (!effectiveReadOnly) {
        const msg = err.message || 'Could not update task status. Please try again.';
        if (onNotify) onNotify(msg, { type: 'error', title: 'Task Action Failed' });
      }
    } finally {
      setIsUpdating(false);
    }
  };

  React.useEffect(() => {
    let interval: NodeJS.Timeout;
    if (currentStatus === 'IN_PROGRESS' && currentStartedAt) {
      const started = new Date(currentStartedAt);
      const cutoff = get7PMCutoff(started);

      const updateElapsed = () => {
        const now = new Date();
        if (now >= cutoff) {
          // Time reached 7:00 PM! Auto stop / pause
          const cappedDiff = Math.max(0, Math.floor((cutoff.getTime() - started.getTime()) / 1000));
          setElapsed((currentTimeSpent || 0) + cappedDiff);
          if (!effectiveReadOnly && !hasAutoPausedRef.current) {
            hasAutoPausedRef.current = true;
            handleAction('PAUSE');
          }
          return;
        }
        const diff = Math.floor((now.getTime() - started.getTime()) / 1000);
        setElapsed((currentTimeSpent || 0) + diff);
      };

      updateElapsed();
      interval = setInterval(updateElapsed, 1000);
    } else {
      setElapsed(currentTimeSpent || 0);
    }
    return () => clearInterval(interval);
  }, [currentStatus, currentStartedAt, currentTimeSpent, effectiveReadOnly]);

  const formatTime = (totalSeconds: number) => {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const getChannelName = (moduleId: string | null, channelId: string | null) => {
    if (!channelId || channelId === 'NONE') return null;
    const mod = modules?.find((m: any) => m.id === moduleId);
    if (!mod || !mod.channels) return channelId; // fallback to ID
    const ch = mod.channels.find((c: any) => c.id === channelId);
    return ch ? ch.name : channelId;
  };

  const resolvedChannelName = getChannelName(details.moduleId, details.channelId);

  const isNonCoreTask = (() => {
    if (isStandardTaskDepartment || isSEODepartment || isEcommerceDepartment) return true;
    const mod = modules?.find((m: any) => m.id === details.moduleId || m.id === task.moduleId);
    if (mod) {
      const name = mod.name.toLowerCase();
      if (name.includes('brand') || name.includes('podcast') || name.includes('additional') || name.includes('seo') || name.includes('commerce')) return true;
    }
    const descLower = (task.description || '').toLowerCase();
    if (descLower.includes('brand') || descLower.includes('podcast') || descLower.includes('additional') || descLower.includes('seo') || descLower.includes('commerce')) return true;
    const titleLower = (task.title || '').toLowerCase();
    if (titleLower.includes('brand') || titleLower.includes('podcast') || titleLower.includes('additional') || titleLower.includes('seo') || titleLower.includes('commerce')) return true;
    return false;
  })();

  const isFutureTask = (() => {
    if (isNonCoreTask) return false;
    if (!task.dueDate) return false;
    const taskDueDate = new Date(task.dueDate);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);
    return taskDueDate > todayEnd;
  })();

  const handleSaveAchieved = async () => {
    if (effectiveReadOnly) return;
    if (isSalesTodayReport) {
      if (callAchieved.trim() === '' || amountAchieved.trim() === '') {
        if (onNotify) onNotify('Please fill both Call Reached and Amount Reached before saving Today Report.', { type: 'error', title: 'Mandatory Fields' });
        return;
      }
      if (Number(callAchieved) < 0 || Number(amountAchieved) < 0) {
        if (onNotify) onNotify('Call Reached and Amount Reached cannot be negative.', { type: 'error', title: 'Invalid Values' });
        return;
      }
    }
    const hasNonZeroChanges = isSocialMediaOnly && (parseInt(changesVal || '0', 10) > 0);
    const hasAny = achievedVal || callAchieved || amountAchieved || shortAchieved || longAchieved || postAchieved || carouselAchieved || bannerAchieved || thumbnailAchieved || hasNonZeroChanges;
    if (!hasAny && !remark?.trim()) return;
    setIsSavingAchieved(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SAVE_ACHIEVED',
          achieved: isSalesTodayReport ? (callAchieved || achievedVal) : (achievedVal || callAchieved),
          callAchieved: isSalesTodayReport ? callAchieved : undefined,
          amountAchieved: isSalesTodayReport ? amountAchieved : undefined,
          changes: isSocialMediaOnly ? String(Math.max(0, parseInt(changesVal || '0', 10) || 0)) : undefined,
          shortAchieved,
          longAchieved,
          postAchieved,
          carouselAchieved,
          bannerAchieved,
          thumbnailAchieved,
          remark
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save achieved values');
      }
      setIsAchievedSaved(true);
      if (data.task?.status) {
        setCurrentStatus(data.task.status);
      }
      if (isSalesTodayReport && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sales-today-report-saved', { detail: data.task }));
      }
      onStatusChange(data.task);
    } catch (err: any) {
      console.error('Save achieved error:', err);
      if (!effectiveReadOnly) {
        const msg = err.message || 'Failed to save achieved values. Please try again.';
        if (onNotify) onNotify(msg, { type: 'error', title: 'Save Failed' });
      }
    } finally {
      setIsSavingAchieved(false);
    }
  };

  const isAdditionalTask = isSalesTodayReport ? false : (() => {
    if (isStandardTaskDepartment || isSEODepartment || isEcommerceDepartment) return true;
    const mod = modules?.find((m: any) => m.id === details.moduleId);
    if (mod && (mod.name.toLowerCase().includes('additional') || mod.name.toLowerCase().includes('seo') || mod.name.toLowerCase().includes('commerce'))) return true;
    const descLower = (task.description || '').toLowerCase();
    if (descLower.includes('for additional task') || descLower.includes('module:1213a191') || descLower.includes('module:969e3c58')) return true;
    if ((task.title || '').toLowerCase().includes('additional')) return true;
    const mIdMatch = task.description?.match(/MODULE:([^|\s]+)/);
    if (mIdMatch && mIdMatch[1]) {
      const found = modules?.find((m: any) => m.id === mIdMatch[1]);
      if (found && (found.name.toLowerCase().includes('additional') || found.name.toLowerCase().includes('seo') || found.name.toLowerCase().includes('commerce'))) return true;
    }
    return false;
  })();

  const isCreativeSub = !isSalesTodayReport && !isAdditionalTask &&
    Boolean(details.postTarget || details.carouselTarget || details.bannerTarget || details.thumbnailTarget);
  const isVideoSub = !isSalesTodayReport && !isAdditionalTask && !isCreativeSub &&
    Boolean(details.shortTarget || details.longTarget);

  return (
    <div className="bg-white border border-gray-200/90 rounded-3xl p-6 md:p-8 shadow-xl mb-6 w-full flex flex-col gap-6 transition-all hover:shadow-2xl">
      {/* Top Header Row: Title, Target Badge, Channel, and Time Taken Timer */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-gray-100">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h3 className="font-black text-2xl text-gray-900 tracking-tight">
              {task.title.replace('Daily Target: ', '')}
            </h3>
            {isSalesTodayReport ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="bg-amber-100 text-amber-900 font-bold text-xs px-3 py-1 rounded-full border border-amber-300 inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" /> Permanent Daily Report
                </span>
                <span className="bg-orange-100 text-orange-800 font-bold text-xs px-2.5 py-1 rounded-full border border-orange-300 inline-flex items-center gap-1">
                  <Pin className="h-3 w-3" /> Pinned
                </span>
              </div>
            ) : isWebinarCalTask ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="bg-orange-100 text-orange-800 font-bold text-xs px-2.5 py-1 rounded-full border border-orange-300 inline-flex items-center gap-1">
                  <Pin className="h-3 w-3" /> Pinned
                </span>
                <span className="bg-amber-100 text-amber-900 font-bold text-xs px-3 py-1 rounded-full border border-amber-300 inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" /> System (Checklist Only)
                </span>
              </div>
            ) : details.target !== null && details.target !== undefined && (
              parseInt(details.target, 10) > 0 ? (
                <span className="bg-amber-100/90 text-amber-800 font-extrabold text-sm px-4 py-1.5 rounded-full border border-amber-200 shadow-sm flex items-center gap-2">
                  <span>Target: {details.target}</span>
                  {!isAdditionalTask && (
                    (details.shortTarget || details.longTarget) ? (
                      <span className="text-xs font-semibold text-amber-900/80">
                        (Short: {details.shortTarget || 0}, Long: {details.longTarget || 0})
                      </span>
                    ) : (details.postTarget || details.carouselTarget || details.thumbnailTarget || details.bannerTarget) ? (
                      <span className="text-xs font-semibold text-amber-900/80">
                        (Post: {details.postTarget || 0}, Carousel: {details.carouselTarget || 0}, Thumbnail: {details.thumbnailTarget || 0}, Banner: {details.bannerTarget || 0})
                      </span>
                    ) : null
                  )}
                </span>
              ) : (
                <span className="bg-gray-100 text-gray-600 font-semibold text-xs px-3 py-1 rounded-full border border-gray-200">
                  No numeric target
                </span>
              )
            )}
            {resolvedChannelName && (
              <span className="bg-blue-100/90 text-blue-800 font-extrabold text-sm px-4 py-1.5 rounded-full border border-blue-200 shadow-sm">
                Channel: {resolvedChannelName}
              </span>
            )}
            {onEditTask && !isSalesTodayReport && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onEditTask(task)}
                className="h-8 text-xs font-semibold text-[#CC9630] border-amber-300 hover:bg-amber-50 flex items-center gap-1.5 shadow-xs"
              >
                <Pencil className="h-3.5 w-3.5" /> {isWebinarCalTask ? 'Edit Checklist' : 'Edit Task'}
              </Button>
            )}
            {onHistoryTask && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onHistoryTask(task)}
                className="h-8 text-xs font-semibold text-blue-600 border-blue-200 hover:bg-blue-50 flex items-center gap-1.5 shadow-xs"
                title="View Task History"
              >
                <History className="h-3.5 w-3.5" /> History
              </Button>
            )}
            {onDeleteTask && !isSalesTodayReport && !isWebinarCalTask && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onDeleteTask(task)}
                className="h-8 text-xs font-semibold text-red-600 border-red-200 hover:bg-red-50 flex items-center gap-1.5 shadow-xs"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete Task
              </Button>
            )}
          </div>
        </div>

        {/* Live Timer Box & Status Controls */}
        <div className="flex items-center gap-4 flex-wrap">
          {!isSalesTodayReport && !isWebinarCalTask && (
            <div className="flex items-center gap-3 bg-gray-900 text-white px-5 py-2.5 rounded-2xl shadow-md border border-gray-800">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-400">Time Taken</span>
              <span className={`font-mono text-2xl font-black tracking-widest ${currentStatus === 'IN_PROGRESS' ? 'text-amber-400 animate-pulse' : 'text-white'}`}>
                {formatTime(elapsed)}
              </span>
            </div>
          )}

          {(() => {
            const desc = task.description || '';
            const tMatch = desc.match(/TIMELINE:([^|]+)/);
            const rawTType = (tMatch ? tMatch[1].trim() : (task.frequency || 'DAILY')).toUpperCase();
            const tType = rawTType === 'ONE_TIME' ? 'CUSTOM' : rawTType;
            const wMatch = desc.match(/WEEK_DAYS:([^|]+)/);
            const mMatch = desc.match(/MONTH_DAY:(\d+)/);
            let display = 'Daily';
            if (tType === 'WEEKLY') {
              display = wMatch ? `Weekly (${wMatch[1].trim()})` : 'Weekly';
            } else if (tType === 'MONTHLY') {
              display = mMatch ? `Monthly (Day ${mMatch[1]})` : 'Monthly';
            } else if (tType === 'CUSTOM') {
              display = 'Custom';
            }

            if (tType === 'DAILY') {
              const now = new Date();
              const isSunday = now.getDay() === 0;
              const cutoffToday = new Date();
              cutoffToday.setHours(19, 15, 0, 0);
              const isOverdue = !isSunday && now > cutoffToday && currentStatus !== 'COMPLETED' && currentStatus !== 'VERIFIED';

              const recStartObj = task.startDate ? new Date(task.startDate) : (task.createdAt ? new Date(task.createdAt) : new Date());
              const recStartStr = !isNaN(recStartObj.getTime()) ? format(recStartObj, 'dd MMM yyyy') : format(now, 'dd MMM yyyy');
              const recDueObj = task.dueDate ? new Date(task.dueDate) : now;
              const recDueStr = !isNaN(recDueObj.getTime()) ? format(recDueObj, 'dd MMM yyyy') : format(now, 'dd MMM yyyy');

              return (
                <>
                  <span className="px-3.5 py-2.5 rounded-2xl text-xs md:text-sm font-bold border border-emerald-200 bg-emerald-50 text-emerald-800 shadow-sm flex items-center gap-1.5">
                    🚀 Daily: {recStartStr}
                  </span>
                  <span className="px-3.5 py-2.5 rounded-2xl text-xs md:text-sm font-bold border border-indigo-200 bg-indigo-50 text-indigo-800 shadow-sm flex items-center gap-1.5">
                    🗓️ Daily (Mon–Sat)
                  </span>
                  <span className={`px-4 py-2.5 rounded-2xl text-xs md:text-sm font-extrabold border shadow-sm flex items-center gap-2 ${
                    isSunday ? 'bg-gray-100 text-gray-700 border-gray-200' : isOverdue ? 'bg-rose-100 text-rose-800 border-rose-300' : 'bg-amber-100/90 text-amber-900 border-amber-200'
                  }`}>
                    {isSunday ? '🏖️ Sunday Off (No Assignment)' : `📅 Due: ${recDueStr}`}
                    {isOverdue && (
                      <span className="text-[10px] bg-rose-600 text-white font-black px-2 py-0.5 rounded-full ml-1 animate-pulse">
                        DUE
                      </span>
                    )}
                  </span>
                </>
              );
            }

            if (tType === 'WEEKLY') {
              const now = new Date();
              const todayCode = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][now.getDay()];
              const scheduledDays = wMatch ? wMatch[1].split(',').map((s: string) => s.trim().toUpperCase()) : [];
              const isTodayScheduled = scheduledDays.length === 0 || scheduledDays.includes(todayCode);
              const cutoffToday = new Date();
              cutoffToday.setHours(19, 15, 0, 0);
              const isOverdue = isTodayScheduled && now > cutoffToday && currentStatus !== 'COMPLETED' && currentStatus !== 'VERIFIED';
              const recStartObj = task.startDate ? new Date(task.startDate) : (task.createdAt ? new Date(task.createdAt) : now);
              const recStartStr = !isNaN(recStartObj.getTime()) ? format(recStartObj, 'dd MMM yyyy') : format(now, 'dd MMM yyyy');
              const recDueObj = task.dueDate ? new Date(task.dueDate) : now;
              const recDueStr = !isNaN(recDueObj.getTime()) ? format(recDueObj, 'dd MMM yyyy') : format(now, 'dd MMM yyyy');

              return (
                <>
                  <span className="px-3.5 py-2.5 rounded-2xl text-xs md:text-sm font-bold border border-blue-200 bg-blue-50 text-blue-800 shadow-sm flex items-center gap-1.5">
                    🚀 Weekly: {recStartStr}
                  </span>
                  <span className="px-3.5 py-2.5 rounded-2xl text-xs md:text-sm font-bold border border-indigo-200 bg-indigo-50 text-indigo-800 shadow-sm flex items-center gap-1.5">
                    🗓️ {display}
                  </span>
                  <span className={`px-4 py-2.5 rounded-2xl text-xs md:text-sm font-extrabold border shadow-sm flex items-center gap-2 ${
                    !isTodayScheduled ? 'bg-gray-100 text-gray-700 border-gray-200' : isOverdue ? 'bg-rose-100 text-rose-800 border-rose-300' : 'bg-amber-100/90 text-amber-900 border-amber-200'
                  }`}>
                    {!isTodayScheduled ? '⏸️ Not Scheduled Today' : `📅 Due: ${recDueStr}`}
                    {isOverdue && (
                      <span className="text-[10px] bg-rose-600 text-white font-black px-2 py-0.5 rounded-full ml-1 animate-pulse">
                        DUE
                      </span>
                    )}
                  </span>
                </>
              );
            }

            if (tType === 'MONTHLY') {
              const now = new Date();
              const todayDateNum = now.getDate();
              const startMatch = desc.match(/MONTH_START_DAY:(\d+)/) || desc.match(/MONTH_DAY:(\d+)/);
              const endMatch = desc.match(/MONTH_END_DAY:(\d+)/);
              const startDay = startMatch ? parseInt(startMatch[1], 10) : 1;
              const endDay = endMatch ? parseInt(endMatch[1], 10) : startDay;
              const minDay = Math.min(startDay, endDay);
              const maxDay = Math.max(startDay, endDay);
              const isTodayScheduled = todayDateNum >= minDay && todayDateNum <= maxDay;
              const cutoffToday = new Date();
              cutoffToday.setHours(19, 15, 0, 0);
              const isOverdue = isTodayScheduled && now > cutoffToday && currentStatus !== 'COMPLETED' && currentStatus !== 'VERIFIED';
              const recStartObj = task.startDate ? new Date(task.startDate) : (task.createdAt ? new Date(task.createdAt) : now);
              const recStartStr = !isNaN(recStartObj.getTime()) ? format(recStartObj, 'dd MMM yyyy') : format(now, 'dd MMM yyyy');
              const recDueObj = task.dueDate ? new Date(task.dueDate) : now;
              const recDueStr = !isNaN(recDueObj.getTime()) ? format(recDueObj, 'dd MMM yyyy') : format(now, 'dd MMM yyyy');

              return (
                <>
                  <span className="px-3.5 py-2.5 rounded-2xl text-xs md:text-sm font-bold border border-purple-200 bg-purple-50 text-purple-800 shadow-sm flex items-center gap-1.5">
                    🚀 Monthly: {recStartStr}
                  </span>
                  <span className="px-3.5 py-2.5 rounded-2xl text-xs md:text-sm font-bold border border-indigo-200 bg-indigo-50 text-indigo-800 shadow-sm flex items-center gap-1.5">
                    🗓️ {display}
                  </span>
                  <span className={`px-4 py-2.5 rounded-2xl text-xs md:text-sm font-extrabold border shadow-sm flex items-center gap-2 ${
                    !isTodayScheduled ? 'bg-gray-100 text-gray-700 border-gray-200' : isOverdue ? 'bg-rose-100 text-rose-800 border-rose-300' : 'bg-amber-100/90 text-amber-900 border-amber-200'
                  }`}>
                    {!isTodayScheduled ? '⏸️ Not Scheduled Today' : `📅 Due: ${recDueStr}`}
                    {isOverdue && (
                      <span className="text-[10px] bg-rose-600 text-white font-black px-2 py-0.5 rounded-full ml-1 animate-pulse">
                        DUE
                      </span>
                    )}
                  </span>
                </>
              );
            }

            return (
              <>
                {task.startDate && (
                  <span className="px-3.5 py-2.5 rounded-2xl text-xs md:text-sm font-bold border border-emerald-200 bg-emerald-50 text-emerald-800 shadow-sm flex items-center gap-1.5">
                    🚀 Start: {format(new Date(task.startDate), 'dd MMM yyyy, hh:mm a')}
                  </span>
                )}
                <span className="px-3.5 py-2.5 rounded-2xl text-xs md:text-sm font-bold border border-indigo-200 bg-indigo-50 text-indigo-800 shadow-sm flex items-center gap-1.5">
                  🗓️ {display}
                </span>
                {task.dueDate && (
                  <span className={`px-4 py-2.5 rounded-2xl text-xs md:text-sm font-extrabold border shadow-sm flex items-center gap-2 ${
                    new Date(task.dueDate) < new Date() && currentStatus !== 'COMPLETED' && currentStatus !== 'VERIFIED'
                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                      : 'bg-amber-100/90 text-amber-900 border-amber-200'
                  }`}>
                    📅 Due: {format(new Date(task.dueDate), 'dd MMM yyyy, hh:mm a')}
                    {new Date(task.dueDate) < new Date() && currentStatus !== 'COMPLETED' && currentStatus !== 'VERIFIED' && (
                      <span className="text-[10px] bg-rose-600 text-white font-black px-2 py-0.5 rounded-full ml-1 animate-pulse">
                        DUE
                      </span>
                    )}
                  </span>
                )}
              </>
            );
          })()}

          {isSalesTodayReport ? (
            <div className="flex items-center gap-2">
              {currentStatus === 'COMPLETED' || currentStatus === 'VERIFIED' || isAchievedSaved ? (
                <span className="bg-green-100 text-green-800 px-5 py-2.5 rounded-2xl text-sm font-extrabold flex items-center border border-green-300">
                  <CheckCircle className="w-5 h-5 mr-2 text-green-600" /> Report Saved
                </span>
              ) : (
                <span className="bg-amber-100 text-amber-900 px-5 py-2.5 rounded-2xl text-sm font-extrabold flex items-center border border-amber-300">
                  📋 {effectiveReadOnly ? 'Pending Submission' : 'Fill & Save Today Report'}
                </span>
              )}
            </div>
          ) : isWebinarCalTask ? (() => {
            const clItems = parseChecklistFromDesc(task.description || '');
            const clDone = clItems.filter((it) => it.completed).length;
            const isAllDone =
              currentStatus === 'COMPLETED' ||
              currentStatus === 'VERIFIED' ||
              (clItems.length > 0 && clDone === clItems.length);
            return (
              <div className="flex items-center gap-2">
                {isAllDone ? (
                  <span className="bg-green-100 text-green-800 px-5 py-2.5 rounded-2xl text-sm font-extrabold flex items-center border border-green-300">
                    <CheckCircle className="w-5 h-5 mr-2 text-green-600" /> Checklist Completed ({clDone}/{clItems.length})
                  </span>
                ) : (
                  <span className="bg-amber-100 text-amber-900 px-5 py-2.5 rounded-2xl text-sm font-extrabold flex items-center border border-amber-300">
                    ☑️ Checklist ({clDone}/{clItems.length} Done)
                  </span>
                )}
              </div>
            );
          })() : isFutureTask ? (
            <span className="bg-amber-100 text-amber-900 px-5 py-3 rounded-2xl text-sm font-extrabold border border-amber-200 shadow-sm flex items-center gap-2">
              📅 Scheduled for {format(new Date(task.dueDate), 'dd MMM yyyy')}
            </span>
          ) : effectiveReadOnly ? (
            <div className="flex items-center gap-2">
              {currentStatus === 'ASSIGNED' && (
                <span className="bg-gray-100 text-gray-700 px-5 py-2.5 rounded-2xl text-sm font-extrabold border border-gray-200 flex items-center">
                  <span className="w-2.5 h-2.5 rounded-full bg-gray-400 mr-2.5"></span> Not Started Yet
                </span>
              )}
              {currentStatus === 'PAUSED' && (
                <span className="bg-amber-100 text-amber-800 px-5 py-2.5 rounded-2xl text-sm font-extrabold flex items-center border border-amber-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-600 mr-2.5"></span> Paused
                </span>
              )}
              {currentStatus === 'IN_PROGRESS' && (
                <span className="bg-blue-100 text-blue-800 px-5 py-2.5 rounded-2xl text-sm font-extrabold flex items-center border border-blue-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 mr-2.5 animate-pulse"></span> Working
                </span>
              )}
              {(currentStatus === 'COMPLETED' || currentStatus === 'VERIFIED') && (() => {
                const completionDate = task.completedAt ? new Date(task.completedAt) : (task.updatedAt ? new Date(task.updatedAt) : null);
                const isCompletedLate = task.dueDate && completionDate && new Date(task.dueDate) < completionDate;
                return (
                  <div className="flex flex-col items-start gap-1">
                    <span className={`px-5 py-2.5 rounded-2xl text-sm font-extrabold flex items-center border ${
                      isCompletedLate 
                        ? 'bg-amber-100 text-amber-800 border-amber-300' 
                        : 'bg-green-100 text-green-800 border-green-300'
                    }`}>
                      <CheckCircle className={`w-5 h-5 mr-2 ${isCompletedLate ? 'text-amber-600' : 'text-green-600'}`} />
                      {isCompletedLate ? 'Complete (Due)' : (currentStatus === 'VERIFIED' ? 'Verified' : 'Completed')}
                    </span>
                    {completionDate && (
                      <span className="text-xs text-gray-500 font-mono font-medium pl-1">
                        Completed: {format(completionDate, 'dd MMM yyyy, hh:mm a')}
                      </span>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              {currentStatus === 'ASSIGNED' && (
                <Button 
                  onClick={() => handleAction('START')} 
                  disabled={isUpdating}
                  className="bg-blue-600 hover:bg-blue-700 text-white text-base font-extrabold h-12 px-7 rounded-2xl shadow-lg transition-all"
                >
                  <Play className="w-5 h-5 mr-2 fill-current" /> Start
                </Button>
              )}
              {currentStatus === 'PAUSED' && (
                <Button 
                  onClick={() => handleAction('START')} 
                  disabled={isUpdating}
                  className="bg-blue-600 hover:bg-blue-700 text-white text-base font-extrabold h-12 px-7 rounded-2xl shadow-lg transition-all"
                >
                  <Play className="w-5 h-5 mr-2 fill-current" /> Resume
                </Button>
              )}
              {currentStatus === 'IN_PROGRESS' && (
                <Button 
                  onClick={() => handleAction('PAUSE')} 
                  disabled={isUpdating}
                  variant="outline"
                  className="border-gray-300 text-gray-700 hover:bg-gray-100 text-base font-extrabold h-12 px-6 rounded-2xl shadow-sm transition-all"
                >
                  <Pause className="w-5 h-5 mr-2" /> Pause
                </Button>
              )}
              {(currentStatus === 'IN_PROGRESS' || currentStatus === 'PAUSED') && (
                <Button 
                  onClick={() => handleAction('COMPLETE')} 
                  disabled={isUpdating}
                  className="bg-green-600 hover:bg-green-700 text-white text-base font-extrabold h-12 px-7 rounded-2xl shadow-lg transition-all"
                >
                  <CheckCircle className="w-5 h-5 mr-2" /> Complete
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Raw Document Link (if provided, before Key Points / Checklist) */}
      {details.rawDocumentLink && (() => {
        const href = normalizeRawDocHref(details.rawDocumentLink);
        return (
          <div className="bg-sky-50/70 border border-sky-200/80 rounded-2xl px-5 py-3.5 shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-900 mb-0.5">
                Raw Document Link
              </div>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-sky-700 hover:text-sky-900 hover:underline inline-flex items-center gap-1.5 break-all"
                >
                  <span>{details.rawDocumentLink}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              ) : (
                <p className="text-xs font-medium text-gray-700 break-all">{details.rawDocumentLink}</p>
              )}
            </div>
          </div>
        );
      })()}

      {/* Task Key Points & Checklist */}
      {!isSalesTodayReport && (
        <TaskChecklistInteractiveView
          taskId={task.id}
          initialItems={parseChecklistFromDesc(task.description || '')}
          currentUserId={currentUserId}
          isReadOnly={effectiveReadOnly}
          onUpdate={onStatusChange}
        />
      )}

      {/* Task Description & Guidelines (if provided) */}
      {details.description && (
        <div className="bg-gradient-to-r from-amber-50/70 via-amber-50/30 to-white border border-amber-200/80 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-[#A47148] mb-1.5">
            <span className="text-sm">📝</span>
            <span>Task Description & Guidelines</span>
          </div>
          <p className="text-xs text-gray-800 whitespace-pre-wrap leading-relaxed font-medium">
            {details.description}
          </p>
        </div>
      )}

      {/* Main Form Inputs Section: Spacious Grid with Large Inputs */}
      {!isWebinarCalTask && (
      <div className="bg-gray-50/90 p-6 rounded-2xl border border-gray-200/90">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h4 className="text-xs font-black text-gray-600 uppercase tracking-widest flex items-center gap-2">
            <span>📊 Daily Work Achievement & Remarks</span>
          </h4>
          {effectiveReadOnly && (
            <span className="text-[11px] font-bold text-amber-900 bg-amber-100/90 border border-amber-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-xs">
              <Eye className="w-3.5 h-3.5 text-amber-700" />
              <span>Assigned to {task.assignedTo?.name || 'Member'} — View-only</span>
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {isAdditionalTask ? (
            <div className={isSocialMediaOnly ? "md:col-span-3 flex flex-col gap-1.5" : "md:col-span-5 flex flex-col gap-1.5"}>
              <label className="text-xs font-extrabold text-gray-700 uppercase tracking-wider">
                Target Achieved
              </label>
              <input 
                type="number"
                min="0"
                step="1"
                placeholder={effectiveReadOnly ? (achievedVal ? "" : "Not entered yet") : "Enter target achieved..."}
                value={achievedVal}
                onKeyDown={(e) => {
                  if (['e', 'E', '+', '-', '.'].includes(e.key)) {
                    e.preventDefault();
                  }
                }}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9]/g, '');
                  setAchievedVal(val);
                  setCallAchieved(val);
                }}
                disabled={isAchievedSaved || effectiveReadOnly || isSavingAchieved}
                className={`h-12 px-4 py-2 text-base font-extrabold border rounded-xl focus:outline-none focus:ring-2 focus:ring-[#CC9630] transition-all ${
                  isAchievedSaved || effectiveReadOnly ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-white text-gray-900 border-gray-300 shadow-sm'
                }`}
              />
            </div>
          ) : isVideoSub ? (
            <>
              <div className="md:col-span-3 flex flex-col gap-1.5">
                <label className="text-xs font-extrabold text-blue-700 uppercase tracking-wider">Short Video Achieved</label>
                <input 
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={shortAchieved}
                  onKeyDown={(e) => { if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault(); }}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, '');
                    setShortAchieved(val);
                    const s = parseInt(val || '0', 10);
                    const l = parseInt(longAchieved || '0', 10);
                    setAchievedVal(String(s + l));
                    setCallAchieved(String(s + l));
                  }}
                  disabled={isAchievedSaved || effectiveReadOnly || isSavingAchieved}
                  className={`h-12 px-4 py-2 text-base font-extrabold border rounded-xl ${effectiveReadOnly ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-blue-50/50 border-blue-200 text-blue-900 focus:bg-white'}`}
                />
              </div>

              <div className="md:col-span-3 flex flex-col gap-1.5">
                <label className="text-xs font-extrabold text-purple-700 uppercase tracking-wider">Long Video Achieved</label>
                <input 
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={longAchieved}
                  onKeyDown={(e) => { if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault(); }}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, '');
                    setLongAchieved(val);
                    const s = parseInt(shortAchieved || '0', 10);
                    const l = parseInt(val || '0', 10);
                    setAchievedVal(String(s + l));
                    setCallAchieved(String(s + l));
                  }}
                  disabled={isAchievedSaved || effectiveReadOnly || isSavingAchieved}
                  className={`h-12 px-4 py-2 text-base font-extrabold border rounded-xl ${effectiveReadOnly ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-purple-50/50 border-purple-200 text-purple-900 focus:bg-white'}`}
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-extrabold text-gray-700 uppercase tracking-wider">Total Videos</label>
                <div className="h-12 px-3 py-2 flex items-center justify-center font-black text-lg bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl">
                  {achievedVal || 0}
                </div>
              </div>
            </>
          ) : isCreativeSub ? (
            <>
              <div className="md:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-extrabold text-emerald-700 uppercase tracking-wider">Post Achieved</label>
                <input 
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={postAchieved}
                  onKeyDown={(e) => { if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault(); }}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, '');
                    setPostAchieved(val);
                    const p = parseInt(val || '0', 10);
                    const c = parseInt(carouselAchieved || '0', 10);
                    const th = parseInt(thumbnailAchieved || '0', 10);
                    const b = parseInt(bannerAchieved || '0', 10);
                    setAchievedVal(String(p + c + th + b));
                    setCallAchieved(String(p + c + th + b));
                  }}
                  disabled={isAchievedSaved || effectiveReadOnly || isSavingAchieved}
                  className={`h-12 px-3 py-2 text-base font-extrabold border rounded-xl ${effectiveReadOnly ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-emerald-50/50 border-emerald-200 text-emerald-900 focus:bg-white'}`}
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-extrabold text-amber-700 uppercase tracking-wider">Carousel Achieved</label>
                <input 
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={carouselAchieved}
                  onKeyDown={(e) => { if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault(); }}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, '');
                    setCarouselAchieved(val);
                    const p = parseInt(postAchieved || '0', 10);
                    const c = parseInt(val || '0', 10);
                    const th = parseInt(thumbnailAchieved || '0', 10);
                    const b = parseInt(bannerAchieved || '0', 10);
                    setAchievedVal(String(p + c + th + b));
                    setCallAchieved(String(p + c + th + b));
                  }}
                  disabled={isAchievedSaved || effectiveReadOnly || isSavingAchieved}
                  className={`h-12 px-3 py-2 text-base font-extrabold border rounded-xl ${effectiveReadOnly ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-amber-50/50 border-amber-200 text-amber-900 focus:bg-white'}`}
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-extrabold text-indigo-700 uppercase tracking-wider">Thumbnail Achieved</label>
                <input 
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={thumbnailAchieved}
                  onKeyDown={(e) => { if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault(); }}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, '');
                    setThumbnailAchieved(val);
                    const p = parseInt(postAchieved || '0', 10);
                    const c = parseInt(carouselAchieved || '0', 10);
                    const th = parseInt(val || '0', 10);
                    const b = parseInt(bannerAchieved || '0', 10);
                    setAchievedVal(String(p + c + th + b));
                    setCallAchieved(String(p + c + th + b));
                  }}
                  disabled={isAchievedSaved || effectiveReadOnly || isSavingAchieved}
                  className={`h-12 px-3 py-2 text-base font-extrabold border rounded-xl ${effectiveReadOnly ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-indigo-50/50 border-indigo-200 text-indigo-900 focus:bg-white'}`}
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-extrabold text-rose-700 uppercase tracking-wider">Banner Achieved</label>
                <input 
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={bannerAchieved}
                  onKeyDown={(e) => { if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault(); }}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, '');
                    setBannerAchieved(val);
                    const p = parseInt(postAchieved || '0', 10);
                    const c = parseInt(carouselAchieved || '0', 10);
                    const th = parseInt(thumbnailAchieved || '0', 10);
                    const b = parseInt(val || '0', 10);
                    setAchievedVal(String(p + c + th + b));
                    setCallAchieved(String(p + c + th + b));
                  }}
                  disabled={isAchievedSaved || effectiveReadOnly || isSavingAchieved}
                  className={`h-12 px-3 py-2 text-base font-extrabold border rounded-xl ${effectiveReadOnly ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-rose-50/50 border-rose-200 text-rose-900 focus:bg-white'}`}
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-extrabold text-gray-700 uppercase tracking-wider">Total Creatives</label>
                <div className="h-12 px-3 py-2 flex items-center justify-center font-black text-lg bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl">
                  {achievedVal || 0}
                </div>
              </div>
            </>
          ) : !isSalesTodayReport ? (
            <div className={isSocialMediaOnly ? "md:col-span-3 flex flex-col gap-1.5" : "md:col-span-5 flex flex-col gap-1.5"}>
              <label className="text-xs font-extrabold text-gray-700 uppercase tracking-wider">
                Target Achieved
              </label>
              <input 
                type="number"
                min="0"
                step="1"
                placeholder={effectiveReadOnly ? (achievedVal ? "" : "Not entered yet") : (task.title?.toLowerCase().includes('creative') ? "Enter number of creatives made..." : "Enter target achieved...")}
                value={achievedVal}
                onKeyDown={(e) => {
                  if (['e', 'E', '+', '-', '.'].includes(e.key)) {
                    e.preventDefault();
                  }
                }}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9]/g, '');
                  setAchievedVal(val);
                  setCallAchieved(val);
                }}
                disabled={isAchievedSaved || effectiveReadOnly || isSavingAchieved}
                className={`h-12 px-4 py-2 text-base font-extrabold border rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all ${
                  isAchievedSaved || effectiveReadOnly ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-white text-gray-900 border-gray-300 shadow-sm'
                }`}
              />
            </div>
          ) : (
            <>
              <div className="md:col-span-3 flex flex-col gap-1.5">
                <label className="text-xs font-extrabold text-gray-700 uppercase tracking-wider">
                  Call Reached{isSalesTodayReport && <span className="text-red-500 ml-0.5">*</span>}
                </label>
                <input 
                  type="number"
                  placeholder={effectiveReadOnly ? (callAchieved ? "" : "Not entered yet") : "Enter total calls..."}
                  value={callAchieved}
                  onChange={(e) => setCallAchieved(e.target.value)}
                  disabled={isAchievedSaved || effectiveReadOnly || isSavingAchieved}
                  className={`h-12 px-4 py-2 text-base font-extrabold border rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all ${
                    isAchievedSaved || effectiveReadOnly ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-white text-gray-900 border-gray-300 shadow-sm'
                  }`}
                />
              </div>

              <div className="md:col-span-3 flex flex-col gap-1.5">
                <label className="text-xs font-extrabold text-gray-700 uppercase tracking-wider">
                  Amount Reached (₹){isSalesTodayReport && <span className="text-red-500 ml-0.5">*</span>}
                </label>
                <input 
                  type="number"
                  placeholder={effectiveReadOnly ? (amountAchieved ? "" : "Not entered yet") : "Enter total amount..."}
                  value={amountAchieved}
                  onChange={(e) => setAmountAchieved(e.target.value)}
                  disabled={isAchievedSaved || effectiveReadOnly || isSavingAchieved}
                  className={`h-12 px-4 py-2 text-base font-extrabold border rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all ${
                    isAchievedSaved || effectiveReadOnly ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-white text-gray-900 border-gray-300 shadow-sm'
                  }`}
                />
              </div>
            </>
          )}

          {isSocialMediaOnly && !isSalesTodayReport && (
            <div className="md:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-extrabold text-gray-700 uppercase tracking-wider">
                Changes
              </label>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="0"
                value={changesVal}
                onKeyDown={(e) => {
                  if (['e', 'E', '+', '-', '.'].includes(e.key)) {
                    e.preventDefault();
                  }
                }}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9]/g, '');
                  setChangesVal(val);
                }}
                onBlur={() => {
                  if (changesVal.trim() === '') setChangesVal('0');
                }}
                disabled={isAchievedSaved || effectiveReadOnly || isSavingAchieved}
                className={`h-12 px-4 py-2 text-base font-extrabold border rounded-xl focus:outline-none focus:ring-2 focus:ring-[#CC9630] transition-all ${
                  isAchievedSaved || effectiveReadOnly ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-white text-gray-900 border-gray-300 shadow-sm'
                }`}
              />
            </div>
          )}

          <div className={isAdditionalTask ? "md:col-span-5 flex flex-col gap-1.5" : (isVideoSub || isCreativeSub) ? "md:col-span-2 flex flex-col gap-1.5" : !isSalesTodayReport ? "md:col-span-5 flex flex-col gap-1.5" : "md:col-span-4 flex flex-col gap-1.5"}>
            <label className="text-xs font-extrabold text-gray-700 uppercase tracking-wider">Remark</label>
            <input 
              type="text"
              placeholder={effectiveReadOnly ? (remark ? "" : "No remark added yet") : (isAdditionalTask ? "Enter remark..." : "Add work notes or remarks...")}
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              disabled={isAchievedSaved || isUpdating || effectiveReadOnly || isSavingAchieved}
              className={`h-12 px-4 py-2 text-sm font-semibold border rounded-xl focus:outline-none focus:ring-2 focus:ring-[#CC9630] transition-all ${
                (isAchievedSaved || effectiveReadOnly) ? 'bg-gray-100 text-gray-700 cursor-not-allowed border-gray-200' : 'bg-white text-gray-900 border-gray-300 shadow-sm'
              }`}
            />
          </div>

          <div className="md:col-span-2 flex flex-col justify-end">
            {effectiveReadOnly ? (
              isAchievedSaved ? (
                <div className="h-12 bg-green-100 text-green-800 font-black text-sm rounded-xl border border-green-300 flex items-center justify-center gap-2 shadow-sm">
                  <CheckCircle className="w-5 h-5 text-green-600" /> Saved
                </div>
              ) : (
                <div className="h-12 bg-gray-100 text-gray-500 font-bold text-xs rounded-xl border border-gray-200 flex items-center justify-center gap-1.5 shadow-xs">
                  <Eye className="w-4 h-4 text-gray-400" /> View Only
                </div>
              )
            ) : isAchievedSaved ? (
              <div className="h-12 bg-green-100 text-green-800 font-black text-sm rounded-xl border border-green-300 flex items-center justify-center gap-2 shadow-sm">
                <CheckCircle className="w-5 h-5 text-green-600" /> Saved
              </div>
            ) : (
              <Button
                type="button"
                onClick={handleSaveAchieved}
                disabled={isSavingAchieved || (isSalesTodayReport ? (callAchieved.trim() === '' || amountAchieved.trim() === '') : (!achievedVal && !callAchieved && !amountAchieved && !shortAchieved && !longAchieved && !postAchieved && !carouselAchieved && !bannerAchieved && !thumbnailAchieved && !(isSocialMediaOnly && parseInt(changesVal || '0', 10) > 0) && !remark?.trim()))}
                className="h-12 w-full bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold rounded-xl shadow-md transition-all flex items-center justify-center gap-2"
              >
                Save
              </Button>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Task Dependency & Blocker Section */}
      <TaskBlockersSection
        task={task}
        effectiveReadOnly={effectiveReadOnly}
        currentUserId={currentUserId}
        onUpdate={onStatusChange}
      />
    </div>
  );
}

function CustomDateRangePicker({ dateRange, setDateRange, setDateFilter, onClose }: any) {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  
  const nextMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));
  const prevMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));
  
  const handleDateClick = (day: Date) => {
    if (!dateRange.from || (dateRange.from && dateRange.to && dateRange.from.getTime() !== dateRange.to.getTime())) {
      // Start new range with single day selected
      setDateRange({ from: day, to: day });
      setDateFilter('Custom');
    } else {
      // Complete range
      if (day.toDateString() === dateRange.from.toDateString()) {
        setDateRange({ from: day, to: day });
      } else if (day < dateRange.from) {
        setDateRange({ from: day, to: dateRange.from });
      } else {
        setDateRange({ from: dateRange.from, to: day });
      }
      setDateFilter('Custom');
    }
  };

  const renderCalendar = () => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    
    const days = [];
    for (let i = 0; i < firstDay; i++) {
      days.push(<div key={`empty-${i}`} className="w-8 h-8"></div>);
    }
    for (let i = 1; i <= daysInMonth; i++) {
      const date = new Date(year, month, i);
      const isFrom = dateRange.from && date.toDateString() === dateRange.from.toDateString();
      const isTo = dateRange.to && date.toDateString() === dateRange.to.toDateString();
      const isSelected = isFrom || isTo;
      const isBetween = dateRange.from && dateRange.to && date > dateRange.from && date < dateRange.to;
      
      days.push(
        <button
          key={`day-${i}`}
          onClick={() => handleDateClick(date)}
          className={`w-8 h-8 rounded-full text-xs flex items-center justify-center transition-colors
            ${isSelected ? 'bg-[#CC9630] text-white font-bold shadow-md hover:bg-[#B3832A]' : 'hover:bg-gray-100 text-gray-700'} 
            ${isBetween ? 'bg-amber-50 text-amber-900' : ''}`}
        >
          {i}
        </button>
      );
    }
    return days;
  };
  
  return (
    <div className="w-64 select-none">
      <div className="flex justify-between items-center mb-4">
        <button onClick={prevMonth} className="w-8 h-8 flex items-center justify-center hover:bg-gray-100 rounded-full text-gray-500 hover:text-gray-900 transition-colors">&lt;</button>
        <span className="text-sm font-bold text-gray-800">{format(currentMonth, 'MMMM yyyy')}</span>
        <button onClick={nextMonth} className="w-8 h-8 flex items-center justify-center hover:bg-gray-100 rounded-full text-gray-500 hover:text-gray-900 transition-colors">&gt;</button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-gray-400 mb-2 uppercase">
        <div>Su</div><div>Mo</div><div>Tu</div><div>We</div><div>Th</div><div>Fr</div><div>Sa</div>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {renderCalendar()}
      </div>
      <div className="flex justify-between mt-4 pt-3 border-t">
        <button 
          onClick={() => { setDateRange({from: null, to: null}); setDateFilter('Today'); onClose?.(); }} 
          className="text-xs text-gray-500 hover:text-gray-900"
        >
          Reset to Today
        </button>
        <button 
          onClick={() => { setDateRange({from: new Date(), to: new Date()}); setDateFilter('Today'); onClose?.(); }} 
          className="text-xs text-[#CC9630] font-bold hover:text-[#B3832A]"
        >
          Today
        </button>
      </div>
    </div>
  );
}

interface AssigneeMemberOption {
  id: string;
  name: string;
  email?: string | null;
  department?: { id?: string; name?: string | null } | null;
  role?: { name?: string | null } | null;
}

function AssigneeMultiSelect({
  selectedIds = [],
  onChange,
  members = [],
  targetDayStr,
  getAttendance,
  currentUserId,
  disabled = false,
  onNotify
}: {
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  members: AssigneeMemberOption[];
  targetDayStr: string;
  getAttendance: (userId: string, date: string) => string;
  currentUserId?: string;
  disabled?: boolean;
  onNotify?: (message: string, options?: { type?: 'error' | 'success' | 'warning'; title?: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  // Normalize selectedIds to array
  const currentSelectedIds = Array.isArray(selectedIds) ? selectedIds : (selectedIds ? [selectedIds] : []);

  const filteredMembers = members.filter((m) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return Boolean(
      m.name?.toLowerCase().includes(q) ||
      m.department?.name?.toLowerCase().includes(q) ||
      m.role?.name?.toLowerCase().includes(q)
    );
  });

  const toggleMember = (memberId: string) => {
    if (getAttendance(memberId, targetDayStr) === 'AB') {
      const msg = `${members.find((m) => m.id === memberId)?.name || 'Member'} is marked Absent on ${targetDayStr}.`;
      if (onNotify) onNotify(msg, { type: 'warning', title: 'Member Unavailable' });
      return;
    }
    if (currentSelectedIds.includes(memberId)) {
      onChange(currentSelectedIds.filter(id => id !== memberId));
    } else {
      onChange([...currentSelectedIds, memberId]);
    }
  };

  const selectAll = () => {
    const selectable = filteredMembers
      .filter((m) => getAttendance(m.id, targetDayStr) !== 'AB')
      .map((m) => m.id);
    onChange(Array.from(new Set([...currentSelectedIds, ...selectable])));
  };

  const clearAll = () => {
    onChange([]);
  };

  const selectedMembers = members.filter((m) => currentSelectedIds.includes(m.id));

  return (
    <div className="space-y-1.5 w-full">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          disabled={disabled}
          className={cn(
            "w-full h-10 px-3 bg-white/60 hover:bg-white/80 focus:bg-white/95 text-xs rounded-xl border border-gray-300/70 focus:outline-none focus:ring-2 focus:ring-amber-500/30 flex items-center justify-between transition-all cursor-pointer text-left shadow-2xs",
            disabled && "opacity-60 cursor-not-allowed"
          )}
        >
          <div className="flex-1 truncate mr-2">
            {selectedMembers.length === 0 ? (
              <span className="text-gray-400">Select Team Member(s)...</span>
            ) : selectedMembers.length === 1 ? (
              <span className="font-semibold text-gray-900 truncate">
                {selectedMembers[0].name} {selectedMembers[0].id === currentUserId ? '(Myself)' : ''}
              </span>
            ) : (
              <div className="flex items-center gap-1.5 truncate">
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 font-extrabold text-[10px] shrink-0 border border-amber-200">
                  {selectedMembers.length} Selected
                </span>
                <span className="text-gray-800 font-medium truncate text-xs">
                  {selectedMembers.map(m => m.name).join(', ')}
                </span>
              </div>
            )}
          </div>
          <ChevronDown className={cn("h-4 w-4 text-gray-400 shrink-0 transition-transform", open && "rotate-180")} />
        </PopoverTrigger>
        <PopoverContent className="w-72 sm:w-80 p-2.5 bg-white border border-gray-200 rounded-2xl shadow-xl z-50 animate-in fade-in zoom-in-95 duration-150" align="start">
          {/* Search & Actions */}
          <div className="space-y-2 mb-2 pb-2 border-b border-gray-100">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search member or department..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-8 pl-8 pr-3 text-xs bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 font-medium text-gray-800"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] px-1">
              <span className="text-gray-500 font-medium">
                {currentSelectedIds.length} of {members.length} selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAll}
                  className="font-bold text-[#CC9630] hover:text-[#B3832A] cursor-pointer"
                >
                  Select All
                </button>
                <span className="text-gray-300">|</span>
                <button
                  type="button"
                  onClick={clearAll}
                  className="font-bold text-gray-500 hover:text-gray-800 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>

          {/* Members List */}
          <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
            {filteredMembers.length === 0 ? (
              <div className="p-3 text-center text-xs text-gray-400 font-medium">No members found</div>
            ) : (
              filteredMembers.map((m) => {
                const isSelected = currentSelectedIds.includes(m.id);
                const isAbsent = getAttendance(m.id, targetDayStr) === 'AB';

                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={isAbsent}
                    onClick={() => toggleMember(m.id)}
                    className={cn(
                      "w-full flex items-center justify-between p-2 rounded-xl text-xs transition-all text-left cursor-pointer",
                      isAbsent
                        ? "opacity-40 cursor-not-allowed bg-gray-50"
                        : isSelected
                          ? "bg-amber-50 text-amber-950 font-bold border border-amber-200/80 shadow-2xs"
                          : "hover:bg-gray-50 text-gray-700"
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={cn(
                        "w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors",
                        isSelected
                          ? "bg-[#CC9630] border-[#CC9630] text-white"
                          : "border-gray-300 bg-white"
                      )}>
                        {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                      </div>
                      <div className="w-6 h-6 rounded-full bg-gray-200 flex items-center justify-center text-[10px] font-bold text-gray-700 shrink-0">
                        {m.name?.substring(0, 2).toUpperCase() || 'U'}
                      </div>
                      <div className="min-w-0">
                        <span className="truncate block leading-tight">
                          {m.name} {m.id === currentUserId ? '(Myself)' : ''}
                        </span>
                        {(m.department?.name || m.role?.name) && (
                          <span className="text-[10px] text-gray-500 font-medium truncate block leading-tight">
                            {[
                              m.department?.name,
                              m.role?.name === 'SUPER_MANAGER'
                                ? 'Super Manager'
                                : m.role?.name === 'DEPARTMENT_MANAGER'
                                  ? 'Dept Manager'
                                  : m.role?.name === 'TEAM_MEMBER'
                                    ? 'Team Member'
                                    : m.role?.name,
                            ]
                              .filter(Boolean)
                              .join(' • ')}
                          </span>
                        )}
                      </div>
                    </div>
                    {isAbsent && (
                      <span className="text-[10px] text-red-500 font-bold shrink-0 ml-1">Absent</span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>

      {/* Selected Member Pills below dropdown */}
      {selectedMembers.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-0.5 max-h-16 overflow-y-auto">
          {selectedMembers.map((m: any) => (
            <span
              key={m.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200/80 shadow-2xs"
            >
              <span className="truncate max-w-[110px]">{m.name}</span>
              <button
                type="button"
                onClick={() => onChange(currentSelectedIds.filter(id => id !== m.id))}
                className="hover:text-red-600 rounded-full p-0.5 ml-0.5 transition-colors cursor-pointer"
                title={`Remove ${m.name}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TeamReportDashboard({
  teamReports,
  tasks = [],
  modules,
  teamMembers,
  departmentName,
  subDepartments = [],
  lockedSubDepartment = null,
  selectedSubDeptIdProp,
  onSubDeptChange,
  departmentTaskTypes,
  isDepartmentTaskTypesCustomized = false,
  currentUserRole,
  currentUserDepartmentName = '',
  currentUserId,
  assignableMembers,
  departmentViewProp,
  onDepartmentViewChange,
}: any) {
  const router = useRouter();
  const [noticeDialog, setNoticeDialog] = useState<{
    open: boolean;
    type: 'error' | 'success' | 'warning';
    title: string;
    message: string;
  }>({
    open: false,
    type: 'error',
    title: '',
    message: '',
  });

  const showPopupMessage = (
    message: string,
    options?: { type?: 'error' | 'success' | 'warning'; title?: string }
  ) => {
    const type = options?.type || 'error';
    const defaultTitle =
      type === 'success'
        ? 'Success'
        : type === 'warning'
          ? 'Action Not Allowed'
          : 'Unable to Complete Action';
    setNoticeDialog({
      open: true,
      type,
      title: options?.title || defaultTitle,
      message,
    });
  };

  const [localTasks, setLocalTasks] = useState(tasks);
  useEffect(() => {
    setLocalTasks(tasks);
  }, [tasks]);

  useEffect(() => {
    const handleSalesTodayReportSaved = (event: Event) => {
      const updatedTask = (event as CustomEvent)?.detail;
      if (updatedTask?.id) {
        setLocalTasks((prev: any[]) =>
          prev.map((t: any) => (t.id === updatedTask.id ? { ...t, ...updatedTask } : t))
        );
      }
      router.refresh();
    };
    window.addEventListener('sales-today-report-saved', handleSalesTodayReportSaved);
    return () => window.removeEventListener('sales-today-report-saved', handleSalesTodayReportSaved);
  }, [router]);

  const handleTaskStatusChange = (updatedTask?: any, syncedTasks?: Array<{ id: string; description: string }>) => {
    const syncedDescMap = new Map((syncedTasks || []).map((s) => [s.id, s.description]));
    if ((updatedTask && updatedTask.id) || syncedDescMap.size > 0) {
      setLocalTasks((prev: any[]) =>
        prev.map((t: any) => {
          if (updatedTask && t.id === updatedTask.id) {
            return { ...t, ...updatedTask };
          }
          if (syncedDescMap.has(t.id)) {
            return { ...t, description: syncedDescMap.get(t.id) };
          }
          return t;
        })
      );
    }
    router.refresh();
  };

  // Sync running/paused tasks immediately when user starts/ends break or checks out
  useEffect(() => {
    const handleAttendanceUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{
        userId?: string;
        updatedTasks?: Array<{
          id: string;
          status: string;
          startedAt: string | null;
          timeSpent: number;
          description: string | null;
        }>;
      }>;
      if (customEvent.detail?.userId && currentUserId && customEvent.detail.userId !== currentUserId) {
        return;
      }
      const changed = customEvent.detail?.updatedTasks;
      if (Array.isArray(changed) && changed.length > 0) {
        const changedMap = new Map(changed.map((t) => [t.id, t]));
        setLocalTasks((prev: Array<{ id: string } & Record<string, unknown>>) =>
          prev.map((t) => {
            const updated = changedMap.get(t.id);
            return updated ? { ...t, ...updated } : t;
          })
        );
        router.refresh();
      }
    };

    window.addEventListener('attendance-session-updated', handleAttendanceUpdate);

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('vastu-attendance-sync');
      channel.onmessage = (event: MessageEvent<{ type?: string; userId?: string }>) => {
        if (event.data?.type === 'ATTENDANCE_UPDATED' && (!event.data.userId || event.data.userId === currentUserId)) {
          router.refresh();
        }
      };
    } catch {}

    return () => {
      window.removeEventListener('attendance-session-updated', handleAttendanceUpdate);
      channel?.close();
    };
  }, [currentUserId, router]);

  const { isSimple, isLuxury, isSunrise } = useTheme();
  const isSocialMediaDepartment = (departmentName || '')?.toLowerCase().includes('social');
  const isSalesDepartment = (departmentName || '')?.toLowerCase().includes('sales');
  const isSEODepartment = (departmentName || '')?.toLowerCase().includes('seo');
  const isEcommerceDepartment = (departmentName || '')?.toLowerCase().includes('commerce') || (departmentName || '')?.toLowerCase().includes('e-com');
  const isStandardTaskDepartment = !isSocialMediaDepartment && !isSalesDepartment;

  const activeSubDeptsList: Array<{ id: string; name: string }> = Array.isArray(subDepartments) ? subDepartments : [];
  const hasSubDepartments = activeSubDeptsList.length > 0 && isSocialMediaDepartment;
  const activeSubDeptIdSet = new Set(activeSubDeptsList.map((s) => s.id));
  const [internalSubDeptId, setInternalSubDeptId] = useState<string>('all');
  const effectiveSubDeptId = lockedSubDepartment?.id
    ? lockedSubDepartment.id
    : (selectedSubDeptIdProp ?? internalSubDeptId);
  const setEffectiveSubDeptId = (nextId: string) => {
    if (lockedSubDepartment?.id) return;
    if (onSubDeptChange) {
      onSubDeptChange(nextId);
    }
    setInternalSubDeptId(nextId);
  };
  const activeSubDeptObj = activeSubDeptsList.find((s) => s.id === effectiveSubDeptId) || lockedSubDepartment || null;

  const isMemberInSubDept = (u: any) => {
    if (!hasSubDepartments || !effectiveSubDeptId || effectiveSubDeptId === 'all') return true;
    const uDeptId = u?.departmentId || u?.department?.id;
    return uDeptId === effectiveSubDeptId;
  };

  const isTaskInSubDept = (t: any) => {
    if (!hasSubDepartments || !effectiveSubDeptId || effectiveSubDeptId === 'all') return true;
    const tDeptId = t?.departmentId;
    const assigneeDeptId = t?.assignedTo?.departmentId || t?.assignedTo?.department?.id;
    if (assigneeDeptId && activeSubDeptIdSet.has(assigneeDeptId)) {
      return assigneeDeptId === effectiveSubDeptId;
    }
    if (tDeptId && activeSubDeptIdSet.has(tDeptId)) {
      return tDeptId === effectiveSubDeptId;
    }
    return tDeptId === effectiveSubDeptId || assigneeDeptId === effectiveSubDeptId;
  };

  const scopedTasks = localTasks.filter(isTaskInSubDept);
  const scopedTeamMembers = (teamMembers || []).filter(isMemberInSubDept);

  const [internalDepartmentView, setInternalDepartmentView] = useState<'dashboard' | 'team_performance'>('dashboard');
  const departmentView: 'dashboard' | 'team_performance' = departmentViewProp ?? internalDepartmentView;
  const setDepartmentView = (view: 'dashboard' | 'team_performance') => {
    if (onDepartmentViewChange) {
      onDepartmentViewChange(view);
    }
    setInternalDepartmentView(view);
  };
  const [performanceNow, setPerformanceNow] = useState(Date.now);

  useEffect(() => {
    if (departmentView !== 'team_performance') return;
    const timer = setInterval(() => setPerformanceNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [departmentView]);
  const [dateFilter, setDateFilter] = useState('Today');

  const isAdmin = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO'].includes(currentUserRole || '');
  const isManager = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST'].includes(currentUserRole || '');
  const isDataAnalyst = hasDataAnalystAccess(currentUserRole, currentUserDepartmentName);

  const isStoppedTask = (task: { description?: string | null }) => {
    const todayIst = getIstDateString();
    const stoppedMatch = (task.description || '').match(/STOPPED_FROM:(\d{4}-\d{2}-\d{2})/);
    return Boolean(stoppedMatch && stoppedMatch[1] <= todayIst);
  };

  const isPastOrStoppedTask = (task: { dueDate?: string | Date | null; description?: string | null; frequency?: string }) => {
    if (isStoppedTask(task)) return true;
    const todayIst = getIstDateString();
    if (task.dueDate) {
      const dueIst = getIstDateString(new Date(task.dueDate));
      if (dueIst < todayIst) return true;
    }
    return false;
  };

  // Edit Task State (Manager only)
  const [editingTask, setEditingTask] = useState<any>(null);
  const [editApplyToPast, setEditApplyToPast] = useState(false);
  const [editTaskType, setEditTaskType] = useState('');
  const [editIsCustomTaskType, setEditIsCustomTaskType] = useState(false);
  const [editTaskName, setEditTaskName] = useState('');
  const [editBrandOrClient, setEditBrandOrClient] = useState('');
  const [editAssignBy, setEditAssignBy] = useState('');
  const [editAssignedToId, setEditAssignedToId] = useState('');
  const [editTarget, setEditTarget] = useState<number | string>(0);
  const [editStartDate, setEditStartDate] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editTimelineType, setEditTimelineType] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM'>('DAILY');
  const [editWeekDays, setEditWeekDays] = useState<string[]>(['MON', 'TUE', 'WED']);
  const [editMonthDay, setEditMonthDay] = useState<number>(1);
  const [editMonthStartDay, setEditMonthStartDay] = useState<number>(1);
  const [editMonthEndDay, setEditMonthEndDay] = useState<number>(1);
  const [editDescription, setEditDescription] = useState('');
  const [editRawDocumentLink, setEditRawDocumentLink] = useState('');
  const [editKeyPoints, setEditKeyPoints] = useState<TaskChecklistItem[]>([]);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete Task State (Manager only)
  const [taskToDelete, setTaskToDelete] = useState<any>(null);
  const [isDeletingTask, setIsDeletingTask] = useState(false);
  const [deleteStopMode, setDeleteStopMode] = useState<'today' | 'tomorrow' | 'custom' | 'all'>('tomorrow');
  const [deleteCustomDate, setDeleteCustomDate] = useState<string>(() => format(addDays(new Date(), 2), 'yyyy-MM-dd'));

  const [dateRange, setDateRange] = useState<{from: Date | null, to: Date | null}>({from: null, to: null});
  const [calendarOpen, setCalendarOpen] = useState(false);

  // Table filters
  const [searchMember, setSearchMember] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('all');
  const [moduleFilter, setModuleFilter] = useState(() => (isStandardTaskDepartment || isSocialMediaDepartment || isSalesDepartment ? 'all' : (modules && modules.length > 0 ? modules[0].id : 'all')));
  const [statusFilter, setStatusFilter] = useState('all');
  const [timelineFilter, setTimelineFilter] = useState<'all' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM'>('all');
  const [periodPopoverOpen, setPeriodPopoverOpen] = useState(false);

  useEffect(() => {
    if (!isSocialMediaDepartment && !isSalesDepartment && (moduleFilter === 'all' || !moduleFilter) && modules && modules.length > 0) {
      setModuleFilter(modules[0].id);
    } else if ((isSocialMediaDepartment || isSalesDepartment) && moduleFilter !== 'all') {
      const exists = (modules || []).some((m: any) => m.id === moduleFilter && m.name?.toLowerCase().trim() !== 'graphics');
      if (!exists) {
        setModuleFilter('all');
      }
    }
  }, [modules, moduleFilter, isSocialMediaDepartment, isSalesDepartment]);

  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [globalTargetDate, setGlobalTargetDate] = useState<string>(() => format(new Date(), 'yyyy-MM-dd'));
  const [isAssigning, setIsAssigning] = useState(false);

  // Task Change History State & Handler
  const [historyTask, setHistoryTask] = useState<any | null>(null);
  const handleOpenHistoryModal = (task: any) => setHistoryTask(task);

  // Performance Calendar State & Helpers
  const [perfCalendarOpen, setPerfCalendarOpen] = useState(false);
  const [selectedPerfUserId, setSelectedPerfUserId] = useState<string>('');
  const [perfMonthDate, setPerfMonthDate] = useState<Date>(() => new Date());
  const [selectedPerfDay, setSelectedPerfDay] = useState<Date>(() => new Date());

  // 2-Page PDF Report Download State & Handler
  const [downloadReportOpen, setDownloadReportOpen] = useState(false);
  const [reportPeriodType, setReportPeriodType] = useState<ReportPeriodType>('monthly');
  const [reportWeekStart, setReportWeekStart] = useState<string>(() => format(subDays(new Date(), 6), 'yyyy-MM-dd'));
  const [report15DaysStart, setReport15DaysStart] = useState<string>(() => format(subDays(new Date(), 14), 'yyyy-MM-dd'));
  const [reportMonthStr, setReportMonthStr] = useState<string>(() => format(new Date(), 'yyyy-MM'));
  const [reportCustomFrom, setReportCustomFrom] = useState<string>(() => format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [reportCustomTo, setReportCustomTo] = useState<string>(() => format(new Date(), 'yyyy-MM-dd'));
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);
  const [isCopyingTodayReport, setIsCopyingTodayReport] = useState(false);
  const [todayReportCopied, setTodayReportCopied] = useState(false);

  const getSelectedReportRange = () => {
    const today = new Date();
    if (reportPeriodType === 'weekly') {
      const startObj = reportWeekStart ? new Date(`${reportWeekStart}T00:00:00`) : subDays(today, 6);
      const validStart = !isNaN(startObj.getTime()) ? startObj : subDays(today, 6);
      return {
        from: format(validStart, 'yyyy-MM-dd'),
        to: format(addDays(validStart, 6), 'yyyy-MM-dd'),
      };
    }
    if (reportPeriodType === '15days') {
      const startObj = report15DaysStart ? new Date(`${report15DaysStart}T00:00:00`) : subDays(today, 14);
      const validStart = !isNaN(startObj.getTime()) ? startObj : subDays(today, 14);
      return {
        from: format(validStart, 'yyyy-MM-dd'),
        to: format(addDays(validStart, 14), 'yyyy-MM-dd'),
      };
    }
    if (reportPeriodType === 'monthly') {
      const [yy, mm] = reportMonthStr.split('-').map(Number);
      const base = new Date(yy || today.getFullYear(), (mm || today.getMonth() + 1) - 1, 1);
      return {
        from: format(startOfMonth(base), 'yyyy-MM-dd'),
        to: format(endOfMonth(base), 'yyyy-MM-dd'),
      };
    }
    const rawFrom = reportCustomFrom || format(startOfMonth(today), 'yyyy-MM-dd');
    const rawTo = reportCustomTo || format(today, 'yyyy-MM-dd');
    return rawFrom <= rawTo ? { from: rawFrom, to: rawTo } : { from: rawTo, to: rawFrom };
  };

  const handleDownloadReportPdf = async () => {
    if (!isDataAnalyst) return;
    setIsDownloadingReport(true);
    try {
      const { from, to } = getSelectedReportRange();
      const deptId = (hasSubDepartments && effectiveSubDeptId && effectiveSubDeptId !== 'all')
        ? effectiveSubDeptId
        : (modules?.[0]?.departmentId || '');
      const params = new URLSearchParams({
        period: reportPeriodType,
        from,
        to,
      });
      if (deptId) params.set('departmentId', deptId);

      const res = await fetch(`/api/reports/pdf-data?${params.toString()}`, { cache: 'no-store' });
      const json = (await res.json()) as PdfReportData & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Failed to generate report');
      }
      await downloadDepartmentReportPdf(json);
      setDownloadReportOpen(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to download PDF report';
      showPopupMessage(msg, { type: 'error', title: 'Report Download Failed' });
    } finally {
      setIsDownloadingReport(false);
    }
  };

  const handleCopyTodayReport = async () => {
    if (!isDataAnalyst || isCopyingTodayReport) return;
    setIsCopyingTodayReport(true);
    setTodayReportCopied(false);
    try {
      const todayIst = getIstDateString();
      const deptId = (hasSubDepartments && effectiveSubDeptId && effectiveSubDeptId !== 'all')
        ? effectiveSubDeptId
        : (modules?.[0]?.departmentId || '');
      const params = new URLSearchParams({
        period: 'custom',
        from: todayIst,
        to: todayIst,
      });
      if (deptId) params.set('departmentId', deptId);

      const res = await fetch(`/api/reports/pdf-data?${params.toString()}`, { cache: 'no-store' });
      const json = (await res.json()) as PdfReportData & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Failed to generate today's report");
      }

      const formatted = buildTodayShortReportText(json);
      const formattedHtml = buildTodayShortReportHtml(json);
      if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({
              'text/html': new Blob([formattedHtml], { type: 'text/html' }),
              'text/plain': new Blob([formatted], { type: 'text/plain' }),
            }),
          ]);
        } catch {
          await navigator.clipboard.writeText(formatted);
        }
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(formatted);
      } else {
        const ta = document.createElement('textarea');
        ta.value = formatted;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }

      setTodayReportCopied(true);
      setTimeout(() => setTodayReportCopied(false), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to copy today's report";
      showPopupMessage(msg, { type: 'error', title: 'Copy Failed' });
    } finally {
      setIsCopyingTodayReport(false);
    }
  };

  useEffect(() => {
    setSelectedMemberId('all');
  }, [effectiveSubDeptId]);

  useEffect(() => {
    if (hasSubDepartments && selectedPerfUserId && !scopedTeamMembers.some((m: any) => m.id === selectedPerfUserId)) {
      setSelectedPerfUserId(scopedTeamMembers[0]?.id || '');
    } else if (!selectedPerfUserId && scopedTeamMembers.length > 0) {
      const self = scopedTeamMembers.find((m: any) => m.id === currentUserId);
      setSelectedPerfUserId(self ? self.id : scopedTeamMembers[0].id);
    }
  }, [teamMembers, currentUserId, selectedPerfUserId, effectiveSubDeptId, hasSubDepartments]);

  const calendarGridDays = React.useMemo(() => {
    const year = perfMonthDate.getFullYear();
    const month = perfMonthDate.getMonth();
    
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    let startDayOfWeek = firstDay.getDay() - 1; // Mon = 0
    if (startDayOfWeek === -1) startDayOfWeek = 6;

    const days: { date: Date; isCurrentMonth: boolean }[] = [];

    for (let i = startDayOfWeek; i > 0; i--) {
      days.push({ date: new Date(year, month, 1 - i), isCurrentMonth: false });
    }

    for (let i = 1; i <= lastDay.getDate(); i++) {
      days.push({ date: new Date(year, month, i), isCurrentMonth: true });
    }

    const remaining = (7 - (days.length % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
      days.push({ date: new Date(year, month + 1, i), isCurrentMonth: false });
    }

    return days;
  }, [perfMonthDate]);

  // Monthly KPI Summary for the Selected Team Member in the Inspected Month
  const monthStats = useMemo(() => {
    if (!selectedPerfUserId) {
      return { total: 0, completedOnTime: 0, completedLate: 0, pendingOverdue: 0, inProgress: 0 };
    }

    const monthStart = startOfMonth(perfMonthDate);
    const monthEnd = endOfMonth(perfMonthDate);
    const monthStartStr = format(monthStart, 'yyyy-MM-dd');
    const monthEndStr = format(monthEnd, 'yyyy-MM-dd');
    const todayStr = format(new Date(), 'yyyy-MM-dd');

    const userTasks = tasks.filter((t: any) => {
      if (t.assignedToId !== selectedPerfUserId) return false;
      if (t.isSystem || t.title === 'Daily Meeting' || t.title === 'Team Report') return false;

      const createdStr = format(new Date(t.createdAt), 'yyyy-MM-dd');
      const startStr = t.startDate ? format(new Date(t.startDate), 'yyyy-MM-dd') : createdStr;
      const dueStr = t.dueDate ? format(new Date(t.dueDate), 'yyyy-MM-dd') : startStr;

      const minD = startStr < createdStr ? startStr : createdStr;
      const maxD = dueStr > createdStr ? dueStr : createdStr;

      return minD <= monthEndStr && maxD >= monthStartStr;
    });

    const isDailyTaskCheck = (t: any) => {
      if (t.frequency === 'DAILY') return true;
      if (t.frequency === 'WEEKLY' || t.frequency === 'MONTHLY') return false;
      const desc = t.description || '';
      if (desc.includes('TIMELINE:DAILY') || desc.includes('FREQUENCY:DAILY')) return true;
      if (desc.includes('TIMELINE:WEEKLY') || desc.includes('TIMELINE:MONTHLY')) return false;
      if (t.dueDate) {
        const dueStr = format(new Date(t.dueDate), 'yyyy-MM-dd');
        const startStr = t.startDate ? format(new Date(t.startDate), 'yyyy-MM-dd') : format(new Date(t.createdAt), 'yyyy-MM-dd');
        if (dueStr !== startStr) return false;
      }
      return true;
    };

    let total = 0;
    let completedOnTime = 0;
    let completedLate = 0;
    let pendingOverdue = 0;
    let inProgress = 0;

    const dailyTasksList: any[] = [];
    const projectTasksList: any[] = [];

    userTasks.forEach((t: any) => {
      if (isDailyTaskCheck(t)) {
        dailyTasksList.push(t);
      } else {
        projectTasksList.push(t);
      }
    });

    // 1. Process Multi-Day / Project Tasks (Each counts as 1 task)
    projectTasksList.forEach((t: any) => {
      total++;
      const isCompleted = t.status === 'COMPLETED' || t.status === 'VERIFIED';
      const compDate = t.completedAt ? new Date(t.completedAt) : (t.updatedAt ? new Date(t.updatedAt) : null);
      const taskDueStr = t.dueDate ? format(new Date(t.dueDate), 'yyyy-MM-dd') : null;

      if (isCompleted) {
        const isLate = Boolean(taskDueStr && compDate && format(compDate, 'yyyy-MM-dd') > taskDueStr);
        if (isLate) {
          completedLate++;
        } else {
          completedOnTime++;
        }
      } else {
        if (taskDueStr && todayStr > taskDueStr) {
          pendingOverdue++;
        } else {
          inProgress++;
        }
      }
    });

    // 2. Process Daily Tasks: Count for each working day in the month
    // "total jo task count ho rha h monthly me vo hoga uske according like daily task h to vo daily ke count honge like task assign h and working day 25 din h to 25 task count honge"
    if (dailyTasksList.length > 0) {
      const daysInMonth = monthEnd.getDate();

      for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
        const currentD = new Date(perfMonthDate.getFullYear(), perfMonthDate.getMonth(), dayNum);
        const currentDStr = format(currentD, 'yyyy-MM-dd');
        const dayOfWeek = currentD.getDay();

        // Skip Sundays (0 = Sunday is weekly off)
        const isSun = dayOfWeek === 0;
        if (isSun) continue;

        dailyTasksList.forEach((t: any) => {
          const stoppedMatch = (t.description || '').match(/STOPPED_FROM:(\d{4}-\d{2}-\d{2})/);
          if (stoppedMatch && currentDStr >= stoppedMatch[1]) return;
          if (t.dueDate) {
            const taskEndStr = format(new Date(t.dueDate), 'yyyy-MM-dd');
            if (currentDStr > taskEndStr) return;
          }
          const taskCreatedStr = t.startDate
            ? format(new Date(t.startDate), 'yyyy-MM-dd')
            : format(new Date(t.createdAt), 'yyyy-MM-dd');
          if (currentDStr < taskCreatedStr) return;

          total++;

          const isCompleted = t.status === 'COMPLETED' || t.status === 'VERIFIED';
          const compDate = t.completedAt ? new Date(t.completedAt) : (t.updatedAt ? new Date(t.updatedAt) : null);
          const compDateStr = compDate ? format(compDate, 'yyyy-MM-dd') : null;

          if (currentDStr < todayStr) {
            // Past working day: was it completed on that specific day?
            if (isCompleted && compDateStr === currentDStr) {
              completedOnTime++;
            } else {
              // Missed past daily task: "ab vo us din ka pending hi rh gya dobara complete nhi hoga us din ka next day next task hoga"
              pendingOverdue++;
            }
          } else if (currentDStr === todayStr) {
            // Today:
            if (isCompleted && compDateStr === todayStr) {
              completedOnTime++;
            } else {
              inProgress++;
            }
          } else {
            // Upcoming working days in this month:
            inProgress++;
          }
        });
      }
    }

    return { total, completedOnTime, completedLate, pendingOverdue, inProgress };
  }, [tasks, selectedPerfUserId, perfMonthDate]);

  const getDayPerformance = (userId: string, targetDate: Date) => {
    if (!userId) {
      return {
        date: targetDate,
        hasTargets: false,
        isAchieved: false,
        callTarget: 0,
        callAchieved: 0,
        callPending: 0,
        amountTarget: 0,
        amountAchieved: 0,
        amountPending: 0,
        videoTarget: 0,
        videoAchieved: 0,
        videoPending: 0,
        videoShortTarget: 0,
        videoShortAchieved: 0,
        videoShortPending: 0,
        videoLongTarget: 0,
        videoLongAchieved: 0,
        videoLongPending: 0,
        creativeTarget: 0,
        creativeAchieved: 0,
        creativePending: 0,
        creativePostTarget: 0,
        creativePostAchieved: 0,
        creativePostPending: 0,
        creativeCarouselTarget: 0,
        creativeCarouselAchieved: 0,
        creativeCarouselPending: 0,
        creativeThumbnailTarget: 0,
        creativeThumbnailAchieved: 0,
        creativeThumbnailPending: 0,
        creativeBannerTarget: 0,
        creativeBannerAchieved: 0,
        creativeBannerPending: 0,
        dayTasks: [],
        pendingTasksList: [],
        inProgressTasksList: [],
        totalAssignedTasks: 0,
        completedTasksCount: 0,
        completedOnTimeCount: 0,
        completedLateCount: 0,
        inProgressCount: 0,
        pendingTasksCount: 0,
        isInProgress: false,
        isCompletedLate: false,
        isFutureAssigned: false,
        workingTimeSeconds: 0,
        formattedWorkingTime: '0s',
        isAbsent: false,
        isHalfDay: false,
        isOffDay: false,
        offLabel: '',
        userAtt: 'P'
      };
    }

    const targetDateStr = format(targetDate, 'yyyy-MM-dd');
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const isFuture = targetDateStr > todayStr;
    const isToday = targetDateStr === todayStr;

    // Check attendance for this date
    const userAtt = getAttendance(userId, targetDateStr);
    const hasAbsentMarker = tasks.some((t: any) => 
      t.assignedToId === userId && 
      (t.dueDate ? format(new Date(t.dueDate), 'yyyy-MM-dd') : format(new Date(t.createdAt), 'yyyy-MM-dd')) === targetDateStr && 
      (t.title?.includes('[AB]') || t.description?.includes('[AB]') || t.status === 'ABSENT')
    );
    const isAbsent = userAtt === 'AB' || hasAbsentMarker;
    const isOffDay = userAtt === 'OFF';

    // If official Holiday or Sunday off and not checked in
    if (isOffDay) {
      const parsedD = new Date(`${targetDateStr}T12:00:00`);
      const isSun = !isNaN(parsedD.getTime()) && parsedD.getDay() === 0;
      const h = holidayMap.get(targetDateStr);
      const offLabel = isSun ? 'Sunday Weekly Off' : (h?.name || 'Official Holiday');

      return {
        date: targetDate,
        hasTargets: false,
        isAchieved: false,
        isAbsent: false,
        isHalfDay: false,
        isOffDay: true,
        offLabel,
        userAtt: 'OFF',
        callTarget: 0,
        callAchieved: 0,
        callPending: 0,
        amountTarget: 0,
        amountAchieved: 0,
        amountPending: 0,
        videoTarget: 0,
        videoAchieved: 0,
        videoPending: 0,
        videoShortTarget: 0,
        videoShortAchieved: 0,
        videoShortPending: 0,
        videoLongTarget: 0,
        videoLongAchieved: 0,
        videoLongPending: 0,
        creativeTarget: 0,
        creativeAchieved: 0,
        creativePending: 0,
        creativePostTarget: 0,
        creativePostAchieved: 0,
        creativePostPending: 0,
        creativeCarouselTarget: 0,
        creativeCarouselAchieved: 0,
        creativeCarouselPending: 0,
        creativeThumbnailTarget: 0,
        creativeThumbnailAchieved: 0,
        creativeThumbnailPending: 0,
        creativeBannerTarget: 0,
        creativeBannerAchieved: 0,
        creativeBannerPending: 0,
        dayTasks: [],
        pendingTasksList: [],
        inProgressTasksList: [],
        totalAssignedTasks: 0,
        completedTasksCount: 0,
        completedOnTimeCount: 0,
        completedLateCount: 0,
        inProgressCount: 0,
        pendingTasksCount: 0,
        isInProgress: false,
        isCompletedLate: false,
        isFutureAssigned: false,
        workingTimeSeconds: 0,
        formattedWorkingTime: '0s'
      };
    }

    // If absent, do not show tasks on this date
    if (isAbsent) {
      return {
        date: targetDate,
        hasTargets: false,
        isAchieved: false,
        isInProgress: false,
        isCompletedLate: false,
        isAbsent: true,
        isHalfDay: false,
        isOffDay: false,
        offLabel: '',
        userAtt: 'AB',
        callTarget: 0,
        callAchieved: 0,
        callPending: 0,
        amountTarget: 0,
        amountAchieved: 0,
        amountPending: 0,
        videoTarget: 0,
        videoAchieved: 0,
        videoPending: 0,
        videoShortTarget: 0,
        videoShortAchieved: 0,
        videoShortPending: 0,
        videoLongTarget: 0,
        videoLongAchieved: 0,
        videoLongPending: 0,
        creativeTarget: 0,
        creativeAchieved: 0,
        creativePending: 0,
        creativePostTarget: 0,
        creativePostAchieved: 0,
        creativePostPending: 0,
        creativeCarouselTarget: 0,
        creativeCarouselAchieved: 0,
        creativeCarouselPending: 0,
        creativeThumbnailTarget: 0,
        creativeThumbnailAchieved: 0,
        creativeThumbnailPending: 0,
        creativeBannerTarget: 0,
        creativeBannerAchieved: 0,
        creativeBannerPending: 0,
        dayTasks: [],
        pendingTasksList: [],
        inProgressTasksList: [],
        totalAssignedTasks: 0,
        completedTasksCount: 0,
        completedOnTimeCount: 0,
        completedLateCount: 0,
        inProgressCount: 0,
        pendingTasksCount: 0,
        isFutureAssigned: false,
        workingTimeSeconds: 0,
        formattedWorkingTime: '0s'
      };
    }

    const dayTasks = tasks.filter((t: any) => {
      if (t.assignedToId !== userId) return false;
      // Exclude routine daily system tasks
      if (t.isSystem || t.title === 'Daily Meeting' || t.title === 'Team Report') return false;

      const details = parseTaskTitleDetails(t);
      const timelineType = details.timelineType || t.frequency || 'DAILY';
      const taskCreatedStr = t.startDate
        ? format(new Date(t.startDate), 'yyyy-MM-dd')
        : (details.startDate ? format(new Date(details.startDate), 'yyyy-MM-dd') : format(new Date(t.createdAt), 'yyyy-MM-dd'));

      const stoppedMatch = (t.description || '').match(/STOPPED_FROM:(\d{4}-\d{2}-\d{2})/);
      const isStoppedOnOrBeforeTarget = Boolean(stoppedMatch && targetDateStr >= stoppedMatch[1]);

      // For DAILY tasks: Active every workday (Mon - Sat) starting from creation date onwards, excluding Sunday!
      if (timelineType === 'DAILY') {
        if (targetDateStr < taskCreatedStr) return false;
        if (isStoppedOnOrBeforeTarget) return false;
        if (t.dueDate) {
          const taskEndStr = format(new Date(t.dueDate), 'yyyy-MM-dd');
          if (targetDateStr > taskEndStr) return false;
        }
        const targetD = new Date(targetDateStr);
        if (targetD.getDay() === 0) return false;
        return true;
      }

      // For WEEKLY tasks: Active on selected weekdays starting from creation date onwards!
      if (timelineType === 'WEEKLY') {
        if (targetDateStr < taskCreatedStr) return false;
        if (isStoppedOnOrBeforeTarget) return false;
        if (t.dueDate) {
          const taskEndStr = format(new Date(t.dueDate), 'yyyy-MM-dd');
          if (targetDateStr > taskEndStr) return false;
        }
        const weekDays = details.weekDays || [];
        if (weekDays.length === 0) return true;
        const targetD = new Date(targetDateStr);
        const dayIdx = targetD.getDay();
        const mapDay = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][dayIdx];
        return weekDays.includes(mapDay);
      }

      // For MONTHLY tasks: Active on scheduled day range (e.g. Day 25 to 30) of each month!
      if (timelineType === 'MONTHLY') {
        if (targetDateStr < taskCreatedStr) return false;
        if (isStoppedOnOrBeforeTarget) return false;
        if (t.dueDate) {
          const taskEndStr = format(new Date(t.dueDate), 'yyyy-MM-dd');
          if (targetDateStr > taskEndStr) return false;
        }
        const targetD = new Date(targetDateStr);
        const dayNum = targetD.getDate();
        const startDay = details.monthStartDay || details.monthDay || 1;
        const endDay = details.monthEndDay || startDay;
        const minDay = Math.min(startDay, endDay);
        const maxDay = Math.max(startDay, endDay);
        return dayNum >= minDay && dayNum <= maxDay;
      }

      const taskDueStr = t.dueDate ? format(new Date(t.dueDate), 'yyyy-MM-dd') : taskCreatedStr;
      
      const startStr = taskCreatedStr <= taskDueStr ? taskCreatedStr : taskDueStr;
      const endStr = taskCreatedStr >= taskDueStr ? taskCreatedStr : taskDueStr;

      const isCompleted = t.status === 'COMPLETED' || t.status === 'VERIFIED';
      const completedDateStr = isCompleted && t.updatedAt ? format(new Date(t.updatedAt), 'yyyy-MM-dd') : null;

      // If task was already completed before this target date, it is no longer an active task on targetDate
      if (isCompleted && completedDateStr && completedDateStr < targetDateStr && targetDateStr > endStr) {
        return false;
      }

      // 1. Task due date matches target date
      if (taskDueStr === targetDateStr) return true;

      // 2. Completed on this target date
      if (isCompleted && completedDateStr === targetDateStr) return true;

      // 3. Multi-day span: target date falls within task's active range [startStr, endStr]
      if (targetDateStr >= startStr && targetDateStr <= endStr) {
        if (isCompleted && completedDateStr && completedDateStr < targetDateStr) {
          return false;
        }
        return true;
      }

      return false;
    });

    const totalAssignedTasks = dayTasks.length;

    let completedOnTimeCount = 0;
    let completedLateCount = 0;
    let inProgressCount = 0;
    let overdueTasksCount = 0;

    const overdueTasksList: any[] = [];
    const inProgressTasksList: any[] = [];
    const completedTasksList: any[] = [];

    dayTasks.forEach((t: any) => {
      const details = parseTaskTitleDetails(t);
      const timelineType = details.timelineType || t.frequency;
      const isDaily = timelineType === 'DAILY' || t.frequency === 'DAILY' || (!t.dueDate);
      const taskDueStr = t.dueDate ? format(new Date(t.dueDate), 'yyyy-MM-dd') : null;
      const compDate = t.completedAt ? new Date(t.completedAt) : (t.updatedAt ? new Date(t.updatedAt) : null);
      const compDateStr = compDate ? format(compDate, 'yyyy-MM-dd') : null;
      const isCompleted = t.status === 'COMPLETED' || t.status === 'VERIFIED';
      const isLate = Boolean(isCompleted && taskDueStr && compDate && format(compDate, 'yyyy-MM-dd') > taskDueStr);

      if (isDaily) {
        // Daily Task:
        // "daily bases pr agr koi task complete nhi hua to vo pending hi show hoga and red hoga kyoki ab vo us din ka pending hi rh gya dobara complete nhi hoga us din ka next day next task hoga"
        const isDoneOnDate = (isCompleted && compDateStr === targetDateStr) || (isCompleted && targetDateStr === todayStr);

        if (isDoneOnDate) {
          completedTasksList.push(t);
          completedOnTimeCount++;
        } else if (targetDateStr < todayStr) {
          // Past date: missed daily task! Pending (Red !)!
          overdueTasksCount++;
          overdueTasksList.push(t);
        } else {
          // Today or future date: In Progress (⏳)!
          inProgressCount++;
          inProgressTasksList.push(t);
        }
      } else {
        // Multi-Day / Project Task:
        if (isCompleted) {
          completedTasksList.push(t);
          if (isLate) {
            completedLateCount++;
          } else {
            completedOnTimeCount++;
          }
        } else {
          // Incomplete project task:
          // Due date passed?
          if (taskDueStr && todayStr > taskDueStr) {
            overdueTasksCount++;
            overdueTasksList.push(t);
          } else {
            // Deadline is still running! In Progress!
            inProgressCount++;
            inProgressTasksList.push(t);
          }
        }
      }
    });

    const completedTasksCount = completedTasksList.length;
    const pendingTasksCount = overdueTasksCount;
    const pendingTasksList = overdueTasksList;

    const tasksDueOnOrBeforeTarget = dayTasks.filter((t: any) => {
      const taskDueStr = t.dueDate ? format(new Date(t.dueDate), 'yyyy-MM-dd') : format(new Date(t.createdAt), 'yyyy-MM-dd');
      return taskDueStr <= targetDateStr;
    });

    // For future dates or today when only future tasks are assigned
    const isFutureAssigned = isFuture 
      ? totalAssignedTasks > 0 
      : (isToday && tasksDueOnOrBeforeTarget.length === 0 && totalAssignedTasks > 0);

    let callTarget = 0;
    let callAchieved = 0;
    let amountTarget = 0;
    let amountAchieved = 0;

    let videoTarget = 0;
    let videoAchieved = 0;
    let videoShortTarget = 0;
    let videoShortAchieved = 0;
    let videoLongTarget = 0;
    let videoLongAchieved = 0;

    let creativeTarget = 0;
    let creativeAchieved = 0;
    let creativePostTarget = 0;
    let creativePostAchieved = 0;
    let creativeCarouselTarget = 0;
    let creativeCarouselAchieved = 0;
    let creativeThumbnailTarget = 0;
    let creativeThumbnailAchieved = 0;
    let creativeBannerTarget = 0;
    let creativeBannerAchieved = 0;

    dayTasks.forEach((t: any) => {
      const desc = t.description || '';
      const title = t.title || '';
      const titleLower = title.toLowerCase();
      const descLower = desc.toLowerCase();

      const matchTarget = desc.match(/TARGET:(\d+)/);
      const targetVal = matchTarget && matchTarget[1] ? parseInt(matchTarget[1], 10) : 0;

      const matchShortT = desc.match(/SHORT_TARGET:(\d+)/);
      const shortT = matchShortT ? parseInt(matchShortT[1], 10) : 0;

      const matchLongT = desc.match(/LONG_TARGET:(\d+)/);
      const longT = matchLongT ? parseInt(matchLongT[1], 10) : 0;

      const matchPostT = desc.match(/POST_TARGET:(\d+)/);
      const postT = matchPostT ? parseInt(matchPostT[1], 10) : 0;

      const matchCarouselT = desc.match(/CAROUSEL_TARGET:(\d+)/);
      const carouselT = matchCarouselT ? parseInt(matchCarouselT[1], 10) : 0;

      const matchThumbT = desc.match(/THUMBNAIL_TARGET:(\d+)/);
      const thumbT = matchThumbT ? parseInt(matchThumbT[1], 10) : 0;

      const matchBannerT = desc.match(/BANNER_TARGET:(\d+)/);
      const bannerT = matchBannerT ? parseInt(matchBannerT[1], 10) : 0;

      const matchShortA = desc.match(/SHORT_ACHIEVED:(\d+)/);
      const shortA = matchShortA ? parseInt(matchShortA[1], 10) : 0;

      const matchLongA = desc.match(/LONG_ACHIEVED:(\d+)/);
      const longA = matchLongA ? parseInt(matchLongA[1], 10) : 0;

      const matchPostA = desc.match(/POST_ACHIEVED:(\d+)/);
      const postA = matchPostA ? parseInt(matchPostA[1], 10) : 0;

      const matchCarouselA = desc.match(/CAROUSEL_ACHIEVED:(\d+)/);
      const carouselA = matchCarouselA ? parseInt(matchCarouselA[1], 10) : 0;

      const matchThumbA = desc.match(/THUMBNAIL_ACHIEVED:(\d+)/);
      const thumbA = matchThumbA ? parseInt(matchThumbA[1], 10) : 0;

      const matchBannerA = desc.match(/BANNER_ACHIEVED:(\d+)/);
      const bannerA = matchBannerA ? parseInt(matchBannerA[1], 10) : 0;

      const matchAch = desc.match(/ACHIEVED:(\d+)/);
      let achVal = matchAch ? parseInt(matchAch[1], 10) : 0;
      if ((t.status === 'COMPLETED' || t.status === 'VERIFIED') && achVal === 0 && targetVal > 0) {
        achVal = targetVal;
      }

      const isSalesReportTask = isPermanentSalesTodayReportTask(t);
      const isCall = desc.includes('CHANNEL:call') || desc.includes('Call Target');
      const isAmount = desc.includes('CHANNEL:amount') || desc.includes('Amount Target');

      const isCreative = !isSalesReportTask && (
        postT > 0 || carouselT > 0 || thumbT > 0 || bannerT > 0 || postA > 0 || carouselA > 0 || thumbA > 0 || bannerA > 0 ||
        titleLower.includes('creative') || descLower.includes('creative') ||
        titleLower.includes('graphic') || descLower.includes('graphic')
      );

      const isVideo = !isSalesReportTask && !isCreative && !isCall && !isAmount && (
        shortT > 0 || longT > 0 || shortA > 0 || longA > 0 ||
        titleLower.includes('video') || descLower.includes('video') ||
        titleLower.includes('social channel') || descLower.includes('social channel') ||
        descLower.includes('channel:vs') || descLower.includes('channel:youtube') || descLower.includes('channel:instagram') ||
        (!isSalesDepartment && (title.startsWith('Daily Target:') || title.startsWith('Task:')))
      );

      if (isSalesReportTask) {
        const metrics = parseSalesTodayReportMetrics(t);
        callAchieved += metrics.callReached;
        amountAchieved += metrics.amountReached;
      } else if (isCall || isAmount) {
        if (isCall) {
          callTarget += targetVal;
          const callAchMatch = desc.match(/ACHIEVED_CALL:(\d+)/) || desc.match(/ACHIEVED:(\d+)/);
          if (callAchMatch && callAchMatch[1]) {
            callAchieved += parseInt(callAchMatch[1], 10);
          } else if (t.status === 'COMPLETED' || t.status === 'VERIFIED') {
            callAchieved += targetVal;
          }
        }
        if (isAmount) {
          amountTarget += targetVal;
          const amtAchMatch = desc.match(/ACHIEVED_AMOUNT:(\d+)/) || desc.match(/ACHIEVED:(\d+)/);
          if (amtAchMatch && amtAchMatch[1]) {
            amountAchieved += parseInt(amtAchMatch[1], 10);
          } else if (t.status === 'COMPLETED' || t.status === 'VERIFIED') {
            amountAchieved += targetVal;
          }
        }
      } else if (isCreative) {
        const effTarget = targetVal > 0 ? targetVal : (postT + carouselT + thumbT + bannerT);
        creativeTarget += effTarget;
        creativePostTarget += postT;
        creativeCarouselTarget += carouselT;
        creativeThumbnailTarget += thumbT;
        creativeBannerTarget += bannerT;

        const effectivePostA = (t.status === 'COMPLETED' && postT > 0 && postA === 0) ? postT : postA;
        const effectiveCarouselA = (t.status === 'COMPLETED' && carouselT > 0 && carouselA === 0) ? carouselT : carouselA;
        const effectiveThumbA = (t.status === 'COMPLETED' && thumbT > 0 && thumbA === 0) ? thumbT : thumbA;
        const effectiveBannerA = (t.status === 'COMPLETED' && bannerT > 0 && bannerA === 0) ? bannerT : bannerA;

        creativePostAchieved += effectivePostA;
        creativeCarouselAchieved += effectiveCarouselA;
        creativeThumbnailAchieved += effectiveThumbA;
        creativeBannerAchieved += effectiveBannerA;

        const subSumAch = effectivePostA + effectiveCarouselA + effectiveThumbA + effectiveBannerA;
        creativeAchieved += subSumAch > 0 ? subSumAch : (achVal > 0 ? achVal : (t.status === 'COMPLETED' ? effTarget : 0));
      } else if (isVideo) {
        const effTarget = targetVal > 0 ? targetVal : (shortT + longT);
        videoTarget += effTarget;
        videoShortTarget += shortT;
        videoLongTarget += longT;

        const effectiveShortA = (t.status === 'COMPLETED' && shortT > 0 && shortA === 0) ? shortT : shortA;
        const effectiveLongA = (t.status === 'COMPLETED' && longT > 0 && longA === 0) ? longT : longA;

        videoShortAchieved += effectiveShortA;
        videoLongAchieved += effectiveLongA;

        const subSumAch = effectiveShortA + effectiveLongA;
        videoAchieved += subSumAch > 0 ? subSumAch : (achVal > 0 ? achVal : (t.status === 'COMPLETED' ? effTarget : 0));
      } else if (isSalesDepartment && (title.startsWith('Daily Target:') || title.startsWith('Task:')) && targetVal > 0) {
        callTarget += targetVal;
        const callAchMatch = desc.match(/ACHIEVED_CALL:(\d+)/) || desc.match(/ACHIEVED:(\d+)/);
        if (callAchMatch && callAchMatch[1]) {
          callAchieved += parseInt(callAchMatch[1], 10);
        } else if (t.status === 'COMPLETED' || t.status === 'VERIFIED') {
          callAchieved += targetVal;
        }
      }
    });

    const dayReports = teamReports.filter((r: any) => {
      if (r.user?.id !== userId) return false;
      if (r.status !== 'SUBMITTED' && r.status !== 'VERIFIED') return false;
      const repDate = new Date(r.createdAt || r.date);
      return format(repDate, 'yyyy-MM-dd') === targetDateStr;
    });

    dayReports.forEach((r: any) => {
      r.entries?.forEach((e: any) => {
        try {
          const vals = typeof e.fieldValues === 'string' ? JSON.parse(e.fieldValues) : e.fieldValues;
          const cVal = vals?.CallAchieved ?? vals?.CallsAchieved ?? vals?.['Call Achieved'] ?? 0;
          const aVal = vals?.AmountAchieved ?? vals?.['Amount Achieved'] ?? 0;
          if (cVal) callAchieved = Math.max(callAchieved, parseInt(cVal, 10));
          if (aVal) amountAchieved = Math.max(amountAchieved, parseInt(aVal, 10));
        } catch {}
      });
    });

    // Calculate Working Time with Interval Overlap Merging (Union of Active Time Intervals)
    const userAllTasksForDate = tasks.filter((t: any) => {
      if (t.assignedToId !== userId) return false;
      const refDate = t.dueDate ? new Date(t.dueDate) : new Date(t.createdAt);
      return format(refDate, 'yyyy-MM-dd') === targetDateStr;
    });

    const intervals: [number, number][] = [];

    userAllTasksForDate.forEach((t: any) => {
      let spent = t.timeSpent || 0;
      if (t.status === 'IN_PROGRESS' && t.startedAt) {
        const started = new Date(t.startedAt);
        const cutoff = new Date(started);
        if (started.getHours() > 19 || (started.getHours() === 19 && started.getMinutes() >= 15)) cutoff.setDate(cutoff.getDate() + 1);
        cutoff.setHours(19, 15, 0, 0);
        const effectiveEnd = Math.min(performanceNow, cutoff.getTime());
        spent += Math.max(0, Math.floor((effectiveEnd - started.getTime()) / 1000));
      }
      if (spent > 0) {
        let end = new Date(t.updatedAt || t.createdAt).getTime();
        if (t.status === 'IN_PROGRESS') {
          end = performanceNow;
        }
        const start = end - spent * 1000;
        intervals.push([start, end]);
      }
    });

    // Merge overlapping intervals
    intervals.sort((a, b) => a[0] - b[0]);
    const mergedIntervals: [number, number][] = [];

    for (const curr of intervals) {
      if (mergedIntervals.length === 0) {
        mergedIntervals.push([...curr]);
      } else {
        const last = mergedIntervals[mergedIntervals.length - 1];
        if (curr[0] <= last[1]) {
          last[1] = Math.max(last[1], curr[1]);
        } else {
          mergedIntervals.push([...curr]);
        }
      }
    }

    let workingTimeSeconds = 0;
    mergedIntervals.forEach(([st, en]) => {
      workingTimeSeconds += Math.max(0, Math.floor((en - st) / 1000));
    });

    // If task time is 0, check user's checked-in attendance session time
    const attRec = attendanceDetails[`${userId}_${targetDateStr}`];
    if (attRec && attRec.checkInTime) {
      const cTime = new Date(attRec.checkInTime).getTime();
      let coTime = attRec.checkOutTime ? new Date(attRec.checkOutTime).getTime() : null;
      const autoCheckoutMs = new Date(`${targetDateStr}T19:10:00`).getTime();
      const isPastOrExpired = targetDateStr < todayStr || performanceNow >= autoCheckoutMs;
      if (!coTime && isPastOrExpired) {
        coTime = Math.max(cTime, autoCheckoutMs);
      } else if (!coTime) {
        coTime = performanceNow;
      }
      const brs = Array.isArray(attRec.breaks) ? attRec.breaks : [];
      const totalBreaksSec = sumNonWorkingBreakSeconds(brs);
      const attWorkingSec = Math.max(0, Math.floor((coTime - cTime) / 1000) - totalBreaksSec);
      if (workingTimeSeconds === 0) {
        workingTimeSeconds = attWorkingSec;
      }
    }

    const formatWorkingTime = (sec: number) => {
      if (sec <= 0) return '0s';
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = sec % 60;
      if (h > 0) return `${h}h ${m.toString().padStart(2, '0')}m ${s.toString().padStart(2, '0')}s`;
      if (m > 0) return `${m}m ${s.toString().padStart(2, '0')}s`;
      return `${s}s`;
    };

    const formattedWorkingTime = formatWorkingTime(workingTimeSeconds);

    const callPending = Math.max(0, callTarget - callAchieved);
    const amountPending = Math.max(0, amountTarget - amountAchieved);
    const videoPending = Math.max(0, videoTarget - videoAchieved);
    const videoShortPending = Math.max(0, videoShortTarget - videoShortAchieved);
    const videoLongPending = Math.max(0, videoLongTarget - videoLongAchieved);

    const creativePending = Math.max(0, creativeTarget - creativeAchieved);
    const creativePostPending = Math.max(0, creativePostTarget - creativePostAchieved);
    const creativeCarouselPending = Math.max(0, creativeCarouselTarget - creativeCarouselAchieved);
    const creativeThumbnailPending = Math.max(0, creativeThumbnailTarget - creativeThumbnailAchieved);
    const creativeBannerPending = Math.max(0, creativeBannerTarget - creativeBannerAchieved);

    const numericOverdue = (targetDateStr < todayStr)
      ? ((callPending > 0 ? 1 : 0) + (amountPending > 0 ? 1 : 0) + (videoPending > 0 ? 1 : 0) + (creativePending > 0 ? 1 : 0))
      : 0;

    const numericInProgress = (targetDateStr === todayStr)
      ? ((callPending > 0 ? 1 : 0) + (amountPending > 0 ? 1 : 0) + (videoPending > 0 ? 1 : 0) + (creativePending > 0 ? 1 : 0))
      : 0;

    const hasTargets = callTarget > 0 || amountTarget > 0 || videoTarget > 0 || creativeTarget > 0 || dayTasks.length > 0 || workingTimeSeconds > 0;

    let isAchieved = false;
    let isInProgress = false;
    let isCompletedLate = false;

    if (hasTargets) {
      if (pendingTasksCount > 0 || numericOverdue > 0) {
        isAchieved = false;
        isInProgress = false;
        isCompletedLate = false;
      } else if (inProgressCount > 0 || numericInProgress > 0) {
        isInProgress = true;
        isAchieved = false;
        isCompletedLate = false;
      } else if (completedLateCount > 0 && completedOnTimeCount === 0) {
        isCompletedLate = true;
        isAchieved = false;
        isInProgress = false;
      } else if (completedOnTimeCount > 0 || (completedTasksCount > 0 && completedLateCount === 0) || workingTimeSeconds > 0 || (callTarget > 0 && callPending === 0) || (amountTarget > 0 && amountPending === 0) || (videoTarget > 0 && videoPending === 0) || (creativeTarget > 0 && creativePending === 0)) {
        isAchieved = true;
        isInProgress = false;
        isCompletedLate = false;
      }
    }

    const isHalfDay = userAtt === 'HL' || dayTasks.some((t: any) => t.title?.includes('[HL]') || t.description?.includes('[HL]') || t.title?.toLowerCase().includes('half day'));

    return {
      date: targetDate,
      hasTargets,
      isAchieved,
      isInProgress,
      isCompletedLate,
      isAbsent: false,
      isHalfDay,
      isOffDay: false,
      offLabel: '',
      userAtt,
      callTarget,
      callAchieved,
      callPending,
      amountTarget,
      amountAchieved,
      amountPending,
      videoTarget,
      videoAchieved,
      videoPending,
      videoShortTarget,
      videoShortAchieved,
      videoShortPending,
      videoLongTarget,
      videoLongAchieved,
      videoLongPending,
      creativeTarget,
      creativeAchieved,
      creativePending,
      creativePostTarget,
      creativePostAchieved,
      creativePostPending,
      creativeCarouselTarget,
      creativeCarouselAchieved,
      creativeCarouselPending,
      creativeThumbnailTarget,
      creativeThumbnailAchieved,
      creativeThumbnailPending,
      creativeBannerTarget,
      creativeBannerAchieved,
      creativeBannerPending,
      dayTasks,
      pendingTasksList,
      inProgressTasksList,
      totalAssignedTasks,
      completedTasksCount,
      completedOnTimeCount,
      completedLateCount,
      inProgressCount,
      pendingTasksCount,
      isFutureAssigned,
      workingTimeSeconds,
      formattedWorkingTime
    };
  };

  const parseTaskTitleDetails = (taskObj: any) => {
    const titleStr = typeof taskObj === 'string' ? taskObj : taskObj?.title || '';
    const descStr = typeof taskObj === 'object' ? taskObj?.description || '' : '';

    let brandName = '';
    let taskType = '';
    let taskName = '';
    let assignBy = '';
    let forClient = '';

    const forDesc = descStr.match(/FOR:([^|]+)/);
    const brandDesc = descStr.match(/BRAND:([^|]+)/);
    const typeDesc = descStr.match(/TYPE:([^|]+)/);
    const nameDesc = descStr.match(/NAME:([^|]+)/);
    const assignByDesc = descStr.match(/ASSIGNED_BY:([^|]+)/);

    if (forDesc && forDesc[1].trim()) forClient = forDesc[1].trim();
    if (brandDesc && brandDesc[1].trim()) brandName = brandDesc[1].trim();
    if (typeDesc && typeDesc[1].trim()) taskType = typeDesc[1].trim();
    if (nameDesc && nameDesc[1].trim()) taskName = nameDesc[1].trim();
    if (assignByDesc && assignByDesc[1].trim()) assignBy = assignByDesc[1].trim();

    if (!brandName || !taskType || !taskName) {
      const brandMatch = titleStr.match(/^\[(.*?)\]\s*(.*)$/);
      if (brandMatch) {
        if (!brandName) brandName = brandMatch[1].trim();
        if (!forClient) forClient = brandMatch[1].trim();
        const rest = brandMatch[2];
        const typeSplit = rest.split(':');
        if (typeSplit.length > 1) {
          if (!taskType) taskType = typeSplit[0].trim();
          if (!taskName) taskName = typeSplit.slice(1).join(':').trim();
        } else {
          if (!taskName) taskName = rest.trim();
        }
      } else {
        if (titleStr.startsWith('Daily Target:')) {
          const remainder = titleStr.replace('Daily Target:', '').trim();
          if (isSalesDepartment || remainder.includes('call') || remainder.includes('amount') || descStr.includes('CHANNEL:call') || descStr.includes('CHANNEL:amount')) {
            const isCall = remainder.toLowerCase().includes('call') || descStr.includes('CHANNEL:call');
            const isAmount = remainder.toLowerCase().includes('amount') || descStr.includes('CHANNEL:amount');
            if (isCall) {
              taskType = 'Calling';
              taskName = remainder.toLowerCase().includes('recovery') ? 'Recovery (Calling)' : 'Sales (Calling)';
            } else if (isAmount) {
              taskType = 'Payment Recovery';
              taskName = remainder.toLowerCase().includes('recovery') ? 'Recovery (Amount)' : 'Sales (Amount)';
            } else {
              taskType = 'Sales Task';
              taskName = remainder;
            }
          }
        }
        const typeSplit = titleStr.split(':');
        if (typeSplit.length > 1) {
          if (!taskType) taskType = typeSplit[0].trim();
          if (!taskName) taskName = typeSplit.slice(1).join(':').trim();
        } else if (!taskName) {
          taskName = titleStr.trim();
        }
      }
    }

    if (!forClient) forClient = brandName || 'Vastu Shikhar';
    if (!assignBy) assignBy = taskObj?.createdBy?.name || 'Self';
    if (!brandName) brandName = forClient || 'General Brand';
    if (!taskType) taskType = isSEODepartment ? 'On-Page SEO' : (isEcommerceDepartment ? 'Product Listing' : (isSalesDepartment ? 'Calling' : (isStandardTaskDepartment ? `${departmentName} Task` : 'General Task')));
    if (!taskName) taskName = isSEODepartment ? (taskType || 'SEO Task') : (isEcommerceDepartment ? (taskType || 'E-commerce Task') : (isSalesDepartment ? (taskType || 'Sales Task') : (isStandardTaskDepartment ? (taskType || `${departmentName} Task`) : 'Additional Task')));

    let target = 0;
    const targetMatch = descStr.match(/TARGET:(\d+)/);
    if (targetMatch) {
      target = parseInt(targetMatch[1], 10);
    } else if (taskObj?.target) {
      target = parseInt(taskObj.target, 10) || 0;
    }

    let achieved = 0;
    const achMatch = descStr.match(/ACHIEVED:(\d+)/) || descStr.match(/ACHIEVED_CALL:(\d+)/);
    if (achMatch && achMatch[1]) {
      achieved = parseInt(achMatch[1], 10);
    } else if (taskObj?.status === 'COMPLETED' || taskObj?.status === 'VERIFIED') {
      achieved = target > 0 ? target : 1;
    }

    if (taskName === 'Ad Creative' || taskName === 'Social Channels') {
      const subParts: string[] = [];
      const shortM = descStr.match(/SHORT_TARGET:(\d+)/);
      const longM = descStr.match(/LONG_TARGET:(\d+)/);
      const postM = descStr.match(/POST_TARGET:(\d+)/);
      const carM = descStr.match(/CAROUSEL_TARGET:(\d+)/);
      const thumbM = descStr.match(/THUMBNAIL_TARGET:(\d+)/);
      const banM = descStr.match(/BANNER_TARGET:(\d+)/);
      if (postM && parseInt(postM[1]) > 0) subParts.push(`Post: ${postM[1]}`);
      if (carM && parseInt(carM[1]) > 0) subParts.push(`Carousel: ${carM[1]}`);
      if (thumbM && parseInt(thumbM[1]) > 0) subParts.push(`Thumbnail: ${thumbM[1]}`);
      if (banM && parseInt(banM[1]) > 0) subParts.push(`Banner: ${banM[1]}`);
      if (shortM && parseInt(shortM[1]) > 0) subParts.push(`Short: ${shortM[1]}`);
      if (longM && parseInt(longM[1]) > 0) subParts.push(`Long: ${longM[1]}`);
      if (subParts.length > 0) {
        taskName = `${taskName} (${subParts.join(', ')})`;
      }
    }

    const startDateTag = descStr.match(/START_DATE:([^|]+)/);
    const startDate = taskObj?.startDate 
      ? new Date(taskObj.startDate).toISOString() 
      : (startDateTag ? startDateTag[1].trim() : (taskObj?.createdAt ? new Date(taskObj.createdAt).toISOString() : null));

    const timelineTag = descStr.match(/TIMELINE:([^|]+)/);
    const rawTimeline = (timelineTag ? timelineTag[1].trim() : (taskObj?.frequency || 'DAILY')).toUpperCase();
    const timelineType: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM' = (rawTimeline === 'ONE_TIME' ? 'CUSTOM' : rawTimeline) as any;

    const weekDaysTag = descStr.match(/WEEK_DAYS:([^|]+)/);
    const weekDays: string[] = weekDaysTag && weekDaysTag[1].trim() ? weekDaysTag[1].trim().split(',').map((s: string) => s.trim().toUpperCase()) : [];

    const monthStartDayTag = descStr.match(/MONTH_START_DAY:(\d+)/);
    const monthEndDayTag = descStr.match(/MONTH_END_DAY:(\d+)/);
    const legacyMonthDayTag = descStr.match(/MONTH_DAY:(\d+)/);
    const monthStartDay: number = monthStartDayTag 
      ? parseInt(monthStartDayTag[1], 10) 
      : (legacyMonthDayTag ? parseInt(legacyMonthDayTag[1], 10) : (startDate ? new Date(startDate).getDate() : 1));
    const monthEndDay: number = monthEndDayTag ? parseInt(monthEndDayTag[1], 10) : monthStartDay;
    const monthDay: number = monthStartDay;

    let timelineDisplay = 'Daily';
    if (timelineType === 'WEEKLY') {
      const dayNames = weekDays.length > 0 ? weekDays.map((d: string) => d.charAt(0) + d.slice(1).toLowerCase()).join(', ') : 'Custom Days';
      timelineDisplay = `Weekly (${dayNames})`;
    } else if (timelineType === 'MONTHLY') {
      timelineDisplay = monthStartDay === monthEndDay
        ? `Monthly (Day ${monthStartDay})`
        : `Monthly (Day ${monthStartDay} - ${monthEndDay})`;
    } else if (timelineType === 'CUSTOM') {
      timelineDisplay = 'Custom';
    }

    let taskDescription = '';
    const descMatch = descStr.match(/DESC:([^|]+)/) || descStr.match(/DESCRIPTION:([^|]+)/);
    if (descMatch && descMatch[1].trim()) {
      taskDescription = descMatch[1].trim();
    }
    const rawDocMatch = descStr.match(/RAW_DOC_LINK:([^|]+)/);
    const rawDocumentLink = rawDocMatch ? rawDocMatch[1].trim() : '';
    const changesMatch = descStr.match(/CHANGES:(\d+)/);
    const changesCount = changesMatch ? parseInt(changesMatch[1], 10) : 0;

    return { brandName, taskType, taskName, assignBy, forClient, target, achieved, startDate, timelineType, weekDays, monthDay, monthStartDay, monthEndDay, timelineDisplay, taskDescription, rawDocumentLink, changesCount };
  };

  // Attendance state: P = Present, AB = Absent, HL = Half Day / Leave, OFF = Weekly Off / Holiday
  const [attendanceState, setAttendanceState] = useState<Record<string, 'P' | 'AB' | 'HL'>>({});
  const [attendanceDetails, setAttendanceDetails] = useState<Record<string, any>>({});
  const [holidaysList, setHolidaysList] = useState<any[]>([]);
  const loadedAttendanceMonthsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    fetch('/api/holidays', { cache: 'no-store' })
      .then(res => res.json())
      .then(data => {
        if (data.holidays && Array.isArray(data.holidays)) {
          setHolidaysList(data.holidays);
        }
      })
      .catch(() => {});
  }, []);

  const holidayMap = new Map(holidaysList.filter(h => h.date).map(h => [h.date, h] as const));

  // Helper to load attendance for a given month or date
  const loadAttendanceMonth = useCallback((monthStr: string) => {
    loadedAttendanceMonthsRef.current.add(monthStr);
    fetch(`/api/attendance?month=${monthStr}&_t=${Date.now()}`, { cache: 'no-store' })
      .then(res => res.json())
      .then(data => {
        if (data.attendances && Array.isArray(data.attendances)) {
          const map: Record<string, 'P' | 'AB' | 'HL'> = {};
          const details: Record<string, any> = {};
          for (const a of data.attendances) {
            map[`${a.userId}_${a.date}`] = a.status === 'PRESENT' ? 'P' : a.status === 'HALF_DAY' ? 'HL' : 'AB';
            details[`${a.userId}_${a.date}`] = a;
          }
          setAttendanceState(prev => ({ ...prev, ...map }));
          setAttendanceDetails(prev => ({ ...prev, ...details }));
        }
      })
      .catch(() => {});
  }, []);

  // 1. Initial load: fetch entire current month attendance so calendar & availability have accurate past history
  useEffect(() => {
    const currentMonthStr = format(new Date(), 'yyyy-MM');
    loadAttendanceMonth(currentMonthStr);
  }, [loadAttendanceMonth]);

  // 1b. Load attendance months covering any active Custom date filter range
  useEffect(() => {
    if (dateFilter !== 'Custom' || !dateRange.from) return;
    const fromD = new Date(dateRange.from);
    const toD = new Date(dateRange.to || dateRange.from);
    const cursor = new Date(fromD.getFullYear(), fromD.getMonth(), 1);
    const endMonth = new Date(toD.getFullYear(), toD.getMonth(), 1);
    while (cursor <= endMonth) {
      const mStr = format(cursor, 'yyyy-MM');
      if (!loadedAttendanceMonthsRef.current.has(mStr)) {
        loadAttendanceMonth(mStr);
      }
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }, [dateFilter, dateRange.from, dateRange.to, loadAttendanceMonth]);

  // 2. Performance Calendar: fetch attendance for the inspected month whenever opened or month navigated
  useEffect(() => {
    if (perfCalendarOpen) {
      const monthStr = format(perfMonthDate, 'yyyy-MM');
      loadAttendanceMonth(monthStr);
    }
  }, [perfCalendarOpen, perfMonthDate, loadAttendanceMonth]);

  const isEditingTask = !!editingTask;
  useEffect(() => {
    if (assignDialogOpen || isEditingTask) {
      const targetDate = globalTargetDate || format(new Date(), 'yyyy-MM-dd');
      fetch(`/api/attendance?date=${targetDate}&_t=${Date.now()}`, { cache: 'no-store' })
        .then(res => res.json())
        .then(data => {
          if (data.attendances && Array.isArray(data.attendances)) {
            const map: Record<string, 'P' | 'AB' | 'HL'> = {};
            const details: Record<string, any> = {};
            for (const a of data.attendances) {
              map[`${a.userId}_${a.date}`] = a.status === 'PRESENT' ? 'P' : a.status === 'HALF_DAY' ? 'HL' : 'AB';
              details[`${a.userId}_${a.date}`] = a;
            }
            setAttendanceState(prev => ({ ...prev, ...map }));
            setAttendanceDetails(prev => ({ ...prev, ...details }));
          }
        })
        .catch(() => {});
    }
  }, [assignDialogOpen, isEditingTask, globalTargetDate]);

  const getAttendance = (userId: string, dateStr?: string) => {
    if (!userId) return 'P';
    let cleanDate = dateStr;
    if (cleanDate && cleanDate.includes('T')) {
      cleanDate = cleanDate.split('T')[0];
    }
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const targetDate = cleanDate || todayStr;

    const recordStatus = attendanceState[`${userId}_${targetDate}`];

    if (recordStatus === 'P') return 'P';
    if (recordStatus === 'HL') return 'HL';
    if (recordStatus === 'AB') return 'AB';

    // Check if it's Sunday or an official Holiday and the member did not check in
    const parsedDate = new Date(`${targetDate}T12:00:00`);
    const isSunday = !isNaN(parsedDate.getTime()) && parsedDate.getDay() === 0;
    const holidayRec = holidayMap.get(targetDate);
    const isOfficialHoliday = holidayRec?.type === 'HOLIDAY';

    if (isSunday || isOfficialHoliday) {
      return 'OFF';
    }

    if (targetDate <= todayStr) {
      // Past workday with no check-in -> Absent
      return 'AB';
    } else {
      // Future workday -> Available
      return 'P';
    }
  };

  // True when a member is genuinely Absent (AB) or Weekly Off / Holiday (OFF) on dayStr.
  // On Today, only treat as AB if explicitly marked ABSENT in DB so unchecked-in morning tasks still show.
  const isUserAbsentOrOffOnDate = (targetUserId: string | undefined | null, dayStr: string): boolean => {
    if (!targetUserId) return false;
    const att = getAttendance(targetUserId, dayStr);
    if (att === 'OFF') return true;
    if (att !== 'AB') return false;
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    if (dayStr < todayStr) return true;
    return attendanceState[`${targetUserId}_${dayStr}`] === 'AB';
  };

  const getSingleInspectedDateStr = (): string | null => {
    if (dateFilter === 'Today') return format(new Date(), 'yyyy-MM-dd');
    if (dateFilter === 'Custom' && dateRange.from) {
      const fromStr = format(dateRange.from, 'yyyy-MM-dd');
      const toStr = dateRange.to ? format(dateRange.to, 'yyyy-MM-dd') : fromStr;
      if (fromStr === toStr) return fromStr;
    }
    return null;
  };

  const [activeAssignModule, setActiveAssignModule] = useState<string>(() => modules?.[0]?.id || '');
  useEffect(() => {
    if (!activeAssignModule && modules && modules.length > 0) {
      setActiveAssignModule(modules[0].id);
    }
  }, [modules, activeAssignModule]);
  const currentUserObj = (teamMembers || []).find((m: any) => m.id === currentUserId);
  const defaultAssignBy = currentUserObj?.name || (currentUserRole === 'DEPARTMENT_MANAGER' || currentUserRole === 'SUPER_MANAGER' ? 'Manager' : 'Self');
  const allAssignableMembers = (() => {
    const teamMemberIdSet = new Set((teamMembers || []).map((m: AssigneeMemberOption) => m.id));
    const list: AssigneeMemberOption[] = [];
    const seen = new Set<string>();
    const pushUnique = (u: { id: string; name?: string | null; email?: string | null; department?: { id?: string; name?: string | null } | null; role?: { name?: string | null } | null }) => {
      if (!u?.id || seen.has(u.id)) return;
      seen.add(u.id);
      list.push({ ...u, name: u.name || 'Member' });
    };

    (teamMembers || []).filter(isMemberInSubDept).forEach(pushUnique);
    (assignableMembers || []).filter((u: any) => {
      if (!hasSubDepartments || !effectiveSubDeptId || effectiveSubDeptId === 'all') return true;
      if (lockedSubDepartment?.id) return isMemberInSubDept(u) || u?.id === currentUserId;
      const uDeptId = u?.departmentId || u?.department?.id;
      if (uDeptId && activeSubDeptIdSet.has(uDeptId)) {
        return uDeptId === effectiveSubDeptId;
      }
      return true;
    }).forEach(pushUnique);
    (tasks || []).forEach((t: { departmentId?: string | null; assignedTo?: { id: string; name?: string | null; email?: string | null; departmentId?: string | null; department?: { id?: string; name?: string | null } | null; role?: { name?: string | null } | null } | null }) => {
      if (t.assignedTo && (!hasSubDepartments || !effectiveSubDeptId || effectiveSubDeptId === 'all' || isMemberInSubDept(t.assignedTo))) {
        pushUnique(t.assignedTo);
      }
    });

    if (currentUserId) {
      const idx = list.findIndex((m) => m.id === currentUserId);
      if (idx === -1) {
        list.unshift({
          id: currentUserId,
          name: currentUserObj?.name || (currentUserRole === 'DEPARTMENT_MANAGER' || currentUserRole === 'SUPER_MANAGER' ? 'Manager' : 'Self'),
          role: { name: currentUserRole }
        });
      } else if (!list[idx].name || list[idx].name.toLowerCase().includes('self')) {
        list[idx].name = currentUserObj?.name || (currentUserRole === 'DEPARTMENT_MANAGER' || currentUserRole === 'SUPER_MANAGER' ? 'Manager' : 'Self');
      }
    }

    return list.sort((a, b) => {
      const aOwn = teamMemberIdSet.has(a.id) ? 0 : 1;
      const bOwn = teamMemberIdSet.has(b.id) ? 0 : 1;
      if (aOwn !== bOwn) return aOwn - bOwn;
      const aMgr = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'MANAGER'].includes(a.role?.name || '') ? 0 : 1;
      const bMgr = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'MANAGER'].includes(b.role?.name || '') ? 0 : 1;
      if (aMgr !== bMgr) return aMgr - bMgr;
      return (a.name || '').localeCompare(b.name || '');
    });
  })();

  const [nonCoreTaskRows, setNonCoreTaskRows] = useState<Array<{
    id: string;
    moduleId: string;
    brandName: string;
    forClient?: string;
    taskType: string;
    isCustomTaskType?: boolean;
    taskName: string;
    description?: string;
    rawDocumentLink?: string;
    keyPoints?: TaskChecklistItem[];
    assignBy: string;
    assignedToId: string;
    assignedToIds?: string[];
    startDate: string;
    dueDate: string;
    timelineType: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
    weekDays: string[];
    monthDay: number;
    monthStartDay?: number;
    monthEndDay?: number;
    target: number | string;
  }>>([
    { 
      id: '1', 
      moduleId: '', 
      brandName: '', 
      forClient: 'Vastu Shikhar',
      taskType: '', 
      isCustomTaskType: false,
      taskName: '', 
      description: '',
      rawDocumentLink: '',
      keyPoints: [],
      assignBy: defaultAssignBy, 
      assignedToId: currentUserRole === 'TEAM_MEMBER' ? currentUserId : '', 
      assignedToIds: (currentUserRole === 'TEAM_MEMBER' && currentUserId) ? [currentUserId] : [],
      startDate: `${format(new Date(), 'yyyy-MM-dd')}T10:00`,
      dueDate: `${format(new Date(), 'yyyy-MM-dd')}T19:00`,
      timelineType: 'CUSTOM',
      weekDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
      monthDay: new Date().getDate() || 1,
      target: 0 
    }
  ]);

  const addNonCoreRow = (defaultModId?: string) => {
    const todayStr = globalTargetDate || format(new Date(), 'yyyy-MM-dd');
    setNonCoreTaskRows(prev => [
      ...prev,
      { 
        id: Date.now().toString(), 
        moduleId: defaultModId || activeAssignModule || modules[0]?.id || '', 
        brandName: '', 
        forClient: 'Vastu Shikhar',
        taskType: '', 
        isCustomTaskType: false,
        taskName: '', 
        description: '',
        rawDocumentLink: '',
        keyPoints: [],
        assignBy: defaultAssignBy,
        assignedToId: currentUserRole === 'TEAM_MEMBER' ? currentUserId : '', 
        assignedToIds: (currentUserRole === 'TEAM_MEMBER' && currentUserId) ? [currentUserId] : [],
        startDate: `${todayStr}T10:00`,
        dueDate: `${todayStr}T19:00`,
        timelineType: 'CUSTOM',
        weekDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
        monthDay: new Date(todayStr).getDate() || 1,
        target: 0 
      }
    ]);
  };

  const handleGlobalTargetDateChange = (newDate: string) => {
    setGlobalTargetDate(newDate);
    setNonCoreTaskRows(prev => prev.map(r => {
      const prevStartTime = r.startDate && r.startDate.includes('T') ? r.startDate.split('T')[1] : '10:00';
      const prevDueTime = r.dueDate && r.dueDate.includes('T') ? r.dueDate.split('T')[1] : '19:00';
      return {
        ...r,
        startDate: `${newDate}T${prevStartTime}`,
        dueDate: `${newDate}T${prevDueTime}`,
        monthDay: new Date(newDate).getDate() || r.monthDay
      };
    }));
  };

  const removeNonCoreRow = (id: string) => {
    setNonCoreTaskRows(prev => prev.length > 1 ? prev.filter(r => r.id !== id) : prev);
  };

  const updateNonCoreRow = (id: string, field: string, value: any) => {
    setNonCoreTaskRows(prev => prev.map(r => {
      if (r.id !== id) return r;
      if ((field === 'startDate' || field === 'dueDate') && (r.timelineType === 'DAILY' || r.timelineType === 'WEEKLY' || r.timelineType === 'MONTHLY')) {
        // Recurring tasks start and due dates are automatically fixed to office hours
        return r;
      }
      const finalVal = field === 'dueDate' ? adjustDueDateTime(value, r.dueDate) : value;

      const extraUpdates: any = {};
      if (field === 'timelineType') {
        if (value === 'DAILY' || value === 'WEEKLY' || value === 'MONTHLY') {
          const targetDayStr = format(new Date(), 'yyyy-MM-dd');
          extraUpdates.startDate = `${targetDayStr}T10:00`;
          extraUpdates.dueDate = '';
        } else {
          const targetDayStr = globalTargetDate || format(new Date(), 'yyyy-MM-dd');
          if (!r.startDate) extraUpdates.startDate = `${targetDayStr}T10:00`;
          if (!r.dueDate) extraUpdates.dueDate = `${targetDayStr}T19:00`;
        }
      }

      if (field === 'assignedToIds') {
        const nextIds = Array.isArray(value) ? value : (value ? [value] : []);
        return { 
          ...r, 
          assignedToIds: nextIds, 
          assignedToId: nextIds[0] || '', 
          ...extraUpdates 
        };
      }

      if (field === 'assignedToId') {
        return {
          ...r,
          assignedToId: value,
          assignedToIds: value ? [value] : [],
          ...extraUpdates
        };
      }

      if (field === 'dueDate') {
        const targetDayStr = (r.timelineType === 'DAILY' || r.timelineType === 'WEEKLY' || r.timelineType === 'MONTHLY')
          ? format(new Date(), 'yyyy-MM-dd')
          : (finalVal ? finalVal.split('T')[0] : (globalTargetDate || format(new Date(), 'yyyy-MM-dd')));

        const currentIds = r.assignedToIds || (r.assignedToId ? [r.assignedToId] : []);
        const absentMembers = currentIds.filter((uid: string) => getAttendance(uid, targetDayStr) === 'AB');
        if (absentMembers.length > 0) {
          const names = absentMembers.map((uid: string) => allAssignableMembers.find((m: any) => m.id === uid)?.name || 'Member').join(', ');
          setTimeout(() => {
            showPopupMessage(`${names} is marked Absent on ${targetDayStr}. Removed from task assignment.`, { type: 'warning', title: 'Member Absent' });
          }, 50);
          const validIds = currentIds.filter((uid: string) => !absentMembers.includes(uid));
          return { ...r, [field]: finalVal, ...extraUpdates, assignedToIds: validIds, assignedToId: validIds[0] || '' };
        }
      }
      return { ...r, [field]: finalVal, ...extraUpdates };
    }));
  };

  const handleSaveNonCoreAssignments = async (moduleId?: string) => {
    setIsAssigning(true);
    try {
      const rowsWithWork = nonCoreTaskRows.filter(r => {
        return r.taskName.trim() || (isSEODepartment && (r.taskType || r.forClient));
      });

      if (rowsWithWork.length === 0) {
        showPopupMessage("Please enter a Task Name for at least one task.", { type: 'warning', title: 'Missing Task Name' });
        setIsAssigning(false);
        return;
      }

      const missingAssigned = rowsWithWork.some(r => {
        const assignedIds = r.assignedToIds && r.assignedToIds.length > 0
          ? r.assignedToIds
          : (r.assignedToId ? [r.assignedToId] : []);
        return assignedIds.length === 0;
      });
      if (missingAssigned) {
        showPopupMessage("Please select an assignee (Assigned To) for all tasks.", { type: 'warning', title: 'Assignee Required' });
        setIsAssigning(false);
        return;
      }

      // Strict validation: Start Date & Time is mandatory only for non-recurring tasks!
      const missingStartDate = rowsWithWork.some(r => r.timelineType !== 'DAILY' && r.timelineType !== 'WEEKLY' && r.timelineType !== 'MONTHLY' && (!r.startDate || !r.startDate.trim()));
      if (missingStartDate) {
        showPopupMessage("Start Date & Time is required for custom one-time tasks.", { type: 'warning', title: 'Start Date Required' });
        setIsAssigning(false);
        return;
      }

      // Strict validation: Due Date & Time is mandatory only for non-recurring tasks!
      const missingDueDate = rowsWithWork.some(r => r.timelineType !== 'DAILY' && r.timelineType !== 'WEEKLY' && r.timelineType !== 'MONTHLY' && (!r.dueDate || !r.dueDate.trim()));
      if (missingDueDate) {
        showPopupMessage("Due Date & Time is required for custom one-time tasks.", { type: 'warning', title: 'Due Date Required' });
        setIsAssigning(false);
        return;
      }

      // Strict validation: Start Date cannot be after Due Date (for non-recurring tasks)
      const invalidDates = rowsWithWork.some(r => r.timelineType !== 'DAILY' && r.timelineType !== 'WEEKLY' && r.timelineType !== 'MONTHLY' && r.startDate && r.dueDate && new Date(r.startDate) > new Date(r.dueDate));
      if (invalidDates) {
        showPopupMessage("Start Date & Time cannot be after Due Date & Time.", { type: 'warning', title: 'Invalid Date Range' });
        setIsAssigning(false);
        return;
      }

      // Strict validation: Working days must be selected for weekly tasks!
      const missingWeekDays = rowsWithWork.some(r => r.timelineType === 'WEEKLY' && (!r.weekDays || r.weekDays.length === 0));
      if (missingWeekDays) {
        showPopupMessage("Please select at least one working day for weekly tasks.", { type: 'warning', title: 'Working Days Required' });
        setIsAssigning(false);
        return;
      }

      // Strict validation: Assignee cannot be Absent on task start/due date
      for (const r of rowsWithWork) {
        const assignedIds = r.assignedToIds && r.assignedToIds.length > 0
          ? r.assignedToIds
          : (r.assignedToId ? [r.assignedToId] : []);
        const targetDayStr = (r.timelineType === 'DAILY' || r.timelineType === 'WEEKLY' || r.timelineType === 'MONTHLY')
          ? format(new Date(), 'yyyy-MM-dd')
          : (r.dueDate ? r.dueDate.split('T')[0] : (globalTargetDate || format(new Date(), 'yyyy-MM-dd')));

        for (const assignedId of assignedIds) {
          if (getAttendance(assignedId, targetDayStr) === 'AB') {
            const memberName = allAssignableMembers.find((m: any) => m.id === assignedId)?.name || 'Member';
            showPopupMessage(`Cannot assign task to ${memberName}: Member is marked Absent on ${targetDayStr}.`, { type: 'warning', title: 'Member Marked Absent' });
            setIsAssigning(false);
            return;
          }
        }
      }

      const validRows = rowsWithWork;

      const payload = validRows.flatMap(r => {
        const targetModId = r.moduleId || moduleId || activeAssignModule;
        const modObj = modules.find((m: any) => m.id === targetModId);
        const modName = modObj?.name || 'Task';
        const isAdditional = modName.toLowerCase().includes('additional');
        const isSEO = isSEODepartment || modName.toLowerCase().includes('seo');
        const forVal = r.forClient || r.brandName || (isSEO ? 'Vastu Shikhar' : '');

        const isEcom = isEcommerceDepartment || modName.toLowerCase().includes('commerce');
        const isStandard = isStandardTaskDepartment || isSalesDepartment || isEcom || isAdditional;

        let fullTitle = '';
        if (isSEO) {
          const forPrefix = forVal ? `[${forVal}] ` : '';
          const typePrefix = r.taskType ? `${r.taskType}: ` : '';
          fullTitle = `${forPrefix}${typePrefix}${r.taskName || r.taskType || 'SEO Task'}`;
        } else if (isStandard) {
          const typePrefix = r.taskType ? `${r.taskType}: ` : '';
          fullTitle = `${typePrefix}${r.taskName || r.taskType || 'Task'}`;
        } else {
          const brandPrefix = r.brandName ? `[${r.brandName}] ` : '';
          const typePrefix = r.taskType ? `${r.taskType}: ` : '';
          fullTitle = `${brandPrefix}${typePrefix}${r.taskName}`;
        }

        const assignedIds = r.assignedToIds && r.assignedToIds.length > 0
          ? r.assignedToIds
          : (r.assignedToId ? [r.assignedToId] : [currentUserId]);

        return [{
          userId: assignedIds[0],
          userIds: assignedIds,
          moduleId: targetModId,
          subDepartmentId: (hasSubDepartments && effectiveSubDeptId && effectiveSubDeptId !== 'all') ? effectiveSubDeptId : undefined,
          moduleName: modName,
          brandName: isSEO ? forVal : (isStandard ? '' : r.brandName),
          forClient: isSEO ? forVal : '',
          taskType: r.taskType || (departmentTaskTypes?.[0]) || (isSEO ? 'On-Page SEO' : (isEcom ? 'Product Listing' : (isStandard ? `${departmentName} Task` : 'General Task'))),
          taskName: r.taskName || (isSEO ? (r.taskType || 'SEO Task') : 'Task'),
          description: r.description ? r.description.trim() : '',
          rawDocumentLink: r.rawDocumentLink ? r.rawDocumentLink.trim() : '',
          keyPoints: r.keyPoints || [],
          assignBy: (r.assignBy !== undefined && r.assignBy.trim() !== '') ? r.assignBy.trim() : defaultAssignBy,
          taskTitle: fullTitle,
          target: isNaN(parseInt(r.target as any, 10)) ? 0 : Math.max(0, parseInt(r.target as any, 10)),
          startDate: (r.timelineType === 'DAILY' || r.timelineType === 'WEEKLY' || r.timelineType === 'MONTHLY') ? `${format(new Date(), 'yyyy-MM-dd')}T10:00:00` : (r.startDate ? new Date(r.startDate).toISOString() : new Date().toISOString()),
          dueDate: (r.timelineType === 'DAILY' || r.timelineType === 'WEEKLY' || r.timelineType === 'MONTHLY') ? undefined : (r.dueDate ? new Date(r.dueDate).toISOString() : undefined),
          timelineType: r.timelineType || 'CUSTOM',
          weekDays: r.timelineType === 'WEEKLY' ? (r.weekDays?.length > 0 ? r.weekDays : ['MON', 'TUE', 'WED']) : [],
          monthStartDay: r.timelineType === 'MONTHLY' ? (r.monthStartDay || r.monthDay || 1) : undefined,
          monthEndDay: r.timelineType === 'MONTHLY' ? (r.monthEndDay || r.monthStartDay || r.monthDay || 1) : undefined,
          monthDay: r.timelineType === 'MONTHLY' ? (r.monthStartDay || r.monthDay || 1) : undefined
        }];
      });

      const res = await fetch('/api/departments/my/tasks/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignments: payload, departmentId: modules[0]?.departmentId })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to assign tasks");
      }

      const todayStr = format(new Date(), 'yyyy-MM-dd');
      setNonCoreTaskRows([{ 
        id: '1', 
        moduleId: activeAssignModule, 
        brandName: '', 
        forClient: 'Vastu Shikhar',
        taskType: '', 
        isCustomTaskType: false,
        taskName: '', 
        description: '',
        rawDocumentLink: '',
        keyPoints: [],
        assignBy: defaultAssignBy, 
        assignedToId: currentUserRole === 'TEAM_MEMBER' ? currentUserId : '', 
        assignedToIds: (currentUserRole === 'TEAM_MEMBER' && currentUserId) ? [currentUserId] : [],
        startDate: `${todayStr}T10:00`,
        dueDate: `${todayStr}T19:00`, 
        timelineType: 'CUSTOM',
        weekDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
        monthDay: new Date(todayStr).getDate() || 1,
        target: 0 
      }]);
      setAssignDialogOpen(false);
      showPopupMessage("Tasks assigned successfully!", { type: 'success', title: 'Tasks Assigned' });
      router.refresh();
    } catch (err: any) {
      console.error(err);
      showPopupMessage(err.message || "Failed to assign tasks. Please try again.", { type: 'error', title: 'Task Assignment Failed' });
    } finally {
      setIsAssigning(false);
    }
  };

  const handleOpenEditModal = (task: any) => {
    if (isStoppedTask(task) && !isAdmin) {
      showPopupMessage('You do not have access to edit stopped task records. Only Admin can modify stopped tasks.', { type: 'warning', title: 'Access Restricted' });
      return;
    }
    const details = parseTaskTitleDetails(task);
    setEditingTask(task);
    setEditApplyToPast(isAdmin && isPastOrStoppedTask(task));
    setEditTaskType(details.taskType || '');
    setEditIsCustomTaskType(false);
    setEditTaskName(details.taskName || '');
    setEditBrandOrClient(details.forClient || details.brandName || '');
    setEditAssignBy(details.assignBy || defaultAssignBy);
    setEditAssignedToId(task.assignedToId || task.assignedTo?.id || '');
    setEditTarget(details.target !== undefined ? details.target : 0);
    const safeDateLocal = (val: unknown, fallback: string) => {
      if (!val) return fallback;
      const d = new Date(String(val));
      return Number.isNaN(d.getTime()) ? fallback : format(d, "yyyy-MM-dd'T'HH:mm");
    };
    const defaultStart = format(new Date(), "yyyy-MM-dd'T'10:00");
    const initialStart = safeDateLocal(details.startDate, safeDateLocal(task.startDate, defaultStart));
    setEditStartDate(initialStart);
    setEditDueDate(safeDateLocal(task.dueDate, ''));
    setEditTimelineType(details.timelineType || 'DAILY');
    setEditWeekDays(details.weekDays?.length > 0 ? details.weekDays : ['MON', 'TUE', 'WED']);
    setEditMonthStartDay(details.monthStartDay || details.monthDay || 1);
    setEditMonthEndDay(details.monthEndDay || details.monthStartDay || details.monthDay || 1);
    setEditMonthDay(details.monthStartDay || details.monthDay || 1);
    setEditDescription(details.taskDescription || '');
    setEditRawDocumentLink(details.rawDocumentLink || '');
    setEditKeyPoints(parseChecklistFromDesc(task.description || ''));
  };

  const handleSaveEditedTask = async () => {
    if (!editingTask) return;
    if (isWebinarCalendarTask(editingTask)) {
      setIsSavingEdit(true);
      try {
        const res = await fetch(`/api/tasks/${editingTask.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            checklist: editKeyPoints,
          }),
        });
        if (!res.ok) {
          const rawText = await res.text().catch(() => '');
          let parsedErr: { error?: string } = {};
          try {
            parsedErr = rawText ? (JSON.parse(rawText) as { error?: string }) : {};
          } catch {}
          throw new Error(parsedErr.error || `Failed to update checklist (HTTP ${res.status})`);
        }
        const updatedTask = await res.json();
        setLocalTasks((prev: any[]) =>
          prev.map((t: any) =>
            t.id === editingTask.id
              ? { ...t, ...updatedTask }
              : t
          )
        );
        setEditingTask(null);
        showPopupMessage('Checklist updated and synced with Webinar Calendar.', { type: 'success', title: 'Checklist Updated' });
        router.refresh();
      } catch (err: any) {
        console.error(err);
        showPopupMessage(err.message || 'Unable to update checklist.', { type: 'error', title: 'Checklist Update Failed' });
      } finally {
        setIsSavingEdit(false);
      }
      return;
    }
    if (!editTaskName.trim()) {
      showPopupMessage("Please enter a Task Name before saving.", { type: 'warning', title: 'Task Name Required' });
      return;
    }
    if (!editAssignedToId) {
      showPopupMessage("Please select a team member under Assigned To.", { type: 'warning', title: 'Assignee Required' });
      return;
    }
    const isEditRecurring = editTimelineType === 'DAILY' || editTimelineType === 'WEEKLY' || editTimelineType === 'MONTHLY';
    if (!isEditRecurring) {
      if (!editStartDate.trim()) {
        showPopupMessage("Start Date & Time is required for this task.", { type: 'warning', title: 'Start Date Required' });
        return;
      }
      if (!editDueDate.trim()) {
        showPopupMessage("Due Date & Time is required for this task.", { type: 'warning', title: 'Due Date Required' });
        return;
      }
      if (new Date(editStartDate) > new Date(editDueDate)) {
        showPopupMessage("Start Date & Time cannot be later than Due Date & Time.", { type: 'warning', title: 'Invalid Date Range' });
        return;
      }
    }

    const editDayStr = editDueDate ? editDueDate.split('T')[0] : format(new Date(), 'yyyy-MM-dd');
    if (getAttendance(editAssignedToId, editDayStr) === 'AB') {
      const memberName = allAssignableMembers.find((m: any) => m.id === editAssignedToId)?.name || 'Member';
      showPopupMessage(`Cannot update task for ${memberName}: Member is marked Absent on ${editDayStr}.`, { type: 'warning', title: 'Member Marked Absent' });
      return;
    }

    setIsSavingEdit(true);
    try {
      const isSEO = isSEODepartment || (editingTask.description || '').toLowerCase().includes('seo');
      const isEcom = isEcommerceDepartment || (editingTask.description || '').toLowerCase().includes('commerce');
      const isAdditional = (editingTask.description || '').toLowerCase().includes('additional');
      const isStandard = isStandardTaskDepartment || isSalesDepartment || isEcom || isAdditional;

      let fullTitle = '';
      if (isSEO) {
        const forPrefix = editBrandOrClient ? `[${editBrandOrClient}] ` : '';
        const typePrefix = editTaskType ? `${editTaskType}: ` : '';
        fullTitle = `${forPrefix}${typePrefix}${editTaskName || editTaskType || 'SEO Task'}`;
      } else if (isStandard) {
        const typePrefix = editTaskType ? `${editTaskType}: ` : '';
        fullTitle = `${typePrefix}${editTaskName || editTaskType || 'Task'}`;
      } else {
        const brandPrefix = editBrandOrClient ? `[${editBrandOrClient}] ` : '';
        const typePrefix = editTaskType ? `${editTaskType}: ` : '';
        fullTitle = `${brandPrefix}${typePrefix}${editTaskName}`;
      }

      let updatedDesc = editingTask.description || '';
      const replaceOrAppend = (desc: string, tag: string, val: string) => {
        const regex = new RegExp(`${tag}:[^|]*`, 'g');
        if (regex.test(desc)) {
          return desc.replace(regex, () => `${tag}:${val}`);
        }
        return desc ? `${tag}:${val} | ${desc}` : `${tag}:${val}`;
      };

      if (editBrandOrClient) {
        updatedDesc = replaceOrAppend(updatedDesc, 'FOR', editBrandOrClient);
        updatedDesc = replaceOrAppend(updatedDesc, 'BRAND', editBrandOrClient);
      }
      if (editTaskType) {
        updatedDesc = replaceOrAppend(updatedDesc, 'TYPE', editTaskType);
      }
      if (editTaskName) {
        updatedDesc = replaceOrAppend(updatedDesc, 'NAME', editTaskName);
      }
      if (editAssignBy) {
        updatedDesc = replaceOrAppend(updatedDesc, 'ASSIGNED_BY', editAssignBy);
      }
      if (editTimelineType === 'WEEKLY' && (!editWeekDays || editWeekDays.length === 0)) {
        showPopupMessage("Please select at least one working day for weekly tasks.", { type: 'warning', title: 'Working Days Required' });
        return;
      }
      const numTarget = parseInt(String(editTarget), 10) || 0;
      updatedDesc = replaceOrAppend(updatedDesc, 'TARGET', String(numTarget));
      const isPastTask = isPastOrStoppedTask(editingTask);
      const editScope = isAdmin && (editApplyToPast || isPastTask) ? 'include_past' : 'from_today';
      const preservePastStart = isEditRecurring && editScope === 'include_past' && (editingTask.startDate || editingTask.createdAt);
      const finalEditStartDate = isEditRecurring
        ? (preservePastStart
            ? new Date(editingTask.startDate || editingTask.createdAt).toISOString()
            : `${format(new Date(), 'yyyy-MM-dd')}T10:00:00`)
        : (editStartDate ? new Date(editStartDate).toISOString() : new Date().toISOString());
      const finalEditDueDate = isEditRecurring
        ? (editScope === 'include_past' ? editingTask.dueDate : null)
        : (editDueDate ? new Date(editDueDate).toISOString() : null);

      updatedDesc = replaceOrAppend(updatedDesc, 'START_DATE', new Date(finalEditStartDate).toISOString());
      updatedDesc = replaceOrAppend(updatedDesc, 'TIMELINE', editTimelineType);
      if (editTimelineType === 'WEEKLY') {
        updatedDesc = replaceOrAppend(updatedDesc, 'WEEK_DAYS', editWeekDays.join(','));
      }
      if (editTimelineType === 'MONTHLY') {
        updatedDesc = replaceOrAppend(updatedDesc, 'MONTH_START_DAY', String(editMonthStartDay));
        updatedDesc = replaceOrAppend(updatedDesc, 'MONTH_END_DAY', String(editMonthEndDay));
        updatedDesc = replaceOrAppend(updatedDesc, 'MONTH_DAY', String(editMonthStartDay));
      }
      if (editDescription !== undefined) {
        updatedDesc = replaceOrAppend(updatedDesc, 'DESC', editDescription.replace(/\|/g, '-'));
      }
      const cleanEditRawDoc = editRawDocumentLink.trim().replace(/\|/g, '');
      if (cleanEditRawDoc) {
        updatedDesc = replaceOrAppend(updatedDesc, 'RAW_DOC_LINK', cleanEditRawDoc);
      } else {
        updatedDesc = updatedDesc
          .replace(/\s*\|\s*RAW_DOC_LINK:[^|]*/gi, '')
          .replace(/RAW_DOC_LINK:[^|]*\s*\|\s*/gi, '')
          .replace(/RAW_DOC_LINK:[^|]*/gi, '')
          .trim();
      }
      updatedDesc = encodeChecklistIntoDesc(updatedDesc, editKeyPoints);

      const res = await fetch(`/api/tasks/${editingTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: fullTitle,
          description: updatedDesc,
          assignedToId: editAssignedToId,
          startDate: new Date(finalEditStartDate).toISOString(),
          dueDate: finalEditDueDate,
          frequency: editTimelineType,
          editScope
        })
      });

      if (!res.ok) {
        const rawText = await res.text().catch(() => '');
        let parsedErr: { error?: string } = {};
        try {
          parsedErr = rawText ? (JSON.parse(rawText) as { error?: string }) : {};
        } catch {}
        throw new Error(parsedErr.error || `Failed to update task (HTTP ${res.status})`);
      }

      const updatedTask = await res.json();
      if (updatedTask.splitFromToday && updatedTask.replacedTask) {
        setLocalTasks((prev: Array<{ id: string } & Record<string, unknown>>) => [
          updatedTask,
          ...prev.map((t) => (t.id === editingTask.id ? updatedTask.replacedTask : t))
        ]);
      } else {
        setLocalTasks((prev: any[]) => prev.map((t: any) => t.id === editingTask.id ? { 
          ...t, 
          ...updatedTask, 
          startDate: new Date(finalEditStartDate).toISOString(), 
          dueDate: finalEditDueDate, 
          frequency: editTimelineType, 
          description: updatedDesc 
        } : t));
      }

      setEditingTask(null);
      showPopupMessage("Task details and due date have been updated successfully.", { type: 'success', title: 'Task Updated' });
      router.refresh();
    } catch (err: any) {
      console.error(err);
      showPopupMessage(err.message || "Unable to update this task. Please check your permissions or try again.", { type: 'error', title: 'Could Not Update Task' });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleOpenDeleteModal = (task: any) => {
    if (isWebinarCalendarTask(task)) {
      showPopupMessage('System (Webinar Calendar) tasks cannot be deleted manually. Manage them from the Webinar & Advance Class Calendar.', {
        type: 'warning',
        title: 'Task Protected',
      });
      return;
    }
    setTaskToDelete(task);
    setDeleteStopMode('tomorrow');
    setDeleteCustomDate(format(addDays(new Date(), 2), 'yyyy-MM-dd'));
  };

  const handleConfirmDeleteTask = async () => {
    if (!taskToDelete) return;
    setIsDeletingTask(true);
    try {
      const details = parseTaskTitleDetails(taskToDelete);
      const isRecurring = taskToDelete.frequency === 'DAILY' || taskToDelete.frequency === 'WEEKLY' || taskToDelete.frequency === 'MONTHLY' || details.timelineType === 'DAILY' || details.timelineType === 'WEEKLY' || details.timelineType === 'MONTHLY';

      const params = new URLSearchParams({
        stopFrom: isRecurring ? deleteStopMode : 'all',
      });
      if (isRecurring && deleteStopMode === 'custom' && deleteCustomDate) {
        params.set('customDate', deleteCustomDate);
      }

      const res = await fetch(`/api/tasks/${taskToDelete.id}?${params.toString()}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Failed to delete task (HTTP ${res.status})`);
      }

      setTaskToDelete(null);
      router.refresh();
    } catch (err: any) {
      console.error(err);
      showPopupMessage(err.message || 'Unable to delete this task. Please check your permissions or try again.', { type: 'error', title: 'Could Not Delete Task' });
    } finally {
      setIsDeletingTask(false);
    }
  };

  const filteredReports = teamReports.filter((r: any) => {
    const reportDate = new Date(r.reportDate || r.createdAt);
    const now = new Date();
    
    if (dateFilter === 'Custom' && dateRange.from) {
      const from = new Date(dateRange.from);
      const to = dateRange.to ? new Date(dateRange.to) : new Date(dateRange.from);
      from.setHours(0,0,0,0);
      to.setHours(23,59,59,999);
      return reportDate >= from && reportDate <= to;
    }
    
    if (dateFilter === 'Today') {
      return format(reportDate, 'yyyy-MM-dd') === format(now, 'yyyy-MM-dd');
    } else if (dateFilter === 'This Week') {
      const firstDay = new Date(now);
      firstDay.setDate(now.getDate() - now.getDay());
      firstDay.setHours(0,0,0,0);
      const lastDay = new Date(firstDay);
      lastDay.setDate(firstDay.getDate() + 6);
      lastDay.setHours(23,59,59,999);
      return reportDate >= firstDay && reportDate <= lastDay;
    } else if (dateFilter === 'This Month') {
      return reportDate.getMonth() === now.getMonth() && reportDate.getFullYear() === now.getFullYear();
    }
    return true; // For 'All Time'
  }).filter((r: any) => {
    // Apply table filters
    if (selectedMemberId !== 'all' && r.user?.id !== selectedMemberId && r.userId !== selectedMemberId) return false;
    if (searchMember && !r.user?.name?.toLowerCase().includes(searchMember.toLowerCase())) return false;
    if (moduleFilter !== 'all' && r.entries[0]?.moduleId !== moduleFilter && r.entries[0]?.module?.id !== moduleFilter) return false;
    if (statusFilter !== 'all') {
      if (statusFilter === 'COMPLETED' || statusFilter === 'VERIFIED') {
        if (r.status !== 'VERIFIED') return false;
      } else if (statusFilter === 'ASSIGNED' || statusFilter === 'SUBMITTED') {
        if (r.status !== 'SUBMITTED' && r.status !== 'PENDING') return false;
      } else if (statusFilter === 'IN_PROGRESS' || statusFilter === 'DRAFT') {
        if (r.status !== 'DRAFT') return false;
      } else if (r.status !== statusFilter) {
        return false;
      }
    }
    return true;
  });

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'all': return 'All Status';
      case 'ASSIGNED': return 'Assigned';
      case 'IN_PROGRESS': return 'In Progress';
      case 'COMPLETED': return 'Completed';
      case 'PAUSED': return 'Paused';
      case 'OVERDUE': return 'Overdue (Due)';
      case 'VERIFIED': return 'Verified';
      case 'SUBMITTED': return 'Pending';
      case 'CORRECTION_REQUIRED': return 'Correction';
      case 'DRAFT': return 'Draft';
      default: return status;
    }
  };

  const getTimelineLabel = (tl: string) => {
    switch (tl) {
      case 'DAILY': return 'Daily';
      case 'WEEKLY': return 'Weekly';
      case 'MONTHLY': return 'Monthly';
      case 'CUSTOM': return 'Custom';
      default: return 'All Timelines';
    }
  };

  const checkTaskOverdue = (
    task: { dueDate?: string | Date | null },
    details: { timelineType?: string; weekDays?: string[]; monthStartDay?: number; monthEndDay?: number },
    eff: { status?: string; isFutureView?: boolean; isPastView?: boolean }
  ) => {
    const displayStatus = eff.status;
    const isDone = displayStatus === 'COMPLETED' || displayStatus === 'VERIFIED';
    if (isDone || eff.isFutureView) return false;

    const tl = details.timelineType || 'DAILY';
    if (tl === 'DAILY' || tl === 'WEEKLY' || tl === 'MONTHLY') {
      if (eff.isPastView) return true;
      const now = new Date();
      if (tl === 'DAILY' && now.getDay() === 0) return false;
      if (tl === 'WEEKLY') {
        const todayCode = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][now.getDay()];
        if (details.weekDays && details.weekDays.length > 0 && !details.weekDays.includes(todayCode)) return false;
      }
      if (tl === 'MONTHLY') {
        const dNum = now.getDate();
        const sDay = details.monthStartDay || 1;
        const eDay = details.monthEndDay || sDay;
        const minD = Math.min(sDay, eDay);
        const maxD = Math.max(sDay, eDay);
        if (dNum < minD || dNum > maxD) return false;
      }
      const cutoffToday = new Date();
      cutoffToday.setHours(19, 15, 0, 0);
      return now > cutoffToday;
    }

    return Boolean(task.dueDate && new Date(task.dueDate) < new Date());
  };

  const getEffectiveTaskForDateFilter = (
    t: {
      status?: string;
      frequency?: string;
      completedAt?: string | Date | null;
      updatedAt?: string | Date | null;
      title?: string;
      description?: string | null;
    },
    timelineType?: string
  ) => {
    const resolvedTimeline = timelineType || parseTaskTitleDetails(t).timelineType || t.frequency || 'DAILY';
    const isRecurring = resolvedTimeline === 'DAILY' || resolvedTimeline === 'WEEKLY' || resolvedTimeline === 'MONTHLY';

    if (dateFilter === 'Custom' && dateRange.from && isRecurring) {
      const todayStr = format(new Date(), 'yyyy-MM-dd');
      const fromStr = format(dateRange.from, 'yyyy-MM-dd');
      const toStr = format(dateRange.to || dateRange.from, 'yyyy-MM-dd');

      if (fromStr > todayStr) {
        return {
          status: 'ASSIGNED',
          completedAt: null,
          isFutureView: true,
          isPastView: false
        };
      }

      if (toStr < todayStr) {
        const isDone = t.status === 'COMPLETED' || t.status === 'VERIFIED';
        const compDate = t.completedAt ? new Date(t.completedAt) : (isDone && t.updatedAt ? new Date(t.updatedAt) : null);
        const compDateStr = compDate ? format(compDate, 'yyyy-MM-dd') : null;
        if (isDone && (!compDateStr || compDateStr < fromStr || compDateStr > toStr)) {
          return {
            status: 'ASSIGNED',
            completedAt: null,
            isFutureView: false,
            isPastView: true
          };
        }
        return {
          status: t.status,
          completedAt: t.completedAt,
          isFutureView: false,
          isPastView: true
        };
      }
    }

    return {
      status: t.status,
      completedAt: t.completedAt,
      isFutureView: false,
      isPastView: false
    };
  };

  const isTaskInDateFilter = (t: any) => {
    const details = parseTaskTitleDetails(t);
    const taskStart = details.startDate ? new Date(details.startDate) : (t.startDate ? new Date(t.startDate) : new Date(t.createdAt));
    taskStart.setHours(0, 0, 0, 0);

    const taskEnd = t.dueDate ? new Date(t.dueDate) : new Date(t.createdAt);
    taskEnd.setHours(23, 59, 59, 999);

    const now = new Date();
    const timelineType = details.timelineType || t.frequency || 'DAILY';
    if (timelineFilter !== 'all' && timelineType.toUpperCase() !== timelineFilter) {
      return false;
    }
    const weekDays = details.weekDays || [];

    // Respect stop/end date on recurring tasks (t.dueDate or STOPPED_FROM:YYYY-MM-DD)
    let recurringEnd: Date | null = null;
    if (t.dueDate) {
      recurringEnd = new Date(t.dueDate);
      recurringEnd.setHours(23, 59, 59, 999);
    }
    const stoppedFromMatch = (t.description || '').match(/STOPPED_FROM:(\d{4}-\d{2}-\d{2})/);
    if (stoppedFromMatch) {
      const stopCutoff = new Date(`${stoppedFromMatch[1]}T00:00:00`);
      stopCutoff.setMilliseconds(-1);
      if (!recurringEnd || stopCutoff < recurringEnd) {
        recurringEnd = stopCutoff;
      }
    }

    // Check if a specific calendar date satisfies the task timeline rule
    const isTaskDone = t.status === 'COMPLETED' || t.status === 'VERIFIED';
    const assignedUserId = t.assignedTo?.id || t.assignedToId;

    const dateMatchesTimeline = (date: Date) => {
      const d = new Date(date);
      d.setHours(0, 0, 0, 0);

      // DAILY TASK: Starts on creation day (taskStart) and repeats every workday (Mon–Sat), excluding Sunday / Holidays / Absent days!
      if (timelineType === 'DAILY') {
        if (d < taskStart) return false;
        if (recurringEnd && d > recurringEnd) return false;
        if (d.getDay() === 0) return false; // Sunday is an off day: daily tasks do not assign on Sundays
        const dayStr = format(d, 'yyyy-MM-dd');
        if (!isTaskDone && isUserAbsentOrOffOnDate(assignedUserId, dayStr)) {
          return false;
        }
        return true;
      }

      // WEEKLY TASK: Starts on creation day (taskStart) and repeats on selected weekdays every week!
      if (timelineType === 'WEEKLY') {
        if (d < taskStart) return false;
        if (recurringEnd && d > recurringEnd) return false;
        if (!weekDays || weekDays.length === 0) return true;
        const dayIdx = d.getDay(); // 0 = Sunday, 1 = Monday...
        const mapDay = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][dayIdx];
        return weekDays.includes(mapDay);
      }

      // MONTHLY TASK: Repeats between monthStartDay and monthEndDay of each month!
      if (timelineType === 'MONTHLY') {
        if (d < taskStart) return false;
        if (recurringEnd && d > recurringEnd) return false;
        const dNum = d.getDate();
        const startDay = details.monthStartDay || details.monthDay || 1;
        const endDay = details.monthEndDay || startDay;
        const minDay = Math.min(startDay, endDay);
        const maxDay = Math.max(startDay, endDay);
        return dNum >= minDay && dNum <= maxDay;
      }

      if (d < taskStart || d > taskEnd) return false;

      return true;
    };

    const doesRangeMatchTimeline = (from: Date, to: Date) => {
      const isRecurring = timelineType === 'DAILY' || timelineType === 'WEEKLY' || timelineType === 'MONTHLY';
      if (isRecurring) {
        if (to < taskStart) return false;
        if (recurringEnd && from > recurringEnd) return false;
        const checkStart = new Date(Math.max(taskStart.getTime(), from.getTime()));
        const checkEnd = recurringEnd ? new Date(Math.min(to.getTime(), recurringEnd.getTime())) : to;
        const cur = new Date(checkStart);
        while (cur <= checkEnd) {
          if (dateMatchesTimeline(cur)) return true;
          cur.setDate(cur.getDate() + 1);
        }
        return false;
      }

      if (taskStart > to || taskEnd < from) return false;

      const checkStart = new Date(Math.max(taskStart.getTime(), from.getTime()));
      const checkEnd = new Date(Math.min(taskEnd.getTime(), to.getTime()));
      const cur = new Date(checkStart);
      while (cur <= checkEnd) {
        if (dateMatchesTimeline(cur)) return true;
        cur.setDate(cur.getDate() + 1);
      }
      return false;
    };

    if (dateFilter === 'Custom' && dateRange.from) {
      const from = new Date(dateRange.from);
      const to = dateRange.to ? new Date(dateRange.to) : new Date(dateRange.from);
      from.setHours(0, 0, 0, 0);
      to.setHours(23, 59, 59, 999);
      return doesRangeMatchTimeline(from, to);
    }

    if (dateFilter === 'Today') {
      return dateMatchesTimeline(now);
    } else if (dateFilter === 'This Week') {
      const firstDay = new Date(now);
      firstDay.setDate(now.getDate() - now.getDay());
      firstDay.setHours(0, 0, 0, 0);
      const lastDay = new Date(firstDay);
      lastDay.setDate(firstDay.getDate() + 6);
      lastDay.setHours(23, 59, 59, 999);
      return doesRangeMatchTimeline(firstDay, lastDay);
    } else if (dateFilter === 'This Month') {
      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      return doesRangeMatchTimeline(firstDayOfMonth, lastDayOfMonth);
    }
    return true;
  };

  const filteredTasks = scopedTasks.filter((t: any) => isTaskInDateFilter(t));

  const usersToRenderRaw = (() => {
    const userMap = new Map<string, any>();
    (teamMembers || []).forEach((u: any) => { if (u?.id && isMemberInSubDept(u)) userMap.set(u.id, u); });
    (teamReports || []).forEach((r: any) => { if (r?.user?.id && isMemberInSubDept(r.user)) userMap.set(r.user.id, r.user); });
    (tasks || []).forEach((t: any) => { if (t?.assignedTo?.id && isMemberInSubDept(t.assignedTo) && isTaskInSubDept(t)) userMap.set(t.assignedTo.id, t.assignedTo); });
    if (userMap.size === 0 && currentUserId && (!hasSubDepartments || effectiveSubDeptId === 'all' || Boolean(lockedSubDepartment))) {
      userMap.set(currentUserId, { id: currentUserId, name: ['SYSTEM_ADMIN', 'ADMIN'].includes(currentUserRole) ? 'System Admin' : (currentUserRole === 'DATA_ANALYST' ? 'Data Analyst' : 'Self'), role: { name: currentUserRole } });
    }
    return Array.from(userMap.values());
  })();
  const filterableMembers = usersToRenderRaw.filter((u: any, idx: number, arr: any[]) => u?.id && arr.findIndex((x: any) => x?.id === u?.id) === idx);

  const isTaskForModule = (t: any, mId?: string) => {
    const targetModuleId = mId || moduleFilter;
    if (!targetModuleId || targetModuleId === 'all') return true;
    if (t.description?.includes(`MODULE:${targetModuleId}`)) return true;

    const targetMod = (modules || []).find((m: any) => m.id === targetModuleId);
    if (targetMod && targetMod.name) {
      const modNameLower = targetMod.name.toLowerCase();
      if (t.description?.toLowerCase().includes(`module:${modNameLower}`)) return true;
      if (t.title?.toLowerCase().includes(modNameLower)) return true;
    }

    const descModuleMatch = t.description?.match(/MODULE:([^\s|]+)/);
    const matchesKnownModule = Boolean(
      descModuleMatch?.[1] && (modules || []).some((m: any) => m.id === descModuleMatch[1])
    );

    if (!t.description?.includes('MODULE:') || !matchesKnownModule || (isSocialMediaDepartment && effectiveModules.length <= 1)) {
      if (
        isStandardTaskDepartment || 
        isEcommerceDepartment || 
        isSocialMediaDepartment ||
        (modules && modules.length <= 1) || 
        targetModuleId === (modules?.[0]?.id)
      ) {
        return true;
      }
    }
    return false;
  };

  const rawFilteredModules = (modules || []).filter((m: any) => {
    if (isSocialMediaDepartment && m.name?.toLowerCase().trim() === 'graphics') {
      return false;
    }
    return true;
  });

  const effectiveModules = (() => {
    if (!isSocialMediaDepartment || rawFilteredModules.length === 0) {
      return rawFilteredModules;
    }
    const socialOnly = rawFilteredModules.find((m: any) => m.name?.toLowerCase().trim() === 'social media');
    if (socialOnly) return [socialOnly];
    return [{ ...rawFilteredModules[0], name: 'Social Media' }];
  })();

  const activeModuleObj = effectiveModules.find((m: any) => m.id === moduleFilter);
  const activeModuleName = activeModuleObj?.name?.toLowerCase();

  const isCoreModule = (moduleObjOrId: any) => {
    if (isStandardTaskDepartment) return false;
    const modId = typeof moduleObjOrId === 'string' ? moduleObjOrId : moduleObjOrId?.id;
    const mod = effectiveModules.find((m: any) => m.id === modId);
    if (!mod) return true;
    const name = mod.name.toLowerCase();
    if (isSEODepartment) return true;
    if (isEcommerceDepartment) return false;
    if (isSocialMediaDepartment) {
      return name.includes('ad creative') || name.includes('social channel') || name.includes('creative');
    }
    return !name.includes('brand') && !name.includes('podcast') && !name.includes('additional') && !name.includes('graphic');
  };

  const coreModules = effectiveModules.filter((m: any) => isCoreModule(m));
  const otherModules = effectiveModules.filter((m: any) => !isCoreModule(m));
  const displayModules = moduleFilter === 'all' 
    ? (coreModules.length > 0 ? coreModules : effectiveModules)
    : effectiveModules.filter((m: any) => m.id === moduleFilter);

  const usersToRender = usersToRenderRaw.filter((u: any) => {
    if (selectedMemberId !== 'all' && u.id !== selectedMemberId) {
      return false;
    }
    if (searchMember && searchMember.trim() && !u.name?.toLowerCase().includes(searchMember.toLowerCase())) {
      return false;
    }

    if (selectedMemberId === 'all') {
      // Manager can be included in member views
    }

    // Module-specific filter for multi-module departments (e.g. Sales, Social Media):
    // If a specific module is selected, only show members who have tasks or reports in this module
    if (moduleFilter && moduleFilter !== 'all' && effectiveModules && effectiveModules.length > 1) {
      const hasTask = tasks.some((t: any) => (t.assignedToId === u.id || t.assignedTo?.id === u.id) && isTaskForModule(t, moduleFilter));
      const hasReport = (teamReports || []).some((r: any) => (r.user?.id === u.id || r.userId === u.id) && r.entries?.some((e: any) => e.moduleId === moduleFilter || e.module?.id === moduleFilter));

      if (!hasTask && !hasReport) {
        return false;
      }
    }

    return true;
  });

  const extractTargetForUserAndModule = (userId: string | undefined, moduleId: string, forSummary = false) => {
    if (!userId) return 0;

    if (!isStandardTaskDepartment && !isSEODepartment && !isEcommerceDepartment && isCoreModule(moduleId)) {
      // Core module (Ad Creative / Social Channels): Target comes from Daily Target tasks assigned for the selected period
      const assignTargetTasks = tasks.filter((t: any) => {
        if (t.assignedToId !== userId) return false;
        if (!t.title?.startsWith('Daily Target:') && !t.title?.startsWith('Task:')) return false;
        if (!t.description?.includes(`MODULE:${moduleId}`)) return false;
        return isTaskInDateFilter(t);
      });

      let targetFromTasks = 0;
      assignTargetTasks.forEach((t: any) => {
        const match = t.description?.match(/TARGET:(\d+)/);
        if (match && match[1]) targetFromTasks += parseInt(match[1], 10);
      });

      const userReports = filteredReports.filter((r: any) => r.user?.id === userId);
      let targetFromReports = 0;
      userReports.forEach((r: any) => {
        r.entries?.forEach((e: any) => {
          if (e.moduleId === moduleId || e.module?.id === moduleId) {
            try {
              const vals = typeof e.fieldValues === 'string' ? JSON.parse(e.fieldValues) : e.fieldValues;
              if (vals && typeof vals.Target === 'number') targetFromReports += vals.Target;
              else if (vals && typeof vals.Target === 'string' && !isNaN(parseInt(vals.Target, 10))) {
                targetFromReports += parseInt(vals.Target, 10);
              }
            } catch {}
          }
        });
      });

      return Math.max(targetFromTasks, targetFromReports);
    } else {
      // Non-core module (Brand / Podcast / Task department / SEO / Ecommerce): Target comes from Department Tasks
      const userModuleTasks = filteredTasks.filter((t: any) => {
        if (t.assignedToId !== userId) return false;
        if (t.title?.startsWith('Daily Target:') && !isSalesDepartment) return false;
        const isDeptTask = t.isSystem || t.title === 'Team Report' || t.title === 'Daily Meeting' || t.title?.toLowerCase().includes('meeting');
        if (isDeptTask) return false;
        return isTaskForModule(t, moduleId);
      });

      let totalAssignedTarget = 0;
      userModuleTasks.forEach((t: any) => {
        const match = t.description?.match(/TARGET:(\d+)/);
        const taskTarget = (match && match[1]) ? parseInt(match[1], 10) : 0;

        let actualAchieved = 0;
        const achMatch = t.description?.match(/ACHIEVED:(\d+)/) || t.description?.match(/ACHIEVED_CALL:(\d+)/);
        if (achMatch && achMatch[1]) {
          actualAchieved = parseInt(achMatch[1], 10);
        }

        if (taskTarget > 0) {
          totalAssignedTarget += taskTarget;
        } else {
          // target is 0
          if (forSummary) {
            totalAssignedTarget += (actualAchieved > 0 ? actualAchieved : 1);
          } else {
            totalAssignedTarget += 1;
          }
        }
      });
      return totalAssignedTarget;
    }
  };

  const extractAchievedForUserAndModule = (userId: string | undefined, moduleId: string, forSummary = false) => {
    if (!userId) return 0;

    if (!isStandardTaskDepartment && !isSEODepartment && !isEcommerceDepartment && isCoreModule(moduleId)) {
      // Core module (Ad Creative / Social Channels): Achieved comes from Daily Reports or completed tasks
      const userReports = filteredReports.filter((r: any) => 
        r.user?.id === userId && 
        (r.status === 'SUBMITTED' || r.status === 'VERIFIED')
      );
      let reportAchieved = 0;
      userReports.forEach((r: any) => {
        r.entries?.forEach((e: any) => {
          if (e.moduleId === moduleId || e.module?.id === moduleId) {
            try {
              const vals = typeof e.fieldValues === 'string' ? JSON.parse(e.fieldValues) : e.fieldValues;
              if (vals) {
                if (typeof vals.Achieved === 'number') {
                  reportAchieved += vals.Achieved;
                } else if (typeof vals.Achieved === 'string' && !isNaN(parseInt(vals.Achieved, 10))) {
                  reportAchieved += parseInt(vals.Achieved, 10);
                } else {
                  let subSum = 0;
                  Object.values(vals).forEach((v: any) => {
                    if (typeof v === 'number') subSum += v;
                    else if (typeof v === 'string' && !isNaN(parseInt(v, 10))) subSum += parseInt(v, 10);
                  });
                  reportAchieved += (subSum > 0 ? subSum : 1);
                }
              }
            } catch {}
          }
        });
      });

      const coreTasks = tasks.filter((t: any) => {
        if (t.assignedToId !== userId) return false;
        if (!t.description?.includes(`MODULE:${moduleId}`)) return false;
        return isTaskInDateFilter(t);
      });
      let taskAchieved = 0;
      coreTasks.forEach((t: any) => {
        const achMatch = t.description?.match(/ACHIEVED:(\d+)/) || t.description?.match(/ACHIEVED_CALL:(\d+)/);
        if (achMatch && achMatch[1]) {
          taskAchieved += parseInt(achMatch[1], 10);
        } else if (t.status === 'COMPLETED' || t.status === 'VERIFIED') {
          const match = t.description?.match(/TARGET:(\d+)/);
          if (match && match[1]) taskAchieved += parseInt(match[1], 10);
          else taskAchieved += 1;
        }
      });

      return Math.max(reportAchieved, taskAchieved);
    } else {
      // Non-core module (Brand / Podcast / Task department / SEO / Ecommerce): Achieved comes from completed/verified Department Tasks
      const userTasks = filteredTasks.filter((t: any) => {
        if (t.assignedToId !== userId) return false;
        if (t.title?.startsWith('Daily Target:') && !isSalesDepartment) return false;
        const isDeptTask = t.isSystem || t.title === 'Team Report' || t.title === 'Daily Meeting' || t.title?.toLowerCase().includes('meeting');
        if (isDeptTask) return false;
        return isTaskForModule(t, moduleId);
      });

      let taskAchieved = 0;
      userTasks.forEach((t: any) => {
        const isDone = t.status === 'COMPLETED' || t.status === 'VERIFIED';
        const targetMatch = t.description?.match(/TARGET:(\d+)/);
        const taskTarget = (targetMatch && targetMatch[1]) ? parseInt(targetMatch[1], 10) : 0;

        let actualAchieved = 0;
        const achMatch = t.description?.match(/ACHIEVED:(\d+)/) || t.description?.match(/ACHIEVED_CALL:(\d+)/);
        if (achMatch && achMatch[1]) {
          actualAchieved = parseInt(achMatch[1], 10);
        }

        if (taskTarget > 0) {
          // Target > 0: count actual achieved if present, or if done count taskTarget
          if (actualAchieved > 0) {
            taskAchieved += actualAchieved;
          } else if (isDone) {
            taskAchieved += taskTarget;
          }
        } else {
          // Target === 0:
          // User rule:
          // "agr target 0 h to achived jo likh rhe h vo bs SEO Team Summary me show hoga
          // like 0 tha kuch but ume acchived me likh h ki 10 to SEO Team Summary me show hoa 10
          // but Module-wise Performance me vo 1 taks hi count hoga and complete bhi 1 hi hoga"
          if (forSummary) {
            if (actualAchieved > 0) {
              taskAchieved += actualAchieved;
            } else if (isDone) {
              taskAchieved += 1;
            }
          } else {
            // Module-wise Performance: counts as 1 completed task if done (or if actualAchieved > 0)
            if (isDone || actualAchieved > 0) {
              taskAchieved += 1;
            }
          }
        }
      });
      return taskAchieved;
    }
  };

  const extractSpecificTargetForUserAndModule = (userId: string | undefined, moduleId: string, channelKey: string) => {
    if (!userId) return 0;

    const assignTargetTasks = tasks.filter((t: any) => {
      if (t.assignedToId !== userId) return false;
      if (!t.title?.startsWith('Daily Target:') && !t.title?.startsWith('Task:')) return false;
      if (!t.description?.includes(`MODULE:${moduleId}`)) return false;
      if (!t.description?.includes(`CHANNEL:${channelKey}`)) return false;
      return isTaskInDateFilter(t);
    });

    let targetFromTasks = 0;
    assignTargetTasks.forEach((t: any) => {
      const match = t.description?.match(/TARGET:(\d+)/);
      if (match && match[1]) targetFromTasks += parseInt(match[1], 10);
    });

    return targetFromTasks;
  };

  const extractSpecificAchievedForUserAndModule = (userId: string | undefined, moduleId: string, channelKey: string) => {
    if (!userId) return 0;

    const userReports = filteredReports.filter((r: any) => 
      r.user?.id === userId && 
      (r.status === 'SUBMITTED' || r.status === 'VERIFIED')
    );

    let reportAchieved = 0;
    userReports.forEach((r: any) => {
      r.entries?.forEach((e: any) => {
        if (e.moduleId === moduleId || e.module?.id === moduleId) {
          try {
            const vals = typeof e.fieldValues === 'string' ? JSON.parse(e.fieldValues) : e.fieldValues;
            if (channelKey === 'call') {
              const val = vals?.CallAchieved ?? vals?.CallsAchieved ?? vals?.['Call Achieved'] ?? vals?.Calls ?? 0;
              reportAchieved += parseInt(val as any, 10) || 0;
            } else if (channelKey === 'amount') {
              const val = vals?.AmountAchieved ?? vals?.['Amount Achieved'] ?? vals?.Amount ?? 0;
              reportAchieved += parseInt(val as any, 10) || 0;
            }
          } catch {}
        }
      });
    });

    const userTasks = filteredTasks.filter((t: any) => {
      if (t.assignedToId !== userId) return false;
      if (moduleId && !isTaskForModule(t, moduleId)) return false;
      return true;
    });

    userTasks.forEach((t: any) => {
      const desc = t.description || '';
      if (channelKey === 'call') {
        const callMatch = desc.match(/ACHIEVED_CALL:(\d+)/);
        if (callMatch && callMatch[1]) {
          reportAchieved += parseInt(callMatch[1], 10);
        } else {
          const isCallChannel = desc.includes('CHANNEL:call');
          const achMatch = desc.match(/ACHIEVED:(\d+)/);
          if (isCallChannel && achMatch && achMatch[1]) {
            reportAchieved += parseInt(achMatch[1], 10);
          }
        }
      } else if (channelKey === 'amount') {
        const amtMatch = desc.match(/ACHIEVED_AMOUNT:(\d+)/);
        if (amtMatch && amtMatch[1]) {
          reportAchieved += parseInt(amtMatch[1], 10);
        } else {
          const isAmtChannel = desc.includes('CHANNEL:amount');
          const achMatch = desc.match(/ACHIEVED:(\d+)/);
          if (isAmtChannel && achMatch && achMatch[1]) {
            reportAchieved += parseInt(amtMatch[1], 10);
          }
        }
      }
    });

    return reportAchieved;
  };

  const calculateAchievementPercentage = (callTarget: number, callAchieved: number, amountTarget: number, amountAchieved: number, fallbackTarget: number = 0, fallbackAchieved: number = 0) => {
    const hasCallTarget = callTarget > 0;
    const hasAmountTarget = amountTarget > 0;

    const callPct = hasCallTarget ? Math.min(100, (callAchieved / callTarget) * 100) : null;
    const amountPct = hasAmountTarget ? Math.min(100, (amountAchieved / amountTarget) * 100) : null;

    if (callPct !== null && amountPct !== null) {
      // 50% depend on call achievement and 50% depend on amount achievement
      return Math.round((callPct * 0.5) + (amountPct * 0.5));
    } else if (callPct !== null) {
      return Math.round(callPct);
    } else if (amountPct !== null) {
      return Math.round(amountPct);
    } else if (fallbackTarget > 0) {
      return Math.round(Math.min(100, (fallbackAchieved / fallbackTarget) * 100));
    }
    return 0;
  };

  const aggregatedData = usersToRender.map((user: any) => {
    let totalTarget = 0;
    let totalAchieved = 0;
    const moduleStats: Record<string, { target: number, achieved: number, callTarget: number, callAchieved: number, amountTarget: number, amountAchieved: number, achievementPercent: number }> = {};
    
    displayModules.forEach((m: any) => {
      const callTarget = extractSpecificTargetForUserAndModule(user.id, m.id, 'call');
      const amountTarget = extractSpecificTargetForUserAndModule(user.id, m.id, 'amount');
      const overallTarget = extractTargetForUserAndModule(user.id, m.id);

      const callAchieved = extractSpecificAchievedForUserAndModule(user.id, m.id, 'call');
      const amountAchieved = extractSpecificAchievedForUserAndModule(user.id, m.id, 'amount');
      const overallAchieved = extractAchievedForUserAndModule(user.id, m.id);

      const finalCallTarget = callTarget || (overallTarget && !amountTarget ? overallTarget : 0);
      const finalCallAchieved = callAchieved || (overallAchieved && !amountAchieved ? overallAchieved : 0);
      const finalAmountTarget = amountTarget;
      const finalAmountAchieved = amountAchieved;

      let modAchPct = 0;
      let calcTarget = overallTarget;
      let calcAchieved = overallAchieved;

      if (isSalesDepartment) {
        calcTarget = callTarget > 0 ? callTarget : overallTarget;
        calcAchieved = callAchieved > 0 ? callAchieved : overallAchieved;
        modAchPct = calculateAchievementPercentage(finalCallTarget, finalCallAchieved, finalAmountTarget, finalAmountAchieved, calcTarget, calcAchieved);
      } else {
        calcTarget = overallTarget;
        calcAchieved = overallAchieved;
        modAchPct = overallTarget > 0 ? Math.round(Math.min(100, (overallAchieved / overallTarget) * 100)) : 0;
      }

      moduleStats[m.id] = { 
        target: calcTarget, 
        achieved: calcAchieved,
        callTarget: finalCallTarget,
        callAchieved: finalCallAchieved,
        amountTarget: finalAmountTarget,
        amountAchieved: finalAmountAchieved,
        achievementPercent: modAchPct
      };
      totalTarget += calcTarget;
      totalAchieved += calcAchieved;
    });

    // In 'all' view, ensure totalTarget and totalAchieved include tasks across all other modules as well
    if (moduleFilter === 'all' && otherModules.length > 0) {
      otherModules.forEach((om: any) => {
        const omTarget = extractTargetForUserAndModule(user.id, om.id);
        const omAchieved = extractAchievedForUserAndModule(user.id, om.id);
        moduleStats[om.id] = {
          target: omTarget,
          achieved: omAchieved,
          callTarget: 0,
          callAchieved: 0,
          amountTarget: 0,
          amountAchieved: 0,
          achievementPercent: omTarget > 0 ? Math.round(Math.min(100, (omAchieved / omTarget) * 100)) : 0
        };
        totalTarget += omTarget;
        totalAchieved += omAchieved;
      });
    }

    const activeStat = moduleFilter !== 'all' ? moduleStats[moduleFilter] : null;
    let userAchPct = 0;
    if (activeStat) {
      userAchPct = activeStat.achievementPercent;
    } else {
      userAchPct = totalTarget > 0 ? Math.round(Math.min(100, (totalAchieved / totalTarget) * 100)) : 0;
    }

    // Calculate Time Taken for assigned tasks of the current user in active module
    const userTasksForTime = filteredTasks.filter((t: any) => {
      if (t.assignedToId !== user.id) return false;
      const isDeptTask = t.isSystem || t.title === 'Team Report' || t.title === 'Daily Meeting' || t.title?.toLowerCase().includes('meeting');
      if (isDeptTask) return false;
      if (!isTaskForModule(t, moduleFilter)) return false;
      return true;
    });

    let totalTimeSpent = 0;
    userTasksForTime.forEach((t: any) => {
      let spent = t.timeSpent || 0;
      if (t.status === 'IN_PROGRESS' && t.startedAt) {
        const started = new Date(t.startedAt);
        const cutoff = new Date(started);
        if (started.getHours() > 19 || (started.getHours() === 19 && started.getMinutes() >= 15)) cutoff.setDate(cutoff.getDate() + 1);
        cutoff.setHours(19, 15, 0, 0);
        const effectiveEnd = new Date() > cutoff ? cutoff : new Date();
        spent += Math.max(0, Math.floor((effectiveEnd.getTime() - started.getTime()) / 1000));
      }
      totalTimeSpent += spent;
    });

    // Calculate Overdue / Due Tasks for the selected period
    let dueTaskCount = 0;
    let maxDueDays = 0;
    const now = new Date();

    const userTasksInPeriod = filteredTasks.filter((t: any) => {
      if (t.assignedToId !== user.id) return false;
      return isTaskForModule(t, moduleFilter);
    });

    userTasksInPeriod.forEach((t: any) => {
      const isPending = t.status !== 'COMPLETED' && t.status !== 'VERIFIED';
      if (!isPending) return;

      const refDate = t.dueDate ? new Date(t.dueDate) : new Date(t.createdAt);
      if (refDate < now) {
        dueTaskCount += 1;
        const diffDays = Math.max(0, Math.floor((now.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24)));
        if (diffDays > maxDueDays) maxDueDays = diffDays;
      }
    });

    return {
      user,
      moduleStats,
      totalTarget,
      totalAchieved,
      totalTimeSpent,
      dueTaskCount,
      maxDueDays,
      achievementPercent: userAchPct
    };
  });

  let currentTotalTarget = 0;
  let currentTotalAchieved = 0;
  usersToRender.forEach((user: any) => {
    displayModules.forEach((m: any) => {
      if (isSalesDepartment) {
        const ct = extractSpecificTargetForUserAndModule(user.id, m.id, 'call');
        const ca = extractSpecificAchievedForUserAndModule(user.id, m.id, 'call');
        const ot = extractTargetForUserAndModule(user.id, m.id, true);
        const oa = extractAchievedForUserAndModule(user.id, m.id, true);
        currentTotalTarget += (ct > 0 ? ct : ot);
        currentTotalAchieved += (ca > 0 ? ca : oa);
      } else {
        currentTotalTarget += extractTargetForUserAndModule(user.id, m.id, true);
        currentTotalAchieved += extractAchievedForUserAndModule(user.id, m.id, true);
      }
    });
    if (moduleFilter === 'all' && otherModules.length > 0) {
      otherModules.forEach((om: any) => {
        currentTotalTarget += extractTargetForUserAndModule(user.id, om.id, true);
        currentTotalAchieved += extractAchievedForUserAndModule(user.id, om.id, true);
      });
    }
  });

  const currentAchievementPercent = (() => {
    if (isStandardTaskDepartment || isSEODepartment || isEcommerceDepartment) {
      return currentTotalTarget > 0 ? Math.round((currentTotalAchieved / currentTotalTarget) * 100) : 0;
    }
    let sumPct = 0;
    let count = 0;
    aggregatedData.forEach((d: any) => {
      sumPct += d.achievementPercent;
      count++;
    });
    return count > 0 ? Math.round(sumPct / count) : 0;
  })();

  const moduleSummaries = displayModules.map((m: any) => {
    const target = usersToRender.reduce((sum: number, user: any) => {
      if (isSalesDepartment) {
        const ct = extractSpecificTargetForUserAndModule(user.id, m.id, 'call');
        const ot = extractTargetForUserAndModule(user.id, m.id, true);
        return sum + (ct > 0 ? ct : ot);
      }
      return sum + extractTargetForUserAndModule(user.id, m.id, true);
    }, 0);
    const achieved = usersToRender.reduce((sum: number, user: any) => {
      if (isSalesDepartment) {
        const ca = extractSpecificAchievedForUserAndModule(user.id, m.id, 'call');
        const oa = extractAchievedForUserAndModule(user.id, m.id, true);
        return sum + (ca > 0 ? ca : oa);
      }
      return sum + extractAchievedForUserAndModule(user.id, m.id, true);
    }, 0);
    return { name: m.name, target, achieved, pending: Math.max(0, target - achieved) };
  });

  const laggingUsers = usersToRender.map((user: any) => {
    let totalTarget = 0;
    let totalAchieved = 0;
    displayModules.forEach((m: any) => {
      if (isSalesDepartment) {
        const ct = extractSpecificTargetForUserAndModule(user.id, m.id, 'call');
        const ca = extractSpecificAchievedForUserAndModule(user.id, m.id, 'call');
        const ot = extractTargetForUserAndModule(user.id, m.id, false);
        const oa = extractAchievedForUserAndModule(user.id, m.id, false);
        totalTarget += (ct > 0 ? ct : ot);
        totalAchieved += (ca > 0 ? ca : oa);
      } else {
        totalTarget += extractTargetForUserAndModule(user.id, m.id, false);
        totalAchieved += extractAchievedForUserAndModule(user.id, m.id, false);
      }
    });
    return { name: user.name, pending: Math.max(0, totalTarget - totalAchieved) };
  }).filter((u: any) => u.pending > 0);

  const modulePerformance = effectiveModules.map((m: any, index: number) => {
    let callTargetSum = 0;
    let callAchievedSum = 0;
    let amountTargetSum = 0;
    let amountAchievedSum = 0;
    let overallTargetSum = 0;
    let overallAchievedSum = 0;

    (selectedMemberId !== 'all' ? usersToRender : usersToRenderRaw).forEach((user: any) => {
      const ct = extractSpecificTargetForUserAndModule(user.id, m.id, 'call');
      const ca = extractSpecificAchievedForUserAndModule(user.id, m.id, 'call');
      const at = extractSpecificTargetForUserAndModule(user.id, m.id, 'amount');
      const aa = extractSpecificAchievedForUserAndModule(user.id, m.id, 'amount');
      const ot = extractTargetForUserAndModule(user.id, m.id, false);
      const oa = extractAchievedForUserAndModule(user.id, m.id, false);

      callTargetSum += ct;
      callAchievedSum += ca;
      amountTargetSum += at;
      amountAchievedSum += aa;
      overallTargetSum += ot;
      overallAchievedSum += oa;
    });

    const displayTarget = isSalesDepartment && callTargetSum > 0 ? callTargetSum : overallTargetSum;
    const displayAchieved = isSalesDepartment && callAchievedSum > 0 ? callAchievedSum : overallAchievedSum;

    const percentage = isSalesDepartment
      ? calculateAchievementPercentage(callTargetSum, callAchievedSum, amountTargetSum, amountAchievedSum, displayTarget, displayAchieved)
      : (displayTarget > 0 ? (displayAchieved / displayTarget) * 100 : 0);

    const colors = [
      { c: 'bg-green-500', t: 'text-green-500', bg: 'bg-green-50', icon: '🎯' },
      { c: 'bg-amber-500', t: 'text-amber-500', bg: 'bg-amber-50', icon: '📊' },
      { c: 'bg-blue-500', t: 'text-blue-500', bg: 'bg-blue-50', icon: '🚀' },
      { c: 'bg-purple-500', t: 'text-purple-500', bg: 'bg-purple-50', icon: '⚡' },
      { c: 'bg-rose-500', t: 'text-rose-500', bg: 'bg-rose-50', icon: '📌' },
    ];
    let theme = colors[index % colors.length];
    const lowerName = m.name?.toLowerCase() || '';
    if (lowerName.includes('creative')) {
      theme = { c: 'bg-green-500', t: 'text-green-500', bg: 'bg-green-50', icon: '🎯' };
    } else if (lowerName.includes('social')) {
      theme = { c: 'bg-amber-500', t: 'text-amber-500', bg: 'bg-amber-50', icon: '📊' };
    } else if (lowerName.includes('brand')) {
      theme = { c: 'bg-blue-500', t: 'text-blue-500', bg: 'bg-blue-50', icon: '🚀' };
    } else if (lowerName.includes('podcast')) {
      theme = { c: 'bg-purple-500', t: 'text-purple-500', bg: 'bg-purple-50', icon: '⚡' };
    } else if (lowerName.includes('additional')) {
      theme = { c: 'bg-rose-500', t: 'text-rose-500', bg: 'bg-rose-50', icon: '📌' };
    }

    return {
      name: m.name,
      icon: theme.icon,
      target: displayTarget,
      achieved: displayAchieved,
      p: percentage,
      c: theme.c,
      t: theme.t,
      bg: theme.bg
    };
  });

  const teamWiseTasks = (() => {
    const list = selectedMemberId !== 'all' 
      ? usersToRender 
      : filterableMembers.filter((u: any) => {
          if (searchMember && searchMember.trim() && !u.name?.toLowerCase().includes(searchMember.toLowerCase())) {
            return false;
          }
          return true;
        });

    return list.map((user: any) => {
      const userTasks = filteredTasks.filter((t: any) => {
        const isAssigned = t.assignedToId === user.id || t.assignedTo?.id === user.id;
        if (!isAssigned) return false;
        const isDeptTask = t.isSystem || t.title === 'Team Report' || t.title === 'Daily Meeting' || t.title?.toLowerCase().includes('meeting');
        if (isDeptTask) return false;
        if (t.title?.startsWith('Daily Target:') && !isSalesDepartment) return false;
        if (!isTaskForModule(t, moduleFilter)) return false;
        return true;
      });

      const totalTasks = userTasks.length;
      const completedTasks = userTasks.filter((t: any) => {
        const effStatus = getEffectiveTaskForDateFilter(t).status;
        return effStatus === 'COMPLETED' || effStatus === 'VERIFIED';
      }).length;
      const inProgressTasks = userTasks.filter((t: any) => {
        const effStatus = getEffectiveTaskForDateFilter(t).status;
        return effStatus === 'IN_PROGRESS' || effStatus === 'IN_REVIEW';
      }).length;
      const pendingTasks = userTasks.filter((t: any) => {
        const effStatus = getEffectiveTaskForDateFilter(t).status;
        return effStatus === 'ASSIGNED' || effStatus === 'PENDING' || effStatus === 'PAUSED';
      }).length;
      const percent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      return {
        user,
        totalTasks,
        completedTasks,
        inProgressTasks,
        pendingTasks,
        percent
      };
    }).sort((a: any, b: any) => {
      if (b.totalTasks !== a.totalTasks) return b.totalTasks - a.totalTasks;
      if (b.completedTasks !== a.completedTasks) return b.completedTasks - a.completedTasks;
      return (a.user?.name || '').localeCompare(b.user?.name || '');
    });
  })();

  return (
    <div className="space-y-6">
      {hasSubDepartments && !lockedSubDepartment && !onSubDeptChange && (
        <DepartmentFilterBar
          label="SUB-DEPARTMENTS"
          includeAll
          allLabel="All"
          departments={activeSubDeptsList.map((s) => ({ id: s.id, name: s.name }))}
          selectedId={effectiveSubDeptId}
          onSelect={setEffectiveSubDeptId}
        />
      )}

      {/* Header */}
      <div className={cn(
        "sticky top-2 z-30 relative overflow-hidden rounded-2xl px-4 sm:px-5 py-2.5 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2.5 transition-all",
        isSimple
          ? "bg-white border border-[#E8E5DF] shadow-xs"
          : isSunrise
            ? "bg-gradient-to-r from-[#FFFDF9]/95 via-[#FFF8EF]/95 to-[#FDEBD2]/95 backdrop-blur-xl border border-amber-200/75 shadow-[0_8px_28px_rgba(180,110,40,0.10)] text-gray-900"
            : isLuxury
              ? "bg-gradient-to-r from-white/75 via-white/65 to-amber-50/75 backdrop-blur-xl border border-white/70 shadow-lg text-gray-900"
              : "bg-gradient-to-r from-white/95 via-white/92 to-amber-50/90 backdrop-blur-xl border border-white/70 shadow-md text-gray-900"
      )}>
        {!isSimple && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-72 opacity-60 bg-[radial-gradient(ellipse_at_top_right,rgba(251,146,60,0.34),transparent_65%),radial-gradient(ellipse_at_bottom_right,rgba(245,158,11,0.28),transparent_70%)]"
          />
        )}

        <div className="relative z-10 shrink-0 pr-3">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-gray-500">
            <span>Daily Work Portal</span>
            {departmentName && (
              <>
                <span className="text-amber-400">•</span>
                <span className={cn("font-extrabold", isSimple ? "text-[#DE5B49]" : "text-[#B45309]")}>{departmentName}</span>
              </>
            )}
            {activeSubDeptObj && (
              <>
                <span className="text-amber-400">•</span>
                <span className={cn(
                  "px-2 py-0.5 rounded-full text-[10px] font-extrabold border",
                  isSimple ? "bg-[#FFF1EC] border-[#F6C4B4] text-[#9A3412]" : "bg-amber-100/90 border-amber-300 text-amber-900"
                )}>
                  {activeSubDeptObj.name}
                </span>
              </>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-black tracking-tight text-gray-900 leading-tight">
            Task Tracker
          </h2>
          <span className={cn("block mt-1 h-[3px] w-9 rounded-full", isSimple ? "bg-[#DE5B49]" : "bg-[#F97316]")} />
        </div>

        <div className="relative z-10 flex items-center gap-2 flex-wrap xl:flex-nowrap justify-start xl:justify-end flex-1 min-w-0">
          {/* 1. Select Date */}
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger className={cn(
              "inline-flex items-center justify-between gap-1.5 whitespace-nowrap rounded-xl text-xs border h-9 px-3 font-semibold outline-none focus:ring-2 focus:ring-[#F97316]/40 transition-all cursor-pointer shadow-2xs",
              isSimple
                ? "bg-white border-[#E5E0D8] text-gray-800 hover:bg-gray-50"
                : "bg-white/95 border-amber-200/75 text-gray-800 hover:bg-white"
            )}>
              <Calendar className="h-3.5 w-3.5 text-gray-600 shrink-0" />
              <span>
                {dateFilter === 'Custom' && dateRange.from
                  ? (dateRange.to && format(dateRange.from, 'yyyy-MM-dd') !== format(dateRange.to, 'yyyy-MM-dd')
                      ? `${format(dateRange.from, 'dd MMM')} - ${format(dateRange.to, 'dd MMM')}`
                      : format(dateRange.from, 'dd MMM yyyy'))
                  : dateFilter === 'Today'
                    ? `Today (${format(new Date(), 'dd MMM')})`
                    : dateFilter === 'All Time'
                      ? 'All Time'
                      : dateFilter}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-gray-400 shrink-0" />
            </PopoverTrigger>
            <PopoverContent className="w-auto p-5 bg-white/95 backdrop-blur-2xl border border-amber-200/70 shadow-2xl rounded-3xl text-gray-800" align="start">
              <CustomDateRangePicker 
                dateRange={dateRange} 
                setDateRange={setDateRange} 
                setDateFilter={setDateFilter} 
                onClose={() => setCalendarOpen(false)}
              />
            </PopoverContent>
          </Popover>

          {/* 2. Task Status (Period & Timeline Filter) */}
          <Popover open={periodPopoverOpen} onOpenChange={setPeriodPopoverOpen}>
            <PopoverTrigger
              title={`Period: ${dateFilter} | Timeline: ${getTimelineLabel(timelineFilter)}`}
              className={cn(
                "inline-flex items-center justify-between gap-1.5 whitespace-nowrap rounded-xl text-xs border h-9 px-3 font-bold outline-none focus:ring-2 focus:ring-[#F97316]/40 transition-all cursor-pointer shadow-2xs",
                isSimple
                  ? "bg-[#FFF1EC] hover:bg-[#FFE3D9] border-[#F6C4B4] text-[#9A3412]"
                  : "bg-[#FCE6CB] hover:bg-[#FADAB2] border-[#F3C48C] text-gray-900"
              )}
            >
              <ClipboardList className="h-3.5 w-3.5 text-amber-800 shrink-0" />
              <span>
                {(() => {
                  const parts: string[] = [];
                  if (dateFilter !== 'Today') {
                    parts.push(dateFilter === 'Custom' ? 'Custom Date' : dateFilter);
                  }
                  if (timelineFilter !== 'all') {
                    parts.push(getTimelineLabel(timelineFilter));
                  }
                  return parts.length > 0 ? parts.join(' • ') : 'Task Status';
                })()}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-amber-800/75 shrink-0" />
            </PopoverTrigger>
            <PopoverContent className="w-64 p-3 bg-white/95 backdrop-blur-2xl border border-amber-200/80 shadow-xl rounded-2xl text-gray-800 space-y-3" align="start">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 px-1 mb-1.5">
                  Time Period
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['Today', 'This Week', 'This Month', 'All Time'] as const).map((period) => {
                    const active = dateFilter === period;
                    return (
                      <button
                        key={period}
                        type="button"
                        onClick={() => {
                          setDateFilter(period);
                          setDateRange({ from: null, to: null });
                        }}
                        className={cn(
                          "px-2.5 py-1.5 rounded-lg text-xs font-bold text-left transition-all flex items-center justify-between cursor-pointer",
                          active
                            ? (isSimple ? "bg-[#DE5B49] text-white shadow-xs" : "bg-[#F97316] text-white shadow-xs")
                            : "bg-amber-50/60 hover:bg-amber-100/80 text-gray-700"
                        )}
                      >
                        <span>{period}</span>
                        {active && <Check className="h-3 w-3 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-amber-100 pt-2.5">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 px-1 mb-1.5">
                  Task Timeline
                </p>
                <div className="space-y-1">
                  {(['all', 'DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM'] as const).map((tl) => {
                    const active = timelineFilter === tl;
                    return (
                      <button
                        key={tl}
                        type="button"
                        onClick={() => {
                          setTimelineFilter(tl);
                          setPeriodPopoverOpen(false);
                        }}
                        className={cn(
                          "w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left transition-all flex items-center justify-between cursor-pointer",
                          active
                            ? "bg-amber-100 text-amber-900 font-bold"
                            : "hover:bg-gray-100 text-gray-700"
                        )}
                      >
                        <span>{getTimelineLabel(tl)}</span>
                        {active && <Check className="h-3.5 w-3.5 text-amber-700 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </PopoverContent>
          </Popover>

          {/* 3. Team Member Filter */}
          {currentUserRole !== 'TEAM_MEMBER' && (
            <Select 
              value={selectedMemberId} 
              onValueChange={(val) => {
                const nextVal = val || 'all';
                setSelectedMemberId(nextVal);
                if (nextVal !== 'all') {
                  setSelectedPerfUserId(nextVal);
                }
              }}
            >
              <SelectTrigger className={cn(
                "inline-flex items-center justify-between whitespace-nowrap rounded-xl text-xs border h-9 px-3 font-semibold text-gray-800 outline-none focus:ring-2 focus:ring-[#F97316]/40 min-w-[148px] max-w-[190px] shadow-2xs cursor-pointer",
                isSimple
                  ? "bg-white border-[#E5E0D8] hover:bg-gray-50"
                  : "bg-white/95 border-amber-200/75 hover:bg-white"
              )}>
                <div className="flex items-center truncate">
                  <Users className="mr-1.5 h-3.5 w-3.5 text-gray-600 shrink-0" />
                  <SelectValue placeholder="All Team Members">
                    {selectedMemberId === 'all'
                      ? 'All Team Members'
                      : filterableMembers.find((m: { id: string; name?: string | null }) => m.id === selectedMemberId)?.name || 'All Team Members'}
                  </SelectValue>
                </div>
              </SelectTrigger>
              <SelectContent className="bg-white/95 backdrop-blur-xl border border-gray-200 shadow-xl rounded-xl z-[100] max-h-60">
                <SelectItem value="all" className="font-semibold text-gray-800">
                  All Team Members
                </SelectItem>
                {filterableMembers.map((m: { id: string; name?: string | null; email?: string; role?: { name?: string } }) => (
                  <SelectItem key={m.id} value={m.id} className="font-medium text-gray-800">
                    {m.name || m.email} {m.role?.name ? `(${m.role.name})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* 4. Status Filter */}
          <Select 
            value={statusFilter} 
            onValueChange={(val) => setStatusFilter(val || 'all')}
          >
            <SelectTrigger className={cn(
              "inline-flex items-center justify-between whitespace-nowrap rounded-xl text-xs border h-9 px-3 font-semibold text-gray-800 outline-none focus:ring-2 focus:ring-[#F97316]/40 min-w-[118px] shadow-2xs cursor-pointer",
              isSimple
                ? "bg-white border-[#E5E0D8] hover:bg-gray-50"
                : "bg-white/95 border-amber-200/75 hover:bg-white"
            )}>
              <div className="flex items-center truncate">
                <Filter className="mr-1.5 h-3.5 w-3.5 text-gray-600 shrink-0" />
                <SelectValue placeholder="All Status">
                  {getStatusLabel(statusFilter)}
                </SelectValue>
              </div>
            </SelectTrigger>
            <SelectContent className="bg-white/95 backdrop-blur-xl border border-gray-200 shadow-xl rounded-xl z-[100] max-h-60">
              <SelectItem value="all" className="font-semibold text-gray-800">
                All Status
              </SelectItem>
              <SelectItem value="ASSIGNED" className="font-medium text-amber-700">Assigned</SelectItem>
              <SelectItem value="IN_PROGRESS" className="font-medium text-blue-700">In Progress</SelectItem>
              <SelectItem value="COMPLETED" className="font-medium text-emerald-700">Completed</SelectItem>
              <SelectItem value="PAUSED" className="font-medium text-gray-700">Paused</SelectItem>
              <SelectItem value="OVERDUE" className="font-medium text-rose-700">Overdue (Due)</SelectItem>
            </SelectContent>
          </Select>

          {(dateFilter !== 'Today' || timelineFilter !== 'all' || searchMember || selectedMemberId !== 'all' || ((isSocialMediaDepartment || isSalesDepartment) && moduleFilter !== 'all') || statusFilter !== 'all') && (
            <Button 
              variant="ghost" 
              size="icon"
              title="Reset Filters"
              onClick={() => {
                setDateFilter('Today');
                setDateRange({from: null, to: null});
                setTimelineFilter('all');
                setSearchMember('');
                setSelectedMemberId('all');
                setModuleFilter((isSocialMediaDepartment || isSalesDepartment) ? 'all' : (modules?.[0]?.id || 'all'));
                setStatusFilter('all');
              }}
              className="h-9 w-9 rounded-xl text-rose-600 hover:text-rose-700 hover:bg-rose-50/90 border border-rose-200/70 bg-white/80 shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        {isDataAnalyst && (
          <div className="relative z-10 flex items-center gap-2 shrink-0 xl:border-l xl:border-amber-200/70 xl:pl-2.5 ml-auto">
            <Button
              onClick={() => setDownloadReportOpen(true)}
              className="h-9 rounded-xl font-bold shadow-sm px-3.5 text-xs flex items-center bg-[#1F232B] hover:bg-[#111419] text-white cursor-pointer whitespace-nowrap"
            >
              <Download className="mr-1.5 h-3.5 w-3.5" /> Download Report
            </Button>
          </div>
        )}
        <Dialog open={assignDialogOpen} onOpenChange={(open) => {
            setAssignDialogOpen(open);
            if (open) {
              setGlobalTargetDate(format(new Date(), 'yyyy-MM-dd'));
              if (moduleFilter && moduleFilter !== 'all') {
                setActiveAssignModule(moduleFilter);
              } else if (modules?.length > 0) {
                const socialMod = modules.find((m: any) => m.name.toLowerCase().includes('social'));
                setActiveAssignModule(socialMod ? socialMod.id : modules[0].id);
              }
            }
          }}>
            <DialogContent 
              className="!max-w-4xl sm:!max-w-4xl w-[95vw] md:!w-[920px] !max-h-[90vh] max-h-[90vh] flex flex-col p-6 rounded-3xl !bg-white/70 backdrop-blur-2xl border-2 border-white/60 shadow-[0_20px_60px_rgba(0,0,0,0.18),0_0_24px_rgba(255,255,255,0.7)] text-gray-800 overflow-hidden"
              style={{ maxWidth: '920px', width: '95vw' }}
            >
              <DialogHeader>
                <DialogTitle className="text-xl font-bold text-gray-800">
                  Assign Task
                </DialogTitle>
              </DialogHeader>

              <div className="flex flex-wrap items-center justify-between gap-3 mt-3 mb-2 pb-2 border-b border-gray-200/50">
                <div className="flex bg-white/50 backdrop-blur-md rounded-xl p-1 w-fit border border-gray-200/60 overflow-x-auto max-w-full">
                  {modules.map((m: any) => (
                    <button 
                      key={m.id}
                      type="button"
                      onClick={() => setActiveAssignModule(m.id)}
                      className={`px-4 py-1.5 text-sm rounded-lg font-semibold whitespace-nowrap transition-all ${
                        activeAssignModule === m.id 
                          ? 'bg-white/90 text-[#CC9630] shadow-xs' 
                          : 'text-gray-600 hover:bg-white/60'
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-gray-600">Target Date:</span>
                  <Popover>
                    <PopoverTrigger className="inline-flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-xl border text-xs font-mono font-bold bg-white/60 hover:bg-white/80 text-gray-800 border-gray-300/70 shadow-xs hover:border-amber-300 transition-all outline-none focus:ring-2 focus:ring-[#CC9630]">
                      <Calendar className="h-4 w-4 text-[#CC9630]" />
                      <span>{globalTargetDate}</span>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-4 bg-white border border-gray-200 shadow-2xl rounded-2xl" align="end">
                      <div className="space-y-3">
                        <span className="text-xs font-bold text-gray-800 block">Select Target Due Date</span>
                        <Input 
                          type="date" 
                          value={globalTargetDate}
                          min={format(new Date(), 'yyyy-MM-dd')}
                          onChange={(e) => handleGlobalTargetDateChange(e.target.value)}
                          className="h-9 text-xs font-mono border-gray-300 focus:ring-amber-500"
                        />
                        <div className="flex gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => handleGlobalTargetDateChange(format(new Date(), 'yyyy-MM-dd'))}
                            className="px-2.5 py-1 text-xs font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg flex-1 transition-all"
                          >
                            Today
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date();
                              d.setDate(d.getDate() + 1);
                              handleGlobalTargetDateChange(format(d, 'yyyy-MM-dd'));
                            }}
                            className="px-2.5 py-1 text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-[#A47148] rounded-lg flex-1 transition-all border border-amber-200/60"
                          >
                            Tomorrow
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date();
                              d.setDate(d.getDate() + 7);
                              handleGlobalTargetDateChange(format(d, 'yyyy-MM-dd'));
                            }}
                            className="px-2.5 py-1 text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg flex-1 transition-all border border-blue-200/60"
                          >
                            +7 Days
                          </button>
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto pr-2 mt-2">
                {modules.map((moduleObj: any) => {
                  if (moduleObj.id !== activeAssignModule) return null;

                  return (
                    <div key={moduleObj.id}>
                      <div className="space-y-4">
                          {(() => {
                            const isAdditionalTask = moduleObj.name.toLowerCase().includes('additional');
                            const channelList = moduleObj.channels || [];
                            const brandNameChannels = channelList.filter((c: any) => (c.platform === 'BRAND_NAME' || c.platform === 'FOR_CLIENT') && c.isActive !== false);
                            const taskTypeChannels = channelList.filter((c: any) => c.platform === 'TASK_TYPE' && c.isActive !== false);

                            const brandNameOptions = brandNameChannels.length > 0 
                              ? brandNameChannels.map((c: any) => c.name) 
                              : ['Vastu Shikhar', 'General Brand'];

                            const forOptions = Array.from(new Set([
                              ...brandNameChannels.map((c: any) => c.name),
                              'Vastu Shikhar'
                            ])).filter(Boolean);

                             const defaultSEOTypes = [
                              'On-Page SEO', 'Off-Page SEO', 'Technical SEO', 'Keyword Research', 
                              'Backlink Creation', 'Site Audit & Fixing', 'Content Optimization', 
                              'Competitor Analysis', 'Google Search Console', 'Local SEO', 
                              'Web Design', 'General Task'
                            ];

                            const defaultEcommerceTypes = [
                              'Product Listing', 'Order Processing', 'Inventory Management', 
                              'Catalog Management', 'Customer Support', 'Listing Optimization', 
                              'Promotion & Discounts', 'Return / Replacement', 'General Task'
                            ];

                            const defaultAdditionalTypes = isSalesDepartment ? [
                              'Client Work', 'Follow-up', 'Sales Calling', 'Payment Recovery', 
                              'Meeting / Discussion', 'Incentive', 'Data Preparing', 'General Task', 'Urgent Support'
                            ] : isSEODepartment ? defaultSEOTypes : (isEcommerceDepartment ? defaultEcommerceTypes : [
                              'General Task', 'Posting', 'Long Video', 'Short Video', 'Graphic Design', 'Video Editing', 'Post & Creative', 
                              'Content Writing', 'Research & Analysis', 'Incentive', 'Data Preparing', 'Urgent Support', 'Meeting / Discussion', 'Client Work'
                            ]);

                            const cleanTaskTypeChannels = taskTypeChannels
                              .map((c: any) => c.name)
                              .filter((name: string) => {
                                const n = name.toLowerCase().trim();
                                if (n === 'shorts' || n === 'reels') return false;
                                if (isSEODepartment) {
                                  return n !== 'incentive' && n !== 'data preparing';
                                }
                                return true;
                              });

                            const defaultDataAnalystTypes = [
                              'Data Analysis', 'Report Verification', 'Daily Work Report', 'Data Audit', 
                              'Dashboard Monitoring', 'Performance Report', 'Ad-hoc Analysis', 'General Task'
                            ];

                            const deptNameLower = (departmentName || '').toLowerCase();
                            const defaultTypes = deptNameLower.includes('content')
                              ? ['Content Writing', 'Blog Post', 'Script Writing', 'Copywriting', 'Proofreading', 'Research', 'General Task']
                              : deptNameLower.includes('commerce')
                              ? defaultEcommerceTypes
                              : deptNameLower.includes('seo')
                              ? defaultSEOTypes
                              : (deptNameLower.includes('analyst') || deptNameLower.includes('analytic') || deptNameLower.includes('data'))
                              ? defaultDataAnalystTypes
                              : deptNameLower.includes('automation')
                              ? ['Workflow Setup', 'API Integration', 'Testing', 'Bug Fixing', 'Maintenance', 'General Task']
                              : deptNameLower.includes('market')
                              ? ['Campaign Planning', 'Ad Campaign', 'Lead Generation', 'Email Marketing', 'Analytics', 'General Task']
                              : (deptNameLower === 'hr' || deptNameLower.includes('human resource'))
                              ? ['Recruitment / Hiring', 'Onboarding', 'Attendance & Leave', 'Payroll & Compliance', 'Employee Engagement', 'Policy & Documentation', 'General Task']
                              : ['General Task', 'Project Work', 'Discussion / Meeting', 'Documentation', 'Review'];

                            const isAdCreativeMod = moduleObj.name.toLowerCase().includes('ad creative') || moduleObj.name.toLowerCase().includes('creative');
                            const isSocialChannelsMod = moduleObj.name.toLowerCase().includes('social channel');
                            const isPodcastMod = moduleObj.name.toLowerCase().includes('podcast');
                            const isBrandMod = moduleObj.name.toLowerCase().includes('brand');

                            const socialMediaTypes = isAdCreativeMod 
                              ? ['Posting', 'Post & Creative', 'Graphic Design', 'Carousel', 'Video Editing', 'Thumbnail', 'Banner', 'Long Video', 'Short Video', 'General Task']
                              : isSocialChannelsMod
                                ? ['Posting', 'Long Video', 'Short Video', 'Video Editing', 'Post & Creative', 'Content Writing', 'Community Post', 'General Task']
                                : isPodcastMod
                                  ? ['Podcast Episode', 'Posting', 'Long Video', 'Short Video', 'Video Editing', 'Audio Editing', 'Thumbnail', 'General Task']
                                  : isBrandMod
                                    ? ['Brand Video', 'Posting', 'Long Video', 'Short Video', 'Graphic Design', 'Photo Shoot', 'Brand Strategy', 'General Task']
                                    : ['General Task', 'Posting', 'Long Video', 'Short Video', 'Graphic Design', 'Video Editing', 'Post & Creative', 'Content Writing', 'Research & Analysis', 'Incentive', 'Data Preparing', 'Urgent Support', 'Meeting / Discussion', 'Client Work'];

                            const taskTypeOptions = Array.from(new Set(
                              isDepartmentTaskTypesCustomized
                                ? [
                                    ...(Array.isArray(departmentTaskTypes) ? departmentTaskTypes : []),
                                    ...cleanTaskTypeChannels,
                                    'Custom'
                                  ]
                                : isEcommerceDepartment
                                ? [
                                    ...(cleanTaskTypeChannels.length > 0 ? cleanTaskTypeChannels : (departmentTaskTypes?.length ? departmentTaskTypes : defaultEcommerceTypes)),
                                    'Custom'
                                  ]
                                : isSEODepartment
                                  ? [
                                      ...(cleanTaskTypeChannels.length > 0 ? cleanTaskTypeChannels : (departmentTaskTypes?.length ? departmentTaskTypes : defaultSEOTypes)),
                                      'Custom'
                                    ]
                                : isStandardTaskDepartment
                                  ? [
                                      ...(cleanTaskTypeChannels.length > 0 ? cleanTaskTypeChannels : (departmentTaskTypes?.length ? departmentTaskTypes : defaultTypes)),
                                      'Custom'
                                    ]
                                : isSalesDepartment
                                  ? [
                                      ...cleanTaskTypeChannels,
                                      ...(moduleObj.name.toLowerCase().includes('recovery')
                                        ? ['Payment Recovery', 'Follow-up', 'Calling', 'Discussion / Meeting', 'Urgent Support', 'Incentive', 'Data Preparing', 'General Task']
                                        : ['Sales Calling', 'Follow-up', 'Client Pitch', 'Lead Closing', 'Payment Recovery', 'Meeting / Discussion', 'Incentive', 'Data Preparing', 'General Task', 'Urgent Support']),
                                      'Custom'
                                    ]
                                : [
                                    ...cleanTaskTypeChannels,
                                    ...(isSocialMediaDepartment 
                                      ? socialMediaTypes 
                                      : (isAdditionalTask ? defaultAdditionalTypes : ['Graphic Design', 'Video Editing', 'Long Video', 'Short Video', 'Brand Strategy', 'PR & Promotion', 'Content Writing', 'General Task'])),
                                    'Custom'
                                  ]
                            ));

                            return (
                              <div className="space-y-5">
                                {nonCoreTaskRows.map((row, index) => {
                                  const selectedBrand = row.brandName || brandNameOptions[0];
                                  const isCustomMode = !!row.isCustomTaskType || (!!row.taskType && !taskTypeOptions.includes(row.taskType));
                                  const selectedTaskType = isCustomMode ? 'Custom' : (row.taskType || taskTypeOptions[0]);

                                  return (
                                    <div 
                                      key={row.id} 
                                      className="relative rounded-2xl border border-white/60 bg-white/40 backdrop-blur-md p-5 md:p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:shadow-md transition-all space-y-4"
                                    >
                                      {/* Card Top Header */}
                                      <div className="flex items-center justify-between pb-3 border-b border-white/60">
                                        <div className="flex items-center gap-2.5">
                                          <span className="flex items-center justify-center w-7 h-7 rounded-xl bg-[#CC9630] text-white font-black text-xs shadow-xs">
                                            {index + 1}
                                          </span>
                                          <div>
                                            <h4 className="text-sm font-bold text-gray-900 leading-snug">
                                              {row.taskName.trim() ? row.taskName : `Task #${index + 1}`}
                                            </h4>
                                            <span className="text-[11px] text-gray-500 font-medium">
                                              {moduleObj.name} • {row.taskType || 'Task Details'}
                                            </span>
                                          </div>
                                        </div>

                                        {nonCoreTaskRows.length > 1 && (
                                          <Button 
                                            type="button" 
                                            variant="ghost" 
                                            size="sm" 
                                            onClick={() => removeNonCoreRow(row.id)}
                                            className="h-8 px-2.5 text-xs text-red-600 hover:text-red-700 hover:bg-red-50/60 flex items-center gap-1 font-semibold rounded-lg transition-all"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" /> Remove
                                          </Button>
                                        )}
                                      </div>

                                      {/* Row 1: Task Type, For / Brand, Task Name */}
                                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {/* Task Type */}
                                        <div>
                                          <label className="text-xs font-bold text-gray-700 block mb-1.5 flex items-center justify-between">
                                            <span>Task Type <span className="text-red-500">*</span></span>
                                            {isCustomMode && (
                                              <button 
                                                type="button" 
                                                onClick={() => {
                                                  updateNonCoreRow(row.id, 'isCustomTaskType', false);
                                                  updateNonCoreRow(row.id, 'taskType', taskTypeOptions[0]);
                                                }}
                                                className="text-[10px] text-[#CC9630] hover:underline font-bold"
                                              >
                                                Select from list
                                              </button>
                                            )}
                                          </label>
                                          {isCustomMode ? (
                                            <Input 
                                              type="text" 
                                              autoFocus
                                              placeholder="Type custom task type..." 
                                              value={row.taskType === 'Custom' ? '' : row.taskType}
                                              onChange={(e) => updateNonCoreRow(row.id, 'taskType', e.target.value)}
                                              className="h-10 bg-white/60 hover:bg-white/80 focus:bg-white/95 text-xs font-semibold text-gray-800 border-gray-300/70 focus:ring-amber-500 rounded-xl transition-all"
                                            />
                                          ) : (
                                            <Select 
                                              value={selectedTaskType} 
                                              onValueChange={(val) => {
                                                if (val === 'Custom') {
                                                  updateNonCoreRow(row.id, 'isCustomTaskType', true);
                                                  updateNonCoreRow(row.id, 'taskType', '');
                                                } else {
                                                  updateNonCoreRow(row.id, 'taskType', val);
                                                }
                                              }}
                                            >
                                              <SelectTrigger className="h-10 w-full bg-white/60 hover:bg-white/80 text-xs font-semibold text-gray-800 border-gray-300/70 rounded-xl transition-all">
                                                <SelectValue placeholder="Select Task Type">
                                                  {selectedTaskType}
                                                </SelectValue>
                                              </SelectTrigger>
                                              <SelectContent align="start" className="bg-white border shadow-xl max-h-72 min-w-[220px] z-50 p-1">
                                                {taskTypeOptions.map((type: string) => (
                                                  <SelectItem key={type} value={type} className={`text-xs whitespace-nowrap cursor-pointer py-1.5 pr-8 pl-2 ${type === 'Custom' ? 'font-bold text-[#CC9630] border-t mt-1 pt-2' : ''}`}>
                                                    {type === 'Custom' ? '✏️ Custom (Type own)' : type}
                                                  </SelectItem>
                                                ))}
                                              </SelectContent>
                                            </Select>
                                          )}
                                        </div>

                                        {/* For / Brand */}
                                        {isSEODepartment ? (
                                          <div>
                                            <label className="text-xs font-bold text-gray-700 block mb-1.5">
                                              For / Brand <span className="text-red-500">*</span>
                                            </label>
                                            <Select 
                                              value={row.forClient || (row.brandName || forOptions[0] || 'Vastu Shikhar')}
                                              onValueChange={(val) => {
                                                updateNonCoreRow(row.id, 'forClient', val);
                                                updateNonCoreRow(row.id, 'brandName', val);
                                              }}
                                            >
                                              <SelectTrigger className="h-10 w-full bg-white/60 hover:bg-white/80 text-xs font-semibold text-[#A47148] border-gray-300/70 rounded-xl transition-all">
                                                <SelectValue placeholder="Select For">
                                                  {row.forClient || (row.brandName || forOptions[0] || 'Vastu Shikhar')}
                                                </SelectValue>
                                              </SelectTrigger>
                                              <SelectContent align="start" className="bg-white border shadow-xl max-h-72 min-w-[180px] z-50 p-1">
                                                {forOptions.map((opt: string) => (
                                                  <SelectItem key={opt} value={opt} className="text-xs whitespace-nowrap cursor-pointer py-1.5 pr-8 pl-2 font-medium">
                                                    {opt}
                                                  </SelectItem>
                                                ))}
                                              </SelectContent>
                                            </Select>
                                          </div>
                                        ) : (!isSocialMediaDepartment && !isAdditionalTask && !isStandardTaskDepartment && !isEcommerceDepartment && !isSalesDepartment) ? (
                                          <div>
                                            <label className="text-xs font-bold text-gray-700 block mb-1.5">
                                              Brand Name <span className="text-red-500">*</span>
                                            </label>
                                            <Select 
                                              value={selectedBrand} 
                                              onValueChange={(val) => updateNonCoreRow(row.id, 'brandName', val)}
                                            >
                                              <SelectTrigger className="h-10 bg-white/60 hover:bg-white/80 text-xs font-semibold text-[#A47148] border-gray-300/70 rounded-xl transition-all">
                                                <SelectValue placeholder="Select Brand">
                                                  {selectedBrand}
                                                </SelectValue>
                                              </SelectTrigger>
                                              <SelectContent className="bg-white border shadow-md">
                                                {brandNameOptions.map((name: string) => (
                                                  <SelectItem key={name} value={name}>{name}</SelectItem>
                                                ))}
                                              </SelectContent>
                                            </Select>
                                          </div>
                                        ) : (
                                          <div>
                                            <label className="text-xs font-bold text-gray-700 block mb-1.5">
                                              Department / Module
                                            </label>
                                            <div className="h-10 px-3.5 flex items-center bg-white/40 border border-gray-300/60 rounded-xl text-xs font-semibold text-gray-700">
                                              {moduleObj.name}
                                            </div>
                                          </div>
                                        )}

                                        {/* Task Name */}
                                        <div>
                                          <label className="text-xs font-bold text-gray-700 block mb-1.5">
                                            Task Name / Title <span className="text-red-500">*</span>
                                          </label>
                                          <Input 
                                            type="text" 
                                            placeholder="Enter task name / title..." 
                                            value={row.taskName}
                                            onChange={(e) => updateNonCoreRow(row.id, 'taskName', e.target.value)}
                                            className="h-10 bg-white/60 hover:bg-white/80 focus:bg-white/95 text-xs font-medium text-gray-900 border-gray-300/70 focus:ring-amber-500 rounded-xl transition-all"
                                          />
                                        </div>
                                      </div>

                                      {/* Row 2: Assigned To, Assign By, Target */}
                                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {/* Assigned To */}
                                        <div>
                                          <label className="text-xs font-bold text-gray-700 block mb-1.5">
                                            Assigned To <span className="text-red-500">*</span>
                                          </label>
                                          {(() => {
                                            const targetDayStr = row.dueDate ? row.dueDate.split('T')[0] : (globalTargetDate || format(new Date(), 'yyyy-MM-dd'));
                                            return (
                                              <AssigneeMultiSelect
                                                selectedIds={row.assignedToIds || (row.assignedToId ? [row.assignedToId] : [])}
                                                onChange={(ids) => updateNonCoreRow(row.id, 'assignedToIds', ids)}
                                                members={allAssignableMembers}
                                                targetDayStr={targetDayStr}
                                                getAttendance={getAttendance}
                                                currentUserId={currentUserId}
                                                onNotify={showPopupMessage}
                                              />
                                            );
                                          })()}
                                        </div>

                                        {/* Assign By */}
                                        {(isStandardTaskDepartment || isAdditionalTask || isSEODepartment || isEcommerceDepartment || isSocialMediaDepartment || isSalesDepartment) ? (
                                          <div>
                                            <label className="text-xs font-bold text-gray-700 block mb-1.5">
                                              Assign By
                                            </label>
                                            <Input 
                                              type="text" 
                                              placeholder="Assign By" 
                                              value={row.assignBy}
                                              onChange={(e) => updateNonCoreRow(row.id, 'assignBy', e.target.value)}
                                              className="h-10 bg-white/60 hover:bg-white/80 focus:bg-white/95 text-xs text-amber-800 font-semibold border-gray-300/70 rounded-xl transition-all"
                                            />
                                          </div>
                                        ) : (
                                          <div>
                                            <label className="text-xs font-bold text-gray-700 block mb-1.5">
                                              Assign By
                                            </label>
                                            <div className="h-10 px-3.5 flex items-center bg-white/40 border border-gray-300/60 rounded-xl text-xs font-semibold text-gray-700">
                                              {row.assignBy || defaultAssignBy}
                                            </div>
                                          </div>
                                        )}

                                        {/* Target */}
                                        <div>
                                          <label className="text-xs font-bold text-gray-700 block mb-1.5">
                                            Numeric Target
                                          </label>
                                          <Input 
                                            type="number" 
                                            min="0"
                                            placeholder="0" 
                                            value={row.target !== undefined ? row.target : 0}
                                            onChange={(e) => updateNonCoreRow(row.id, 'target', e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0))}
                                            className="h-10 bg-white/60 hover:bg-white/80 focus:bg-white/95 text-xs font-bold text-gray-800 border-gray-300/70 rounded-xl transition-all"
                                          />
                                        </div>
                                      </div>

                                      {/* Row 3: Timeline / Frequency, Start Date & Time, Due Date & Time */}
                                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {/* Task Timeline / Frequency */}
                                        <div>
                                          <label className="text-xs font-bold text-gray-700 block mb-1.5">
                                            Task Timeline / Frequency
                                          </label>
                                          <Popover>
                                            <PopoverTrigger className="inline-flex items-center justify-between gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold bg-white/60 hover:bg-white/80 border-gray-300/70 text-gray-800 shadow-xs transition-all w-full h-10">
                                              <div className="flex items-center gap-2 truncate">
                                                {row.timelineType === 'DAILY' && <span className="text-emerald-700 font-bold">📅 Daily Basis</span>}
                                                {row.timelineType === 'WEEKLY' && (
                                                  <span className="text-blue-700 font-bold truncate">
                                                    🗓️ Weekly ({row.weekDays?.length === 7 ? 'All Days' : (row.weekDays?.map(d => d.slice(0, 3)).join(', ') || 'Select Days')})
                                                  </span>
                                                )}
                                                {row.timelineType === 'MONTHLY' && (
                                                  <span className="text-purple-700 font-bold truncate">
                                                    🗓️ Monthly (Day {row.monthStartDay || row.monthDay || 1}{(row.monthEndDay && row.monthEndDay !== (row.monthStartDay || row.monthDay || 1)) ? ` - ${row.monthEndDay}` : ''})
                                                  </span>
                                                )}
                                                {row.timelineType === 'CUSTOM' && (
                                                  <span className="text-amber-800 font-bold truncate">
                                                    📌 Custom (One-time)
                                                  </span>
                                                )}
                                              </div>
                                              <ChevronDown className="h-4 w-4 text-gray-400 shrink-0" />
                                            </PopoverTrigger>
                                            <PopoverContent className="w-[340px] p-3.5 bg-white border border-gray-200 shadow-xl rounded-2xl z-50 text-left" align="center">
                                              <div className="space-y-3">
                                                <div>
                                                  <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider block mb-1.5">Recurrence Timeline</span>
                                                  <div className="grid grid-cols-4 gap-1 bg-gray-100 p-1 rounded-xl">
                                                    {(['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM'] as const).map(type => (
                                                      <button
                                                        key={type}
                                                        type="button"
                                                        onClick={() => updateNonCoreRow(row.id, 'timelineType', type)}
                                                        className={`py-1.5 text-xs font-bold rounded-lg transition-all ${
                                                          row.timelineType === type 
                                                            ? 'bg-white text-[#CC9630] shadow-xs' 
                                                            : 'text-gray-600 hover:text-gray-900'
                                                        }`}
                                                      >
                                                        {type === 'DAILY' ? 'Daily' : type === 'WEEKLY' ? 'Weekly' : type === 'MONTHLY' ? 'Monthly' : 'Custom'}
                                                      </button>
                                                    ))}
                                                  </div>
                                                </div>

                                                {row.timelineType === 'DAILY' && (
                                                  <p className="text-[11px] text-amber-900 bg-amber-50/90 p-2.5 rounded-xl border border-amber-200/80 leading-relaxed font-medium">
                                                    🔄 Daily task starts today and automatically re-assigns every workday (Mon–Sat, excluding Sundays) until deleted.
                                                  </p>
                                                )}

                                                {row.timelineType === 'CUSTOM' && (
                                                  <p className="text-[11px] text-amber-900 bg-amber-50/90 p-2.5 rounded-xl border border-amber-200/80 leading-relaxed font-medium">
                                                    📌 <strong>Custom Task:</strong> Single one-time task with open Start Date & Due Date. This task will not automatically re-assign.
                                                  </p>
                                                )}

                                                {row.timelineType === 'WEEKLY' && (
                                                  <div>
                                                    <div className="flex items-center justify-between mb-1.5">
                                                      <span className="text-xs font-semibold text-gray-700">Select Working Days:</span>
                                                      <button
                                                        type="button"
                                                        onClick={() => {
                                                          const allDays = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
                                                          const isAllSelected = row.weekDays?.length === 7;
                                                          updateNonCoreRow(row.id, 'weekDays', isAllSelected ? ['MON', 'TUE', 'WED'] : allDays);
                                                        }}
                                                        className="text-[10px] font-bold text-[#CC9630] hover:underline"
                                                      >
                                                        {row.weekDays?.length === 7 ? 'Reset' : 'Select All'}
                                                      </button>
                                                    </div>
                                                    <div className="grid grid-cols-7 gap-1">
                                                      {[
                                                        { label: 'M', full: 'MON' },
                                                        { label: 'T', full: 'TUE' },
                                                        { label: 'W', full: 'WED' },
                                                        { label: 'T', full: 'THU' },
                                                        { label: 'F', full: 'FRI' },
                                                        { label: 'S', full: 'SAT' },
                                                        { label: 'S', full: 'SUN' },
                                                      ].map(d => {
                                                        const isSelected = row.weekDays?.includes(d.full);
                                                        return (
                                                          <button
                                                            key={d.full}
                                                            type="button"
                                                            title={d.full}
                                                            onClick={() => {
                                                              const current = row.weekDays || [];
                                                              const updated = isSelected 
                                                                ? current.filter(x => x !== d.full)
                                                                : [...current, d.full];
                                                              updateNonCoreRow(row.id, 'weekDays', updated);
                                                            }}
                                                            className={`h-8 rounded-lg text-xs font-bold transition-all ${
                                                              isSelected
                                                                ? 'bg-[#CC9630] text-white shadow-xs'
                                                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                                            }`}
                                                          >
                                                            {d.label}
                                                          </button>
                                                        );
                                                      })}
                                                    </div>
                                                  </div>
                                                )}

                                                {row.timelineType === 'MONTHLY' && (
                                                  <div>
                                                    <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                                                      Recurring Days of Month (1 - 31):
                                                    </label>
                                                    <div className="grid grid-cols-2 gap-2">
                                                      <div>
                                                        <span className="text-[10px] text-gray-500 font-semibold block mb-1">From Day:</span>
                                                        <Input
                                                          type="number"
                                                          min="1"
                                                          max="31"
                                                          value={row.monthStartDay || row.monthDay || 1}
                                                          onChange={(e) => {
                                                            const val = Math.min(31, Math.max(1, parseInt(e.target.value, 10) || 1));
                                                            updateNonCoreRow(row.id, 'monthStartDay', val);
                                                            if (!row.monthEndDay || row.monthEndDay < val) {
                                                              updateNonCoreRow(row.id, 'monthEndDay', val);
                                                            }
                                                          }}
                                                          className="h-8 text-xs font-mono font-bold text-center rounded-lg bg-gray-50 focus:bg-white"
                                                        />
                                                      </div>
                                                      <div>
                                                        <span className="text-[10px] text-gray-500 font-semibold block mb-1">To Day:</span>
                                                        <Input
                                                          type="number"
                                                          min="1"
                                                          max="31"
                                                          value={row.monthEndDay || row.monthStartDay || row.monthDay || 1}
                                                          onChange={(e) => {
                                                            const val = Math.min(31, Math.max(1, parseInt(e.target.value, 10) || 1));
                                                            updateNonCoreRow(row.id, 'monthEndDay', val);
                                                          }}
                                                          className="h-8 text-xs font-mono font-bold text-center rounded-lg bg-gray-50 focus:bg-white"
                                                        />
                                                      </div>
                                                    </div>
                                                    <p className="text-[11px] text-purple-900 bg-purple-50/90 p-2.5 rounded-xl border border-purple-200/80 leading-relaxed font-medium mt-2">
                                                      🗓️ Task will auto-assign and run from Day {row.monthStartDay || row.monthDay || 1} to Day {row.monthEndDay || row.monthStartDay || row.monthDay || 1} of every month.
                                                    </p>
                                                  </div>
                                                )}
                                              </div>
                                            </PopoverContent>
                                          </Popover>
                                        </div>

                                        {/* Start Date & Time */}
                                        <div>
                                          <label className="text-xs font-bold text-gray-700 block mb-1.5 flex items-center justify-between">
                                            <span>{(row.timelineType === 'DAILY' || row.timelineType === 'WEEKLY' || row.timelineType === 'MONTHLY') ? 'Start Date' : 'Start Date & Time'} <span className="text-red-500">*</span></span>
                                          </label>
                                          {(row.timelineType === 'DAILY' || row.timelineType === 'WEEKLY' || row.timelineType === 'MONTHLY') ? (
                                            <div className="h-10 px-3.5 bg-amber-500/5 border border-amber-300/60 rounded-xl flex items-center justify-between text-xs font-bold text-amber-900 select-none shadow-xs">
                                              <span>{format(new Date(), 'dd MMM yyyy')}</span>
                                              <span className="text-[10px] bg-amber-200/70 text-amber-800 font-extrabold px-2 py-0.5 rounded-full">
                                                {row.timelineType === 'DAILY' ? 'Auto Daily' : row.timelineType === 'WEEKLY' ? 'Auto Weekly' : 'Auto Monthly'}
                                              </span>
                                            </div>
                                          ) : (
                                            <Input 
                                              type="datetime-local" 
                                              value={row.startDate}
                                              onChange={(e) => updateNonCoreRow(row.id, 'startDate', e.target.value)}
                                              className="h-10 text-xs font-mono transition-all rounded-xl bg-white/60 hover:bg-white/80 focus:bg-white/95 text-gray-800 border-gray-300/70 focus:ring-amber-500"
                                              required
                                            />
                                          )}
                                        </div>

                                        {/* Due Date & Time */}
                                        <div>
                                          <label className="text-xs font-bold text-gray-700 block mb-1.5 flex items-center justify-between">
                                            <span>{(row.timelineType === 'DAILY' || row.timelineType === 'WEEKLY' || row.timelineType === 'MONTHLY') ? 'Due Date' : 'Due Date & Time'} <span className="text-red-500">*</span></span>
                                          </label>
                                          {(row.timelineType === 'DAILY' || row.timelineType === 'WEEKLY' || row.timelineType === 'MONTHLY') ? (
                                            <div className="h-10 px-3.5 bg-amber-500/5 border border-amber-300/60 rounded-xl flex items-center justify-between text-xs font-bold text-amber-900 select-none shadow-xs">
                                              <span>{format(new Date(), 'dd MMM yyyy')}</span>
                                              <span className="text-[10px] bg-amber-200/70 text-amber-800 font-extrabold px-2 py-0.5 rounded-full">
                                                {row.timelineType === 'DAILY' ? 'Auto Daily' : row.timelineType === 'WEEKLY' ? 'Auto Weekly' : 'Auto Monthly'}
                                              </span>
                                            </div>
                                          ) : (
                                            <Input 
                                              type="datetime-local" 
                                              value={row.dueDate}
                                              onChange={(e) => updateNonCoreRow(row.id, 'dueDate', e.target.value)}
                                              className="h-10 bg-white/60 hover:bg-white/80 focus:bg-white/95 text-xs font-mono border-gray-300/70 focus:ring-amber-500 rounded-xl transition-all"
                                              required
                                            />
                                          )}
                                        </div>
                                      </div>

                                      {row.timelineType === 'DAILY' && (
                                        <div className="mt-2.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50/50 border border-amber-200/80 text-amber-900 text-xs font-medium flex items-center gap-2 shadow-2xs">
                                          <span className="text-base">✨</span>
                                          <span>
                                            <strong className="font-bold text-amber-950">Daily Recurring Task:</strong> Starting today, this task auto-assigns every workday (Mon–Sat, excluding Sundays) until deleted. Neither start date nor due date required.
                                          </span>
                                        </div>
                                      )}

                                      {row.timelineType === 'WEEKLY' && (
                                        <div className="mt-2.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50/50 border border-blue-200/80 text-blue-900 text-xs font-medium flex items-center gap-2 shadow-2xs">
                                          <span className="text-base">🗓️</span>
                                          <span>
                                            <strong className="font-bold text-blue-950">Weekly Recurring Task:</strong> Auto-assigns every week on selected working days ({row.weekDays && row.weekDays.length > 0 ? (row.weekDays.length === 7 ? 'All Days' : row.weekDays.map(d => d.slice(0, 3)).join(', ')) : 'Select Days'}) until deleted. Neither start date nor due date required.
                                          </span>
                                        </div>
                                      )}

                                      {row.timelineType === 'MONTHLY' && (
                                        <div className="mt-2.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-50 to-pink-50/50 border border-purple-200/80 text-purple-900 text-xs font-medium flex items-center gap-2 shadow-2xs">
                                          <span className="text-base">🗓️</span>
                                          <span>
                                            <strong className="font-bold text-purple-950">Monthly Recurring Task:</strong> Auto-assigns every month between Day {row.monthStartDay || row.monthDay || 1} and Day {row.monthEndDay || row.monthStartDay || row.monthDay || 1} until deleted. Neither start date nor due date required.
                                          </span>
                                        </div>
                                      )}

                                      {row.timelineType === 'CUSTOM' && (
                                        <div className="mt-2.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50/50 border border-amber-200/80 text-amber-900 text-xs font-medium flex items-center gap-2 shadow-2xs">
                                          <span className="text-base">📌</span>
                                          <span>
                                            <strong className="font-bold text-amber-950">Custom Task:</strong> Single one-time task running between your selected Start Date & Due Date. This task does not automatically re-assign.
                                          </span>
                                        </div>
                                      )}

                                      {/* Raw Document Link (Optional, above Checklist) */}
                                      <div>
                                        <label className="text-xs font-bold text-gray-700 block mb-1.5 flex items-center justify-between">
                                          <span>Raw Document Link (Optional)</span>
                                          <span className="text-[11px] font-normal text-gray-400">Reference doc, Drive or Sheet URL</span>
                                        </label>
                                        <Input
                                          type="text"
                                          placeholder="https://docs.google.com/... or https://drive.google.com/..."
                                          value={row.rawDocumentLink || ''}
                                          onChange={(e) => updateNonCoreRow(row.id, 'rawDocumentLink', e.target.value)}
                                          className="h-10 text-xs rounded-xl border border-gray-300/70 focus:outline-none focus:ring-2 focus:ring-[#CC9630]/30 focus:border-[#CC9630] bg-white/60 hover:bg-white/70 focus:bg-white/95 transition-all text-gray-800 placeholder:text-gray-400"
                                        />
                                      </div>

                                      {/* Key Points / Checklist (Before Task Description) */}
                                      <div className="pt-1">
                                        <TaskKeyPointsEditor
                                          items={row.keyPoints || []}
                                          onChange={(newKeyPoints) => updateNonCoreRow(row.id, 'keyPoints', newKeyPoints)}
                                          assignees={(row.assignedToIds || (row.assignedToId ? [row.assignedToId] : []))
                                            .map(uid => allAssignableMembers.find((m) => m.id === uid))
                                            .filter((m): m is AssigneeMemberOption => Boolean(m))}
                                        />
                                      </div>

                                      {/* Row 4: Description (NEW!) */}
                                      <div>
                                        <label className="text-xs font-bold text-gray-700 block mb-1.5 flex items-center justify-between">
                                          <span>Task Description & Guidelines (Optional)</span>
                                          <span className="text-[11px] font-normal text-gray-400">Scope, reference links or instructions</span>
                                        </label>
                                        <textarea 
                                          rows={3}
                                          placeholder="Enter task description, reference URLs, deliverables, guidelines or specific instructions for the team member..."
                                          value={row.description || ''}
                                          onChange={(e) => updateNonCoreRow(row.id, 'description', e.target.value)}
                                          className="w-full text-xs p-3.5 rounded-xl border border-gray-300/70 focus:outline-none focus:ring-2 focus:ring-[#CC9630]/30 focus:border-[#CC9630] bg-white/60 hover:bg-white/70 focus:bg-white/95 transition-all text-gray-800 placeholder:text-gray-400 resize-y min-h-[75px]"
                                        />
                                      </div>
                                    </div>
                                  );
                                })}

                                <div className="pt-1 pb-2">
                                  <Button 
                                    type="button" 
                                    variant="outline" 
                                    onClick={() => addNonCoreRow(moduleObj.id)}
                                    className="h-11 border-2 border-dashed border-[#CC9630]/40 bg-white/40 hover:bg-amber-50/60 hover:border-[#CC9630] text-[#A47148] font-bold text-xs rounded-2xl flex items-center justify-center gap-2 transition-all w-full shadow-2xs"
                                  >
                                    <PlusCircle className="h-4 w-4 text-[#CC9630]" /> Add Another Task Card
                                  </Button>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                        <div className="flex justify-end mt-6 gap-3 pb-4">
                          <Button variant="outline" onClick={() => setAssignDialogOpen(false)} className="rounded-xl px-4 text-xs font-semibold bg-white/60 hover:bg-white/80 border-gray-300/70 shadow-xs">Cancel</Button>
                          <Button 
                            className="bg-[#CC9630] hover:bg-[#B3832A] text-white" 
                            onClick={() => handleSaveNonCoreAssignments(moduleObj.id)}
                            disabled={isAssigning}
                          >
                            {isAssigning ? 'Saving...' : `Save ${moduleObj.name} Tasks`}
                          </Button>
                        </div>
                    </div>
                  );
                })}
              </div>
            </DialogContent>
          </Dialog>

        {/* Download 2-Page PDF Report Modal (Data Analyst only) */}
        {isDataAnalyst && (
        <Dialog open={downloadReportOpen} onOpenChange={setDownloadReportOpen}>
          <DialogContent className="!max-w-md w-[94vw] rounded-3xl bg-white/95 backdrop-blur-xl border border-gray-200 shadow-2xl p-6 text-gray-800">
            <DialogHeader className="pb-2 border-b border-gray-100">
              <DialogTitle className="text-lg font-extrabold text-gray-900 flex items-center gap-2">
                <Download className="h-5 w-5 text-[#CC9630]" />
                Download 2-Page PDF Report
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">
                  Select Report Period
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { key: 'weekly', label: 'Weekly (7 Days)' },
                      { key: '15days', label: '15 Days' },
                      { key: 'monthly', label: 'Monthly' },
                      { key: 'custom', label: 'Custom Range' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setReportPeriodType(opt.key)}
                      className={cn(
                        'py-2.5 px-3 rounded-xl text-xs font-bold border transition-all text-left',
                        reportPeriodType === opt.key
                          ? 'bg-[#2A2B2E] text-[#F5E0A8] border-[#CC9630] shadow-sm'
                          : 'bg-gray-50 hover:bg-gray-100 text-gray-700 border-gray-200'
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {reportPeriodType === 'weekly' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setReportWeekStart(format(subDays(new Date(), 6), 'yyyy-MM-dd'))}
                      className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-[11px] font-bold text-gray-700"
                    >
                      Last 7 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const now = new Date();
                        const diffToMon = (now.getDay() + 6) % 7;
                        setReportWeekStart(format(subDays(now, diffToMon), 'yyyy-MM-dd'));
                      }}
                      className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-[11px] font-bold text-gray-700"
                    >
                      This Week (Mon–Sun)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const now = new Date();
                        const diffToMon = (now.getDay() + 6) % 7;
                        setReportWeekStart(format(subDays(now, diffToMon + 7), 'yyyy-MM-dd'));
                      }}
                      className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-[11px] font-bold text-gray-700"
                    >
                      Last Week
                    </button>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Select Week Start Date (Auto 7 Days)
                    </label>
                    <Input
                      type="date"
                      value={reportWeekStart}
                      onChange={(e) => setReportWeekStart(e.target.value)}
                      className="h-10 rounded-xl border-gray-300 text-xs font-medium"
                    />
                  </div>
                </div>
              )}

              {reportPeriodType === '15days' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setReport15DaysStart(format(subDays(new Date(), 14), 'yyyy-MM-dd'))}
                      className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-[11px] font-bold text-gray-700"
                    >
                      Last 15 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => setReport15DaysStart(`${format(new Date(), 'yyyy-MM')}-01`)}
                      className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-[11px] font-bold text-gray-700"
                    >
                      1st – 15th (Current Month)
                    </button>
                    <button
                      type="button"
                      onClick={() => setReport15DaysStart(`${format(new Date(), 'yyyy-MM')}-16`)}
                      className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-[11px] font-bold text-gray-700"
                    >
                      16th – 30th (Current Month)
                    </button>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Select 15-Day Start Date (Auto 15 Days)
                    </label>
                    <Input
                      type="date"
                      value={report15DaysStart}
                      onChange={(e) => setReport15DaysStart(e.target.value)}
                      className="h-10 rounded-xl border-gray-300 text-xs font-medium"
                    />
                  </div>
                </div>
              )}

              {reportPeriodType === 'monthly' && (
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Select Month</label>
                  <Input
                    type="month"
                    value={reportMonthStr}
                    onChange={(e) => setReportMonthStr(e.target.value)}
                    className="h-10 rounded-xl border-gray-300 text-sm font-medium"
                  />
                </div>
              )}

              {reportPeriodType === 'custom' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">From Date</label>
                    <Input
                      type="date"
                      value={reportCustomFrom}
                      onChange={(e) => setReportCustomFrom(e.target.value)}
                      className="h-10 rounded-xl border-gray-300 text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">To Date</label>
                    <Input
                      type="date"
                      value={reportCustomTo}
                      onChange={(e) => setReportCustomTo(e.target.value)}
                      className="h-10 rounded-xl border-gray-300 text-xs font-medium"
                    />
                  </div>
                </div>
              )}

              {(() => {
                const selectedRange = getSelectedReportRange();
                return (
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3 text-xs text-amber-950 space-y-1">
                    <div className="font-bold">
                      Period: {selectedRange.from} to {selectedRange.to}
                    </div>
                    <p className="text-[11px] text-amber-800">
                      Page 1: Executive Summary &bull; Page 2: Task Counts (Members vs Task Types) &amp; Brief
                    </p>
                  </div>
                );
              })()}
            </div>

            <DialogFooter className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-gray-100">
              <Button
                type="button"
                variant="outline"
                disabled={isCopyingTodayReport}
                onClick={handleCopyTodayReport}
                className={cn(
                  'rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors',
                  todayReportCopied
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                )}
              >
                {todayReportCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Copied Today&apos;s Report!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>{isCopyingTodayReport ? 'Copying...' : "Copy Today's Report"}</span>
                  </>
                )}
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDownloadReportOpen(false)}
                  className="rounded-xl text-xs font-semibold"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={isDownloadingReport}
                  onClick={handleDownloadReportPdf}
                  className="bg-[#CC9630] hover:bg-[#B3832A] text-[#2A2B2E] font-bold rounded-xl text-xs px-4"
                >
                  {isDownloadingReport ? 'Generating PDF...' : 'Download 2-Page PDF'}
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        )}

        {/* Performance Calendar Modal */}
        <Dialog open={perfCalendarOpen} onOpenChange={setPerfCalendarOpen}>
          <DialogContent 
            showCloseButton={false}
            style={{ backgroundColor: 'rgba(245, 243, 238, 0.55)', backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)' }}
            className="!max-w-[96vw] w-[96vw] !max-h-[94vh] h-[94vh] flex flex-col p-6 rounded-3xl !bg-transparent border border-white/60 shadow-[0_25px_70px_rgba(0,0,0,0.25)] overflow-hidden"
          >
            <DialogHeader className="pb-3 border-b border-gray-900/10 flex flex-row items-center justify-between gap-4 shrink-0">
              <div>
                <DialogTitle className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
                  <Calendar className="h-6 w-6 text-[#CC9630]" /> Team Performance Calendar
                </DialogTitle>
                <p className="text-xs text-gray-600 font-medium mt-1">
                  View daily target status (🟢 Achieved vs 🔴 Pending) for any team member.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPerfCalendarOpen(false)}
                aria-label="Close Team Performance Calendar"
                title="Close"
                className="h-11 w-11 shrink-0 rounded-full bg-white/95 hover:bg-rose-600 text-rose-600 hover:text-white border-2 border-rose-400 hover:border-rose-600 shadow-[0_4px_16px_rgba(0,0,0,0.28)] ring-2 ring-white/70 flex items-center justify-center transition-all duration-150 cursor-pointer hover:scale-105"
              >
                <X className="h-6 w-6 stroke-[2.75]" />
              </button>
            </DialogHeader>

            {/* Controls Bar: User Filter & Month Navigation & Legend */}
            <div 
              style={{ backgroundColor: 'rgba(255, 255, 255, 0.4)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' }}
              className="flex flex-wrap items-center justify-between gap-4 my-3 p-3.5 rounded-2xl border border-white/60 shrink-0 shadow-xs"
            >
              {/* Team Member Dropdown */}
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">Team Member:</span>
                <Select value={selectedPerfUserId} onValueChange={(val) => setSelectedPerfUserId(val || '')}>
                  <SelectTrigger className="w-[260px] bg-white/60 border-gray-300 font-bold text-gray-800 rounded-xl shadow-xs">
                    <SelectValue placeholder="Select Member">
                      {scopedTeamMembers.find((m: any) => m.id === selectedPerfUserId)?.name || 'Select Member'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-white/95 backdrop-blur-xl border shadow-lg z-[100]">
                    {scopedTeamMembers.map((m: any) => (
                      <SelectItem key={m.id} value={m.id} className="font-semibold text-gray-800">
                        {m.name || m.email} {m.role?.name ? `(${m.role.name})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Month Navigator */}
              <div className="flex items-center gap-2">
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => {
                    const prev = new Date(perfMonthDate);
                    prev.setMonth(prev.getMonth() - 1);
                    setPerfMonthDate(prev);
                  }}
                  className="h-8 w-8 p-0 rounded-lg border-gray-300 text-gray-700 hover:bg-gray-200/80 font-bold bg-white/50"
                >
                  &lt;
                </Button>
                <span className="text-base font-black text-gray-900 min-w-[150px] text-center">
                  {format(perfMonthDate, 'MMMM yyyy')}
                </span>
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => {
                    const next = new Date(perfMonthDate);
                    next.setMonth(next.getMonth() + 1);
                    setPerfMonthDate(next);
                  }}
                  className="h-8 w-8 p-0 rounded-lg border-gray-300 text-gray-700 hover:bg-gray-200/80 font-bold bg-white/50"
                >
                  &gt;
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPerfMonthDate(new Date());
                    setSelectedPerfDay(new Date());
                  }}
                  className="text-xs text-[#CC9630] font-extrabold hover:bg-amber-50 rounded-lg ml-1"
                >
                  Today
                </Button>
              </div>

              {/* Legend */}
              <div className="flex items-center gap-3.5 text-xs font-bold text-gray-600 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-emerald-500 inline-block shadow-xs"></span>
                  <span>Target Achieved (🟢)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-indigo-600 inline-block shadow-xs"></span>
                  <span>In Progress (⏳)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-amber-500 inline-block shadow-xs"></span>
                  <span>Complete (Due) (🟠)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-rose-500 inline-block shadow-xs"></span>
                  <span>Target Pending (🔴)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-blue-600 inline-block shadow-xs"></span>
                  <span>Task Assigned (🔵)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white font-black text-[10px] shadow-xs">P</span>
                  <span>Present</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white font-black text-[10px] shadow-xs">AB</span>
                  <span>Absent</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.2 rounded bg-amber-500 text-white font-black text-[10px] shadow-xs">HL</span>
                  <span>Half Day Leave</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.2 rounded bg-purple-600 text-white font-bold text-[10px] shadow-xs">HOLIDAY</span>
                  <span>Holiday / Sunday</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-gray-300 inline-block"></span>
                  <span>No Target</span>
                </div>
              </div>
            </div>

            {/* Monthly KPI Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-3 shrink-0">
              {/* 1. Total Assigned */}
              <div 
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.45)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' }}
                className="p-3 rounded-2xl border border-white/60 shadow-xs flex items-center gap-3 transition-transform hover:scale-[1.02]"
              >
                <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-700 flex items-center justify-center font-black shrink-0">
                  <ClipboardList className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-gray-500 uppercase tracking-wider truncate">Total Assigned</div>
                  <div className="text-lg font-black text-gray-900 leading-tight">
                    {monthStats.total} <span className="text-xs font-semibold text-gray-500">Tasks</span>
                  </div>
                </div>
              </div>

              {/* 2. Completed (On-Time) */}
              <div 
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.45)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' }}
                className="p-3 rounded-2xl border border-white/60 shadow-xs flex items-center gap-3 transition-transform hover:scale-[1.02]"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-700 flex items-center justify-center font-black shrink-0">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider truncate">Completed (On-time)</div>
                  <div className="text-lg font-black text-emerald-700 leading-tight">
                    {monthStats.completedOnTime} <span className="text-xs font-semibold text-emerald-600">Tasks</span>
                  </div>
                </div>
              </div>

              {/* 3. In Progress */}
              <div 
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.45)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' }}
                className="p-3 rounded-2xl border border-white/60 shadow-xs flex items-center gap-3 transition-transform hover:scale-[1.02]"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-700 flex items-center justify-center font-black shrink-0">
                  <Clock className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider truncate">In Progress</div>
                  <div className="text-lg font-black text-indigo-700 leading-tight">
                    {monthStats.inProgress} <span className="text-xs font-semibold text-indigo-600">Tasks</span>
                  </div>
                </div>
              </div>

              {/* 4. Complete (Due) */}
              <div 
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.45)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' }}
                className="p-3 rounded-2xl border border-white/60 shadow-xs flex items-center gap-3 transition-transform hover:scale-[1.02]"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-700 flex items-center justify-center font-black shrink-0">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-amber-700 uppercase tracking-wider truncate">Complete (Due)</div>
                  <div className="text-lg font-black text-amber-700 leading-tight">
                    {monthStats.completedLate} <span className="text-xs font-semibold text-amber-600">Tasks</span>
                  </div>
                </div>
              </div>

              {/* 5. Pending (Overdue) */}
              <div 
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.45)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' }}
                className="p-3 rounded-2xl border border-white/60 shadow-xs flex items-center gap-3 transition-transform hover:scale-[1.02]"
              >
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-700 flex items-center justify-center font-black shrink-0">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-rose-700 uppercase tracking-wider truncate">Pending (Overdue)</div>
                  <div className="text-lg font-black text-rose-700 leading-tight">
                    {monthStats.pendingOverdue} <span className="text-xs font-semibold text-rose-600">Tasks</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Split Main Content Area */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 min-h-0 overflow-y-auto pr-1 pb-1">
              
              {/* LEFT SIDE: CALENDAR GRID (7 Columns) */}
              <div 
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.35)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)' }}
                className="lg:col-span-7 flex flex-col border border-white/60 rounded-2xl overflow-hidden shadow-sm h-full"
              >
                {/* Days of Week Header */}
                <div 
                  style={{ backgroundColor: 'rgba(255, 255, 255, 0.45)' }}
                  className="grid grid-cols-7 border-b border-white/50 text-center py-2.5 text-xs font-black text-gray-800 tracking-wider shrink-0"
                >
                  <div>MON</div>
                  <div>TUE</div>
                  <div>WED</div>
                  <div>THU</div>
                  <div>FRI</div>
                  <div>SAT</div>
                  <div>SUN</div>
                </div>

                {/* Month Days Grid */}
                <div className="grid grid-cols-7 divide-x divide-y divide-white/50 bg-transparent flex-1">
                  {calendarGridDays.map((item, idx) => {
                    const perf = getDayPerformance(selectedPerfUserId, item.date);
                    const isSelected = format(item.date, 'yyyy-MM-dd') === format(selectedPerfDay, 'yyyy-MM-dd');
                    const isToday = format(item.date, 'yyyy-MM-dd') === format(new Date(), 'yyyy-MM-dd');
                    const itemDateStr = format(item.date, 'yyyy-MM-dd');
                    const todayStr = format(new Date(), 'yyyy-MM-dd');
                    const isDayFuture = itemDateStr > todayStr;

                    return (
                      <div
                        key={idx}
                        onClick={() => setSelectedPerfDay(item.date)}
                        style={{
                          backgroundColor: isSelected
                            ? 'rgba(251, 191, 36, 0.35)'
                            : perf.isAbsent
                              ? 'rgba(244, 63, 94, 0.15)'
                              : perf.isOffDay
                                ? 'rgba(168, 85, 247, 0.12)'
                                : perf.isHalfDay
                                  ? 'rgba(245, 158, 11, 0.15)'
                                  : perf.isFutureAssigned
                                    ? 'rgba(59, 130, 246, 0.15)'
                                    : perf.pendingTasksCount > 0
                                      ? 'rgba(244, 63, 94, 0.12)'
                                      : perf.isInProgress
                                        ? 'rgba(99, 102, 241, 0.12)'
                                        : perf.isCompletedLate
                                          ? 'rgba(245, 158, 11, 0.12)'
                                          : perf.isAchieved
                                            ? 'rgba(16, 185, 129, 0.12)'
                                            : !item.isCurrentMonth
                                              ? 'rgba(255, 255, 255, 0.15)'
                                              : 'rgba(255, 255, 255, 0.25)',
                          backdropFilter: isSelected ? 'blur(8px)' : undefined
                        }}
                        className={cn(
                          "p-2 flex flex-col justify-between cursor-pointer transition-all hover:bg-amber-400/30 relative min-h-[72px]",
                          !item.isCurrentMonth && "text-gray-500/60 opacity-50",
                          isSelected && "ring-2 ring-[#CC9630] z-10 rounded-lg shadow-sm"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className={cn(
                            "text-xs font-bold px-1.5 py-0.5 rounded-md",
                            isToday ? "bg-[#CC9630] text-white font-black" : item.isCurrentMonth ? "text-gray-900" : "text-gray-400"
                          )}>
                            {format(item.date, 'd')}
                          </span>
                          {!isDayFuture && perf.userAtt === 'P' && (
                            <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black shadow-2xs flex items-center gap-0.5 bg-emerald-500 text-white shrink-0" title="Present (P)">
                              <Check className="h-2 w-2 stroke-[3]" />
                              <span>P</span>
                            </span>
                          )}
                        </div>

                        {/* Status Circle / AB / HL / P / Assigned Badge */}
                        <div className="flex items-center justify-center my-1">
                          {perf.isAbsent ? (
                            <div className="flex items-center justify-center px-2 py-0.5 rounded-md bg-rose-600 text-white font-black text-xs shadow-md transition-transform hover:scale-110" title="Absent (AB)">
                              AB
                            </div>
                          ) : perf.isOffDay ? (
                            <div className="flex items-center justify-center px-1.5 py-0.5 rounded-md bg-purple-600 text-white font-bold text-[10px] shadow-sm tracking-tight" title={perf.offLabel || 'Weekly Off / Holiday'}>
                              HOLIDAY
                            </div>
                          ) : perf.isHalfDay ? (
                            <div className="flex items-center justify-center gap-1">
                              <div className="flex items-center justify-center px-1.5 py-0.5 rounded-md bg-amber-500 text-white font-black text-xs shadow-md transition-transform hover:scale-110" title="Half Day Leave (HL)">
                                HL
                              </div>
                              {perf.isFutureAssigned ? (
                                <div className="flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white shadow-sm font-black text-[10px]" title={`${perf.totalAssignedTasks} Task${perf.totalAssignedTasks > 1 ? 's' : ''} Assigned`}>
                                  {perf.totalAssignedTasks}
                                </div>
                              ) : perf.hasTargets && (
                                perf.pendingTasksCount > 0 ? (
                                  <div className="flex items-center justify-center w-5 h-5 rounded-full bg-rose-500 text-white shadow-sm font-black text-[10px]" title="Target Pending / Overdue">
                                    !
                                  </div>
                                ) : perf.isInProgress ? (
                                  <div className="flex items-center justify-center w-5 h-5 rounded-full bg-indigo-600 text-white shadow-sm font-black text-[10px]" title="Task In Progress">
                                    ⏳
                                  </div>
                                ) : perf.isCompletedLate ? (
                                  <div className="flex items-center justify-center w-5 h-5 rounded-full bg-amber-500 text-white shadow-sm font-black text-[10px]" title="Complete (Due)">
                                    ⚠️
                                  </div>
                                ) : perf.isAchieved ? (
                                  <div className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500 text-white shadow-sm font-black text-[10px]" title="Target Achieved">
                                    ✓
                                  </div>
                                ) : null
                              )}
                            </div>
                          ) : (!isDayFuture && perf.userAtt === 'P') ? (
                            <div className="flex items-center justify-center gap-1">
                              <div className="flex items-center justify-center px-1.5 py-0.5 rounded-md bg-emerald-600 text-white font-black text-xs shadow-md transition-transform hover:scale-110" title="Present (P)">
                                P
                              </div>
                              {perf.isFutureAssigned ? (
                                <div className="flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white shadow-sm font-black text-[10px]" title={`${perf.totalAssignedTasks} Task${perf.totalAssignedTasks > 1 ? 's' : ''} Assigned`}>
                                  {perf.totalAssignedTasks}
                                </div>
                              ) : perf.hasTargets ? (
                                perf.pendingTasksCount > 0 ? (
                                  <div className="flex items-center justify-center w-5 h-5 rounded-full bg-rose-500 text-white shadow-md font-black text-xs transition-transform hover:scale-110" title="Target Pending / Overdue">
                                    !
                                  </div>
                                ) : perf.isInProgress ? (
                                  <div className="flex items-center justify-center w-5 h-5 rounded-full bg-indigo-600 text-white shadow-md font-black text-[10px] transition-transform hover:scale-110" title="Task In Progress">
                                    ⏳
                                  </div>
                                ) : perf.isCompletedLate ? (
                                  <div className="flex items-center justify-center w-5 h-5 rounded-full bg-amber-500 text-white shadow-md font-black text-[10px] transition-transform hover:scale-110" title="Complete (Due)">
                                    ⚠️
                                  </div>
                                ) : perf.isAchieved ? (
                                  <div className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500 text-white shadow-md font-black text-xs transition-transform hover:scale-110" title="Target Achieved">
                                    ✓
                                  </div>
                                ) : (
                                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" title="Present (No Targets)"></div>
                                )
                              ) : (
                                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" title="Present (No Targets)"></div>
                              )}
                            </div>
                          ) : perf.isFutureAssigned ? (
                            <div className="flex items-center justify-center w-7 h-7 rounded-full bg-blue-600 text-white shadow-md font-black text-xs transition-transform hover:scale-110" title={`${perf.totalAssignedTasks} Task${perf.totalAssignedTasks > 1 ? 's' : ''} Assigned`}>
                              {perf.totalAssignedTasks}
                            </div>
                          ) : perf.hasTargets ? (
                            perf.pendingTasksCount > 0 ? (
                              <div className="flex items-center justify-center w-7 h-7 rounded-full bg-rose-500 text-white shadow-md font-black text-xs transition-transform hover:scale-110" title="Target Pending / Overdue">
                                !
                              </div>
                            ) : perf.isInProgress ? (
                              <div className="flex items-center justify-center w-7 h-7 rounded-full bg-indigo-600 text-white shadow-md font-black text-xs transition-transform hover:scale-110" title="Task In Progress">
                                ⏳
                              </div>
                            ) : perf.isCompletedLate ? (
                              <div className="flex items-center justify-center w-7 h-7 rounded-full bg-amber-500 text-white shadow-md font-black text-xs transition-transform hover:scale-110" title="Complete (Due)">
                                ⚠️
                              </div>
                            ) : perf.isAchieved ? (
                              <div className="flex items-center justify-center w-7 h-7 rounded-full bg-emerald-500 text-white shadow-md font-black text-xs transition-transform hover:scale-110" title="Target Achieved">
                                ✓
                              </div>
                            ) : (
                              <div className="w-2.5 h-2.5 rounded-full bg-gray-400/50" title="No Target"></div>
                            )
                          ) : (
                            <div className="w-2.5 h-2.5 rounded-full bg-gray-400/50" title="No Target"></div>
                          )}
                        </div>

                        {/* Label */}
                        <div className="text-[10px] text-center font-bold truncate">
                          {perf.isAbsent ? (
                            <span className="text-rose-600 font-black">Absent (AB)</span>
                          ) : perf.isOffDay ? (
                            <span className="text-purple-700 font-bold truncate">🏖️ {perf.offLabel || 'Holiday'}</span>
                          ) : perf.isHalfDay ? (
                            perf.isFutureAssigned ? (
                              <span className="text-blue-700 font-black">
                                {perf.totalAssignedTasks} Task{perf.totalAssignedTasks > 1 ? 's' : ''} Assigned (HL)
                              </span>
                            ) : perf.hasTargets ? (
                              perf.pendingTasksCount > 0 ? (
                                <span className="text-rose-800 font-black">
                                  {perf.pendingTasksCount} Task{perf.pendingTasksCount > 1 ? 's' : ''} Pend (HL)
                                </span>
                              ) : perf.isInProgress ? (
                                <span className="text-indigo-800 font-black">
                                  {perf.inProgressCount > 0 ? `${perf.inProgressCount} In Progress (HL)` : 'In Progress (HL)'}
                                </span>
                              ) : perf.isCompletedLate ? (
                                <span className="text-amber-800 font-black">
                                  Complete (Due) (HL)
                                </span>
                              ) : perf.isAchieved ? (
                                <span className="text-emerald-800 font-black">
                                  {perf.completedTasksCount > 0
                                    ? `${perf.completedTasksCount} Task${perf.completedTasksCount > 1 ? 's' : ''} Achieved (HL)`
                                    : perf.workingTimeSeconds > 0
                                      ? `${perf.formattedWorkingTime} Worked (HL)`
                                      : 'Achieved (HL)'}
                                </span>
                              ) : (
                                <span className="text-amber-600 font-black">Half Day (HL)</span>
                              )
                            ) : (
                              <span className="text-amber-600 font-black">Half Day (HL)</span>
                            )
                          ) : perf.isFutureAssigned ? (
                            <span className="text-blue-700 font-black">
                              {perf.totalAssignedTasks} Task{perf.totalAssignedTasks > 1 ? 's' : ''} Assigned
                            </span>
                          ) : perf.hasTargets ? (
                            perf.pendingTasksCount > 0 ? (
                              <span className="text-rose-800 font-black">
                                {perf.pendingTasksCount} Task{perf.pendingTasksCount > 1 ? 's' : ''} Pending
                              </span>
                            ) : perf.isInProgress ? (
                              <span className="text-indigo-800 font-black">
                                {perf.inProgressCount > 0 ? `${perf.inProgressCount} In Progress` : 'In Progress'}
                              </span>
                            ) : perf.isCompletedLate ? (
                              <span className="text-amber-800 font-black">
                                Complete (Due)
                              </span>
                            ) : perf.isAchieved ? (
                              <span className="text-emerald-800 font-black">
                                {perf.completedTasksCount > 0
                                  ? `${perf.completedTasksCount} Task${perf.completedTasksCount > 1 ? 's' : ''} Achieved`
                                  : perf.workingTimeSeconds > 0
                                    ? `${perf.formattedWorkingTime} Worked`
                                    : 'Achieved'}
                              </span>
                            ) : (
                              <span className="text-gray-400/70 font-normal">-</span>
                            )
                          ) : (
                            <span className="text-gray-400/70 font-normal">-</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* RIGHT SIDE: PERFORMANCE DETAILS PANEL (5 Columns) */}
              <div className="lg:col-span-5 flex flex-col h-full">
                {selectedPerfDay ? (
                  <div className="p-6 bg-slate-900/60 backdrop-blur-2xl text-white rounded-2xl shadow-2xl border border-white/10 flex flex-col h-full overflow-y-auto">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10 shrink-0">
                      <div className="flex items-center gap-3">
                        <Calendar className="h-5 w-5 text-[#D4AF37]" />
                        <h4 className="font-extrabold text-lg text-white">
                          Details: {format(selectedPerfDay, 'EEEE, dd MMM yyyy')}
                        </h4>
                      </div>
                      <div className="flex items-center gap-2">
                        {selectedPerfUserId && selectedPerfDay && (() => {
                          const targetDayStr = format(selectedPerfDay, 'yyyy-MM-dd');
                          const todayStr = format(new Date(), 'yyyy-MM-dd');
                          if (targetDayStr > todayStr) return null; // No attendance badge on future dates
                          const att = getAttendance(selectedPerfUserId, targetDayStr);
                          if (att === 'AB') {
                            return (
                              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                                Absent (AB)
                              </span>
                            );
                          }
                          if (att === 'HL') {
                            return (
                              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                Half Day (HL)
                              </span>
                            );
                          }
                          if (att === 'OFF') {
                            return (
                              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                                🏖️ Holiday / Sunday Off
                              </span>
                            );
                          }
                          if (att === 'P') {
                            return (
                              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                Present (P)
                              </span>
                            );
                          }
                          return null;
                        })()}
                        <div className="text-xs font-bold px-3 py-1 rounded-full bg-slate-800/60 border border-white/10 text-slate-300">
                          {teamMembers.find((m: any) => m.id === selectedPerfUserId)?.name || 'Selected Member'}
                        </div>
                      </div>
                    </div>

                    {/* Breakdown Body */}
                    {(() => {
                      const perf = getDayPerformance(selectedPerfUserId, selectedPerfDay);
                      if (perf.isAbsent) {
                        return (
                          <div className="py-12 text-center text-rose-300 font-medium text-sm flex flex-col items-center justify-center gap-2 flex-1">
                            <div className="w-12 h-12 rounded-2xl bg-rose-600 text-white flex items-center justify-center font-black text-xl shadow-lg mb-1">
                              AB
                            </div>
                            <h5 className="font-extrabold text-lg text-rose-300">Member Marked Absent (AB) 🛑</h5>
                            <p className="text-xs text-rose-200/80 max-w-xs text-center">
                              Targets & task expectations for this date are waived because the team member was marked absent.
                            </p>
                          </div>
                        );
                      }

                      if (perf.isOffDay) {
                        return (
                          <div className="py-12 text-center text-purple-300 font-medium text-sm flex flex-col items-center justify-center gap-2 flex-1">
                            <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white flex items-center justify-center font-black text-xl shadow-lg mb-1">
                              🏖️
                            </div>
                            <h5 className="font-extrabold text-lg text-purple-300">{perf.offLabel || 'Weekly Off / Holiday'}</h5>
                            <p className="text-xs text-purple-200/80 max-w-xs text-center">
                              Office is closed on Sundays and official holidays. No task assignments or attendance required.
                            </p>
                          </div>
                        );
                      }

                      if (perf.isHalfDay && !perf.hasTargets) {
                        return (
                          <div className="py-12 text-center text-amber-300 font-medium text-sm flex flex-col items-center justify-center gap-2 flex-1">
                            <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center font-black text-xl shadow-lg mb-1">
                              HL
                            </div>
                            <h5 className="font-extrabold text-lg text-amber-300">Member on Half Day Leave (HL) 🌤️</h5>
                            <p className="text-xs text-amber-200/80 max-w-xs text-center">
                              No targets or tasks were assigned for this half-day shift.
                            </p>
                          </div>
                        );
                      }

                      if (!perf.hasTargets) {
                        return (
                          <div className="py-12 text-center text-slate-400 font-medium text-sm flex flex-col items-center justify-center gap-2 flex-1">
                            <AlertCircle className="h-10 w-10 text-slate-500 mb-1" />
                            No targets or tasks were assigned for this specific date.
                          </div>
                        );
                      }

                      return (
                        <div className="mt-4 flex flex-col gap-4 flex-1">
                          {/* Half Day Notification Banner */}
                          {perf.isHalfDay && (
                            <div className="p-3.5 rounded-xl bg-amber-950/60 backdrop-blur-md border border-amber-500/40 text-amber-200 flex items-center justify-between">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center font-black text-xs shadow-xs">
                                  HL
                                </div>
                                <div>
                                  <h5 className="font-extrabold text-xs text-amber-300">Member on Half Day Leave (HL) 🌤️</h5>
                                  <p className="text-[11px] text-amber-200/80">Task performance for assigned half-day shift</p>
                                </div>
                              </div>
                              <span className={cn(
                                "text-xs font-bold px-2.5 py-1 rounded-md",
                                perf.isAchieved ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40" : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                              )}>
                                {perf.isAchieved ? '✓ Target Achieved' : '⚠️ Target Pending'}
                              </span>
                            </div>
                          )}

                          {/* Overall Status Banner */}
                          {perf.isFutureAssigned ? (
                            <div className="p-4 rounded-xl bg-blue-950/60 backdrop-blur-md border border-blue-500/40 text-blue-200 flex items-center gap-3">
                              <Clock className="h-6 w-6 text-blue-400 flex-shrink-0" />
                              <div>
                                <h5 className="font-extrabold text-base text-blue-300">Upcoming Tasks Assigned 📋</h5>
                                <p className="text-xs text-blue-200/80">
                                  {perf.totalAssignedTasks} task{perf.totalAssignedTasks > 1 ? 's' : ''} assigned / scheduled for this date.
                                </p>
                              </div>
                            </div>
                          ) : perf.pendingTasksCount > 0 ? (
                            <div className="p-4 rounded-xl bg-rose-950/60 backdrop-blur-md border border-rose-500/40 text-rose-200 flex items-center gap-3">
                              <AlertCircle className="h-6 w-6 text-rose-400 flex-shrink-0" />
                              <div>
                                <h5 className="font-extrabold text-base text-rose-300">Target Incomplete / Pending ⚠️</h5>
                                <p className="text-xs text-rose-200/80">
                                  {perf.pendingTasksCount} task{perf.pendingTasksCount > 1 ? 's are' : ' is'} overdue past scheduled deadline.
                                </p>
                              </div>
                            </div>
                          ) : perf.isInProgress ? (
                            <div className="p-4 rounded-xl bg-indigo-950/60 backdrop-blur-md border border-indigo-500/40 text-indigo-200 flex items-center gap-3">
                              <Clock className="h-6 w-6 text-indigo-400 flex-shrink-0" />
                              <div>
                                <h5 className="font-extrabold text-base text-indigo-300">Task In Progress ⏳</h5>
                                <p className="text-xs text-indigo-200/80">
                                  {perf.inProgressCount} task{perf.inProgressCount > 1 ? 's are' : ' is'} actively running within scheduled deadline.
                                </p>
                              </div>
                            </div>
                          ) : perf.isCompletedLate ? (
                            <div className="p-4 rounded-xl bg-amber-950/60 backdrop-blur-md border border-amber-500/40 text-amber-200 flex items-center gap-3">
                              <AlertTriangle className="h-6 w-6 text-amber-400 flex-shrink-0" />
                              <div>
                                <h5 className="font-extrabold text-base text-amber-300">Complete (Due) ⚠️</h5>
                                <p className="text-xs text-amber-200/80">
                                  Tasks assigned for this schedule were completed after the due date.
                                </p>
                              </div>
                            </div>
                          ) : perf.isAchieved ? (
                            <div className="p-4 rounded-xl bg-emerald-950/60 backdrop-blur-md border border-emerald-500/40 text-emerald-200 flex items-center gap-3">
                              <CheckCircle2 className="h-6 w-6 text-emerald-400 flex-shrink-0" />
                              <div>
                                <h5 className="font-extrabold text-base text-emerald-300">Target Fully Achieved! 🎉</h5>
                                <p className="text-xs text-emerald-200/80">All targets assigned for this date were met.</p>
                              </div>
                            </div>
                          ) : (
                            <div className="p-4 rounded-xl bg-slate-800/60 backdrop-blur-md border border-slate-700/60 text-slate-200 flex items-center gap-3">
                              <Clock className="h-6 w-6 text-slate-400 flex-shrink-0" />
                              <div>
                                <h5 className="font-extrabold text-base text-slate-300">No Target Pending</h5>
                                <p className="text-xs text-slate-400">Regular working day record.</p>
                              </div>
                            </div>
                          )}

                          {/* Detailed Metrics Grid */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Working Time */}
                            <div className="bg-slate-800/60 backdrop-blur-md border border-slate-700/60 p-4 rounded-xl flex flex-col justify-between">
                              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                                <span className="flex items-center gap-1.5">
                                  <Clock className="h-3.5 w-3.5 text-[#D4AF37]" /> WORKING TIME
                                </span>
                                {(() => {
                                  const attRec = attendanceDetails[`${selectedPerfUserId}_${format(selectedPerfDay, 'yyyy-MM-dd')}`];
                                  if (attRec?.checkInTime) {
                                    return (
                                      <span className="text-[10px] text-emerald-400 font-medium">
                                        In: {format(new Date(attRec.checkInTime), 'hh:mm a')}
                                        {attRec.checkOutTime ? ` • Out: ${format(new Date(attRec.checkOutTime), 'hh:mm a')}` : ' • Active'}
                                      </span>
                                    );
                                  }
                                  return null;
                                })()}
                              </div>
                              <div className="flex items-baseline justify-between mt-3">
                                <span className="text-lg font-black text-white">{perf.formattedWorkingTime}</span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300">
                                  {(perf.workingTimeSeconds || 0) > 0 ? 'Active Work' : 'No Activity'}
                                </span>
                              </div>
                            </div>

                            {/* Video Target & Deliverables Card */}
                            {perf.videoTarget > 0 && (
                              <div className="bg-slate-800/60 backdrop-blur-md border border-slate-700/60 p-4 rounded-xl flex flex-col justify-between sm:col-span-2">
                                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                                  <span>🎥 VIDEO TARGET & DELIVERABLES</span>
                                  <span className={cn(
                                    "text-xs font-bold px-2.5 py-1 rounded-md",
                                    perf.videoPending === 0 ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                                  )}>
                                    {perf.videoPending === 0 ? 'Completed' : `⚠️ ${perf.videoPending} Pending`}
                                  </span>
                                </div>
                                <div className="mt-2.5 flex items-baseline justify-between">
                                  <span className="text-2xl font-black text-white">{perf.videoAchieved} / {perf.videoTarget}</span>
                                  <span className="text-xs text-slate-300 font-semibold">Total Videos</span>
                                </div>
                                <div className="mt-3 pt-2.5 border-t border-slate-700/50 grid grid-cols-2 gap-2 text-xs">
                                  <div className="bg-slate-900/60 p-2.5 rounded-xl border border-slate-700/50">
                                    <div className="text-[11px] font-bold text-blue-400 uppercase">Short Videos</div>
                                    <div className="font-extrabold text-base text-white mt-0.5">
                                      {perf.videoShortAchieved} / {perf.videoShortTarget}
                                    </div>
                                    <div className="text-[10px] font-semibold text-slate-400 mt-0.5">
                                      {perf.videoShortPending > 0 ? `⚠️ ${perf.videoShortPending} Pending` : '✓ All Done'}
                                    </div>
                                  </div>
                                  <div className="bg-slate-900/60 p-2.5 rounded-xl border border-slate-700/50">
                                    <div className="text-[11px] font-bold text-indigo-400 uppercase">Long Videos</div>
                                    <div className="font-extrabold text-base text-white mt-0.5">
                                      {perf.videoLongAchieved} / {perf.videoLongTarget}
                                    </div>
                                    <div className="text-[10px] font-semibold text-slate-400 mt-0.5">
                                      {perf.videoLongPending > 0 ? `⚠️ ${perf.videoLongPending} Pending` : '✓ All Done'}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Graphics & Creative Deliverables Card */}
                            {perf.creativeTarget > 0 && (
                              <div className="bg-slate-800/60 backdrop-blur-md border border-slate-700/60 p-4 rounded-xl flex flex-col justify-between sm:col-span-2">
                                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                                  <span>🎨 GRAPHICS & CREATIVES TARGET</span>
                                  <span className={cn(
                                    "text-xs font-bold px-2.5 py-1 rounded-md",
                                    perf.creativePending === 0 ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                                  )}>
                                    {perf.creativePending === 0 ? 'Completed' : `⚠️ ${perf.creativePending} Pending`}
                                  </span>
                                </div>
                                <div className="mt-2.5 flex items-baseline justify-between">
                                  <span className="text-2xl font-black text-white">{perf.creativeAchieved} / {perf.creativeTarget}</span>
                                  <span className="text-xs text-slate-300 font-semibold">Total Creatives</span>
                                </div>
                                {(perf.creativePostTarget > 0 || perf.creativeCarouselTarget > 0 || perf.creativeThumbnailTarget > 0 || perf.creativeBannerTarget > 0) && (
                                  <div className="mt-3 pt-2.5 border-t border-slate-700/50 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                                    <div className="bg-slate-900/60 p-2 rounded-xl border border-slate-700/50 text-center">
                                      <div className="text-[10px] font-bold text-blue-400 uppercase">Post</div>
                                      <div className="font-extrabold text-sm text-white mt-0.5">
                                        {perf.creativePostAchieved} / {perf.creativePostTarget}
                                      </div>
                                      <div className="text-[10px] font-semibold text-slate-400 mt-0.5">
                                        {perf.creativePostPending > 0 ? `⚠️ ${perf.creativePostPending} Pend` : '✓ Done'}
                                      </div>
                                    </div>
                                    <div className="bg-slate-900/60 p-2 rounded-xl border border-slate-700/50 text-center">
                                      <div className="text-[10px] font-bold text-purple-400 uppercase">Carousel</div>
                                      <div className="font-extrabold text-sm text-white mt-0.5">
                                        {perf.creativeCarouselAchieved} / {perf.creativeCarouselTarget}
                                      </div>
                                      <div className="text-[10px] font-semibold text-slate-400 mt-0.5">
                                        {perf.creativeCarouselPending > 0 ? `⚠️ ${perf.creativeCarouselPending} Pend` : '✓ Done'}
                                      </div>
                                    </div>
                                    <div className="bg-slate-900/60 p-2 rounded-xl border border-slate-700/50 text-center">
                                      <div className="text-[10px] font-bold text-indigo-400 uppercase">Thumbnail</div>
                                      <div className="font-extrabold text-sm text-white mt-0.5">
                                        {perf.creativeThumbnailAchieved} / {perf.creativeThumbnailTarget}
                                      </div>
                                      <div className="text-[10px] font-semibold text-slate-400 mt-0.5">
                                        {perf.creativeThumbnailPending > 0 ? `⚠️ ${perf.creativeThumbnailPending} Pend` : '✓ Done'}
                                      </div>
                                    </div>
                                    <div className="bg-slate-900/60 p-2 rounded-xl border border-slate-700/50 text-center">
                                      <div className="text-[10px] font-bold text-rose-400 uppercase">Banner</div>
                                      <div className="font-extrabold text-sm text-white mt-0.5">
                                        {perf.creativeBannerAchieved} / {perf.creativeBannerTarget}
                                      </div>
                                      <div className="text-[10px] font-semibold text-slate-400 mt-0.5">
                                        {perf.creativeBannerPending > 0 ? `⚠️ ${perf.creativeBannerPending} Pend` : '✓ Done'}
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Calls (Sales) */}
                            {(perf.callTarget > 0 || perf.callAchieved > 0) && (
                              <div className="bg-slate-800/60 backdrop-blur-md border border-slate-700/60 p-4 rounded-xl flex flex-col justify-between">
                                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">CALL REACHED</div>
                                <div className="flex items-baseline justify-between mt-3">
                                  <span className="text-xl font-black text-white">
                                    {perf.callTarget > 0 ? `${perf.callAchieved} / ${perf.callTarget}` : perf.callAchieved}
                                  </span>
                                  {perf.callTarget > 0 ? (
                                    <span className={cn(
                                      "text-xs font-bold px-2.5 py-1 rounded-md",
                                      perf.callPending === 0 ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                                    )}>
                                      {perf.callPending === 0 ? 'Completed' : `⚠️ ${perf.callPending} Pending`}
                                    </span>
                                  ) : (
                                    <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-blue-500/20 text-blue-300">
                                      Total Reached
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* Amount (Sales) */}
                            {(perf.amountTarget > 0 || perf.amountAchieved > 0) && (
                              <div className="bg-slate-800/60 backdrop-blur-md border border-slate-700/60 p-4 rounded-xl flex flex-col justify-between">
                                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">AMOUNT RECEIVED</div>
                                <div className="flex items-baseline justify-between mt-3">
                                  <span className="text-lg font-black text-white">
                                    {perf.amountTarget > 0
                                      ? `₹${perf.amountAchieved.toLocaleString('en-IN')} / ₹${perf.amountTarget.toLocaleString('en-IN')}`
                                      : `₹${perf.amountAchieved.toLocaleString('en-IN')}`}
                                  </span>
                                  {perf.amountTarget > 0 ? (
                                    <span className={cn(
                                      "text-xs font-bold px-2.5 py-1 rounded-md",
                                      perf.amountPending === 0 ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                                    )}>
                                      {perf.amountPending === 0 ? 'Completed' : `⚠️ ₹${perf.amountPending.toLocaleString('en-IN')} Pending`}
                                    </span>
                                  ) : (
                                    <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-emerald-500/20 text-emerald-300">
                                      Received
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* Tasks */}
                            {perf.dayTasks.length > 0 && (
                              <div className="bg-slate-800/60 backdrop-blur-md border border-slate-700/60 p-4 rounded-xl flex flex-col justify-between">
                                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">TASKS ASSIGNED</div>
                                <div className="flex items-baseline justify-between mt-3">
                                  <span className="text-lg font-black text-white">{perf.dayTasks.length} Assigned</span>
                                  <span className={cn(
                                    "text-xs font-bold px-2.5 py-1 rounded-md",
                                    perf.isFutureAssigned
                                      ? "bg-blue-500/20 text-blue-300 border border-blue-500/30"
                                      : perf.pendingTasksCount > 0
                                        ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                                        : perf.isInProgress
                                          ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                                          : perf.isCompletedLate
                                            ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                                            : "bg-emerald-500/20 text-emerald-300"
                                  )}>
                                    {perf.isFutureAssigned
                                      ? `${perf.totalAssignedTasks} Upcoming`
                                      : perf.pendingTasksCount > 0
                                        ? `⚠️ ${perf.pendingTasksCount} Overdue`
                                        : perf.isInProgress
                                          ? `⏳ ${perf.inProgressCount} In Progress`
                                          : perf.isCompletedLate
                                            ? `Complete (Due)`
                                            : 'All Completed'}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Day Tasks Breakdown: Task Type, Target Achieved, Remark */}
                          {perf.dayTasks.length > 0 && (
                            <div className="mt-3 bg-slate-800/70 backdrop-blur-md border border-slate-700/70 rounded-xl overflow-hidden shadow-md">
                              <div className="px-4 py-2.5 bg-slate-900/50 border-b border-slate-700/70 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <Target className="h-4 w-4 text-[#D4AF37]" />
                                  <span className="text-xs font-black text-white uppercase tracking-wider">
                                    Tasks & Remarks Breakdown
                                  </span>
                                </div>
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                                  {perf.dayTasks.length} {perf.dayTasks.length === 1 ? 'Task' : 'Tasks'}
                                </span>
                              </div>

                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs border-collapse">
                                  <thead>
                                    <tr className="border-b border-slate-700/60 bg-slate-900/60 text-slate-400 font-bold text-[10px] uppercase tracking-wider">
                                      <th className="py-2.5 px-3.5">Task Type</th>
                                      <th className="py-2.5 px-3.5 text-center">Target Achieved</th>
                                      {isSocialMediaDepartment && (
                                        <th className="py-2.5 px-3.5 text-center">Changes</th>
                                      )}
                                      <th className="py-2.5 px-3.5">Remark</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-700/50">
                                    {perf.dayTasks.map((t: any) => {
                                      const { taskType, taskName, forClient, brandName, changesCount } = parseTaskTitleDetails(t);
                                      const desc = t.description || '';
                                      
                                      const matchTarget = desc.match(/TARGET:(\d+)/);
                                      let targetNum = matchTarget ? parseInt(matchTarget[1], 10) : 0;

                                      const matchAch = desc.match(/ACHIEVED:(\d+)/);
                                      const matchCallAch = desc.match(/ACHIEVED_CALL:(\d+)/);
                                      const matchAmtAch = desc.match(/ACHIEVED_AMOUNT:(\d+)/);
                                      const shortAch = desc.match(/SHORT_ACHIEVED:(\d+)/);
                                      const longAch = desc.match(/LONG_ACHIEVED:(\d+)/);
                                      const postAch = desc.match(/POST_ACHIEVED:(\d+)/);
                                      const carouselAch = desc.match(/CAROUSEL_ACHIEVED:(\d+)/);
                                      const bannerAch = desc.match(/BANNER_ACHIEVED:(\d+)/);
                                      const thumbAch = desc.match(/THUMBNAIL_ACHIEVED:(\d+)/);

                                      const shortT = desc.match(/SHORT_TARGET:(\d+)/);
                                      const longT = desc.match(/LONG_TARGET:(\d+)/);
                                      const postT = desc.match(/POST_TARGET:(\d+)/);
                                      const carouselT = desc.match(/CAROUSEL_TARGET:(\d+)/);
                                      const bannerT = desc.match(/BANNER_TARGET:(\d+)/);
                                      const thumbT = desc.match(/THUMBNAIL_TARGET:(\d+)/);

                                      let achievedNum = matchAch ? parseInt(matchAch[1], 10) : 0;
                                      if (matchCallAch) {
                                        achievedNum = parseInt(matchCallAch[1], 10);
                                      } else if (matchAmtAch) {
                                        achievedNum = parseInt(matchAmtAch[1], 10);
                                      } else if (shortAch || longAch) {
                                        achievedNum = (shortAch ? parseInt(shortAch[1], 10) : 0) + (longAch ? parseInt(longAch[1], 10) : 0);
                                        const sT = shortT ? parseInt(shortT[1], 10) : 0;
                                        const lT = longT ? parseInt(longT[1], 10) : 0;
                                        if (targetNum === 0) targetNum = sT + lT;
                                      } else if (postAch || carouselAch || bannerAch || thumbAch) {
                                        achievedNum = (postAch ? parseInt(postAch[1], 10) : 0) + (carouselAch ? parseInt(carouselAch[1], 10) : 0) + (bannerAch ? parseInt(bannerAch[1], 10) : 0) + (thumbAch ? parseInt(thumbAch[1], 10) : 0);
                                        const pT = postT ? parseInt(postT[1], 10) : 0;
                                        const cT = carouselT ? parseInt(carouselT[1], 10) : 0;
                                        const bT = bannerT ? parseInt(bannerT[1], 10) : 0;
                                        const tT = thumbT ? parseInt(thumbT[1], 10) : 0;
                                        if (targetNum === 0) targetNum = pT + cT + bT + tT;
                                      }

                                      if ((t.status === 'COMPLETED' || t.status === 'VERIFIED') && achievedNum === 0 && targetNum > 0) {
                                        achievedNum = targetNum;
                                      }

                                      const descRemarkMatch = desc.match(/REMARK:([^|]+)/);
                                      const remarkText = (t.completionRemark || (descRemarkMatch ? descRemarkMatch[1].trim() : '')).trim();
                                      const displayTargetNum = targetNum > 0 ? targetNum : achievedNum;
                                      const hasNumericTarget = targetNum > 0 || achievedNum > 0;
                                      const isCompleted = t.status === 'COMPLETED' || t.status === 'VERIFIED';
                                      const taskChecklistItems = parseChecklistFromDesc(desc);
                                      const doneChecklistCount = taskChecklistItems.filter((it) => it.completed).length;

                                      return (
                                        <tr key={t.id} className="hover:bg-slate-700/30 transition-colors">
                                          {/* 1. Task Type */}
                                          <td className="py-3 px-3.5 align-middle min-w-[130px]">
                                            <div className="font-extrabold text-white text-xs">
                                              {taskType || 'General Task'}
                                            </div>
                                            {taskName && taskName !== taskType && (
                                              <div className="text-[11px] text-slate-300 font-medium truncate max-w-[170px]">
                                                {taskName}
                                              </div>
                                            )}
                                            {(forClient || brandName) && (
                                              <span className="text-[10px] text-[#D4AF37] font-semibold block mt-0.5">
                                                {forClient || brandName}
                                              </span>
                                            )}
                                            {taskChecklistItems.length > 0 && (
                                              <div className="mt-1.5 pt-1.5 border-t border-slate-700/60 space-y-1">
                                                <div className="text-[10px] font-bold text-amber-300">
                                                  Checklist: {doneChecklistCount}/{taskChecklistItems.length} Done
                                                </div>
                                                <ul className="space-y-0.5">
                                                  {taskChecklistItems.map((it) => (
                                                    <li key={it.id} className="text-[10px] leading-snug flex flex-wrap items-center gap-1">
                                                      {it.completed ? (
                                                        <>
                                                          <span className="text-emerald-400 font-semibold">✓ {it.text}</span>
                                                          <span className="text-emerald-300/90 font-medium">
                                                            — by {it.completedByName || t.assignedTo?.name || 'Member'}
                                                          </span>
                                                        </>
                                                      ) : (
                                                        <span className="text-slate-300">○ {it.text}</span>
                                                      )}
                                                    </li>
                                                  ))}
                                                </ul>
                                              </div>
                                            )}
                                          </td>

                                          {/* 2. Target Achieved */}
                                          <td className="py-3 px-3.5 align-middle text-center min-w-[130px]">
                                            {(() => {
                                              const todayStr = format(new Date(), 'yyyy-MM-dd');
                                              const selectedDateStr = format(selectedPerfDay, 'yyyy-MM-dd');
                                              const isPastDate = selectedDateStr < todayStr;
                                              const taskDueStr = t.dueDate ? format(new Date(t.dueDate), 'yyyy-MM-dd') : null;
                                              const compDate = t.completedAt ? new Date(t.completedAt) : (t.updatedAt ? new Date(t.updatedAt) : null);
                                              const compDateStr = compDate ? format(compDate, 'yyyy-MM-dd') : null;
                                              const isLate = Boolean(isCompleted && taskDueStr && compDate && format(compDate, 'yyyy-MM-dd') > taskDueStr);

                                              const details = parseTaskTitleDetails(t);
                                              const timelineType = details.timelineType || t.frequency;
                                              const isDaily = timelineType === 'DAILY' || t.frequency === 'DAILY' || (!t.dueDate);
                                              const isDoneOnDate = (isCompleted && compDateStr === selectedDateStr) || (isCompleted && selectedDateStr === todayStr);

                                              const isDailyMissed = isDaily && isPastDate && !isDoneOnDate;
                                              const isProjectOverdue = !isDaily && Boolean(!isCompleted && taskDueStr && todayStr > taskDueStr);
                                              const isOverdue = isDailyMissed || isProjectOverdue;

                                              const isSalesReportRow = isPermanentSalesTodayReportTask(t);
                                              if (isSalesReportRow) {
                                                const metrics = parseSalesTodayReportMetrics(t);
                                                if (metrics.isSaved) {
                                                  return (
                                                    <div className="flex flex-wrap items-center justify-center gap-1">
                                                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-200 font-bold text-[11px] border border-blue-500/30">
                                                        📞 {metrics.callReached.toLocaleString('en-IN')} Calls
                                                      </span>
                                                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-bold text-[11px] border border-emerald-500/30">
                                                        ₹{metrics.amountReached.toLocaleString('en-IN')}
                                                      </span>
                                                    </div>
                                                  );
                                                }
                                              }

                                              if (hasNumericTarget) {
                                                if (achievedNum >= displayTargetNum) {
                                                  return (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/20 text-emerald-300 font-bold text-xs border border-emerald-500/30 shadow-xs">
                                                      ✓ {achievedNum} / {displayTargetNum} Achieved
                                                    </span>
                                                  );
                                                }
                                                if (achievedNum > 0) {
                                                  return (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500/20 text-amber-300 font-bold text-xs border border-amber-500/30 shadow-xs">
                                                      ⚠️ {achievedNum} / {displayTargetNum}
                                                    </span>
                                                  );
                                                }
                                                if (!isOverdue) {
                                                  return (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-500/20 text-indigo-300 font-bold text-xs border border-indigo-500/30 shadow-xs">
                                                      ⏳ 0 / {displayTargetNum} In Progress
                                                    </span>
                                                  );
                                                }
                                                return (
                                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/20 text-rose-300 font-bold text-xs border border-rose-500/30 shadow-xs">
                                                    0 / {displayTargetNum} Pending (Overdue)
                                                  </span>
                                                );
                                              }

                                              if (isCompleted) {
                                                if (isLate) {
                                                  return (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500/20 text-amber-300 font-bold text-xs border border-amber-500/30 shadow-xs">
                                                      ⚠️ Complete (Due)
                                                    </span>
                                                  );
                                                }
                                                return (
                                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-300 font-semibold text-xs border border-emerald-500/20">
                                                    ✓ Completed
                                                  </span>
                                                );
                                              }

                                              if (!isOverdue) {
                                                return (
                                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-500/20 text-indigo-300 font-bold text-xs border border-indigo-500/30 shadow-xs">
                                                    ⏳ In Progress
                                                  </span>
                                                );
                                              }

                                              return (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/20 text-rose-300 font-bold text-xs border border-rose-500/30 shadow-xs">
                                                  ⚠️ Overdue Pending
                                                </span>
                                              );
                                            })()}
                                          </td>

                                          {isSocialMediaDepartment && (
                                            <td className="py-3 px-3.5 align-middle text-center whitespace-nowrap">
                                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-200 font-bold text-xs border border-amber-500/30">
                                                {changesCount}
                                              </span>
                                            </td>
                                          )}

                                          {/* 3. Remark */}
                                          <td className="py-3 px-3.5 align-middle min-w-[150px]">
                                            {remarkText ? (
                                              <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1.5 rounded-lg font-medium break-words leading-relaxed">
                                                💬 {remarkText}
                                              </div>
                                            ) : (
                                              <span className="text-xs text-slate-500 italic">No remark added</span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}

                          {/* Pending Items Specific List */}
                          {perf.pendingTasksCount > 0 && (
                            <div className="mt-2 p-4 bg-rose-950/40 border border-rose-800/60 rounded-xl text-xs flex-1">
                              <div className="font-black text-rose-300 mb-2.5 flex items-center gap-2 text-sm">
                                <AlertCircle className="h-4 w-4 text-rose-400" /> Pending Breakdown for this Date:
                              </div>
                              <ul className="list-disc list-inside space-y-2 text-rose-200">
                                {perf.videoPending > 0 && (
                                  <li className="font-semibold text-sm">
                                    <strong className="text-white">{perf.videoPending} Video(s) Pending</strong> out of {perf.videoTarget} target videos (Achieved: {perf.videoAchieved}).
                                    {(perf.videoShortTarget > 0 || perf.videoLongTarget > 0) && (
                                      <div className="text-xs text-blue-200 ml-4 mt-0.5">
                                        • Short: {perf.videoShortPending} Pending (Target: {perf.videoShortTarget}, Done: {perf.videoShortAchieved}) | Long: {perf.videoLongPending} Pending (Target: {perf.videoLongTarget}, Done: {perf.videoLongAchieved})
                                      </div>
                                    )}
                                  </li>
                                )}
                                {perf.creativePending > 0 && (
                                  <li className="font-semibold text-sm">
                                    <strong className="text-white">{perf.creativePending} Creative(s) Pending</strong> out of {perf.creativeTarget} target creatives (Achieved: {perf.creativeAchieved}).
                                    {(perf.creativePostTarget > 0 || perf.creativeCarouselTarget > 0 || perf.creativeThumbnailTarget > 0 || perf.creativeBannerTarget > 0) && (
                                      <div className="text-xs text-purple-200 ml-4 mt-0.5">
                                        • Post: {perf.creativePostPending} Pending | Carousel: {perf.creativeCarouselPending} Pending | Thumbnail: {perf.creativeThumbnailPending} Pending | Banner: {perf.creativeBannerPending} Pending
                                      </div>
                                    )}
                                  </li>
                                )}
                                {perf.callPending > 0 && (
                                  <li className="font-semibold text-sm">
                                    <strong className="text-white">{perf.callPending} Call(s) Pending</strong> out of {perf.callTarget} target calls (Achieved: {perf.callAchieved}).
                                  </li>
                                )}
                                {perf.amountPending > 0 && (
                                  <li className="font-semibold text-sm">
                                    <strong className="text-white">₹{perf.amountPending.toLocaleString('en-IN')} Amount Pending</strong> out of ₹{perf.amountTarget.toLocaleString('en-IN')} target amount (Achieved: ₹{perf.amountAchieved.toLocaleString('en-IN')}).
                                  </li>
                                )}
                                {perf.pendingTasksList.map((t: any) => (
                                  <li key={t.id} className="font-medium text-sm">
                                    Task Pending: <span className="text-white font-bold">{t.title}</span> ({t.priority} Priority)
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="p-6 bg-slate-900 text-white rounded-2xl shadow-xl border border-slate-800 flex items-center justify-center h-full text-slate-400 text-sm">
                    Click any date on the calendar to view performance details.
                  </div>
                )}
              </div>

            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* View Switcher: 1. Dashboard, 2. Team Performance */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={cn(
          "flex items-center gap-2 p-1.5 rounded-2xl w-fit transition-all",
          isSimple 
            ? "bg-white border border-[#E8E5DF] shadow-xs" 
            : isLuxury
              ? "bg-white/30 backdrop-blur-xl border border-white/60 shadow-lg"
              : "bg-white/40 backdrop-blur-xl border border-white/60 shadow-xs"
        )}>
          {/* 1. Dashboard Tab Button */}
          <button
            type="button"
            onClick={() => setDepartmentView('dashboard')}
            className={cn(
              "px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center gap-2 cursor-pointer select-none",
              departmentView === 'dashboard'
                ? (isSimple 
                    ? "bg-[#DE5B49] text-white shadow-xs" 
                    : isLuxury
                      ? "bg-gradient-to-r from-[#D8A738] to-[#BD8A20] text-white shadow-sm"
                      : "bg-[#CC9630] text-white shadow-sm")
                : "text-gray-600 hover:text-gray-900 hover:bg-black/5"
            )}
          >
            <LayoutDashboard className="h-4 w-4" />
            <span>Dashboard</span>
          </button>

          {/* 2. Team Performance Tab Button */}
          <button
            type="button"
            onClick={() => {
              setPerformanceNow(Date.now());
              setDepartmentView('team_performance');
            }}
            className={cn(
              "px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center gap-2 cursor-pointer select-none",
              departmentView === 'team_performance'
                ? (isSimple 
                    ? "bg-[#DE5B49] text-white shadow-xs" 
                    : isLuxury
                      ? "bg-gradient-to-r from-[#D8A738] to-[#BD8A20] text-white shadow-sm"
                      : "bg-[#CC9630] text-white shadow-sm")
                : "text-gray-600 hover:text-gray-900 hover:bg-black/5"
            )}
          >
            <Users className="h-4 w-4" />
            <span>Team Performance</span>
          </button>
        </div>

        <Button
          onClick={() => setPerfCalendarOpen(true)}
          className={cn(
            "h-9 font-bold shadow-sm px-3.5 text-xs rounded-xl flex items-center cursor-pointer",
            isSimple
              ? "bg-[#DE5B49] hover:bg-[#C84A35] text-white"
              : "bg-[#CC9630] hover:bg-[#B3832A] text-[#2A2B2E]"
          )}
        >
          <Calendar className={cn("mr-1.5 h-3.5 w-3.5", isSimple ? "text-white" : "text-[#2A2B2E]")} /> Show Performance on Calendar
        </Button>
      </div>

      {/* ===================== VIEW 1: DASHBOARD (2nd Image) ===================== */}
      {departmentView === 'dashboard' && (
        <div className="space-y-6 animate-in fade-in-50 duration-200">
          {/* KPIs Row */}
          {(() => {
        const kpiTasks = scopedTasks.filter((t: any) => {
          const isDeptTask = t.isSystem || t.title === 'Team Report' || t.title === 'Daily Meeting' || t.title?.toLowerCase().includes('meeting');
          if (isDeptTask) return false;
          if (!isTaskForModule(t, moduleFilter)) return false;
          if (!isTaskInDateFilter(t)) return false;
          if (selectedMemberId !== 'all') {
            const isAssigned = t.assignedTo?.id === selectedMemberId || t.assignedToId === selectedMemberId;
            if (!isAssigned) return false;
          }
          if (searchMember.trim()) {
            const query = searchMember.toLowerCase();
            const userName = t.assignedTo?.name?.toLowerCase() || '';
            if (!userName.includes(query)) return false;
          }
          return true;
        });

        const evaluatedKpiTasks = kpiTasks.map((t: any) => {
          const taskDetails = parseTaskTitleDetails(t);
          const eff = getEffectiveTaskForDateFilter(t, taskDetails.timelineType);
          return { t, taskDetails, eff };
        });

        const toDoCount = evaluatedKpiTasks.filter((item: any) => item.eff.status === 'ASSIGNED' || item.eff.status === 'PENDING').length;
        const inProgressCount = evaluatedKpiTasks.filter((item: any) => item.eff.status === 'IN_PROGRESS' || item.eff.status === 'IN_REVIEW' || item.eff.status === 'PAUSED').length;
        const completeCount = evaluatedKpiTasks.filter((item: any) => item.eff.status === 'COMPLETED' || item.eff.status === 'VERIFIED').length;
        const dueCount = evaluatedKpiTasks.filter((item: any) => checkTaskOverdue(item.t, item.taskDetails, item.eff)).length;

        const dueDisplayValue: string | number = dueCount;

        const openStatusInTeamPerformance = (nextStatus: string) => {
          setStatusFilter(nextStatus);
          setPerformanceNow(Date.now());
          setDepartmentView('team_performance');
        };

        return (
          <>
            <div className="grid gap-4 md:grid-cols-4">
              <KpiCard
                title="To Do Task"
                value={toDoCount}
                icon={<FileText className="h-5 w-5 text-gray-500" />}
                className="col-span-1 border-t-4 border-t-gray-400"
                actionLabel="View To Do"
                onActionClick={() => openStatusInTeamPerformance('ASSIGNED')}
              />
              <KpiCard
                title="In Progress"
                value={inProgressCount}
                icon={<Target className="h-5 w-5 text-blue-500" />}
                className="col-span-1 border-t-4 border-t-blue-500"
                actionLabel="View In Progress"
                onActionClick={() => openStatusInTeamPerformance('IN_PROGRESS')}
              />
              <KpiCard
                title="Complete"
                value={completeCount}
                icon={<CheckCircle2 className="h-5 w-5 text-green-500" />}
                className="col-span-1 border-t-4 border-t-green-500"
                actionLabel="View Complete"
                onActionClick={() => openStatusInTeamPerformance('COMPLETED')}
              />
              <KpiCard
                title="Due Task"
                value={dueDisplayValue}
                icon={<AlertCircle className="h-5 w-5 text-red-500" />}
                className="col-span-1 border-t-4 border-t-red-500"
                actionLabel="View Due"
                onActionClick={() => openStatusInTeamPerformance('OVERDUE')}
              />
            </div>

            {isSalesDepartment && (() => {
              let totalSalesCalls = 0;
              let totalSalesAmt = 0;
              const memberReportRows: Array<{ id: string; name: string; calls: number; amount: number }> = [];
              const byMemberMap = new Map<string, { id: string; name: string; calls: number; amount: number }>();

              kpiTasks.forEach((t: any) => {
                const desc = t.description || '';
                const isTodayRep = isPermanentSalesTodayReportTask(t);
                const callMatch = desc.match(/ACHIEVED_CALL:(\d+)/);
                const amtMatch = desc.match(/ACHIEVED_AMOUNT:(\d+)/);
                const cVal = callMatch?.[1] ? parseInt(callMatch[1], 10) : 0;
                const aVal = amtMatch?.[1] ? parseInt(amtMatch[1], 10) : 0;
                if (!isTodayRep && cVal === 0 && aVal === 0) return;

                totalSalesCalls += cVal;
                totalSalesAmt += aVal;

                const uid = t.assignedTo?.id || t.assignedToId;
                const uname = t.assignedTo?.name || (teamMembers || []).find((m: any) => m.id === uid)?.name || 'Member';
                if (uid && (cVal > 0 || aVal > 0 || isTodayRep)) {
                  const prev = byMemberMap.get(uid) || { id: uid, name: uname, calls: 0, amount: 0 };
                  prev.calls += cVal;
                  prev.amount += aVal;
                  byMemberMap.set(uid, prev);
                }
              });

              byMemberMap.forEach((v) => {
                if (v.calls > 0 || v.amount > 0) memberReportRows.push(v);
              });

              return (
                <div className={cn(
                  "rounded-2xl p-4 sm:p-5 border transition-all",
                  isSimple
                    ? "bg-white border-[#E8E5DF] shadow-xs"
                    : isLuxury
                      ? "bg-white/35 backdrop-blur-xl border-white/60 shadow-lg"
                      : "glass-card bg-white/80 border-amber-200/70 shadow-sm"
                )}>
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#A47148]">
                        Sales Today Report Summary ({dateFilter === 'Today' ? format(new Date(), 'dd MMM yyyy') : dateFilter})
                      </div>
                      <p className="text-xs text-gray-600 font-medium">
                        Total calls reached and amount received from Sales Today Report & tasks.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="px-4 py-2.5 rounded-xl bg-blue-50 border border-blue-200 flex items-center gap-3">
                        <div>
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700">Total Call Reached</div>
                          <div className="text-xl font-black text-blue-950">{totalSalesCalls.toLocaleString('en-IN')}</div>
                        </div>
                      </div>
                      <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
                        <div>
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">Total Amount Received</div>
                          <div className="text-xl font-black text-emerald-950">₹{totalSalesAmt.toLocaleString('en-IN')}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                  {memberReportRows.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-black/10 flex flex-wrap gap-2">
                      {memberReportRows.map((mr) => (
                        <span
                          key={mr.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50/90 text-gray-800 border border-amber-200/80"
                        >
                          <span>{mr.name}:</span>
                          <span className="text-blue-700">{mr.calls.toLocaleString('en-IN')} Calls</span>
                          <span className="text-gray-400">•</span>
                          <span className="text-emerald-700">₹{mr.amount.toLocaleString('en-IN')}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </>
        );
      })()}

      {/* Main Content Layout */}
      <div className="grid grid-cols-12 gap-6">
        {/* Left Column */}
        <div className="col-span-12 lg:col-span-8 flex flex-col">
          {/* Summary */}
          <div className={cn(
            "rounded-2xl overflow-hidden flex flex-col w-full h-full",
            isSimple 
              ? "bg-white border border-[#E8E5DF] shadow-xs" 
              : isLuxury
                ? "bg-white/30 backdrop-blur-xl border border-white/60 shadow-lg"
                : "glass-card bg-transparent"
          )}>
            <div className={cn(
              "p-4 flex items-start gap-3 border-b",
              isSimple 
                ? "bg-white border-[#F0ECE4]" 
                : isLuxury
                  ? "bg-white/20 border-b border-white/30"
                  : "bg-amber-50/60"
            )}>
              <div className={cn(
                "p-2.5 rounded-xl shrink-0 mt-0.5",
                isSimple ? "bg-[#FFF0ED] text-[#DE5B49]" : "bg-[#A47148] text-white"
              )}>
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#2A2B2E]">{departmentName} Team Summary</h3>
                <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                  {selectedMemberId !== 'all' 
                    ? <><strong>{filterableMembers.find((m: any) => m.id === selectedMemberId)?.name || 'Selected member'}</strong> completed </>
                    : <>The {departmentName} team completed </>
                  }
                  <strong>{currentTotalAchieved}</strong> out of <strong>{currentTotalTarget}</strong> planned activities, achieving <strong>{currentAchievementPercent}%</strong> of the assigned target for {format(new Date(), 'dd MMMM yyyy')}.
                </p>
              </div>
            </div>
            <div className={cn(
              "grid grid-cols-3 gap-0 flex-1 divide-x",
              isSimple ? "divide-[#F0ECE4]" : isLuxury ? "divide-white/30" : "divide-gray-200"
            )}>
              {(() => {
                type SummaryChecklistRow = {
                  id: string;
                  title?: string;
                  description?: string | null;
                  status?: string;
                  isSystem?: boolean;
                  assignedTo?: { id?: string; name?: string | null } | null;
                  assignedToId?: string | null;
                };
                const filteredForChecklist = (scopedTasks as SummaryChecklistRow[]).filter((t) => {
                  if (t.title?.startsWith('Daily Target:') && !isSalesDepartment) return false;
                  const isDeptTask = t.isSystem || t.title === 'Team Report' || t.title === 'Daily Meeting' || t.title?.toLowerCase().includes('meeting');
                  if (isDeptTask) return false;
                  if (!isTaskForModule(t, moduleFilter)) return false;
                  if (!isTaskInDateFilter(t)) return false;
                  if (selectedMemberId !== 'all') {
                    const isAssigned = t.assignedTo?.id === selectedMemberId || t.assignedToId === selectedMemberId;
                    if (!isAssigned) return false;
                  }
                  if (searchMember.trim()) {
                    const query = searchMember.toLowerCase();
                    const userName = t.assignedTo?.name?.toLowerCase() || '';
                    if (!userName.includes(query)) return false;
                  }
                  return true;
                });

                const completedChecklistEntries: Array<{ key: string; itemText: string; completedByName: string; taskLabel: string }> = [];
                const pendingChecklistEntries: Array<{ key: string; itemText: string; assignedToName: string; taskLabel: string }> = [];
                const seenChecklistKeys = new Set<string>();

                filteredForChecklist.forEach((t) => {
                  const desc = t.description || '';
                  const items = parseChecklistFromDesc(desc);
                  if (items.length === 0) return;
                  const groupMatch = desc.match(/TASK_GROUP:([^|\s]+)/);
                  const groupKey = groupMatch ? groupMatch[1] : t.id;
                  const { taskType, taskName, forClient } = parseTaskTitleDetails(t);
                  const taskLabel =
                    (isSEODepartment && forClient ? `${forClient} - ` : '') +
                    (taskName && taskName !== taskType ? `${taskType}: ${taskName}` : (taskType || taskName || 'Task'));
                  const assigneeName = t.assignedTo?.name || 'Member';

                  items.forEach((item) => {
                    const dedupKey = `${groupKey}::${item.id}`;
                    if (seenChecklistKeys.has(dedupKey)) return;
                    seenChecklistKeys.add(dedupKey);
                    if (item.completed) {
                      completedChecklistEntries.push({
                        key: dedupKey,
                        itemText: item.text,
                        completedByName: item.completedByName || assigneeName,
                        taskLabel
                      });
                    } else {
                      pendingChecklistEntries.push({
                        key: dedupKey,
                        itemText: item.text,
                        assignedToName: assigneeName,
                        taskLabel
                      });
                    }
                  });
                });

                const completedTasks = filteredForChecklist.filter(
                  (t) => t.status === 'COMPLETED' || t.status === 'VERIFIED'
                );
                const pendingTasks = filteredForChecklist.filter(
                  (t) => t.status !== 'COMPLETED' && t.status !== 'VERIFIED'
                );

                return (
                  <>
                    <div className={cn("p-4 flex flex-col justify-start", isSimple ? "bg-[#F8FAF9]" : isLuxury ? "bg-emerald-500/10 backdrop-blur-xs" : "bg-green-50/40")}>
                      <h4 className="text-xs font-bold text-green-800 flex items-center mb-2.5">
                        <CheckCircle2 className="h-4 w-4 mr-1.5 text-green-600 shrink-0" /> Key Completed Work
                      </h4>
                      <ul className="text-xs text-gray-700 list-disc pl-4 space-y-2 leading-relaxed max-h-56 overflow-y-auto pr-2">
                        {completedTasks.length === 0 && completedChecklistEntries.length === 0 ? (
                          <li><span className="font-semibold text-gray-900">0</span> {departmentName} completed</li>
                        ) : (
                          <>
                            {completedTasks.map((t: any) => {
                              const { taskType, taskName, forClient, target, achieved, changesCount } = parseTaskTitleDetails(t);
                              const isSalesRep = isPermanentSalesTodayReportTask(t);
                              const repMetrics = isSalesRep ? parseSalesTodayReportMetrics(t) : null;
                              const assigneeName = t.assignedTo?.name || 'Member';
                              return (
                                <li key={t.id}>
                                  {achieved > 0 && !isSalesRep && (
                                    <><span className="font-bold text-green-700">{achieved}</span>{' '}</>
                                  )}
                                  <span className="font-semibold text-gray-900">{taskType}</span>
                                  {isSEODepartment && forClient && <> for <span className="font-semibold text-[#A47148]">{forClient}</span></>}
                                  {taskName && taskName !== taskType && <> - <span className="text-gray-800">{taskName}</span></>}
                                  {isSalesRep && repMetrics ? (
                                    <> (<span className="font-semibold text-blue-700">{repMetrics.callReached} Calls</span>, <span className="font-semibold text-green-700">₹{repMetrics.amountReached.toLocaleString('en-IN')}</span>)</>
                                  ) : target > 0 && achieved !== target ? (
                                    <> (Target: <span className="font-semibold text-gray-900">{target}</span>)</>
                                  ) : null}
                                  {isSocialMediaDepartment && (
                                    <> <span className="font-semibold text-amber-700">(Changes: {changesCount})</span></>
                                  )}
                                  {' completed — '}
                                  <span className="font-semibold text-gray-900">Assigned to {assigneeName}</span>
                                </li>
                              );
                            })}
                            {completedChecklistEntries.map((entry) => (
                              <li key={`chk-${entry.key}`}>
                                <span className="font-semibold text-emerald-800">✓ {entry.itemText}</span>
                                {' '}
                                <span className="text-gray-600">({entry.taskLabel})</span>
                                {' '}
                                <span className="font-semibold text-emerald-700">— by {entry.completedByName}</span>
                              </li>
                            ))}
                          </>
                        )}
                      </ul>
                    </div>
                    
                    <div className={cn("p-4 flex flex-col justify-start", isSimple ? "bg-[#FFFDF7]" : isLuxury ? "bg-amber-500/10 backdrop-blur-xs" : "bg-amber-50/40")}>
                      <h4 className="text-xs font-bold text-amber-800 flex items-center mb-2.5">
                        <AlertCircle className="h-4 w-4 mr-1.5 text-amber-600 shrink-0" /> Pending / Delayed
                      </h4>
                      <ul className="text-xs text-gray-700 list-disc pl-4 space-y-2 leading-relaxed max-h-56 overflow-y-auto pr-2">
                        {pendingTasks.length === 0 && pendingChecklistEntries.length === 0 ? (
                          <li className="text-green-700 font-medium">No pending tasks!</li>
                        ) : (
                          <>
                            {pendingTasks.map((t: any) => {
                              const { taskType, taskName, forClient, target, achieved } = parseTaskTitleDetails(t);
                              const assigneeName = t.assignedTo?.name || 'Member';
                              const remainingTarget = target > 0 ? Math.max(1, target - achieved) : null;
                              return (
                                <li key={t.id}>
                                  {remainingTarget !== null && (
                                    <><span className="font-bold text-amber-900">{remainingTarget}</span>{' '}</>
                                  )}
                                  <span className="font-semibold text-amber-900">{taskType}</span>
                                  {isSEODepartment && forClient && <> for <span className="font-semibold text-[#A47148]">{forClient}</span></>}
                                  {taskName && taskName !== taskType && <> - <span className="text-gray-800">{taskName}</span></>}
                                  {' pending — '}
                                  <span className="font-semibold text-gray-900">Assigned to {assigneeName}</span>
                                </li>
                              );
                            })}
                            {pendingChecklistEntries.map((entry) => (
                              <li key={`chk-pend-${entry.key}`}>
                                <span className="font-semibold text-amber-800">○ {entry.itemText}</span>
                                {' '}
                                <span className="text-gray-600">({entry.taskLabel} checklist pending)</span>
                                {' — '}
                                <span className="font-semibold text-gray-900">Assigned to {entry.assignedToName}</span>
                              </li>
                            ))}
                          </>
                        )}
                      </ul>
                    </div>
                  </>
                );
              })()}
              
              <div className={cn("p-4 flex flex-col justify-start", isSimple ? "bg-[#FFF8F8]" : isLuxury ? "bg-rose-500/10 backdrop-blur-xs" : "bg-red-50/40")}>
                {(() => {
                  const taskBlockersAndDeps: Array<{
                    id: string;
                    taskId: string;
                    taskTitle: string;
                    forClient?: string;
                    type: 'BLOCKER' | 'DEPENDENCY';
                    reason: string;
                    taggedUserName?: string;
                    taggedUserDept?: string;
                    assigneeName?: string;
                  }> = [];

                  const candidateTasks = scopedTasks.filter((t: any) => {
                    if (t.title?.startsWith('Daily Target:') && !isSalesDepartment) return false;
                    const isDeptTask = t.isSystem || t.title === 'Team Report' || t.title === 'Daily Meeting' || t.title?.toLowerCase().includes('meeting');
                    if (isDeptTask) return false;
                    if (!isTaskForModule(t, moduleFilter)) return false;
                    if (!isTaskInDateFilter(t)) return false;
                    if (selectedMemberId !== 'all') {
                      const isAssigned = t.assignedTo?.id === selectedMemberId || t.assignedToId === selectedMemberId;
                      if (!isAssigned) return false;
                    }
                    if (searchMember.trim()) {
                      const query = searchMember.toLowerCase();
                      const userName = t.assignedTo?.name?.toLowerCase() || '';
                      if (!userName.includes(query)) return false;
                    }
                    return t.status !== 'COMPLETED' && t.status !== 'VERIFIED';
                  });

                  candidateTasks.forEach((t: any) => {
                    const { taskType, taskName, forClient } = parseTaskTitleDetails(t);
                    const taskDisplayName = taskName && taskName !== taskType
                      ? `${taskType} - ${taskName}`
                      : (taskName || taskType || t.title || 'Task');

                    // 1. Structured blockers from TaskBlockersSection
                    const structuredList = parseBlockersFromDesc(t.description || '');
                    const openBlockers = structuredList.filter((b: any) => b.status === 'OPEN' || !b.status);

                    if (openBlockers.length > 0) {
                      openBlockers.forEach((b: any, idx: number) => {
                        taskBlockersAndDeps.push({
                          id: b.id || `${t.id}-blocker-${idx}`,
                          taskId: t.id,
                          taskTitle: taskDisplayName,
                          forClient: isSEODepartment ? forClient : undefined,
                          type: b.type === 'DEPENDENCY' ? 'DEPENDENCY' : 'BLOCKER',
                          reason: b.reason || '',
                          taggedUserName: b.taggedUserName || '',
                          taggedUserDept: b.taggedUserDepartment || '',
                          assigneeName: t.assignedTo?.name || ''
                        });
                      });
                      return;
                    }

                    // 2. Plain-text mentions in description or remarks
                    const rawDesc = t.description || '';
                    const cleanDesc = rawDesc
                      .replace(/\s*\|\s*BLOCKERS_DATA:[A-Za-z0-9+/=]+/g, '')
                      .replace(/BLOCKERS_DATA:[A-Za-z0-9+/=]+/g, '')
                      .trim();

                    const textToSearch = `${cleanDesc} ${t.completionRemark || ''}`;

                    const blockerMatch = textToSearch.match(/(?:🛑\s*|🚨\s*)?(?:blocker|blockers)[\s:-]+([^|\n\r;]+)/i);
                    const depMatch = textToSearch.match(/(?:🔗\s*)?(?:dependency|dependencies|dependent\s+on)[\s:-]+([^|\n\r;]+)/i);

                    if (blockerMatch && blockerMatch[1]?.trim()) {
                      taskBlockersAndDeps.push({
                        id: `${t.id}-plain-blocker`,
                        taskId: t.id,
                        taskTitle: taskDisplayName,
                        forClient: isSEODepartment ? forClient : undefined,
                        type: 'BLOCKER',
                        reason: blockerMatch[1].trim(),
                        assigneeName: t.assignedTo?.name || ''
                      });
                    }

                    if (depMatch && depMatch[1]?.trim()) {
                      taskBlockersAndDeps.push({
                        id: `${t.id}-plain-dep`,
                        taskId: t.id,
                        taskTitle: taskDisplayName,
                        forClient: isSEODepartment ? forClient : undefined,
                        type: 'DEPENDENCY',
                        reason: depMatch[1].trim(),
                        assigneeName: t.assignedTo?.name || ''
                      });
                    }
                  });

                  return (
                    <>
                      <h4 className="text-xs font-bold text-red-800 flex items-center justify-between mb-2.5">
                        <span className="flex items-center">
                          <AlertCircle className="h-4 w-4 mr-1.5 text-red-600 shrink-0" /> Important Notes
                        </span>
                        {taskBlockersAndDeps.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-rose-600 animate-ping" />
                            {taskBlockersAndDeps.length} {taskBlockersAndDeps.length === 1 ? 'Issue' : 'Issues'}
                          </span>
                        )}
                      </h4>
                      <ul className="text-xs text-gray-700 list-disc pl-4 space-y-2.5 leading-relaxed">
                        {/* 1. Blockers and Dependencies from Tasks */}
                        {taskBlockersAndDeps.map((item) => {
                          const isBlocker = item.type === 'BLOCKER';
                          return (
                            <li key={item.id} className={cn("font-medium", isBlocker ? "text-rose-700" : "text-amber-800")}>
                              <span className={cn("font-extrabold", isBlocker ? "text-rose-800" : "text-amber-800")}>
                                {isBlocker ? '🛑 Blocker' : '🔗 Dependency'}:
                              </span>{' '}
                              <span className="font-semibold text-gray-900">{item.taskTitle}</span>
                              {item.forClient && <> for <span className="font-semibold text-[#A47148]">{item.forClient}</span></>}
                              {item.taggedUserName ? (
                                <span className="text-gray-700">
                                  {' '}&ndash; {isBlocker ? 'Waiting on' : 'Dependent on'}: <span className="font-bold text-gray-900">{item.taggedUserName}</span>
                                  {item.taggedUserDept && item.taggedUserDept !== departmentName && (
                                    <span className="text-gray-500 text-[11px]"> ({item.taggedUserDept})</span>
                                  )}
                                </span>
                              ) : item.assigneeName ? (
                                <span className="text-gray-500"> ({item.assigneeName})</span>
                              ) : null}
                              {item.reason && (
                                <div className={cn(
                                  "mt-1 text-[11px] font-normal pl-2.5 border-l-2 ml-1 italic",
                                  isBlocker ? "text-rose-950 border-rose-300" : "text-amber-950 border-amber-300"
                                )}>
                                  &ldquo;{item.reason}&rdquo;
                                </div>
                              )}
                            </li>
                          );
                        })}

                        {/* 2. Target Pending Users */}
                        {laggingUsers.map((u: any) => (
                          <li key={u.name} className="text-red-600 font-medium">
                            Target pending: <span className="text-gray-900 font-semibold">{u.name}</span>
                          </li>
                        ))}

                        {/* 3. Empty State if nothing is pending or blocked */}
                        {taskBlockersAndDeps.length === 0 && laggingUsers.length === 0 && (
                          <li className="text-green-700 font-medium">All team members have achieved their targets!</li>
                        )}
                      </ul>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div className="col-span-12 lg:col-span-4 space-y-6">
          

          {/* Module Performance Grid */}
          <div className={cn(
            "rounded-2xl overflow-hidden",
            isSimple 
              ? "bg-white border border-[#E8E5DF] shadow-xs" 
              : isLuxury
                ? "bg-white/30 backdrop-blur-xl border border-white/60 shadow-lg"
                : "glass-card bg-transparent"
          )}>
            <div className={cn(
              "p-4 border-b flex justify-between items-center",
              isSimple ? "border-[#F0ECE4] bg-white" : isLuxury ? "border-b border-white/30 bg-white/20" : ""
            )}>
              <h3 className="text-sm font-bold text-gray-900">Module-wise Performance</h3>
              <a href="#" className="text-xs text-blue-600 font-semibold hover:underline">View Details</a>
            </div>
            <div className="p-4">
              <div className="grid grid-cols-2 gap-3">
                {modulePerformance.map((m: any) => (
                  <div key={m.name} className={cn(
                    "border rounded-xl p-3",
                    isSimple ? "bg-[#FAF9F6] border-[#E8E5DF]" : isLuxury ? "bg-white/30 border-white/50 backdrop-blur-xs" : "bg-gray-50"
                  )}>
                    <div className="flex items-center gap-2 mb-2">
                      <div className={`w-6 h-6 rounded flex items-center justify-center text-xs ${m.bg}`}>{m.icon}</div>
                      <span className="text-xs font-bold text-gray-800 truncate">{m.name}</span>
                    </div>
                    <div className="flex justify-between text-xs mb-1">
                      <div className="text-gray-500">Target <br/><span className="font-bold text-black">{m.target}</span></div>
                      <div className="text-gray-500 text-right">Achieved <br/><span className="font-bold text-black">{m.achieved}</span></div>
                    </div>
                    <div className={`text-xs font-bold ${m.t} mb-1`}>{m.p.toFixed(1)}%</div>
                    <div className="h-1.5 w-full bg-gray-200 rounded-full overflow-hidden">
                      <div className={`h-full ${m.c}`} style={{ width: `${Math.min(m.p, 100)}%` }}></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Team-wise Tasks Card */}
          <div className={cn(
            "rounded-2xl overflow-hidden",
            isSimple 
              ? "bg-white border border-[#E8E5DF] shadow-xs" 
              : isLuxury
                ? "bg-white/30 backdrop-blur-xl border border-white/60 shadow-lg"
                : "glass-card bg-transparent"
          )}>
            <div className={cn(
              "p-4 border-b flex justify-between items-center",
              isSimple ? "border-[#F0ECE4] bg-white" : isLuxury ? "border-b border-white/30 bg-white/20" : ""
            )}>
              <div className="flex items-center gap-2">
                <div className={cn(
                  "p-1.5 rounded-lg shrink-0",
                  isSimple ? "bg-[#FFF0ED] text-[#DE5B49]" : "bg-[#A47148] text-white"
                )}>
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Team-wise Tasks</h3>
                  <p className="text-[11px] text-gray-500 font-medium">1 task count per assignment</p>
                </div>
              </div>
              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                {teamWiseTasks.reduce((sum: number, item: any) => sum + item.totalTasks, 0)} {teamWiseTasks.reduce((sum: number, item: any) => sum + item.totalTasks, 0) === 1 ? 'Task' : 'Tasks'}
              </span>
            </div>
            <div className="p-4">
              {teamWiseTasks.length === 0 ? (
                <div className="text-center py-6 text-gray-400 text-xs">No team members found</div>
              ) : (
                <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
                  {teamWiseTasks.map(({ user, totalTasks, completedTasks, pendingTasks, inProgressTasks, percent }: any) => {
                    const initials = (user?.name || 'U').substring(0, 2).toUpperCase();
                    const singleInspectDayStr = getSingleInspectedDateStr();
                    const isSingleDayAb = Boolean(
                      singleInspectDayStr &&
                      user?.id &&
                      getAttendance(user.id, singleInspectDayStr) === 'AB' &&
                      isUserAbsentOrOffOnDate(user.id, singleInspectDayStr)
                    );

                    return (
                      <div 
                        key={user?.id}
                        className={cn(
                          "p-3 rounded-xl border transition-all flex flex-col gap-2",
                          isSingleDayAb
                            ? "bg-rose-50/70 border-rose-200"
                            : isSimple ? "bg-[#FAF9F6] border-[#E8E5DF]" : isLuxury ? "bg-white/30 border-white/50 backdrop-blur-xs" : "bg-gray-50/70 border-gray-100",
                          totalTasks > 0 ? "hover:border-[#CC9630]/60 hover:shadow-xs" : "opacity-85"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={cn(
                              "w-7 h-7 rounded-full text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-xs",
                              isSingleDayAb ? "bg-rose-600" : "bg-gradient-to-tr from-[#DE5B49] to-[#CC9630]"
                            )}>
                              {initials}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-gray-900 truncate flex items-center gap-1.5">
                                <span>{user?.name || 'Unknown'}</span>
                                {isSingleDayAb && (
                                  <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-rose-600 text-white shadow-2xs">
                                    AB
                                  </span>
                                )}
                                {(user?.role?.name === 'DEPARTMENT_MANAGER' || user?.role?.name === 'SUPER_MANAGER') && (
                                  <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800">
                                    {user?.role?.name === 'SUPER_MANAGER' ? 'Super Manager' : 'Manager'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-gray-500 flex items-center gap-1.5 mt-0.5">
                                {totalTasks > 0 ? (
                                  <>
                                    <span className="text-green-700 font-semibold">{completedTasks} completed</span>
                                    {pendingTasks > 0 && <span>• <span className="text-amber-700 font-semibold">{pendingTasks} pending</span></span>}
                                    {inProgressTasks > 0 && <span>• <span className="text-blue-700 font-semibold">{inProgressTasks} in progress</span></span>}
                                  </>
                                ) : isSingleDayAb ? (
                                  <span className="text-rose-700 font-bold">Absent (AB)</span>
                                ) : (
                                  <span className="text-gray-400 italic">No tasks assigned</span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            {isSingleDayAb && totalTasks === 0 ? (
                              <span className="text-xs font-black px-2.5 py-0.5 rounded-md inline-block bg-rose-600 text-white">
                                AB
                              </span>
                            ) : (
                              <>
                                <span className={cn(
                                  "text-xs font-bold px-2 py-0.5 rounded-md inline-block",
                                  totalTasks > 0 
                                    ? (completedTasks === totalTasks ? "bg-green-100 text-green-800 border border-green-200" : "bg-blue-100 text-blue-800 border border-blue-200")
                                    : "bg-gray-100 text-gray-500 border border-gray-200"
                                )}>
                                  {totalTasks} {totalTasks === 1 ? 'Task' : 'Tasks'}
                                </span>
                                {totalTasks > 0 && (
                                  <div className="text-[10px] font-semibold text-gray-500 mt-0.5">
                                    {percent}% done
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>

                        {totalTasks > 0 && (
                          <div className="h-1.5 w-full bg-gray-200 rounded-full overflow-hidden">
                            <div 
                              className={cn(
                                "h-full transition-all duration-300",
                                percent === 100 ? "bg-green-500" : (percent > 0 ? "bg-blue-500" : "bg-gray-300")
                              )} 
                              style={{ width: `${percent}%` }}
                            />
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
      </div>
      )}

      {/* ===================== VIEW 2: TEAM PERFORMANCE (3rd Image) ===================== */}
      {departmentView === 'team_performance' && (
      <div className="space-y-6 animate-in fade-in-50 duration-200">
        {/* Team Performance Table */}
        <div className={cn(
          "rounded-2xl overflow-hidden",
          isSimple 
            ? "bg-white border border-[#E8E5DF] shadow-xs" 
            : "glass-card bg-transparent"
        )}>
          <div className={cn(
            "flex justify-between items-center p-4 border-b",
            isSimple ? "border-[#F0ECE4] bg-white" : ""
          )}>
            <h3 className="text-base font-bold text-[#2A2B2E]">{currentUserRole === 'TEAM_MEMBER' ? 'My Performance' : 'Team Performance'}</h3>
            <div className="flex gap-2 items-center">
              {!isEcommerceDepartment && !isStandardTaskDepartment && (
                <>
                  {currentUserRole !== 'TEAM_MEMBER' && (
                    <Input placeholder="Search team member..." value={searchMember} onChange={e => setSearchMember(e.target.value)} className="h-8 w-[200px] text-xs bg-white/20 border-white/30 text-[#2A2B2E] placeholder:text-gray-600 focus-visible:ring-1 focus-visible:ring-[#CC9630]" />
                  )}
                  <Select value={moduleFilter} onValueChange={(val) => setModuleFilter(val || 'all')}>
                    <SelectTrigger className="h-8 w-[150px] text-xs bg-white/20 border-white/30 text-[#2A2B2E] focus:ring-1 focus:ring-[#CC9630]">
                      <SelectValue placeholder="All Modules">
                        {moduleFilter === 'all' 
                          ? (isSalesDepartment ? 'All (Sales & Recovery)' : (isSEODepartment ? 'All (SEO)' : 'All Modules')) 
                          : effectiveModules.find((m: any) => m.id === moduleFilter)?.name || 'All Modules'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-white/90 backdrop-blur-md">
                      <SelectItem value="all">{isSalesDepartment ? 'All (Sales & Recovery)' : (isSEODepartment ? 'All (SEO)' : 'All Modules')}</SelectItem>
                      {coreModules.map((m: any) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                      {otherModules.map((m: any) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={statusFilter} onValueChange={(val) => setStatusFilter(val || 'all')}>
                    <SelectTrigger className="h-8 w-[130px] text-xs bg-white/20 border-white/30 text-[#2A2B2E] focus:ring-1 focus:ring-[#CC9630]">
                      <SelectValue placeholder="All Status">
                        {getStatusLabel(statusFilter)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-white/90 backdrop-blur-md">
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="ASSIGNED">Assigned</SelectItem>
                      <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                      <SelectItem value="COMPLETED">Completed</SelectItem>
                      <SelectItem value="PAUSED">Paused</SelectItem>
                      <SelectItem value="OVERDUE">Overdue (Due)</SelectItem>
                    </SelectContent>
                  </Select>
                </>
              )}
              <Button 
                size="sm"
                onClick={() => {
                  setGlobalTargetDate(format(new Date(), 'yyyy-MM-dd'));
                  if (moduleFilter && moduleFilter !== 'all') {
                    setActiveAssignModule(moduleFilter);
                  } else if (modules?.length > 0) {
                    const socialMod = modules.find((m: { id: string; name: string }) => m.name.toLowerCase().includes('social'));
                    setActiveAssignModule(socialMod ? socialMod.id : modules[0].id);
                  }
                  setAssignDialogOpen(true);
                }}
                className={cn(
                  "h-9 rounded-xl font-bold shadow-md px-4 text-xs whitespace-nowrap flex items-center text-white cursor-pointer",
                  isSimple 
                    ? "bg-[#DE5B49] hover:bg-[#C84A35]" 
                    : "bg-gradient-to-r from-[#FF7A18] to-[#EA580C] hover:from-[#F97316] hover:to-[#C2410C]"
                )}
              >
                <PlusCircle className="mr-1.5 h-3.5 w-3.5" /> 
                Add New Task
              </Button>
            </div>
          </div>
          {(() => {
            const singleDayStr = getSingleInspectedDateStr();
            if (!singleDayStr) return null;
            const absentMembersOnDay = filterableMembers.filter((m: any) => {
              if (!m?.id) return false;
              if (selectedMemberId !== 'all' && m.id !== selectedMemberId) return false;
              if (searchMember.trim() && !(m.name || '').toLowerCase().includes(searchMember.trim().toLowerCase())) return false;
              return getAttendance(m.id, singleDayStr) === 'AB' && isUserAbsentOrOffOnDate(m.id, singleDayStr);
            });
            if (absentMembersOnDay.length === 0) return null;
            return (
              <div className="px-4 py-2.5 bg-rose-50/85 border-b border-rose-200/80 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-rose-800">
                  Absent (AB) on {format(new Date(`${singleDayStr}T12:00:00`), 'dd MMM yyyy')}:
                </span>
                {absentMembersOnDay.map((m: any) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-rose-300 text-rose-800 font-bold text-[11px] shadow-2xs"
                  >
                    <span>{m.name}</span>
                    <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[10px] font-black">AB</span>
                  </span>
                ))}
              </div>
            );
          })()}
          <div className="p-0 overflow-x-auto">
            {(() => {
              const isAdditionalFilter = activeModuleName?.includes('additional');

                return (
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b">
                      <tr className="text-left text-gray-500 font-semibold text-xs">
                        <th className="p-3 pl-4 whitespace-nowrap">Task Type</th>
                        {isSEODepartment ? (
                          <th className="p-3 pl-4">For</th>
                        ) : (
                          !isSocialMediaDepartment && !isAdditionalFilter && !isStandardTaskDepartment && !isEcommerceDepartment && !isSalesDepartment && <th className="p-3 pl-4">Brand Name</th>
                        )}
                        <th className="p-3">Task Name</th>
                        <th className="p-3">Assign By</th>
                        <th className="p-3">Assigned To</th>
                        <th className="p-3 text-center whitespace-nowrap min-w-[70px]">Target</th>
                        {isSocialMediaDepartment && (
                          <th className="p-3 text-center whitespace-nowrap">Changes</th>
                        )}
                        <th className="p-3 text-center whitespace-nowrap">Raw Document Link</th>
                        <th className="p-3 text-center whitespace-nowrap min-w-[130px]">Start Date</th>
                        <th className="p-3 text-center whitespace-nowrap min-w-[120px]">Timeline</th>
                        <th className="p-3 text-center whitespace-nowrap min-w-[130px]">Due Date & Time</th>
                        <th className="p-3 text-center">Status</th>
                        <th className="p-3 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const nonCoreTasks = scopedTasks.filter((t: any) => {
                          if (!isTaskForModule(t, moduleFilter)) return false;
                          const isDeptTask = t.isSystem || t.title === 'Team Report' || t.title === 'Daily Meeting';
                          if (isDeptTask) return false;

                          if (!isTaskInDateFilter(t)) return false;

                          if (selectedMemberId !== 'all') {
                            const isAssigned = t.assignedTo?.id === selectedMemberId || t.assignedToId === selectedMemberId;
                            if (!isAssigned) return false;
                          }

                          if (searchMember.trim()) {
                            const query = searchMember.toLowerCase();
                            const userName = t.assignedTo?.name?.toLowerCase() || '';
                            if (!userName.includes(query)) return false;
                          }

                          if (statusFilter !== 'all') {
                            const taskDetails = parseTaskTitleDetails(t);
                            const eff = getEffectiveTaskForDateFilter(t, taskDetails.timelineType);
                            const effStatus = eff.status;
                            if (statusFilter === 'OVERDUE') {
                              if (!checkTaskOverdue(t, taskDetails, eff)) return false;
                            } else if (statusFilter === 'COMPLETED') {
                              if (effStatus !== 'COMPLETED' && effStatus !== 'VERIFIED') return false;
                            } else if (statusFilter === 'ASSIGNED') {
                              if (effStatus !== 'ASSIGNED' && effStatus !== 'PENDING') return false;
                            } else if (statusFilter === 'IN_PROGRESS') {
                              if (effStatus !== 'IN_PROGRESS' && effStatus !== 'IN_REVIEW' && effStatus !== 'PAUSED') return false;
                            } else if (statusFilter === 'PAUSED') {
                              if (effStatus !== 'PAUSED') return false;
                            } else if (statusFilter === 'SUBMITTED') {
                              if (effStatus !== 'IN_REVIEW' && effStatus !== 'SUBMITTED' && effStatus !== 'ASSIGNED') return false;
                            } else if (statusFilter === 'VERIFIED') {
                              if (effStatus !== 'VERIFIED' && effStatus !== 'COMPLETED') return false;
                            } else {
                              if (effStatus !== statusFilter) return false;
                            }
                          }

                          return true;
                        });

                        if (nonCoreTasks.length === 0) {
                          const baseCols = (isSEODepartment || (!isSocialMediaDepartment && !isAdditionalFilter && !isStandardTaskDepartment && !isEcommerceDepartment && !isSalesDepartment)) ? 12 : 11;
                          const colCount = baseCols + (isSocialMediaDepartment ? 1 : 0);
                          return (
                            <tr>
                              <td colSpan={colCount} className="py-12 px-4 text-center text-gray-400 text-xs font-normal">
                                <div className="flex flex-col items-center justify-center">
                                  <FileText className="h-6 w-6 text-gray-300 mb-1.5 opacity-80" />
                                  <span>{moduleFilter === 'all' ? 'No tasks assigned yet.' : 'No tasks assigned for this module yet.'}</span>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        const sortedNonCoreTasks = [...nonCoreTasks].sort((a: any, b: any) => {
                          const aReport = isPermanentSalesTodayReportTask(a) ? 1 : 0;
                          const bReport = isPermanentSalesTodayReportTask(b) ? 1 : 0;
                          if (aReport !== bReport) return bReport - aReport;
                          const aPinned = (a.isPinned || isWebinarCalendarTask(a)) ? 1 : 0;
                          const bPinned = (b.isPinned || isWebinarCalendarTask(b)) ? 1 : 0;
                          return bPinned - aPinned;
                        });

                        return sortedNonCoreTasks.map((task: any) => {
                          const { brandName, taskType, taskName, assignBy, forClient, target, startDate, timelineType, timelineDisplay, weekDays, monthStartDay, monthEndDay, rawDocumentLink, changesCount } = parseTaskTitleDetails(task);
                          const isSalesTodayReportRow = isPermanentSalesTodayReportTask(task);
                          const isWebinarCalendarRow = isWebinarCalendarTask(task);
                          const salesReportMetrics = isSalesTodayReportRow ? parseSalesTodayReportMetrics(task) : null;
                          const assignedUser = task.assignedTo || (teamMembers || []).find((m: any) => m.id === task.assignedToId);
                          const taskModuleId = task.description?.match(/MODULE:([^|\s]+)/)?.[1];
                          const taskModuleObj =
                            effectiveModules.find((m: any) => m.id === taskModuleId) ||
                            (isSocialMediaDepartment ? effectiveModules[0] : undefined);
                          const moduleBadgeName = taskModuleObj?.name;
                          const showModuleBadge = moduleFilter === 'all' && moduleBadgeName && !taskName.toLowerCase().includes(moduleBadgeName.toLowerCase());

                          return (
                            <tr key={task.id} className="border-b last:border-0 hover:bg-gray-50/50">
                              <td className="p-3 pl-4 font-semibold text-gray-700 whitespace-nowrap">{taskType}</td>
                              {isSEODepartment ? (
                                <td className="p-3 pl-4 font-semibold text-[#A47148]">{forClient || 'Vastu Shikhar'}</td>
                              ) : (
                                !isSocialMediaDepartment && !isAdditionalFilter && !isStandardTaskDepartment && !isEcommerceDepartment && !isSalesDepartment && <td className="p-3 pl-4 font-semibold text-[#A47148]">{brandName}</td>
                              )}
                              <td className="p-3 font-semibold text-gray-900">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span>{taskName}</span>
                                  {(isSalesTodayReportRow || task.isPinned || isWebinarCalendarRow) && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-300">
                                      <Pin className="h-2.5 w-2.5" /> Pinned
                                    </span>
                                  )}
                                  {isSalesTodayReportRow && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                                      <Lock className="h-2.5 w-2.5" /> Permanent
                                    </span>
                                  )}
                                  {isWebinarCalendarRow && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                                      <Lock className="h-2.5 w-2.5" /> Checklist Only
                                    </span>
                                  )}
                                  {salesReportMetrics && salesReportMetrics.isSaved && (
                                    <span className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                                      <span>Calls: {salesReportMetrics.callReached}</span>
                                      <span>•</span>
                                      <span>₹{salesReportMetrics.amountReached.toLocaleString('en-IN')}</span>
                                    </span>
                                  )}
                                  {showModuleBadge && !isSalesTodayReportRow && (
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-[#A47148] border border-amber-200/80">
                                      {moduleBadgeName}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="p-3">
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                  {assignBy}
                                </span>
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <div className="w-6 h-6 rounded-full bg-gray-200 overflow-hidden text-[10px] flex items-center justify-center font-bold text-gray-600">
                                    {assignedUser?.name?.substring(0, 2).toUpperCase() || 'U'}
                                  </div>
                                  <span className="text-gray-800 font-medium text-xs">{assignedUser?.name || 'Unassigned'}</span>
                                </div>
                              </td>
                              <td className="p-3 text-center">
                                {target > 0 ? (
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                    {task.description?.includes('CHANNEL:amount') ? `₹${target.toLocaleString('en-IN')}` : target}
                                  </span>
                                ) : (
                                  <span className="text-gray-400 text-xs font-mono font-medium" title="No numeric target">-</span>
                                )}
                              </td>
                              {isSocialMediaDepartment && (
                                <td className="p-3 text-center whitespace-nowrap">
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                    {changesCount}
                                  </span>
                                </td>
                              )}
                              <td className="p-3 text-center whitespace-nowrap">
                                {(() => {
                                  const href = rawDocumentLink ? normalizeRawDocHref(rawDocumentLink) : '';
                                  if (!href) {
                                    return <span className="text-gray-400 text-xs font-mono font-medium">-</span>;
                                  }
                                  return (
                                    <a
                                      href={href}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 hover:text-sky-900 transition-colors"
                                    >
                                      View
                                    </a>
                                  );
                                })()}
                              </td>
                              <td className="p-3 text-center text-xs font-mono text-gray-600 whitespace-nowrap">
                                {(timelineType === 'DAILY' || timelineType === 'WEEKLY' || timelineType === 'MONTHLY') ? (() => {
                                  const recStart = startDate ? new Date(startDate) : (task.startDate ? new Date(task.startDate) : (task.createdAt ? new Date(task.createdAt) : null));
                                  const dateLabel = recStart && !isNaN(recStart.getTime()) ? format(recStart, 'dd MMM yyyy') : '-';
                                  const badgeStyle = timelineType === 'DAILY'
                                    ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                                    : timelineType === 'WEEKLY'
                                      ? 'text-blue-800 bg-blue-50 border-blue-200'
                                      : 'text-purple-800 bg-purple-50 border-purple-200';
                                  return (
                                    <span className={`font-semibold px-2 py-0.5 rounded-md border ${badgeStyle}`}>
                                      {dateLabel}
                                    </span>
                                  );
                                })() : (startDate ? format(new Date(startDate), 'dd MMM yyyy, hh:mm a') : (task.startDate ? format(new Date(task.startDate), 'dd MMM yyyy, hh:mm a') : '-'))}
                              </td>
                              <td className="p-3 text-center whitespace-nowrap">
                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                                  timelineType === 'WEEKLY'
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : timelineType === 'MONTHLY'
                                      ? 'bg-purple-50 text-purple-700 border-purple-200'
                                      : timelineType === 'CUSTOM'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}>
                                  {timelineDisplay}
                                </span>
                              </td>
                              <td className="p-3 text-center text-xs font-mono text-gray-600 whitespace-nowrap">
                                {(timelineType === 'DAILY' || timelineType === 'WEEKLY' || timelineType === 'MONTHLY') ? (() => {
                                  const recDue = task.dueDate
                                    ? new Date(task.dueDate)
                                    : ((dateFilter === 'Custom' && dateRange.from) ? new Date(dateRange.to || dateRange.from) : new Date());
                                  const dateLabel = recDue && !isNaN(recDue.getTime()) ? format(recDue, 'dd MMM yyyy') : '-';
                                  const badgeStyle = timelineType === 'DAILY'
                                    ? 'text-amber-800 bg-amber-50 border-amber-200'
                                    : timelineType === 'WEEKLY'
                                      ? 'text-indigo-800 bg-indigo-50 border-indigo-200'
                                      : 'text-purple-800 bg-purple-50 border-purple-200';
                                  return (
                                    <span className={`font-semibold px-2 py-0.5 rounded-md border ${badgeStyle}`}>
                                      {dateLabel}
                                    </span>
                                  );
                                })() : (task.dueDate ? format(new Date(task.dueDate), 'dd MMM yyyy, hh:mm a') : 'No Due Date')}
                              </td>
                              <td className="p-3 text-center">
                                <div className="flex flex-col items-center justify-center gap-1">
                                  {(() => {
                                    const eff = getEffectiveTaskForDateFilter(task, timelineType);
                                    const displayStatus = eff.status;
                                    const isDone = displayStatus === 'COMPLETED' || displayStatus === 'VERIFIED';
                                    const completionDate = eff.completedAt
                                      ? new Date(eff.completedAt)
                                      : (isDone && task.updatedAt ? new Date(task.updatedAt) : null);
                                    const isDueOverdue = checkTaskOverdue(
                                      task,
                                      { timelineType, weekDays, monthStartDay, monthEndDay },
                                      eff
                                    );
                                    const isCompletedLate = isDone && task.dueDate && completionDate && new Date(task.dueDate) < completionDate;

                                    if (isDueOverdue) {
                                      return (
                                        <span className="inline-flex items-center px-2.5 py-0.5 text-xs font-bold rounded-full bg-rose-100 text-rose-700 border border-rose-300">
                                          ⚠️ DUE (OVERDUE)
                                        </span>
                                      );
                                    }

                                    if (isDone) {
                                      if (isCompletedLate) {
                                        return (
                                          <div className="flex flex-col items-center gap-0.5">
                                            <span className="inline-flex items-center px-2.5 py-0.5 text-xs font-bold rounded-full bg-amber-100 text-amber-800 border border-amber-300 shadow-2xs">
                                              Complete (Due)
                                            </span>
                                            {completionDate && (
                                              <span className="text-[10px] text-gray-500 font-mono font-medium whitespace-nowrap">
                                                {format(completionDate, 'dd MMM yyyy, hh:mm a')}
                                              </span>
                                            )}
                                          </div>
                                        );
                                      }

                                      return (
                                        <div className="flex flex-col items-center gap-0.5">
                                          <span className="inline-flex px-2.5 py-0.5 text-xs font-bold rounded-full bg-green-100 text-green-700 border border-green-200">
                                            {displayStatus}
                                          </span>
                                          {completionDate && (
                                            <span className="text-[10px] text-gray-400 font-mono font-medium whitespace-nowrap">
                                              {format(completionDate, 'dd MMM yyyy, hh:mm a')}
                                            </span>
                                          )}
                                        </div>
                                      );
                                    }

                                    return (
                                      <span className={`inline-flex px-2.5 py-0.5 text-xs font-bold rounded-full ${
                                        displayStatus === 'IN_PROGRESS' || displayStatus === 'IN_REVIEW'
                                          ? 'bg-blue-100 text-blue-700 border border-blue-200'
                                          : 'bg-amber-100 text-amber-700 border border-amber-200'
                                      }`}>
                                        {displayStatus}
                                      </span>
                                    );
                                  })()}
                                  {(() => {
                                    const bList = parseBlockersFromDesc(task.description || '');
                                    const openList = bList.filter((b: any) => b.status === 'OPEN');
                                    const hasBlocker = openList.some((b: any) => b.type === 'BLOCKER');
                                    const hasDep = openList.some((b: any) => b.type === 'DEPENDENCY');
                                    if (hasBlocker) {
                                      return (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                                          <span className="h-1.5 w-1.5 rounded-full bg-rose-600 animate-ping"></span>
                                          🛑 Blocked ({openList.length})
                                        </span>
                                      );
                                    }
                                    if (hasDep) {
                                      return (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                                          🔗 Dep ({openList.length})
                                        </span>
                                      );
                                    }
                                    return null;
                                  })()}
                                </div>
                              </td>
                              <td className="p-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  <Dialog>
                                    <DialogTrigger render={<Button variant="ghost" size="icon" className="h-7 w-7" title="View Details"><Eye className="h-4 w-4 text-gray-600 hover:text-gray-900" /></Button>} />
                                    <DialogContent className="!max-w-5xl sm:!max-w-5xl w-[95vw] md:!w-[1000px] !max-h-[88vh] max-h-[88vh] flex flex-col p-6 sm:p-8 rounded-3xl !bg-white/70 backdrop-blur-2xl border-2 border-white/60 shadow-[0_20px_60px_rgba(0,0,0,0.18),0_0_24px_rgba(255,255,255,0.7)] text-gray-800 transition-all duration-300 overflow-hidden">
                                      <DialogHeader className="border-b pb-4 mb-2 shrink-0">
                                        <DialogTitle className="text-xl md:text-2xl font-bold text-gray-900 flex items-center justify-between pr-8">
                                          <span>Task Details & Action</span>
                                          <div className="flex items-center gap-2">
                                            {isManager && !isSalesTodayReportRow && (!isStoppedTask(task) || isAdmin || isWebinarCalendarRow) && (
                                              <Button 
                                                size="sm" 
                                                variant="outline"
                                                onClick={() => handleOpenEditModal(task)}
                                                className="h-7 text-xs font-semibold text-[#CC9630] border-amber-300 hover:bg-amber-50 flex items-center gap-1 shadow-xs"
                                              >
                                                <Pencil className="h-3.5 w-3.5" /> {isWebinarCalendarRow ? 'Edit Checklist' : 'Edit'}
                                              </Button>
                                            )}
                                            <Button 
                                              size="sm" 
                                              variant="outline"
                                              onClick={() => handleOpenHistoryModal(task)}
                                              className="h-7 text-xs font-semibold text-blue-600 border-blue-200 hover:bg-blue-50 flex items-center gap-1 shadow-xs"
                                              title="View Task History"
                                            >
                                              <History className="h-3.5 w-3.5" /> History
                                            </Button>
                                            {isManager && !isSalesTodayReportRow && !isWebinarCalendarRow && (
                                              <Button 
                                                size="sm" 
                                                variant="outline"
                                                onClick={() => handleOpenDeleteModal(task)}
                                                className="h-7 text-xs font-semibold text-red-600 border-red-200 hover:bg-red-50 flex items-center gap-1 shadow-xs"
                                                title="Delete Task"
                                              >
                                                <Trash2 className="h-3.5 w-3.5" /> Delete
                                              </Button>
                                            )}
                                            <span className="text-sm font-bold px-3.5 py-1.5 rounded-full bg-amber-50 text-[#A47148] border border-amber-200/80 shrink-0 shadow-sm">
                                              {isAdditionalFilter ? (assignBy ? `Assigned By: ${assignBy}` : 'Additional Task') : (isSEODepartment ? (forClient || 'Vastu Shikhar') : (isEcommerceDepartment ? 'E-commerce' : (isStandardTaskDepartment ? (forClient || departmentName) : brandName)))}
                                            </span>
                                          </div>
                                        </DialogTitle>
                                      </DialogHeader>
                                      <div className="pt-2 space-y-6 overflow-y-auto flex-1 pr-1 sm:pr-2">
                                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 p-5 rounded-2xl bg-amber-50/40 border border-amber-200/60 shadow-sm w-full">
                                          <div className="min-w-0">
                                            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Task Type</span>
                                            <span className="text-sm md:text-base font-bold text-gray-900 block truncate">{taskType}</span>
                                          </div>
                                          <div className="min-w-0">
                                            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Task Name</span>
                                            <span className="text-sm md:text-base font-bold text-gray-900 block truncate">{taskName}</span>
                                          </div>
                                          <div className="min-w-0">
                                            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Assigned To</span>
                                            <span className="text-sm md:text-base font-bold text-gray-900 block truncate">{assignedUser?.name || 'Unassigned'}</span>
                                          </div>
                                          <div className="min-w-0">
                                            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">
                                              {(timelineType === 'DAILY' || timelineType === 'WEEKLY' || timelineType === 'MONTHLY') ? 'Start Date' : 'Start Date & Time'}
                                            </span>
                                            <span className="text-sm md:text-base font-mono font-bold text-gray-800 block">
                                              {(timelineType === 'DAILY' || timelineType === 'WEEKLY' || timelineType === 'MONTHLY')
                                                ? format(new Date(startDate || task.startDate || task.createdAt || new Date()), 'dd MMM yyyy')
                                                : (startDate ? format(new Date(startDate), 'dd MMM yyyy, hh:mm a') : (task.startDate ? format(new Date(task.startDate), 'dd MMM yyyy, hh:mm a') : 'Not Set'))}
                                            </span>
                                          </div>
                                          <div className="min-w-0">
                                            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Task Timeline</span>
                                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                              {timelineDisplay}
                                            </span>
                                          </div>
                                          <div className="min-w-0">
                                            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">
                                              {(timelineType === 'DAILY' || timelineType === 'WEEKLY' || timelineType === 'MONTHLY') ? 'Due Date' : 'Due Date & Time'}
                                            </span>
                                            <span className="text-sm md:text-base font-mono font-bold text-gray-800 block">
                                              {(timelineType === 'DAILY' || timelineType === 'WEEKLY' || timelineType === 'MONTHLY')
                                                ? format(
                                                    task.dueDate
                                                      ? new Date(task.dueDate)
                                                      : ((dateFilter === 'Custom' && dateRange.from) ? new Date(dateRange.to || dateRange.from) : new Date()),
                                                    'dd MMM yyyy'
                                                  )
                                                : (task.dueDate ? format(new Date(task.dueDate), 'dd MMM yyyy, hh:mm a') : 'No Due Date')}
                                            </span>
                                          </div>
                                          {(task.status === 'COMPLETED' || task.status === 'VERIFIED') && (task.completedAt || task.updatedAt) && (
                                            <div className="min-w-0">
                                              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Completed Date & Time</span>
                                              <span className={`text-sm md:text-base font-mono font-bold block ${
                                                task.dueDate && new Date(task.dueDate) < new Date(task.completedAt || task.updatedAt)
                                                  ? 'text-amber-700'
                                                  : 'text-green-700'
                                              }`}>
                                                {format(new Date(task.completedAt || task.updatedAt), 'dd MMM yyyy, hh:mm a')}
                                              </span>
                                            </div>
                                          )}
                                          {(isSEODepartment || isEcommerceDepartment || isStandardTaskDepartment) && (
                                            <div className="min-w-0">
                                              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Target</span>
                                              <span className="text-sm md:text-base font-bold text-gray-900 block truncate">{target > 0 ? target : "-"}</span>
                                            </div>
                                          )}
                                          {(isAdditionalFilter || isSEODepartment || isEcommerceDepartment || isStandardTaskDepartment) && (
                                            <div className="min-w-0 col-span-2">
                                              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Assigned By</span>
                                              <span className="text-sm md:text-base font-bold text-amber-800 block truncate">{assignBy || 'Self'}</span>
                                            </div>
                                          )}
                                        </div>

                                        <div className="pt-2 border-t border-gray-100">
                                          <TaskTimerRow 
                                            task={task} 
                                            modules={modules}
                                            departmentName={departmentName}
                                            isSales={isSalesDepartment}
                                            currentUserId={currentUserId}
                                            isReadOnly={task.assignedToId !== currentUserId && task.assignedTo?.id !== currentUserId}
                                            onEditTask={isManager && !isSalesTodayReportRow ? handleOpenEditModal : undefined}
                                            onDeleteTask={isManager && !isSalesTodayReportRow && !isWebinarCalendarRow ? handleOpenDeleteModal : undefined}
                                            onHistoryTask={handleOpenHistoryModal}
                                            onStatusChange={handleTaskStatusChange}
                                            onNotify={showPopupMessage}
                                          />
                                        </div>
                                      </div>
                                    </DialogContent>
                                  </Dialog>
                                  <Button 
                                    variant="ghost" 
                                    size="icon" 
                                    onClick={() => handleOpenHistoryModal(task)}
                                    className="h-7 w-7 text-blue-600 hover:text-blue-800 hover:bg-blue-50"
                                    title="View Task History"
                                  >
                                    <History className="h-4 w-4" />
                                  </Button>
                                  {isManager && !isSalesTodayReportRow && (
                                    <Button 
                                      variant="ghost" 
                                      size="icon" 
                                      onClick={() => handleOpenEditModal(task)}
                                      className="h-7 w-7 text-[#CC9630] hover:text-[#B3832A] hover:bg-amber-50"
                                      title={isWebinarCalendarRow ? 'Edit Checklist' : 'Edit Task'}
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                  )}
                                  {isManager && !isSalesTodayReportRow && !isWebinarCalendarRow && (
                                    <Button 
                                      variant="ghost" 
                                      size="icon" 
                                      onClick={() => handleOpenDeleteModal(task)}
                                      className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50"
                                      title="Delete Task"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                );
              })()}
          </div>
        </div>
      </div>
      )}

      {/* Manager Edit Task Modal */}
      {isManager && editingTask && (() => {
        const editTaskModuleId = editingTask?.moduleId || editingTask?.description?.match(/MODULE:([^|\s]+)/)?.[1];
        const editModuleObj = modules?.find((m: any) => m.id === editTaskModuleId) || (modules?.length > 0 ? modules[0] : null);
        const editChannelList = editModuleObj?.channels || [];
        const editBrandNameChannels = editChannelList.filter((c: any) => (c.platform === 'BRAND_NAME' || c.platform === 'FOR_CLIENT') && c.isActive !== false);
        const editTaskTypeChannels = editChannelList.filter((c: any) => c.platform === 'TASK_TYPE' && c.isActive !== false);

        const editBrandNameOptions = editBrandNameChannels.length > 0 
          ? editBrandNameChannels.map((c: any) => c.name) 
          : ['Vastu Shikhar', 'General Brand'];

        const editForOptions = Array.from(new Set([
          ...editBrandNameChannels.map((c: any) => c.name),
          'Vastu Shikhar'
        ])).filter(Boolean);

        const defaultSEOTypes = [
          'On-Page SEO', 'Off-Page SEO', 'Technical SEO', 'Keyword Research', 
          'Backlink Creation', 'Site Audit & Fixing', 'Content Optimization', 
          'Competitor Analysis', 'Google Search Console', 'Local SEO', 
          'Web Design', 'General Task'
        ];

        const defaultEcommerceTypes = [
          'Product Listing', 'Order Processing', 'Inventory Management', 
          'Catalog Management', 'Customer Support', 'Listing Optimization', 
          'Promotion & Discounts', 'Return / Replacement', 'General Task'
        ];

        const cleanEditTaskTypeChannels = editTaskTypeChannels
          .map((c: any) => c.name)
          .filter((name: string) => {
            const n = name.toLowerCase().trim();
            if (n === 'shorts' || n === 'reels') return false;
            if (isSEODepartment) {
              return n !== 'incentive' && n !== 'data preparing';
            }
            return true;
          });

        const defaultDataAnalystTypes = [
          'Data Analysis', 'Report Verification', 'Daily Work Report', 'Data Audit', 
          'Dashboard Monitoring', 'Performance Report', 'Ad-hoc Analysis', 'General Task'
        ];

        const deptNameLower = (departmentName || '').toLowerCase();
        const defaultTypes = deptNameLower.includes('content')
          ? ['Content Writing', 'Blog Post', 'Script Writing', 'Copywriting', 'Proofreading', 'Research', 'General Task']
          : deptNameLower.includes('commerce')
          ? defaultEcommerceTypes
          : deptNameLower.includes('seo')
          ? defaultSEOTypes
          : (deptNameLower.includes('analyst') || deptNameLower.includes('analytic') || deptNameLower.includes('data'))
          ? defaultDataAnalystTypes
          : deptNameLower.includes('automation')
          ? ['Workflow Setup', 'API Integration', 'Testing', 'Bug Fixing', 'Maintenance', 'General Task']
          : deptNameLower.includes('market')
          ? ['Campaign Planning', 'Ad Campaign', 'Lead Generation', 'Email Marketing', 'Analytics', 'General Task']
          : (deptNameLower === 'hr' || deptNameLower.includes('human resource'))
          ? ['Recruitment / Hiring', 'Onboarding', 'Attendance & Leave', 'Payroll & Compliance', 'Employee Engagement', 'Policy & Documentation', 'General Task']
          : ['General Task', 'Project Work', 'Discussion / Meeting', 'Documentation', 'Review'];

        const isAdCreativeMod = (editModuleObj?.name || '').toLowerCase().includes('ad creative') || (editModuleObj?.name || '').toLowerCase().includes('creative');
        const isSocialChannelsMod = (editModuleObj?.name || '').toLowerCase().includes('social channel');
        const isPodcastMod = (editModuleObj?.name || '').toLowerCase().includes('podcast');
        const isBrandMod = (editModuleObj?.name || '').toLowerCase().includes('brand');

        const socialMediaTypes = isAdCreativeMod 
          ? ['Posting', 'Post & Creative', 'Graphic Design', 'Carousel', 'Video Editing', 'Thumbnail', 'Banner', 'Long Video', 'Short Video', 'General Task']
          : isSocialChannelsMod
            ? ['Posting', 'Long Video', 'Short Video', 'Video Editing', 'Post & Creative', 'Content Writing', 'Community Post', 'General Task']
            : isPodcastMod
              ? ['Podcast Episode', 'Posting', 'Long Video', 'Short Video', 'Video Editing', 'Audio Editing', 'Thumbnail', 'General Task']
              : isBrandMod
                ? ['Brand Video', 'Posting', 'Long Video', 'Short Video', 'Graphic Design', 'Photo Shoot', 'Brand Strategy', 'General Task']
                : ['General Task', 'Posting', 'Long Video', 'Short Video', 'Graphic Design', 'Video Editing', 'Post & Creative', 'Content Writing', 'Research & Analysis', 'Incentive', 'Data Preparing', 'Urgent Support', 'Meeting / Discussion', 'Client Work'];

        const editTaskTypeOptions = Array.from(new Set(
          isDepartmentTaskTypesCustomized
            ? [
                ...(Array.isArray(departmentTaskTypes) ? departmentTaskTypes : []),
                ...cleanEditTaskTypeChannels,
                'Custom'
              ]
            : isEcommerceDepartment
            ? [
                ...(cleanEditTaskTypeChannels.length > 0 ? cleanEditTaskTypeChannels : (departmentTaskTypes?.length ? departmentTaskTypes : defaultEcommerceTypes)),
                'Custom'
              ]
            : isSEODepartment
              ? [
                  ...(cleanEditTaskTypeChannels.length > 0 ? cleanEditTaskTypeChannels : (departmentTaskTypes?.length ? departmentTaskTypes : defaultSEOTypes)),
                  'Custom'
                ]
            : isStandardTaskDepartment
              ? [
                  ...(cleanEditTaskTypeChannels.length > 0 ? cleanEditTaskTypeChannels : (departmentTaskTypes?.length ? departmentTaskTypes : defaultTypes)),
                  'Custom'
                ]
            : isSalesDepartment
              ? [
                  ...cleanEditTaskTypeChannels,
                  ...(departmentTaskTypes?.length ? departmentTaskTypes : []),
                  'Custom'
                ]
            : [
                ...(cleanEditTaskTypeChannels.length > 0 ? cleanEditTaskTypeChannels : socialMediaTypes),
                'Custom'
              ]
        ));

        const isCustomMode = editIsCustomTaskType || (!!editTaskType && !editTaskTypeOptions.includes(editTaskType) && editTaskType !== 'Custom');
        const selectedTaskType = isCustomMode ? 'Custom' : (editTaskType || editTaskTypeOptions[0] || 'General Task');
        const isEditWebinarCalTask = isWebinarCalendarTask(editingTask);

        return (
          <Dialog open={!!editingTask} onOpenChange={(open) => { if (!open) setEditingTask(null); }}>
            <DialogContent 
              className="!max-w-4xl sm:!max-w-4xl w-[95vw] md:!w-[920px] !max-h-[90vh] max-h-[90vh] flex flex-col p-6 rounded-3xl !bg-white/70 backdrop-blur-2xl border-2 border-white/60 shadow-[0_20px_60px_rgba(0,0,0,0.18),0_0_24px_rgba(255,255,255,0.7)] text-gray-800 overflow-hidden"
              style={{ maxWidth: '920px', width: '95vw' }}
            >
              <DialogHeader>
                <DialogTitle className="text-xl font-bold text-gray-800 flex items-center gap-2 flex-wrap">
                  <Pencil className="h-5 w-5 text-[#CC9630]" />
                  <span>{isEditWebinarCalTask ? 'Edit Checklist (System Webinar Task)' : 'Edit Task'}</span>
                  {isEditWebinarCalTask && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-300">
                      <Pin className="h-3 w-3" /> Pinned • Checklist Only
                    </span>
                  )}
                </DialogTitle>
              </DialogHeader>

              <div className="flex-1 overflow-y-auto pr-1 sm:pr-2 mt-3 space-y-4">
                {isEditWebinarCalTask && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs font-medium text-amber-950 shadow-xs">
                    <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      <strong>System (Webinar Calendar) Task:</strong> This task is pinned and managed by the Webinar Calendar. You can edit only the <strong>Key Points / Checklist</strong> below; all other fields are locked.
                    </span>
                  </div>
                )}
                <div className="relative rounded-2xl border border-white/60 bg-white/40 backdrop-blur-md p-5 md:p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:shadow-md transition-all space-y-4">
                  {/* Card Top Header */}
                  <div className="flex items-center justify-between pb-3 border-b border-white/60">
                    <div className="flex items-center gap-2.5">
                      <span className="flex items-center justify-center w-7 h-7 rounded-xl bg-[#CC9630] text-white font-black text-xs shadow-xs">
                        <Pencil className="h-3.5 w-3.5" />
                      </span>
                      <div>
                        <h4 className="text-sm font-bold text-gray-900 leading-snug">
                          {editTaskName.trim() ? editTaskName : 'Edit Task'}
                        </h4>
                        <span className="text-[11px] text-gray-500 font-medium">
                          {editModuleObj?.name || departmentName} • {editTaskType || 'Task Details'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className={isEditWebinarCalTask ? 'space-y-4 opacity-60 pointer-events-none select-none' : 'space-y-4'}>
                  {/* Row 1: Task Type, For / Brand, Task Name */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Task Type */}
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1.5 flex items-center justify-between">
                        <span>Task Type <span className="text-red-500">*</span></span>
                        {isCustomMode && (
                          <button 
                            type="button" 
                            onClick={() => {
                              setEditIsCustomTaskType(false);
                              setEditTaskType(editTaskTypeOptions[0]);
                            }}
                            className="text-[10px] text-[#CC9630] hover:underline font-bold"
                          >
                            Select from list
                          </button>
                        )}
                      </label>
                      {isCustomMode ? (
                        <Input 
                          type="text" 
                          autoFocus
                          placeholder="Type custom task type..." 
                          value={editTaskType === 'Custom' ? '' : editTaskType}
                          onChange={(e) => setEditTaskType(e.target.value)}
                          className="h-10 bg-white/60 hover:bg-white/80 focus:bg-white/95 text-xs font-semibold text-gray-800 border-gray-300/70 focus:ring-amber-500 rounded-xl transition-all"
                        />
                      ) : (
                        <Select 
                          value={selectedTaskType} 
                          onValueChange={(val) => {
                            if (val === 'Custom') {
                              setEditIsCustomTaskType(true);
                              setEditTaskType('');
                            } else {
                              setEditTaskType(val);
                            }
                          }}
                        >
                          <SelectTrigger className="h-10 w-full bg-white/60 hover:bg-white/80 text-xs font-semibold text-gray-800 border-gray-300/70 rounded-xl transition-all">
                            <SelectValue placeholder="Select Task Type">
                              {selectedTaskType}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent align="start" className="bg-white border shadow-xl max-h-72 min-w-[220px] z-50 p-1">
                            {editTaskTypeOptions.map((type: string) => (
                              <SelectItem key={type} value={type} className={`text-xs whitespace-nowrap cursor-pointer py-1.5 pr-8 pl-2 ${type === 'Custom' ? 'font-bold text-[#CC9630] border-t mt-1 pt-2' : ''}`}>
                                {type === 'Custom' ? '✏️ Custom (Type own)' : type}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>

                    {/* For / Brand */}
                    {isSEODepartment ? (
                      <div>
                        <label className="text-xs font-bold text-gray-700 block mb-1.5">
                          For / Brand <span className="text-red-500">*</span>
                        </label>
                        <Select 
                          value={editBrandOrClient || editForOptions[0] || 'Vastu Shikhar'}
                          onValueChange={(val) => setEditBrandOrClient(val)}
                        >
                          <SelectTrigger className="h-10 w-full bg-white/60 hover:bg-white/80 text-xs font-semibold text-[#A47148] border-gray-300/70 rounded-xl transition-all">
                            <SelectValue placeholder="Select For">
                              {editBrandOrClient || editForOptions[0] || 'Vastu Shikhar'}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent align="start" className="bg-white border shadow-xl max-h-72 min-w-[180px] z-50 p-1">
                            {editForOptions.map((opt: string) => (
                              <SelectItem key={opt} value={opt} className="text-xs whitespace-nowrap cursor-pointer py-1.5 pr-8 pl-2 font-medium">
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : (!isSocialMediaDepartment && !isSalesDepartment && editBrandNameOptions.length > 0) ? (
                      <div>
                        <label className="text-xs font-bold text-gray-700 block mb-1.5">
                          Brand Name <span className="text-red-500">*</span>
                        </label>
                        <Select 
                          value={editBrandOrClient || editBrandNameOptions[0]} 
                          onValueChange={(val) => setEditBrandOrClient(val)}
                        >
                          <SelectTrigger className="h-10 bg-white/60 hover:bg-white/80 text-xs font-semibold text-[#A47148] border-gray-300/70 rounded-xl transition-all">
                            <SelectValue placeholder="Select Brand">
                              {editBrandOrClient || editBrandNameOptions[0]}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent className="bg-white border shadow-md">
                            {editBrandNameOptions.map((name: string) => (
                              <SelectItem key={name} value={name}>{name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : (
                      <div>
                        <label className="text-xs font-bold text-gray-700 block mb-1.5">
                          {isSEODepartment ? 'For Client' : 'Brand Name'}
                        </label>
                        <Input 
                          value={editBrandOrClient} 
                          onChange={(e) => setEditBrandOrClient(e.target.value)}
                          placeholder={isSEODepartment ? "Client name..." : "Brand name..."}
                          className="h-10 bg-white/60 hover:bg-white/80 text-xs font-semibold text-[#A47148] border-gray-300/70 rounded-xl transition-all"
                        />
                      </div>
                    )}

                    {/* Task Name */}
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1.5">
                        Task Name <span className="text-red-500">*</span>
                      </label>
                      <Input 
                        type="text" 
                        placeholder="Enter task name..." 
                        value={editTaskName}
                        onChange={(e) => setEditTaskName(e.target.value)}
                        className="h-10 bg-white/60 hover:bg-white/80 focus:bg-white/95 text-xs font-semibold text-gray-800 border-gray-300/70 focus:ring-amber-500 rounded-xl transition-all"
                        required
                      />
                    </div>
                  </div>

                  {/* Row 2: Assigned To, Assign By, Target */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Assigned To */}
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1.5">
                        Assigned To <span className="text-red-500">*</span>
                      </label>
                      {(() => {
                        const editDayStr = editDueDate ? editDueDate.split('T')[0] : format(new Date(), 'yyyy-MM-dd');
                        const availableMembers = allAssignableMembers.filter((m: any) => getAttendance(m.id, editDayStr) !== 'AB');
                        const isSelectedAbsent = editAssignedToId && getAttendance(editAssignedToId, editDayStr) === 'AB';
                        const selectedMember = allAssignableMembers.find((m: any) => m.id === editAssignedToId);

                        return (
                          <Select 
                            value={isSelectedAbsent ? '' : (editAssignedToId || '')} 
                            onValueChange={(val) => setEditAssignedToId(val || '')}
                          >
                            <SelectTrigger className={`h-10 bg-white/60 hover:bg-white/80 text-xs rounded-xl transition-all ${isSelectedAbsent ? 'border-red-400 text-red-600 ring-1 ring-red-400' : 'border-gray-300/70'}`}>
                              <SelectValue placeholder="Select Team Member">
                                {isSelectedAbsent 
                                  ? `${selectedMember?.name || 'Member'} (Absent on this date)`
                                  : (selectedMember?.name || 'Select Team Member')
                                }
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent className="bg-white border shadow-md">
                              {availableMembers.length === 0 ? (
                                <div className="p-2 text-xs text-red-500 text-center font-medium">All members are marked absent on this date</div>
                              ) : (
                                availableMembers.map((m: any) => (
                                  <SelectItem key={m.id} value={m.id}>
                                    {m.name}{m.department?.name ? ` (${m.department.name})` : ''} {m.id === currentUserId ? '(Myself)' : ''}
                                  </SelectItem>
                                ))
                              )}
                            </SelectContent>
                          </Select>
                        );
                      })()}
                    </div>

                    {/* Assign By */}
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1.5">
                        Assign By
                      </label>
                      <Input 
                        type="text" 
                        placeholder="Assign By" 
                        value={editAssignBy}
                        onChange={(e) => setEditAssignBy(e.target.value)}
                        className="h-10 bg-white/60 hover:bg-white/80 focus:bg-white/95 text-xs text-amber-800 font-semibold border-gray-300/70 rounded-xl transition-all"
                      />
                    </div>

                    {/* Target */}
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1.5">
                        Numeric Target
                      </label>
                      <Input 
                        type="number" 
                        min="0"
                        placeholder="0" 
                        value={editTarget !== undefined ? editTarget : 0}
                        onChange={(e) => setEditTarget(e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0))}
                        className="h-10 bg-white/60 hover:bg-white/80 focus:bg-white/95 text-xs font-bold text-gray-800 border-gray-300/70 rounded-xl transition-all"
                      />
                    </div>
                  </div>

                  {/* Row 3: Timeline / Frequency, Start Date & Time, Due Date & Time */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Task Timeline / Frequency */}
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1.5">
                        Task Timeline / Frequency
                      </label>
                      <Popover>
                        <PopoverTrigger className="inline-flex items-center justify-between gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold bg-white/60 hover:bg-white/80 border-gray-300/70 text-gray-800 shadow-xs transition-all w-full h-10">
                          <div className="flex items-center gap-2 truncate">
                            {editTimelineType === 'DAILY' && <span className="text-emerald-700 font-bold">📅 Daily Basis</span>}
                            {editTimelineType === 'WEEKLY' && (
                              <span className="text-blue-700 font-bold truncate">
                                🗓️ Weekly ({editWeekDays?.length === 7 ? 'All Days' : (editWeekDays?.map(d => d.slice(0, 3)).join(', ') || 'Select Days')})
                              </span>
                            )}
                            {editTimelineType === 'MONTHLY' && (
                              <span className="text-purple-700 font-bold truncate">
                                🗓️ Monthly (Day {editMonthStartDay || editMonthDay || 1}{(editMonthEndDay && editMonthEndDay !== (editMonthStartDay || editMonthDay || 1)) ? ` - ${editMonthEndDay}` : ''})
                              </span>
                            )}
                            {editTimelineType === 'CUSTOM' && (
                              <span className="text-amber-800 font-bold truncate">
                                📌 Custom (One-time)
                              </span>
                            )}
                          </div>
                          <ChevronDown className="h-4 w-4 text-gray-400 shrink-0" />
                        </PopoverTrigger>
                        <PopoverContent className="w-[340px] p-3.5 bg-white border border-gray-200 shadow-xl rounded-2xl z-50 text-left" align="center">
                          <div className="space-y-3">
                            <div>
                              <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider block mb-1.5">Recurrence Timeline</span>
                              <div className="grid grid-cols-4 gap-1 bg-gray-100 p-1 rounded-xl">
                                {(['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM'] as const).map(type => (
                                  <button
                                    key={type}
                                    type="button"
                                    onClick={() => {
                                      setEditTimelineType(type);
                                      if (type === 'DAILY' || type === 'WEEKLY' || type === 'MONTHLY') {
                                        const editDayStr = format(new Date(), 'yyyy-MM-dd');
                                        setEditStartDate(`${editDayStr}T10:00`);
                                        setEditDueDate('');
                                      } else {
                                        const editDayStr = globalTargetDate || format(new Date(), 'yyyy-MM-dd');
                                        if (!editStartDate) setEditStartDate(`${editDayStr}T10:00`);
                                        if (!editDueDate) setEditDueDate(`${editDayStr}T19:00`);
                                      }
                                    }}
                                    className={`py-1.5 text-xs font-bold rounded-lg transition-all ${
                                      editTimelineType === type 
                                        ? 'bg-white text-[#CC9630] shadow-xs' 
                                        : 'text-gray-600 hover:text-gray-900'
                                    }`}
                                  >
                                    {type === 'DAILY' ? 'Daily' : type === 'WEEKLY' ? 'Weekly' : 'Monthly'}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {editTimelineType === 'DAILY' && (
                              <p className="text-[11px] text-amber-900 bg-amber-50/90 p-2.5 rounded-xl border border-amber-200/80 leading-relaxed font-medium">
                                🔄 Daily task starts today and automatically re-assigns every workday (Mon–Sat, excluding Sundays) until deleted.
                              </p>
                            )}

                            {editTimelineType === 'CUSTOM' && (
                              <p className="text-[11px] text-amber-900 bg-amber-50/90 p-2.5 rounded-xl border border-amber-200/80 leading-relaxed font-medium">
                                📌 <strong>Custom Task:</strong> Single one-time task with open Start Date & Due Date. This task will not automatically re-assign.
                              </p>
                            )}

                            {editTimelineType === 'WEEKLY' && (
                              <div>
                                <div className="flex items-center justify-between mb-1.5">
                                  <span className="text-xs font-bold text-gray-700">Select Working Days:</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const allDays = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
                                      setEditWeekDays(editWeekDays.length === 7 ? ['MON', 'TUE', 'WED'] : allDays);
                                    }}
                                    className="text-[10px] font-bold text-[#CC9630] hover:underline"
                                  >
                                    {editWeekDays?.length === 7 ? 'Reset' : 'Select All'}
                                  </button>
                                </div>
                                <div className="grid grid-cols-7 gap-1">
                                  {[
                                    { label: 'Mon', full: 'MON' },
                                    { label: 'Tue', full: 'TUE' },
                                    { label: 'Wed', full: 'WED' },
                                    { label: 'Thu', full: 'THU' },
                                    { label: 'Fri', full: 'FRI' },
                                    { label: 'Sat', full: 'SAT' },
                                    { label: 'Sun', full: 'SUN' },
                                  ].map(d => {
                                    const isSelected = editWeekDays.includes(d.full);
                                    return (
                                      <button
                                        key={d.full}
                                        type="button"
                                        onClick={() => {
                                          setEditWeekDays(isSelected ? editWeekDays.filter(x => x !== d.full) : [...editWeekDays, d.full]);
                                        }}
                                        className={`py-1 rounded-md text-xs font-bold transition-all ${
                                          isSelected
                                            ? 'bg-[#CC9630] text-white shadow-xs'
                                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                        }`}
                                      >
                                        {d.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {editTimelineType === 'MONTHLY' && (
                              <div>
                                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                                  Recurring Days of Month (1 - 31):
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <span className="text-[10px] text-gray-500 font-semibold block mb-1">From Day:</span>
                                    <Input
                                      type="number"
                                      min="1"
                                      max="31"
                                      value={editMonthStartDay || editMonthDay || 1}
                                      onChange={(e) => {
                                        const val = Math.min(31, Math.max(1, parseInt(e.target.value, 10) || 1));
                                        setEditMonthStartDay(val);
                                        if (!editMonthEndDay || editMonthEndDay < val) {
                                          setEditMonthEndDay(val);
                                        }
                                      }}
                                      className="h-8 text-xs font-mono font-bold text-center rounded-lg bg-gray-50 focus:bg-white"
                                    />
                                  </div>
                                  <div>
                                    <span className="text-[10px] text-gray-500 font-semibold block mb-1">To Day:</span>
                                    <Input
                                      type="number"
                                      min="1"
                                      max="31"
                                      value={editMonthEndDay || editMonthStartDay || editMonthDay || 1}
                                      onChange={(e) => {
                                        const val = Math.min(31, Math.max(1, parseInt(e.target.value, 10) || 1));
                                        setEditMonthEndDay(val);
                                      }}
                                      className="h-8 text-xs font-mono font-bold text-center rounded-lg bg-gray-50 focus:bg-white"
                                    />
                                  </div>
                                </div>
                                <p className="text-[11px] text-purple-900 bg-purple-50/90 p-2.5 rounded-xl border border-purple-200/80 leading-relaxed font-medium mt-2">
                                  🗓️ Task will auto-assign and run from Day {editMonthStartDay || editMonthDay || 1} to Day {editMonthEndDay || editMonthStartDay || editMonthDay || 1} of every month.
                                </p>
                              </div>
                            )}
                          </div>
                        </PopoverContent>
                      </Popover>
                    </div>

                    {/* Start Date & Time */}
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1.5 flex items-center justify-between">
                        <span>{(editTimelineType === 'DAILY' || editTimelineType === 'WEEKLY' || editTimelineType === 'MONTHLY') ? 'Start Date' : 'Start Date & Time'} <span className="text-red-500">*</span></span>
                      </label>
                      {(editTimelineType === 'DAILY' || editTimelineType === 'WEEKLY' || editTimelineType === 'MONTHLY') ? (
                        <div className="h-10 px-3.5 bg-amber-500/5 border border-amber-300/60 rounded-xl flex items-center justify-between text-xs font-bold text-amber-900 select-none shadow-xs">
                          <span>{editStartDate && !isNaN(new Date(editStartDate).getTime()) ? format(new Date(editStartDate), 'dd MMM yyyy') : format(new Date(), 'dd MMM yyyy')}</span>
                          <span className="text-[10px] bg-amber-200/70 text-amber-800 font-extrabold px-2 py-0.5 rounded-full">
                            {editTimelineType === 'DAILY' ? 'Auto Daily' : editTimelineType === 'WEEKLY' ? 'Auto Weekly' : 'Auto Monthly'}
                          </span>
                        </div>
                      ) : (
                        <Input 
                          type="datetime-local" 
                          value={editStartDate}
                          onChange={(e) => setEditStartDate(e.target.value)}
                          className="h-10 text-xs font-mono transition-all rounded-xl bg-white/60 hover:bg-white/80 focus:bg-white/95 text-gray-800 border-gray-300/70 focus:ring-amber-500"
                          required
                        />
                      )}
                    </div>

                    {/* Due Date & Time */}
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1.5 flex items-center justify-between">
                        <span>{(editTimelineType === 'DAILY' || editTimelineType === 'WEEKLY' || editTimelineType === 'MONTHLY') ? 'Due Date' : 'Due Date & Time'} <span className="text-red-500">*</span></span>
                      </label>
                      {(editTimelineType === 'DAILY' || editTimelineType === 'WEEKLY' || editTimelineType === 'MONTHLY') ? (
                        <div className="h-10 px-3.5 bg-amber-500/5 border border-amber-300/60 rounded-xl flex items-center justify-between text-xs font-bold text-amber-900 select-none shadow-xs">
                          <span>{editDueDate && !isNaN(new Date(editDueDate).getTime()) ? format(new Date(editDueDate), 'dd MMM yyyy') : format(new Date(), 'dd MMM yyyy')}</span>
                          <span className="text-[10px] bg-amber-200/70 text-amber-800 font-extrabold px-2 py-0.5 rounded-full">
                            {editTimelineType === 'DAILY' ? 'Auto Daily' : editTimelineType === 'WEEKLY' ? 'Auto Weekly' : 'Auto Monthly'}
                          </span>
                        </div>
                      ) : (
                        <Input 
                          type="datetime-local" 
                          value={editDueDate}
                          onChange={(e) => {
                            const nextVal = adjustDueDateTime(e.target.value, editDueDate);
                            setEditDueDate(nextVal);
                            if (editAssignedToId) {
                              const newDayStr = nextVal ? nextVal.split('T')[0] : format(new Date(), 'yyyy-MM-dd');
                              if (getAttendance(editAssignedToId, newDayStr) === 'AB') {
                                const memberName = allAssignableMembers.find((m: any) => m.id === editAssignedToId)?.name || 'Member';
                                showPopupMessage(`${memberName} is marked Absent on ${newDayStr}. Please reassign to another member or select a different due date.`, { type: 'warning', title: 'Member Marked Absent' });
                                setEditAssignedToId('');
                              }
                            }
                          }}
                          className="h-10 bg-white/60 hover:bg-white/80 focus:bg-white/95 text-xs font-mono border-gray-300/70 focus:ring-amber-500 rounded-xl transition-all"
                          required
                        />
                      )}
                    </div>
                  </div>

                  {editTimelineType === 'DAILY' && (
                    <div className="mt-2.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50/50 border border-amber-200/80 text-amber-900 text-xs font-medium flex items-center gap-2 shadow-2xs">
                      <span className="text-base">✨</span>
                      <span>
                        <strong className="font-bold text-amber-950">Daily Recurring Task:</strong> Starting today, this task auto-assigns every workday (Mon–Sat, excluding Sundays) until deleted. Neither start date nor due date required.
                      </span>
                    </div>
                  )}

                  {editTimelineType === 'WEEKLY' && (
                    <div className="mt-2.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50/50 border border-blue-200/80 text-blue-900 text-xs font-medium flex items-center gap-2 shadow-2xs">
                      <span className="text-base">🗓️</span>
                      <span>
                        <strong className="font-bold text-blue-950">Weekly Recurring Task:</strong> Auto-assigns every week on selected working days ({editWeekDays && editWeekDays.length > 0 ? (editWeekDays.length === 7 ? 'All Days' : editWeekDays.map(d => d.slice(0, 3)).join(', ')) : 'Select Days'}) until deleted. Neither start date nor due date required.
                      </span>
                    </div>
                  )}

                  {editTimelineType === 'MONTHLY' && (
                    <div className="mt-2.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-50 to-pink-50/50 border border-purple-200/80 text-purple-900 text-xs font-medium flex items-center gap-2 shadow-2xs">
                      <span className="text-base">🗓️</span>
                      <span>
                        <strong className="font-bold text-purple-950">Monthly Recurring Task:</strong> Auto-assigns every month between Day {editMonthStartDay || editMonthDay || 1} and Day {editMonthEndDay || editMonthStartDay || editMonthDay || 1} until deleted. Neither start date nor due date required.
                      </span>
                    </div>
                  )}

                  {editTimelineType === 'CUSTOM' && (
                    <div className="mt-2.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50/50 border border-amber-200/80 text-amber-900 text-xs font-medium flex items-center gap-2 shadow-2xs">
                      <span className="text-base">📌</span>
                      <span>
                        <strong className="font-bold text-amber-950">Custom Task:</strong> Single one-time task running between your selected Start Date & Due Date. This task does not automatically re-assign.
                      </span>
                    </div>
                  )}

                  {/* Raw Document Link (Optional, above Checklist) */}
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1.5 flex items-center justify-between">
                      <span>Raw Document Link (Optional)</span>
                      <span className="text-[11px] font-normal text-gray-400">Reference doc, Drive or Sheet URL</span>
                    </label>
                    <Input
                      type="text"
                      placeholder="https://docs.google.com/... or https://drive.google.com/..."
                      value={editRawDocumentLink}
                      onChange={(e) => setEditRawDocumentLink(e.target.value)}
                      className="h-10 text-xs rounded-xl border border-gray-300/70 focus:outline-none focus:ring-2 focus:ring-[#CC9630]/30 focus:border-[#CC9630] bg-white/60 hover:bg-white/70 focus:bg-white/95 transition-all text-gray-800 placeholder:text-gray-400"
                    />
                  </div>

                  {/* Key Points / Checklist (Before Task Description) */}
                  </div>
                  <div className="pt-1">
                    <TaskKeyPointsEditor
                      items={editKeyPoints}
                      onChange={setEditKeyPoints}
                      assignees={allAssignableMembers}
                    />
                  </div>

                  <div className={isEditWebinarCalTask ? 'space-y-4 opacity-60 pointer-events-none select-none' : 'space-y-4'}>
                  {/* Row 4: Task Description & Guidelines (Optional) */}
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1.5 flex items-center justify-between">
                      <span>Task Description & Guidelines (Optional)</span>
                      <span className="text-[11px] font-normal text-gray-400">Scope, reference links or instructions</span>
                    </label>
                    <textarea 
                      rows={3}
                      placeholder="Enter task description, reference URLs, deliverables, guidelines or specific instructions for the team member..."
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      className="w-full text-xs p-3.5 rounded-xl border border-gray-300/70 focus:outline-none focus:ring-2 focus:ring-[#CC9630]/30 focus:border-[#CC9630] bg-white/60 hover:bg-white/70 focus:bg-white/95 transition-all text-gray-800 placeholder:text-gray-400 resize-y min-h-[75px]"
                    />
                  </div>

                  {(editTimelineType === 'DAILY' || editTimelineType === 'WEEKLY' || editTimelineType === 'MONTHLY') && (
                    <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 space-y-2">
                      <p className="font-medium">
                        {isAdmin && isPastOrStoppedTask(editingTask)
                          ? 'Admin Past-Record Edit: Updating this stopped/past record.'
                          : `Changes will apply from Today (${format(new Date(), 'dd MMM yyyy')}) onwards. Past records before today will stay preserved.`}
                      </p>
                      {isAdmin && !isPastOrStoppedTask(editingTask) && (
                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-gray-800">
                          <input
                            type="checkbox"
                            checked={editApplyToPast}
                            onChange={(e) => setEditApplyToPast(e.target.checked)}
                            className="rounded text-[#CC9630]"
                          />
                          <span>Also update past records (Admin only)</span>
                        </label>
                      )}
                    </div>
                  )}
                  </div>
                </div>
              </div>

              <DialogFooter className="mt-4 flex justify-end gap-2 border-t pt-4">
                <Button 
                  variant="outline" 
                  onClick={() => setEditingTask(null)}
                  disabled={isSavingEdit}
                  className="rounded-xl px-4 text-xs font-semibold bg-white/60 hover:bg-white/80 border-gray-300/70 shadow-xs"
                >
                  Cancel
                </Button>
                <Button 
                  onClick={handleSaveEditedTask}
                  disabled={
                    isSavingEdit ||
                    (!isEditWebinarCalTask && (
                      !editTaskName.trim() ||
                      !editAssignedToId ||
                      (!(editTimelineType === 'DAILY' || editTimelineType === 'WEEKLY' || editTimelineType === 'MONTHLY') &&
                        (!editStartDate.trim() || !editDueDate.trim() || getAttendance(editAssignedToId, editDueDate.split('T')[0]) === 'AB'))
                    ))
                  }
                  className="bg-[#CC9630] hover:bg-[#B3832A] text-white font-semibold rounded-xl px-5 text-xs shadow-xs"
                >
                  {isSavingEdit
                    ? (isEditWebinarCalTask ? 'Saving Checklist...' : 'Saving Changes...')
                    : (isEditWebinarCalTask ? 'Save Checklist' : 'Save Changes')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}

      {/* Delete Task Confirmation Dialog */}
      {taskToDelete && (() => {
        const details = parseTaskTitleDetails(taskToDelete);
        const assignedUser = taskToDelete.assignedTo || allAssignableMembers.find((m: any) => m.id === taskToDelete.assignedToId);
        const isOverdue = taskToDelete.dueDate && new Date(taskToDelete.dueDate) < new Date() && taskToDelete.status !== 'COMPLETED' && taskToDelete.status !== 'VERIFIED';
        const isRecurring = taskToDelete.frequency === 'DAILY' || taskToDelete.frequency === 'WEEKLY' || taskToDelete.frequency === 'MONTHLY' || details.timelineType === 'DAILY' || details.timelineType === 'WEEKLY' || details.timelineType === 'MONTHLY';

        return (
          <Dialog open={!!taskToDelete} onOpenChange={(open) => { if (!open && !isDeletingTask) setTaskToDelete(null); }}>
            <DialogContent className="max-w-md w-[95vw] p-6 rounded-3xl bg-white text-gray-800 shadow-2xl border border-gray-100">
              <DialogHeader className="space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shadow-xs">
                  <Trash2 className="h-6 w-6" />
                </div>
                <div>
                  <DialogTitle className="text-xl font-bold text-gray-900">
                    {isRecurring ? 'Delete Recurring Task' : 'Are you sure you want to delete this task?'}
                  </DialogTitle>
                  <p className="text-sm text-gray-500 mt-1">
                    {isRecurring 
                      ? 'Choose when to delete or stop this recurring task. Past performance history before this date will remain safely preserved.'
                      : 'This action cannot be undone. The task and all associated details will be permanently removed.'
                    }
                  </p>
                </div>
              </DialogHeader>

              {/* Task Details Summary */}
              <div className="mt-4 rounded-2xl bg-gray-50/90 border border-gray-200/80 p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-gray-200/60 pb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-500">Task Details</span>
                  <span className={`inline-flex px-2 py-0.5 text-[11px] font-bold rounded-full ${
                    isOverdue 
                      ? 'bg-rose-100 text-rose-700 border border-rose-300'
                      : taskToDelete.status === 'COMPLETED' || taskToDelete.status === 'VERIFIED'
                        ? 'bg-green-100 text-green-700 border border-green-200'
                        : taskToDelete.status === 'IN_PROGRESS'
                          ? 'bg-blue-100 text-blue-700 border border-blue-200'
                          : 'bg-amber-100 text-amber-700 border border-amber-200'
                  }`}>
                    {isOverdue ? '⚠️ DUE (OVERDUE)' : taskToDelete.status || 'PENDING'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-gray-400 font-medium block mb-0.5">Task Name</span>
                    <span className="font-bold text-gray-900 block truncate" title={details.taskName}>
                      {details.taskName || taskToDelete.title}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-400 font-medium block mb-0.5">Task Type</span>
                    <span className="font-semibold text-gray-800 block truncate">
                      {details.taskType || 'Task'}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-400 font-medium block mb-0.5">Assigned To</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <div className="w-5 h-5 rounded-full bg-amber-100 text-[#A47148] text-[10px] font-bold flex items-center justify-center shrink-0">
                        {assignedUser?.name?.substring(0, 2).toUpperCase() || 'U'}
                      </div>
                      <span className="font-medium text-gray-900 truncate">{assignedUser?.name || 'Unassigned'}</span>
                    </div>
                  </div>
                  <div>
                    <span className="text-gray-400 font-medium block mb-0.5">Assigned By</span>
                    <span className="font-medium text-gray-800 block truncate">
                      {details.assignBy || 'Self'}
                    </span>
                  </div>
                  {details.target > 0 && (
                    <div>
                      <span className="text-gray-400 font-medium block mb-0.5">Target</span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                        {details.target}
                      </span>
                    </div>
                  )}
                  <div className={details.target > 0 ? '' : 'col-span-2'}>
                    <span className="text-gray-400 font-medium block mb-0.5">Due Date & Time</span>
                    <span className="font-mono text-[11px] font-semibold text-gray-700 block">
                      {taskToDelete.dueDate ? format(new Date(taskToDelete.dueDate), 'dd MMM yyyy, hh:mm a') : 'No Due Date'}
                    </span>
                  </div>
                </div>
              </div>

              {/* If recurring task: Option to choose effective date to stop recurring, preserving past */}
              {isRecurring && (
                <div className="space-y-2 pt-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-700 block">
                    Choose Effective Date for Deletion / Stop:
                  </span>

                  <label 
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer text-xs transition-all ${
                      deleteStopMode === 'today'
                        ? 'border-red-500 bg-red-50/50 font-medium'
                        : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="deleteStopMode"
                      checked={deleteStopMode === 'today'}
                      onChange={() => setDeleteStopMode('today')}
                      className="mt-0.5 text-red-600 focus:ring-red-500"
                    />
                    <div>
                      <span className="font-bold text-gray-900 block">Delete from Today ({format(new Date(), 'dd MMM yyyy')})</span>
                      <span className="text-[11px] text-gray-500 block">Stops task immediately. Past days before today remain preserved.</span>
                    </div>
                  </label>

                  <label 
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer text-xs transition-all ${
                      deleteStopMode === 'tomorrow'
                        ? 'border-red-500 bg-red-50/50 font-medium'
                        : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="deleteStopMode"
                      checked={deleteStopMode === 'tomorrow'}
                      onChange={() => setDeleteStopMode('tomorrow')}
                      className="mt-0.5 text-red-600 focus:ring-red-500"
                    />
                    <div>
                      <span className="font-bold text-gray-900 block">Delete from Tomorrow ({format(addDays(new Date(), 1), 'dd MMM yyyy')})</span>
                      <span className="text-[11px] text-gray-500 block">Today remains active; recurrence stops starting tomorrow.</span>
                    </div>
                  </label>

                  <label 
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer text-xs transition-all ${
                      deleteStopMode === 'custom'
                        ? 'border-red-500 bg-red-50/50 font-medium'
                        : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="deleteStopMode"
                      checked={deleteStopMode === 'custom'}
                      onChange={() => setDeleteStopMode('custom')}
                      className="mt-0.5 text-red-600 focus:ring-red-500"
                    />
                    <div className="flex-1">
                      <span className="font-bold text-gray-900 block">Delete from Custom Date</span>
                      <span className="text-[11px] text-gray-500 block mb-1.5">Stops recurrence on the chosen date onwards.</span>
                      {deleteStopMode === 'custom' && (
                        <input
                          type="date"
                          min={format(new Date(), 'yyyy-MM-dd')}
                          value={deleteCustomDate}
                          onChange={(e) => setDeleteCustomDate(e.target.value)}
                          className="h-8 text-xs rounded-lg border border-gray-300 px-2 bg-white"
                        />
                      )}
                    </div>
                  </label>
                </div>
              )}

              <DialogFooter className="mt-6 flex flex-row items-center justify-end gap-2 border-t pt-4">
                <Button 
                  type="button"
                  variant="outline" 
                  onClick={() => setTaskToDelete(null)}
                  disabled={isDeletingTask}
                  className="px-4 font-semibold text-gray-700 hover:bg-gray-100"
                >
                  No, Cancel
                </Button>
                <Button 
                  type="button"
                  onClick={handleConfirmDeleteTask}
                  disabled={isDeletingTask}
                  className="bg-red-600 hover:bg-red-700 text-white font-semibold px-4 shadow-sm flex items-center gap-1.5"
                >
                  {isDeletingTask ? (
                    'Deleting...'
                  ) : (
                    <>
                      <Trash2 className="h-4 w-4" />
                      Yes, Delete
                    </>
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}

      {/* Task Change History Dialog */}
      <TaskHistoryDialog
        task={historyTask}
        open={!!historyTask}
        onOpenChange={(open) => !open && setHistoryTask(null)}
      />

      {/* Centered In-App Feedback / Error / Permission Modal (replaces native browser alert) */}
      <Dialog
        open={noticeDialog.open}
        onOpenChange={(open) => setNoticeDialog((prev) => ({ ...prev, open }))}
      >
        <DialogContent
          className="!flex !flex-col gap-3 p-6 rounded-2xl bg-[#FFFDF8]/95 backdrop-blur-xl border border-[#D4AF37]/40 shadow-2xl z-[100000]"
          style={{ width: 'min(440px, 92vw)', maxWidth: 'min(440px, 92vw)' }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2.5 text-base font-extrabold text-[#1F2421]">
              <span
                className={cn(
                  'h-8 w-8 rounded-xl flex items-center justify-center shrink-0',
                  noticeDialog.type === 'success' && 'bg-emerald-100 text-emerald-700',
                  noticeDialog.type === 'warning' && 'bg-amber-100 text-amber-800',
                  noticeDialog.type === 'error' && 'bg-rose-100 text-rose-700'
                )}
              >
                {noticeDialog.type === 'success' ? (
                  <CheckCircle2 className="h-4.5 w-4.5" />
                ) : noticeDialog.type === 'warning' ? (
                  <AlertTriangle className="h-4.5 w-4.5" />
                ) : (
                  <AlertCircle className="h-4.5 w-4.5" />
                )}
              </span>
              <span>{noticeDialog.title}</span>
            </DialogTitle>
          </DialogHeader>

          <p className="text-sm text-gray-700 leading-relaxed pl-0.5">
            {noticeDialog.message}
          </p>

          <DialogFooter className="pt-2 flex justify-end">
            <Button
              type="button"
              onClick={() => setNoticeDialog((prev) => ({ ...prev, open: false }))}
              className={cn(
                'px-5 h-9 rounded-xl font-bold text-xs text-white shadow-xs cursor-pointer',
                noticeDialog.type === 'success'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-[#A47148] hover:bg-[#8B5E3C]'
              )}
            >
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
