'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  CalendarDays,
  CheckCircle2,
  Eye,
  Pencil,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
  Building2,
  Video,
  GraduationCap,
  Bot,
} from 'lucide-react';
import type { WebinarAccessLevel, WebinarSection } from '@/lib/webinar-calendar';

interface DeptNode {
  id: string;
  name: string;
  subDepartments?: Array<{ id: string; name: string }>;
}

interface DeptPermissionState {
  accessLevel: WebinarAccessLevel;
  allowedSections: WebinarSection[];
}

export default function WebinarCalendarSettings() {
  const router = useRouter();
  const [departments, setDepartments] = useState<DeptNode[]>([]);
  const [permMap, setPermMap] = useState<Record<string, DeptPermissionState>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadSettings = async () => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/webinar-calendar/access');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load access settings');

      const depts: DeptNode[] = Array.isArray(data.departments) ? data.departments : [];
      const nextMap: Record<string, DeptPermissionState> = {};
      for (const d of depts) {
        nextMap[d.id] = {
          accessLevel: 'NONE',
          allowedSections: ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'],
        };
      }
      for (const rule of data.rules || []) {
        if (rule?.departmentId) {
          nextMap[rule.departmentId] = {
            accessLevel: rule.accessLevel || 'NONE',
            allowedSections: Array.isArray(rule.allowedSections) && rule.allowedSections.length > 0
              ? rule.allowedSections
              : ['WEBINAR', 'ADVANCE_CLASS'],
          };
        }
      }
      setDepartments(depts);
      setPermMap(nextMap);
    } catch (err: unknown) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load settings',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const toggleDepartmentAccess = (deptId: string) => {
    setStatusMsg(null);
    setPermMap((prev) => {
      const current = prev[deptId] || {
        accessLevel: 'NONE',
        allowedSections: ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'],
      };
      return {
        ...prev,
        [deptId]: {
          ...current,
          accessLevel: current.accessLevel === 'NONE' ? 'VIEW' : 'NONE',
        },
      };
    });
  };

  const setDepartmentLevel = (deptId: string, accessLevel: 'VIEW' | 'EDIT') => {
    setStatusMsg(null);
    setPermMap((prev) => {
      const current = prev[deptId] || {
        accessLevel: 'VIEW',
        allowedSections: ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'],
      };
      return {
        ...prev,
        [deptId]: { ...current, accessLevel },
      };
    });
  };

  const toggleSection = (deptId: string, section: WebinarSection) => {
    setStatusMsg(null);
    setPermMap((prev) => {
      const current = prev[deptId] || {
        accessLevel: 'VIEW',
        allowedSections: ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'],
      };
      const exists = current.allowedSections.includes(section);
      let nextSections: WebinarSection[];
      if (exists) {
        if (current.allowedSections.length === 1) {
          return prev; // keep at least 1 section selected while enabled
        }
        nextSections = current.allowedSections.filter((s) => s !== section);
      } else {
        nextSections = [...current.allowedSections, section];
      }
      return {
        ...prev,
        [deptId]: {
          ...current,
          accessLevel: current.accessLevel === 'NONE' ? 'VIEW' : current.accessLevel,
          allowedSections: nextSections,
        },
      };
    });
  };

  const selectAllSections = (deptId: string) => {
    setStatusMsg(null);
    setPermMap((prev) => {
      const current = prev[deptId] || {
        accessLevel: 'VIEW',
        allowedSections: ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'],
      };
      return {
        ...prev,
        [deptId]: {
          ...current,
          accessLevel: current.accessLevel === 'NONE' ? 'VIEW' : current.accessLevel,
          allowedSections: ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'],
        },
      };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const rules = departments.map((dept) => {
        const entry = permMap[dept.id] || {
          accessLevel: 'NONE',
          allowedSections: ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'],
        };
        return {
          departmentId: dept.id,
          accessLevel: entry.accessLevel,
          allowedSections: entry.allowedSections,
        };
      });

      const res = await fetch('/api/webinar-calendar/access', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save access settings');

      setStatusMsg({
        type: 'success',
        text: 'Department permissions saved. Each department will only see its granted sections (Webinar, Advance Class, Automation).',
      });
      router.refresh();
    } catch (err: unknown) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save settings',
      });
    } finally {
      setSaving(false);
    }
  };

  const enabledCount = departments.filter(
    (d) => (permMap[d.id]?.accessLevel || 'NONE') !== 'NONE'
  ).length;

  return (
    <Card className="glass-card-static border-0 rounded-2xl overflow-hidden">
      <CardHeader className="border-b border-black/10 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg flex items-center gap-2 text-black font-extrabold">
              <CalendarDays className="h-5 w-5 text-[#A47148]" />
              Webinar, Advance Class &amp; Automation Access
            </CardTitle>
            <p className="text-xs text-black/75 font-semibold mt-1">
              Decide which departments can access the page below Knowledge Hub, select{' '}
              <span className="font-bold text-black">Webinar</span>,{' '}
              <span className="font-bold text-black">Advance Class</span>,{' '}
              <span className="font-bold text-black">Automation</span> (or All), and set{' '}
              <span className="font-bold text-black">Only View</span> or{' '}
              <span className="font-bold text-black">Edit</span>.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadSettings}
              disabled={loading || saving}
              className="rounded-xl bg-white/70 border-black/15 text-black font-bold hover:bg-white cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={loading || saving}
              className="rounded-xl bg-gradient-to-r from-[#DE5B49] to-[#CC9630] hover:opacity-95 text-white font-bold shadow-md cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Access Settings'}
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50/90 border border-amber-200/80 text-xs text-amber-950 font-semibold">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-amber-700 shrink-0" />
            <span>
              <strong>Admin, Super Admin &amp; CEO</strong> always have full Edit access to Webinar, Advance Class &amp; Automation Checklist.
            </span>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-white/90 border border-amber-200 text-[11px] font-bold">
            {enabledCount} / {departments.length} Departments Enabled
          </span>
        </div>

        {statusMsg && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
              statusMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {statusMsg.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {loading ? (
          <div className="py-10 text-center text-sm font-semibold text-black/60">
            Loading departments...
          </div>
        ) : departments.length === 0 ? (
          <div className="py-10 text-center text-sm font-semibold text-black/60">
            No active departments found.
          </div>
        ) : (
          <div className="divide-y divide-black/10 rounded-2xl border border-black/10 bg-white/65 overflow-hidden">
            {departments.map((dept) => {
              const entry = permMap[dept.id] || {
                accessLevel: 'NONE',
                allowedSections: ['WEBINAR', 'ADVANCE_CLASS', 'AUTOMATION'],
              };
              const level = entry.accessLevel;
              const sections = entry.allowedSections;
              const isEnabled = level !== 'NONE';
              const isAllSelected = sections.length === 3;
              const subNames = (dept.subDepartments || []).map((s) => s.name);

              return (
                <div
                  key={dept.id}
                  className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 px-4 py-3.5 hover:bg-white/75 transition-colors"
                >
                  <label className="flex items-start sm:items-center gap-3 cursor-pointer flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={isEnabled}
                      onChange={() => toggleDepartmentAccess(dept.id)}
                      className="mt-1 sm:mt-0 h-4 w-4 rounded border-gray-300 text-[#DE5B49] focus:ring-[#DE5B49] cursor-pointer"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-[#A47148] shrink-0" />
                        <span className="font-extrabold text-sm text-black">{dept.name}</span>
                      </div>
                      {subNames.length > 0 && (
                        <p className="text-[11px] text-black/60 font-medium mt-0.5 truncate">
                          Sub-departments included: {subNames.join(', ')}
                        </p>
                      )}
                    </div>
                  </label>

                  {/* Sections + Permission selectors right next to department */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 xl:pl-0">
                    {!isEnabled ? (
                      <span className="px-3 py-1.5 rounded-xl bg-black/5 border border-black/10 text-xs font-bold text-black/45">
                        No Access
                      </span>
                    ) : (
                      <>
                        {/* Multi-section selector: Webinar | Advance Class | Automation | All */}
                        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-black/5 p-1 border border-black/10">
                          <button
                            type="button"
                            onClick={() => toggleSection(dept.id, 'WEBINAR')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              sections.includes('WEBINAR')
                                ? 'bg-amber-600 text-white shadow-sm'
                                : 'text-black/65 hover:text-black hover:bg-white/60'
                            }`}
                          >
                            <Video className="h-3 w-3" />
                            Webinar
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSection(dept.id, 'ADVANCE_CLASS')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              sections.includes('ADVANCE_CLASS')
                                ? 'bg-violet-600 text-white shadow-sm'
                                : 'text-black/65 hover:text-black hover:bg-white/60'
                            }`}
                          >
                            <GraduationCap className="h-3 w-3" />
                            Advance Class
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSection(dept.id, 'AUTOMATION')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              sections.includes('AUTOMATION')
                                ? 'bg-emerald-600 text-white shadow-sm'
                                : 'text-black/65 hover:text-black hover:bg-white/60'
                            }`}
                          >
                            <Bot className="h-3 w-3" />
                            Automation
                          </button>
                          {!isAllSelected && (
                            <button
                              type="button"
                              onClick={() => selectAllSections(dept.id)}
                              className="px-2 py-1 rounded-lg text-[10px] font-extrabold text-black/70 hover:text-black hover:bg-white/70 cursor-pointer"
                            >
                              All
                            </button>
                          )}
                        </div>

                        {/* Access Mode: Only View | Edit */}
                        <div className="inline-flex rounded-xl bg-black/5 p-1 border border-black/10">
                          <button
                            type="button"
                            onClick={() => setDepartmentLevel(dept.id, 'VIEW')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              level === 'VIEW'
                                ? 'bg-white text-black shadow-sm border border-black/10'
                                : 'text-black/60 hover:text-black'
                            }`}
                          >
                            <Eye className="h-3.5 w-3.5 text-sky-600" />
                            Only View
                          </button>
                          <button
                            type="button"
                            onClick={() => setDepartmentLevel(dept.id, 'EDIT')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              level === 'EDIT'
                                ? 'bg-gradient-to-r from-[#DE5B49] to-[#CC9630] text-white shadow-sm'
                                : 'text-black/60 hover:text-black'
                            }`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
