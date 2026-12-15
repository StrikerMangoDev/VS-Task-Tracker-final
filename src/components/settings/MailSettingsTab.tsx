'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Mail,
  Send,
  Plus,
  X,
  Save,
  RotateCcw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Eye,
  Users,
  UserCheck,
  Sparkles,
  Trash2,
  Power,
  PowerOff,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import {
  renderMailTemplateString,
  type OutlookFromMode,
  type OutlookMailTemplateConfig,
  type OutlookMailTemplateKey,
} from '@/lib/outlook-mail-templates';

interface TeamEmailOption {
  id: string;
  name: string;
  email: string;
}

const SAMPLE_VARIABLES: Record<string, string> = {
  '{{User Name}}': 'Garvit Sheoran',
  '{{User Email}}': 'garvit@mangotreetechnology.com',
  '{{Department}}': 'Data Analyst',
  '{{Leave Date}}': 'Fri, 25 Dec, 2026',
  '{{Leave Type}}': 'Full Day Leave',
  '{{Leave Phrase}}': 'leave',
  '{{Reason Clause}}': ' due to personal work',
  '{{Reason}}': 'Personal work',
  '{{Approver Name}}': 'Anurag Singh',
  '{{Decision}}': 'Approved',
  '{{Remarks}}': 'Remarks: Approved as requested.',
  '{{Portal Link}}': 'https://dailyworkportal.mangotreetechnology.com/attendance',
  '{{Task Name}}': 'Daily SEO Audit & Backlink Report',
  '{{Assigned By}}': 'Anurag Singh',
  '{{Assigned By Email}}': 'anurag@mangotreetechnology.com',
  '{{Timeline}}': 'ONE TIME',
  '{{Start Date}}': '09 Dec 2026, 10:00 am',
  '{{Due Date}}': 'Tue, 08 Dec 2026, 02:00 pm',
  '{{Task Status}}': 'IN PROGRESS',
  '{{Details}}': 'Details: Please complete keyword gap analysis and share sheet.',
  '{{Tagged Name}}': 'Rohit Sharma',
  '{{Tagged Email}}': 'rohit@mangotreetechnology.com',
  '{{Reported By}}': 'Anurag Singh',
  '{{Reported By Email}}': 'anurag@mangotreetechnology.com',
  '{{Classification}}': 'TASK BLOCKER',
  '{{Assigned To}}': 'Sujit Kumar',
  '{{Task Reason}}': 'Waiting for design assets approval.',
  '{{Points Deducted}}': '2',
  '{{Deduction Date}}': '10 Dec 2026',
  '{{Approved By}}': 'System Admin',
  '{{Recorded By}}': 'Sales Manager',
  '{{Manager Name}}': 'Anurag Singh',
  '{{Meeting Date}}': '12 Dec 2026',
  '{{Meeting Time}}': '11:15 AM – 11:45 AM IST',
  '{{Meeting Duration}}': '30m 00s',
  '{{MOM}}': 'Discussed Q4 campaign creatives, finalized deliverables, and assigned owners.',
};

