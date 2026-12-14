'use client';

import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  Upload, 
  Download, 
  Calendar, 
  CheckCircle2, 
  X, 
  Trash2, 
  Plus, 
  FileSpreadsheet, 
  AlertTriangle,
  Loader2,
  Sparkles
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

export interface HolidayRecord {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  type: string; // 'HOLIDAY' | 'OPTIONAL_HOLIDAY'
  description?: string | null;
}

interface HolidayUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  holidays: HolidayRecord[];
  onHolidaysUpdated: (newHolidays: HolidayRecord[]) => void;
}

// Format canonical YYYY-MM-DD into DD-MM-YYYY for display
function formatDisplayDdMmYyyy(val: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((val || '').trim());
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return val;
}

// Client helper to normalize any date into YYYY-MM-DD (prioritizes DD-MM-YYYY / DD/MM/YYYY)
function normalizeDateInput(val: string): string | null {
  if (!val) return null;
  const str = val.trim();

  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const dayNum = Number(dmy[1]);
    const monthNum = Number(dmy[2]);
    if (monthNum >= 1 && monthNum <= 12 && dayNum >= 1 && dayNum <= 31) {
      return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    }
    return null;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  // YYYY/MM/DD
  const ymd = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }

  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    return format(d, 'yyyy-MM-dd');
  }
  return null;
}

function parseCsv(text: string): { date: string; name: string; type: string; description?: string }[] {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];

  let startIdx = 0;
  const first = lines[0].toLowerCase();
  if (first.includes('date') || first.includes('holiday')) {
    startIdx = 1;
  }

  const result: { date: string; name: string; type: string; description?: string }[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const row = lines[i];
    const parts = row.split(',').map(p => p.trim().replace(/^["']|["']$/g, ''));
    if (parts.length < 2) continue;

    const rawDate = parts[0];
    const rawName = parts[1];
    const rawType = parts[2] || '';

    const dateNorm = normalizeDateInput(rawDate);
    if (!dateNorm || !rawName) continue;

    const isOptional = /optional/i.test(rawType);
    result.push({
      date: dateNorm,
      name: rawName.trim(),
      type: isOptional ? 'OPTIONAL_HOLIDAY' : 'HOLIDAY',
      description: parts[3] ? parts[3].trim() : undefined
    });
  }

  return result;
}

export function HolidayUploadModal({
  isOpen,
  onClose,
  holidays,
  onHolidaysUpdated
}: HolidayUploadModalProps) {
  const [activeTab, setActiveTab] = useState<'upload' | 'manual' | 'list'>('upload');
  const [mounted, setMounted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // File upload & preview state
  const [parsedPreview, setParsedPreview] = useState<{ date: string; name: string; type: string; description?: string }[]>([]);
  const [csvRawText, setCsvRawText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Manual single add form state
  const [singleDate, setSingleDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [singleName, setSingleName] = useState('');
  const [singleType, setSingleType] = useState<'HOLIDAY' | 'OPTIONAL_HOLIDAY'>('HOLIDAY');
  const [singleDesc, setSingleDesc] = useState('');

  if (!isOpen) return null;

  const handleDownloadSample = () => {
    const sample = `Date,Holiday,Type,Description\n26-01-2026,Republic Day,Holiday,National Gazetted Holiday\n25-03-2026,Holi,Holiday,Festival of Colors\n15-08-2026,Independence Day,Holiday,National Holiday\n02-10-2026,Gandhi Jayanti,Holiday,National Holiday\n08-11-2026,Diwali,Holiday,Festival of Lights\n25-11-2026,Guru Nanak Jayanti,Optional Holiday,Optional / Restricted Holiday\n25-12-2026,Christmas,Holiday,Gazetted Holiday\n`;
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'company_holiday_list_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target?.result as string;
      if (!text) return;
      setCsvRawText(text);
      const parsed = parseCsv(text);
      setParsedPreview(parsed);
      if (parsed.length === 0) {
        setFeedback({ msg: 'No valid rows found in file. Ensure format is: Date, Holiday, Type', type: 'error' });
      } else {
        setFeedback({ msg: `Found ${parsed.length} valid holiday entries ready to upload!`, type: 'success' });
      }
    };
    reader.readAsText(file);
  };

  const handleSaveBatch = async () => {
    if (parsedPreview.length === 0) return;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/holidays', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ holidays: parsedPreview })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({ msg: data.error || 'Failed to save holidays', type: 'error' });
        setIsSubmitting(false);
        return;
      }

      onHolidaysUpdated(data.holidays || []);
      setParsedPreview([]);
      setCsvRawText('');
      setFeedback({ msg: `Successfully uploaded and saved ${parsedPreview.length} holidays!`, type: 'success' });
      setActiveTab('list');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setFeedback({ msg, type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleDate || !singleName.trim()) {
      setFeedback({ msg: 'Please provide both Date and Holiday Name.', type: 'error' });
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/holidays', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: singleDate,
          name: singleName.trim(),
          type: singleType,
          description: singleDesc.trim() || undefined
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({ msg: data.error || 'Failed to add holiday', type: 'error' });
        setIsSubmitting(false);
        return;
      }

      onHolidaysUpdated(data.holidays || []);
      setSingleName('');
      setSingleDesc('');
      setFeedback({ msg: `Holiday '${singleName}' successfully added!`, type: 'success' });
      setActiveTab('list');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error adding holiday';
      setFeedback({ msg, type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete the holiday '${name}'?`)) return;
    try {
      const res = await fetch(`/api/holidays?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        onHolidaysUpdated(holidays.filter(h => h.id !== id));
      }
    } catch {}
  };

  const handleClearAll = async () => {
    if (!confirm('Are you sure you want to clear ALL company holidays? This cannot be undone.')) return;
    try {
      const res = await fetch('/api/holidays?clearAll=true', { method: 'DELETE' });
      if (res.ok) {
        onHolidaysUpdated([]);
        setFeedback({ msg: 'All holidays cleared.', type: 'success' });
      }
    } catch {}
  };

  if (!isOpen || !mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div 
      className="fixed inset-0 z-[120] overflow-y-auto flex items-center justify-center p-3 sm:p-5 bg-slate-950/50 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div 
        className="relative w-full max-w-2xl bg-white/95 backdrop-blur-xl rounded-3xl p-5 sm:p-7 shadow-2xl border border-white/70 max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 border border-purple-200 shadow-sm shadow-purple-500/20">
              <Calendar className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-gray-950 flex items-center gap-2">
                <span>Upload Holiday List & Calendar</span>
                <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[11px] font-black border border-purple-200">
                  {holidays.length} Holidays
                </span>
              </h3>
              <p className="text-xs font-semibold text-gray-500 mt-0.5">
                Upload CSV/Excel list. Official Holidays auto-disable tasks & due dates.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Feedback alert if any */}
        {feedback && (
          <div className={cn(
            "p-3 rounded-2xl text-xs font-bold my-3 flex items-center justify-between gap-2 shrink-0 animate-in fade-in duration-150",
            feedback.type === 'success' ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-rose-50 text-rose-800 border border-rose-200"
          )}>
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />}
              <span>{feedback.msg}</span>
            </div>
            <button type="button" onClick={() => setFeedback(null)} className="text-gray-400 hover:text-gray-600 text-xs">✕</button>
          </div>
        )}

        {/* Tab switcher */}
        <div className="flex items-center gap-1.5 p-1 bg-gray-100/80 rounded-2xl my-3 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={cn(
              "flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
              activeTab === 'upload' ? "bg-white text-purple-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
            )}
          >
            <Upload className="w-3.5 h-3.5 text-purple-600" />
            <span>Upload File (CSV / Excel)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className={cn(
              "flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
              activeTab === 'manual' ? "bg-white text-purple-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
            )}
          >
            <Plus className="w-3.5 h-3.5 text-purple-600" />
            <span>Quick Add Single</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={cn(
              "flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
              activeTab === 'list' ? "bg-white text-purple-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
            )}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-purple-600" />
            <span>View All ({holidays.length})</span>
          </button>
        </div>

        {/* Modal Body / Tab Panels */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-4">
          {/* TAB 1: CSV / EXCEL UPLOAD */}
          {activeTab === 'upload' && (
            <div className="space-y-4">
              {/* Template Download Card */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-r from-purple-50 to-indigo-50/60 border border-purple-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <h4 className="font-extrabold text-purple-950 flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 text-purple-700" />
                    <span>Download Standard CSV/Excel Format</span>
                  </h4>
                  <p className="text-gray-600 font-semibold mt-0.5">
                    Required columns: <strong>Date (DD-MM-YYYY)</strong>, <strong>Holiday</strong>, <strong>Type</strong> (Holiday or Optional Holiday).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadSample}
                  className="px-3.5 py-2 bg-white text-purple-800 border border-purple-300 hover:bg-purple-100 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 shadow-2xs transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-purple-600" />
                  <span>Download Sample CSV</span>
                </button>
              </div>

              {/* Drag & Drop File Upload Area */}
              <div 
                onClick={() => fileInputRef.current?.click()}
                className="p-6 rounded-2xl border-2 border-dashed border-purple-300 hover:border-purple-500 bg-purple-50/30 hover:bg-purple-50/50 transition-all flex flex-col items-center justify-center text-center cursor-pointer group"
              >
                <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center mb-2.5 group-hover:scale-110 transition-transform">
                  <Upload className="w-6 h-6" />
                </div>
                <p className="text-xs font-bold text-gray-800">
                  <span className="text-purple-700 underline font-extrabold">Click to upload</span> or drag and drop
                </p>
                <p className="text-[11px] text-gray-500 mt-1">
                  Supports .csv, .txt, .xlsx, .xls spreadsheets
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt,.xlsx,.xls"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>

              {/* Parsed Preview Table */}
              {parsedPreview.length > 0 && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-extrabold text-gray-950 flex items-center gap-1.5">
                      <span>Detected Holidays Preview ({parsedPreview.length})</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => setParsedPreview([])}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Clear Preview
                    </button>
                  </div>

                  <div className="max-h-56 overflow-y-auto rounded-2xl border border-gray-200 bg-white">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-gray-50 text-gray-700 font-black border-b text-[11px]">
                        <tr>
                          <th className="py-2.5 px-3">Date</th>
                          <th className="py-2.5 px-3">Holiday Name</th>
                          <th className="py-2.5 px-3">Type</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-semibold text-gray-900">
                        {parsedPreview.map((item, idx) => (
                          <tr key={idx} className="hover:bg-purple-50/30">
                            <td className="py-2 px-3 font-bold whitespace-nowrap">{formatDisplayDdMmYyyy(item.date)}</td>
                            <td className="py-2 px-3 font-extrabold text-gray-950">{item.name}</td>
                            <td className="py-2 px-3">
                              <span className={cn(
                                "px-2 py-0.5 rounded-full text-[10px] font-black",
                                item.type === 'HOLIDAY' ? "bg-purple-100 text-purple-900" : "bg-amber-100 text-amber-900"
                              )}>
                                {item.type === 'HOLIDAY' ? '🏖️ Holiday' : '✨ Optional Holiday'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setParsedPreview([])}
                      disabled={isSubmitting}
                      className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveBatch}
                      disabled={isSubmitting}
                      className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black shadow-md shadow-purple-600/30 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Save {parsedPreview.length} Holidays to System</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MANUAL QUICK ADD SINGLE */}
          {activeTab === 'manual' && (
            <form onSubmit={handleAddSingle} className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Holiday Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={singleDate}
                    onChange={(e) => setSingleDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Holiday Type *
                  </label>
                  <select
                    value={singleType}
                    onChange={(e) => setSingleType(e.target.value as 'HOLIDAY' | 'OPTIONAL_HOLIDAY')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  >
                    <option value="HOLIDAY">🏖️ Official / Mandatory Holiday (No Tasks)</option>
                    <option value="OPTIONAL_HOLIDAY">✨ Optional / Restricted Holiday</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Holiday Name * (e.g. Diwali, Eid, Christmas)
                </label>
                <input
                  type="text"
                  required
                  placeholder="Enter holiday title..."
                  value={singleName}
                  onChange={(e) => setSingleName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Description / Remarks (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Additional remarks or notes..."
                  value={singleDesc}
                  onChange={(e) => setSingleDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                />
              </div>

              {singleType === 'HOLIDAY' && (
                <div className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-xs text-purple-900 font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-purple-700 shrink-0" />
                  <span>Policy Rule: Is date par koi daily task assign nahi hoga aur na hi kisi task ki end date ye hogi.</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
                <button
                  type="submit"
                  disabled={isSubmitting || !singleName.trim()}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black shadow-md shadow-purple-600/30 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  <span>Save Holiday</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: CURRENT HOLIDAYS LIST */}
          {activeTab === 'list' && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold text-gray-950">
                  Registered Holidays ({holidays.length})
                </h4>
                {holidays.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {holidays.length === 0 ? (
                <div className="py-12 text-center text-gray-400 font-bold text-xs bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                  No company holidays uploaded yet. Upload a CSV/Excel file or add one using the Quick Add tab.
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto rounded-2xl border border-gray-200 bg-white">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-gray-50 text-gray-700 font-black border-b text-[11px] sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Holiday Name</th>
                        <th className="py-2.5 px-3">Type</th>
                        <th className="py-2.5 px-3 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 font-semibold text-gray-900">
                      {holidays.map((h) => (
                        <tr key={h.id} className="hover:bg-purple-50/30 transition-colors">
                          <td className="py-2.5 px-3 font-bold whitespace-nowrap text-gray-950">{formatDisplayDdMmYyyy(h.date)}</td>
                          <td className="py-2.5 px-3 font-black text-gray-950">{h.name}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className={cn(
                              "px-2.5 py-0.5 rounded-full text-[10px] font-black",
                              h.type === 'HOLIDAY' ? "bg-purple-100 text-purple-900 border border-purple-200" : "bg-amber-100 text-amber-900 border border-amber-200"
                            )}>
                              {h.type === 'HOLIDAY' ? '🏖️ Holiday' : '✨ Optional Holiday'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleDelete(h.id, h.name)}
                              className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title="Delete Holiday"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
export default HolidayUploadModal;