export default function MailSettingsTab({ teamUsers = [] }: { teamUsers?: TeamEmailOption[] }) {
  const [templates, setTemplates] = useState<OutlookMailTemplateConfig[]>([]);
  const [deletedTemplates, setDeletedTemplates] = useState<OutlookMailTemplateConfig[]>([]);
  const [selectedKey, setSelectedKey] = useState<OutlookMailTemplateKey>('LEAVE_APPLICATION');
  const [draft, setDraft] = useState<OutlookMailTemplateConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [deletingTemplate, setDeletingTemplate] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showDeletedSection, setShowDeletedSection] = useState(false);
  const [newToEmail, setNewToEmail] = useState('');
  const [newCcEmail, setNewCcEmail] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const activeEmailOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ name: string; email: string }> = [
      { name: 'HR Mailbox', email: 'hr@mangotreetechnology.com' },
      { name: 'Gautam Singh', email: 'gautam@mangotreetechnology.com' },
      { name: 'Garvit', email: 'garvit@mangotreetechnology.com' },
    ];
    for (const item of list) seen.add(item.email.toLowerCase());
    for (const u of teamUsers) {
      const cleaned = u.email?.trim();
      if (cleaned && cleaned.includes('@') && !seen.has(cleaned.toLowerCase())) {
        seen.add(cleaned.toLowerCase());
        list.push({ name: u.name, email: cleaned });
      }
    }
    return list;
  }, [teamUsers]);

  useEffect(() => {
    let active = true;
    fetch('/api/settings/mail-templates', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data?.templates)) {
          setTemplates(data.templates);
          setDeletedTemplates(Array.isArray(data?.deletedTemplates) ? data.deletedTemplates : []);
          if (data.templates.length > 0) {
            const first = data.templates.find((t: OutlookMailTemplateConfig) => t.key === 'LEAVE_APPLICATION') || data.templates[0];
            setSelectedKey(first.key);
            setDraft(first);
          } else {
            setDraft(null);
          }
        }
      })
      .catch(() => {
        if (active) setFeedback({ type: 'error', text: 'Failed to load Outlook mail settings.' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSelectTemplate = (key: OutlookMailTemplateKey) => {
    setSelectedKey(key);
    setFeedback(null);
    setNewToEmail('');
    setNewCcEmail('');
    const found = templates.find((t) => t.key === key);
    if (found) setDraft({ ...found, toEmails: [...found.toEmails], ccEmails: [...found.ccEmails] });
  };

  const addEmailToField = (field: 'toEmails' | 'ccEmails', rawEmail: string) => {
    if (!draft) return;
    const cleaned = rawEmail.trim();
    if (!cleaned || !cleaned.includes('@')) {
      setFeedback({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    const exists = draft[field].some((e) => e.toLowerCase() === cleaned.toLowerCase());
    if (exists) {
      setFeedback({ type: 'error', text: `${cleaned} is already in the list.` });
      return;
    }
    setFeedback(null);
    setDraft({
      ...draft,
      [field]: [...draft[field], cleaned],
    });
    if (field === 'toEmails') setNewToEmail('');
    else setNewCcEmail('');
  };

  const removeEmailFromField = (field: 'toEmails' | 'ccEmails', emailToRemove: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      [field]: draft[field].filter((e) => e.toLowerCase() !== emailToRemove.toLowerCase()),
    });
  };

  const handleSave = async () => {
    if (!draft) return;
    setFeedback(null);
    if (!draft.fromEmail.trim() || !draft.fromEmail.includes('@')) {
      setFeedback({ type: 'error', text: 'Valid "From" Outlook email address is required.' });
      return;
    }
    if (!draft.subject.trim() || !draft.bodyTemplate.trim()) {
      setFeedback({ type: 'error', text: 'Subject and Email Format cannot be empty.' });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/settings/mail-templates', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: draft.key,
          isEnabled: draft.isEnabled,
          fromMode: draft.fromMode,
          fromEmail: draft.fromEmail.trim(),
          includeManager: draft.includeManager,
          toEmails: draft.toEmails,
          ccEmails: draft.ccEmails,
          subject: draft.subject,
          bodyTemplate: draft.bodyTemplate,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: json.error || 'Failed to save Outlook mail settings.' });
        return;
      }
      const savedTemplate: OutlookMailTemplateConfig = json.template;
      setTemplates((prev) => prev.map((t) => (t.key === savedTemplate.key ? savedTemplate : t)));
      setDraft(savedTemplate);
      setFeedback({ type: 'success', text: `Saved "${savedTemplate.title}" successfully! Live Outlook emails will use this format & recipients.` });
    } catch {
      setFeedback({ type: 'error', text: 'Network error while saving settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async () => {
    if (!draft || togglingStatus) return;
    setFeedback(null);
    setTogglingStatus(true);
    const nextEnabled = !draft.isEnabled;
    try {
      const res = await fetch('/api/settings/mail-templates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: draft.key, isEnabled: nextEnabled }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: json.error || 'Failed to update mail status.' });
        return;
      }
      const updated: OutlookMailTemplateConfig = json.template;
      setTemplates((prev) => prev.map((t) => (t.key === updated.key ? updated : t)));
      setDraft((prev) => (prev ? { ...prev, isEnabled: updated.isEnabled } : updated));
      setFeedback({
        type: 'success',
        text: updated.isEnabled
          ? `"${updated.title}" has been activated. Automated Outlook emails are now ON.`
          : `"${updated.title}" has been deactivated. Automated Outlook emails are now OFF.`,
      });
    } catch {
      setFeedback({ type: 'error', text: 'Network error while updating status.' });
    } finally {
      setTogglingStatus(false);
    }
  };

  const handleDeleteTemplate = async () => {
    if (!draft || deletingTemplate) return;
    const confirmed = window.confirm(
      `Are you sure you want to delete "${draft.title}"? This will deactivate and remove it from Outlook Emails.`
    );
    if (!confirmed) return;

    setFeedback(null);
    setDeletingTemplate(true);
    try {
      const res = await fetch(`/api/settings/mail-templates?key=${encodeURIComponent(draft.key)}&mode=delete`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: json.error || 'Failed to delete mail template.' });
        return;
      }
      const deletedItem: OutlookMailTemplateConfig = json.template;
      const remaining = templates.filter((t) => t.key !== draft.key);
      setTemplates(remaining);
      setDeletedTemplates((prev) => [...prev.filter((d) => d.key !== deletedItem.key), deletedItem]);
      if (remaining.length > 0) {
        const next = remaining[0];
        setSelectedKey(next.key);
        setDraft({ ...next, toEmails: [...next.toEmails], ccEmails: [...next.ccEmails] });
      } else {
        setDraft(null);
      }
      setFeedback({
        type: 'success',
        text: `"${deletedItem.title}" deleted and deactivated.`,
      });
    } catch {
      setFeedback({ type: 'error', text: 'Failed to delete mail template.' });
    } finally {
      setDeletingTemplate(false);
    }
  };

  const handleRestoreTemplate = async (key: OutlookMailTemplateKey) => {
    setFeedback(null);
    try {
      const res = await fetch(`/api/settings/mail-templates?key=${encodeURIComponent(key)}&mode=reset`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: json.error || 'Failed to restore mail template.' });
        return;
      }
      const restored: OutlookMailTemplateConfig = json.template;
      setDeletedTemplates((prev) => prev.filter((d) => d.key !== key));
      setTemplates((prev) => [...prev.filter((t) => t.key !== key), restored]);
      setSelectedKey(restored.key);
      setDraft({ ...restored, toEmails: [...restored.toEmails], ccEmails: [...restored.ccEmails] });
      setFeedback({ type: 'success', text: `Restored "${restored.title}" to Outlook Emails.` });
    } catch {
      setFeedback({ type: 'error', text: 'Failed to restore mail template.' });
    }
  };

  const handleReset = async () => {
    if (!draft) return;
    setFeedback(null);
    setResetting(true);
    try {
      const res = await fetch(`/api/settings/mail-templates?key=${encodeURIComponent(draft.key)}&mode=reset`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: json.error || 'Failed to reset template.' });
        return;
      }
      const resetTemplate: OutlookMailTemplateConfig = json.template;
      setTemplates((prev) => prev.map((t) => (t.key === resetTemplate.key ? resetTemplate : t)));
      setDraft(resetTemplate);
      setFeedback({ type: 'success', text: `Reset "${resetTemplate.title}" back to default template.` });
    } catch {
      setFeedback({ type: 'error', text: 'Failed to reset template.' });
    } finally {
      setResetting(false);
    }
  };

  if (loading) {
    return (
      <Card className="glass-card-static border-0 rounded-2xl">
        <CardContent className="p-10 flex items-center justify-center gap-2 text-sm font-bold text-gray-700">
          <Loader2 className="h-5 w-5 animate-spin text-[#EA7B12]" />
          <span>Loading Outlook Mail Configuration...</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-12 gap-5">
      {/* Left: List of All Portal Outlook Emails */}
      <div className="col-span-12 lg:col-span-4 space-y-3">
        <Card className="glass-card-static border-0 rounded-2xl overflow-hidden">
          <CardHeader className="border-b border-amber-100/70 pb-3">
            <CardTitle className="text-base font-extrabold text-gray-900 flex items-center gap-2">
              <Mail className="h-4.5 w-4.5 text-[#EA7B12]" />
              <span>Outlook Emails ({templates.length})</span>
            </CardTitle>
            <p className="text-xs text-gray-600 font-medium">
              Select an Outlook email below to edit sender (From), To, CC, Subject, and Body Format.
            </p>
          </CardHeader>
          <CardContent className="p-3 space-y-2">
            {templates.map((item) => {
              const isSelected = item.key === selectedKey;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSelectTemplate(item.key)}
                  className={cn(
                    'w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer space-y-1.5',
                    isSelected
                      ? 'bg-gradient-to-r from-[#FFF7EC] to-[#FFEFD6] border-[#F59E0B] shadow-xs ring-1 ring-amber-400/40'
                      : 'bg-white/80 hover:bg-white border-amber-100/80'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-gray-900 leading-snug">{item.title}</span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-black shrink-0',
                        item.isEnabled
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : 'bg-gray-100 text-gray-600 border border-gray-200'
                      )}
                    >
                      {item.isEnabled ? 'Active' : 'Deactivated'}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 line-clamp-2">{item.description}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-bold">
                    <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200/70">
                      From:{' '}
                      {item.fromMode === 'FIXED'
                        ? item.fromEmail
                        : item.fromMode === 'APPLICANT'
                          ? 'Applicant'
                          : item.fromMode === 'ASSIGNER'
                            ? 'Assigner'
                            : item.fromMode === 'REPORTER'
                              ? 'Reporter'
                              : 'Approver'}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                      CC: {item.ccEmails.length}
                    </span>
                  </div>
                </button>
              );
            })}
            {templates.length === 0 && (
              <div className="p-5 text-center text-xs text-gray-500 font-medium">
                All Outlook email templates are currently deleted.
              </div>
            )}
            {deletedTemplates.length > 0 && (
              <div className="pt-2 border-t border-amber-100/80">
                <button
                  type="button"
                  onClick={() => setShowDeletedSection((v) => !v)}
                  className="w-full text-left px-2 py-1.5 text-[11px] font-bold text-gray-600 hover:text-gray-900 flex items-center justify-between cursor-pointer"
                >
                  <span>Deleted Emails ({deletedTemplates.length})</span>
                  <span>{showDeletedSection ? 'Hide' : 'Restore'}</span>
                </button>
                {showDeletedSection && (
                  <div className="mt-1.5 space-y-1.5">
                    {deletedTemplates.map((del) => (
                      <div
                        key={del.key}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-gray-50 border border-gray-200 text-xs"
                      >
                        <span className="font-semibold text-gray-700 truncate">{del.title}</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleRestoreTemplate(del.key)}
                          className="h-7 px-2.5 text-[11px] font-bold border-amber-200 text-amber-900 hover:bg-amber-50 shrink-0 cursor-pointer"
                        >
                          Restore
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Right: Selected Mail Editor + Live Preview */}
      <div className="col-span-12 lg:col-span-8 space-y-5">
        {!draft && feedback && (
          <div
            className={cn(
              'p-3 rounded-xl border text-xs font-bold flex items-center gap-2',
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            )}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
        {draft && (
          <Card className="glass-card-static border-0 rounded-2xl overflow-hidden">
            <CardHeader className="border-b border-amber-100/70 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-lg font-extrabold text-gray-900 flex items-center gap-2">
                  <Send className="h-4.5 w-4.5 text-[#EA7B12]" />
                  <span>{draft.title}</span>
                </CardTitle>
                <p className="text-xs text-gray-600 font-medium mt-0.5">{draft.description}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-black border',
                    draft.isEnabled
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-gray-100 text-gray-600 border-gray-200'
                  )}
                >
                  {draft.isEnabled ? 'Active' : 'Deactivated'}
                </span>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleToggleActive}
                  disabled={togglingStatus || deletingTemplate || saving || resetting}
                  className={cn(
                    'h-8 px-3 rounded-xl text-xs font-bold cursor-pointer',
                    draft.isEnabled
                      ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  )}
                >
                  {togglingStatus ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : draft.isEnabled ? (
                    <PowerOff className="h-3.5 w-3.5 mr-1.5" />
                  ) : (
                    <Power className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  {draft.isEnabled ? 'Deactivate' : 'Activate'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleDeleteTemplate}
                  disabled={deletingTemplate || togglingStatus || saving || resetting}
                  className="h-8 px-3 rounded-xl text-xs font-bold border-rose-200 text-rose-700 bg-rose-50/60 hover:bg-rose-100 cursor-pointer"
                >
                  {deletingTemplate ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  Delete
                </Button>
              </div>
            </CardHeader>

            <CardContent className="p-5 space-y-5">
              {feedback && (
                <div
                  className={cn(
                    'p-3 rounded-xl border text-xs font-bold flex items-center gap-2',
                    feedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  )}
                >
                  {feedback.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* 1. Sender ("Kiski Mail Se Jayegi") */}
              <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200/70 space-y-3">
                <div className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-[#EA7B12]" />
                  <h4 className="text-xs font-black uppercase tracking-wider text-gray-800">
                    Sender Mailbox (Mail Kiski ID Se Jayegi)
                  </h4>
                </div>

                {draft.availableFromModes.length > 1 && (
                  <div className="flex flex-wrap gap-2">
                    {draft.availableFromModes.map((modeOpt) => (
                      <button
                        key={modeOpt.value}
                        type="button"
                        onClick={() => setDraft({ ...draft, fromMode: modeOpt.value as OutlookFromMode })}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer',
                          draft.fromMode === modeOpt.value
                            ? 'bg-gradient-to-r from-[#F59E0B] to-[#EA7B12] text-white border-amber-400 shadow-2xs'
                            : 'bg-white text-gray-700 border-amber-200 hover:bg-amber-50'
                        )}
                      >
                        {modeOpt.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-gray-700 block">
                    {draft.fromMode === 'FIXED'
                      ? 'Fixed Sender Outlook Email:'
                      : 'Fallback / Custom Outlook Sender Email (used when Fixed mode is selected):'}
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      type="email"
                      value={draft.fromEmail}
                      onChange={(e) => setDraft({ ...draft, fromEmail: e.target.value })}
                      placeholder="hr@mangotreetechnology.com"
                      className="h-9 text-xs font-semibold bg-white border-amber-200/80"
                    />
                    <select
                      aria-label="Pick sender email from directory"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) setDraft({ ...draft, fromEmail: e.target.value });
                      }}
                      className="h-9 px-2.5 rounded-md border border-amber-200/80 bg-white text-xs font-semibold text-gray-700 cursor-pointer"
                    >
                      <option value="">Quick pick mailbox...</option>
                      {activeEmailOptions.map((opt) => (
                        <option key={opt.email} value={opt.email}>
                          {opt.name} ({opt.email})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* 2. TO Recipients */}
              <div className="p-4 rounded-xl bg-white/80 border border-amber-200/70 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#EA7B12]" />
                    <h4 className="text-xs font-black uppercase tracking-wider text-gray-800">
                      To Recipients
                    </h4>
                  </div>
                  {draft.dynamicToLabel && (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                      Auto: {draft.dynamicToLabel}
                    </span>
                  )}
                </div>

                {draft.supportsIncludeManager && (
                  <div className="flex items-center justify-between py-1.5 px-3 rounded-lg bg-amber-50/60 border border-amber-200/60">
                    <span className="text-xs font-bold text-gray-800">
                      Automatically include Reporting Manager
                    </span>
                    <Switch
                      checked={draft.includeManager}
                      onCheckedChange={(checked) => setDraft({ ...draft, includeManager: Boolean(checked) })}
                    />
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {draft.toEmails.length === 0 ? (
                    <span className="text-xs text-gray-500 italic">No fixed To emails added (uses dynamic recipient above).</span>
                  ) : (
                    draft.toEmails.map((email) => (
                      <span
                        key={email}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100/80 text-amber-950 border border-amber-300/70"
                      >
                        <span>{email}</span>
                        <button
                          type="button"
                          onClick={() => removeEmailFromField('toEmails', email)}
                          className="hover:text-rose-700 cursor-pointer"
                          title={`Remove ${email} from To`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    type="email"
                    value={newToEmail}
                    onChange={(e) => setNewToEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addEmailToField('toEmails', newToEmail);
                      }
                    }}
                    placeholder="Add email to To (e.g. hr@mangotreetechnology.com)..."
                    className="h-9 text-xs bg-white border-amber-200/80"
                  />
                  <select
                    aria-label="Pick user email for To"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) addEmailToField('toEmails', e.target.value);
                    }}
                    className="h-9 px-2.5 rounded-md border border-amber-200/80 bg-white text-xs font-semibold text-gray-700 cursor-pointer"
                  >
                    <option value="">+ Pick team email...</option>
                    {activeEmailOptions.map((opt) => (
                      <option key={opt.email} value={opt.email}>
                        {opt.name} ({opt.email})
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => addEmailToField('toEmails', newToEmail)}
                    className="h-9 px-3 rounded-lg bg-[#EA7B12] hover:bg-[#d26a0a] text-white font-bold text-xs cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add To
                  </Button>
                </div>
              </div>

              {/* 3. CC Recipients */}
              <div className="p-4 rounded-xl bg-white/80 border border-amber-200/70 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#EA7B12]" />
                    <h4 className="text-xs font-black uppercase tracking-wider text-gray-800">
                      CC Recipients (Add or Remove anytime)
                    </h4>
                  </div>
                  <span className="text-[11px] font-bold text-gray-600">{draft.ccEmails.length} in CC</span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {draft.ccEmails.length === 0 ? (
                    <span className="text-xs text-gray-500 italic">No CC recipients configured.</span>
                  ) : (
                    draft.ccEmails.map((email) => (
                      <span
                        key={email}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-800 border border-slate-300"
                      >
                        <span>{email}</span>
                        <button
                          type="button"
                          onClick={() => removeEmailFromField('ccEmails', email)}
                          className="text-slate-500 hover:text-rose-600 cursor-pointer"
                          title={`Remove ${email} from CC`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    type="email"
                    value={newCcEmail}
                    onChange={(e) => setNewCcEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addEmailToField('ccEmails', newCcEmail);
                      }
                    }}
                    placeholder="Add email to CC (e.g. gautam@mangotreetechnology.com)..."
                    className="h-9 text-xs bg-white border-amber-200/80"
                  />
                  <select
                    aria-label="Pick user email for CC"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) addEmailToField('ccEmails', e.target.value);
                    }}
                    className="h-9 px-2.5 rounded-md border border-amber-200/80 bg-white text-xs font-semibold text-gray-700 cursor-pointer"
                  >
                    <option value="">+ Pick team email...</option>
                    {activeEmailOptions.map((opt) => (
                      <option key={opt.email} value={opt.email}>
                        {opt.name} ({opt.email})
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => addEmailToField('ccEmails', newCcEmail)}
                    className="h-9 px-3 rounded-lg bg-[#EA7B12] hover:bg-[#d26a0a] text-white font-bold text-xs cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add CC
                  </Button>
                </div>
              </div>

              {/* 4. Subject & Body Format */}
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-black uppercase tracking-wider text-gray-800 block">
                    Email Subject
                  </label>
                  <Input
                    value={draft.subject}
                    onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                    className="h-10 text-xs font-bold bg-white border-amber-200/80"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-black uppercase tracking-wider text-gray-800">
                      Email Format / Body
                    </label>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] font-bold text-gray-500 flex items-center gap-1 mr-1">
                        <Sparkles className="h-3 w-3 text-[#EA7B12]" /> Variables:
                      </span>
                      {draft.placeholders.map((token) => (
                        <button
                          key={token}
                          type="button"
                          onClick={() => setDraft({ ...draft, bodyTemplate: `${draft.bodyTemplate}${draft.bodyTemplate.endsWith('\n') || draft.bodyTemplate.endsWith(' ') ? '' : ' '}${token}` })}
                          className="px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-[10px] font-mono font-bold text-amber-900 border border-amber-200 cursor-pointer"
                          title={`Click to insert ${token}`}
                        >
                          {token}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Textarea
                    rows={10}
                    value={draft.bodyTemplate}
                    onChange={(e) => setDraft({ ...draft, bodyTemplate: e.target.value })}
                    className="text-xs font-medium leading-relaxed bg-white border-amber-200/80"
                  />
                </div>
              </div>

              {/* 5. Live Outlook Preview */}
              <div className="p-4 rounded-xl bg-[#FFFDF8] border border-amber-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-900">
                  <Eye className="h-3.5 w-3.5 text-[#EA7B12]" />
                  <span>Live Outlook Preview</span>
                </div>
                <div className="text-xs space-y-1 border-b border-amber-100 pb-2">
                  <div>
                    <strong className="text-gray-600">From:</strong>{' '}
                    <span className="font-semibold text-gray-900">
                      {draft.fromMode === 'FIXED'
                        ? draft.fromEmail
                        : draft.fromMode === 'APPLICANT'
                          ? `${SAMPLE_VARIABLES['{{User Email}}']} (Employee Outlook)`
                          : draft.fromMode === 'ASSIGNER'
                            ? 'Assigner Outlook Email'
                            : draft.fromMode === 'REPORTER'
                              ? 'Reporter Outlook Email'
                              : 'Approver Outlook Email'}
                    </span>
                  </div>
                  <div>
                    <strong className="text-gray-600">To:</strong>{' '}
                    <span className="font-semibold text-gray-900">
                      {[...(draft.dynamicToLabel ? [`[${draft.dynamicToLabel}]`] : []), ...draft.toEmails].join(', ') || '—'}
                    </span>
                  </div>
                  <div>
                    <strong className="text-gray-600">CC:</strong>{' '}
                    <span className="font-semibold text-gray-900">
                      {draft.ccEmails.join(', ') || 'None'}
                    </span>
                  </div>
                  <div>
                    <strong className="text-gray-600">Subject:</strong>{' '}
                    <span className="font-bold text-gray-900">
                      {renderMailTemplateString(draft.subject, SAMPLE_VARIABLES)}
                    </span>
                  </div>
                </div>
                <div className="text-xs text-gray-800 whitespace-pre-wrap leading-relaxed pt-1">
                  {renderMailTemplateString(draft.bodyTemplate, SAMPLE_VARIABLES)}
                </div>
              </div>

              {/* Save / Reset Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-amber-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleReset}
                  disabled={resetting || saving}
                  className="h-9 px-3.5 rounded-xl text-xs font-bold border-amber-200 text-gray-700 hover:bg-amber-50 cursor-pointer"
                >
                  {resetting ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5 mr-1.5" />}
                  Reset to Default
                </Button>

                <Button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || resetting}
                  className="h-9 px-5 rounded-xl text-xs font-black bg-gradient-to-r from-[#F59E0B] to-[#EA7B12] hover:from-[#D97706] hover:to-[#C25E0A] text-white shadow-sm cursor-pointer"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
                  {saving ? 'Saving...' : 'Save Mail Settings'}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
