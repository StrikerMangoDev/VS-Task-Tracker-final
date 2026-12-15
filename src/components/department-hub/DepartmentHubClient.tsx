'use client';

import { useState, useMemo, useRef } from 'react';
import {
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Film,
  FolderOpen,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  Plus,
  Search,
  Table2,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  HUB_CATEGORIES,
  HUB_CATEGORY_LABELS,
  formatFileSize,
  getEmbeddableVideoUrl,
  parseHubCategories,
  type HubCategory,
  type HubResourceType,
} from '@/lib/department-hub';

export interface HubDepartmentNode {
  id: string;
  name: string;
  subDepartments: Array<{ id: string; name: string }>;
}

export interface HubResourceItem {
  id: string;
  title: string;
  description: string | null;
  resourceType: string;
  category: string;
  departmentId: string;
  fileUrl: string | null;
  fileName: string | null;
  fileSize: number | null;
  fileExt: string | null;
  videoUrl: string | null;
  createdAt: string;
  updatedAt: string;
  department: {
    id: string;
    name: string;
    parentId: string | null;
    parent: { id: string; name: string } | null;
  };
  createdBy: {
    id: string;
    name: string;
  };
}

interface DepartmentHubClientProps {
  isAdmin: boolean;
  currentDepartmentLabel: string;
  departments: HubDepartmentNode[];
  initialResources: HubResourceItem[];
}

const CATEGORY_BADGE_STYLES: Record<string, string> = {
  KPI_KRA: 'bg-amber-100 text-amber-900 border-amber-300',
  TRAINING_DOC: 'bg-sky-100 text-sky-900 border-sky-300',
  TRAINING_VIDEO: 'bg-rose-100 text-rose-900 border-rose-300',
  SCRIPT: 'bg-violet-100 text-violet-900 border-violet-300',
  SOP_GUIDELINE: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  OTHER: 'bg-stone-100 text-stone-800 border-stone-300',
};

function renderCategoryBadges(rawCategory: string, compact = false) {
  const categories = parseHubCategories(rawCategory);
  const list = categories.length > 0 ? categories : ['OTHER'];
  return list.map((cat) => {
    const label = HUB_CATEGORY_LABELS[cat] || cat;
    const style = CATEGORY_BADGE_STYLES[cat] || 'bg-stone-100 text-stone-800 border-stone-300';
    return (
      <span
        key={cat}
        className={`inline-flex items-center rounded-full font-bold border ${
          compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
        } ${style}`}
      >
        {label}
      </span>
    );
  });
}

function formatDeptName(dept: HubResourceItem['department']): string {
  return dept.parent ? `${dept.parent.name} › ${dept.name}` : dept.name;
}

function getFileTypeLabel(item: HubResourceItem): string {
  if (item.resourceType === 'VIDEO_LINK') return 'VIDEO LINK';
  return (item.fileExt || 'FILE').toUpperCase();
}

function renderResourceIcon(item: HubResourceItem) {
  if (item.resourceType === 'VIDEO_LINK') {
    return <Film className="h-5 w-5 text-rose-700" />;
  }
  const ext = (item.fileExt || '').toLowerCase();
  if (ext === 'xls' || ext === 'xlsx' || ext === 'csv') {
    return <FileSpreadsheet className="h-5 w-5 text-emerald-700" />;
  }
  if (ext === 'pdf') {
    return <FileText className="h-5 w-5 text-red-700" />;
  }
  return <FileText className="h-5 w-5 text-[#9A631A]" />;
}

export default function DepartmentHubClient({
  isAdmin,
  currentDepartmentLabel,
  departments,
  initialResources,
}: DepartmentHubClientProps) {
  const [resources, setResources] = useState<HubResourceItem[]>(initialResources);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedResourceType, setSelectedResourceType] = useState<string>('ALL');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'table'>('grid');

  // Add / Edit Modal State (Admin only)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<HubResourceItem | null>(null);
  const [formType, setFormType] = useState<HubResourceType>('DOCUMENT');
  const [formCategories, setFormCategories] = useState<HubCategory[]>(['KPI_KRA']);
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [formDepartmentId, setFormDepartmentId] = useState<string>('');
  const [formDepartmentIds, setFormDepartmentIds] = useState<string[]>([]);
  const [deptPickerOpen, setDeptPickerOpen] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formVideoUrl, setFormVideoUrl] = useState('');
  const [uploadedFile, setUploadedFile] = useState<{
    fileUrl: string;
    fileName: string;
    fileSize: number;
    fileExt: string;
  } | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Embedded Video Preview Modal State
  const [videoPreviewItem, setVideoPreviewItem] = useState<HubResourceItem | null>(null);

  // Flatten parent departments and their sub-departments into ordered dropdown choices
  const departmentOptions = useMemo(() => {
    const list: Array<{ id: string; label: string; isSub: boolean }> = [];
    for (const parent of departments) {
      list.push({ id: parent.id, label: parent.name, isSub: false });
      for (const sub of parent.subDepartments) {
        list.push({ id: sub.id, label: `${parent.name} › ${sub.name}`, isSub: true });
      }
    }
    return list;
  }, [departments]);

  const filteredResources = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resources.filter((item) => {
      if (selectedCategory !== 'ALL') {
        const itemCats = parseHubCategories(item.category);
        if (!itemCats.includes(selectedCategory)) return false;
      }
      if (selectedResourceType !== 'ALL' && item.resourceType !== selectedResourceType) return false;
      if (selectedDepartmentId !== 'ALL') {
        const matchesDirect = item.departmentId === selectedDepartmentId;
        const matchesParent = item.department.parentId === selectedDepartmentId;
        if (!matchesDirect && !matchesParent) return false;
      }
      if (q) {
        const hay = `${item.title} ${item.description || ''} ${item.fileName || ''} ${formatDeptName(item.department)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resources, search, selectedCategory, selectedResourceType, selectedDepartmentId]);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormType('DOCUMENT');
    setFormCategories(['KPI_KRA']);
    setCatPickerOpen(false);
    const initialDept =
      selectedDepartmentId !== 'ALL' ? selectedDepartmentId : departmentOptions[0]?.id || '';
    setFormDepartmentId(initialDept);
    setFormDepartmentIds(initialDept ? [initialDept] : []);
    setDeptPickerOpen(false);
    setFormTitle('');
    setFormDescription('');
    setFormVideoUrl('');
    setUploadedFile(null);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: HubResourceItem) => {
    setEditingItem(item);
    setFormType(item.resourceType === 'VIDEO_LINK' ? 'VIDEO_LINK' : 'DOCUMENT');
    const parsedCats = parseHubCategories(item.category).filter(
      (c): c is HubCategory => c in HUB_CATEGORY_LABELS
    );
    setFormCategories(parsedCats.length > 0 ? parsedCats : ['OTHER']);
    setCatPickerOpen(false);
    setFormDepartmentId(item.departmentId);
    setFormDepartmentIds(item.departmentId ? [item.departmentId] : []);
    setDeptPickerOpen(false);
    setFormTitle(item.title);
    setFormDescription(item.description || '');
    setFormVideoUrl(item.videoUrl || '');
    setUploadedFile(
      item.fileUrl && item.fileName
        ? {
            fileUrl: item.fileUrl,
            fileName: item.fileName,
            fileSize: item.fileSize || 0,
            fileExt: item.fileExt || 'file',
          }
        : null
    );
    setFormError(null);
    setModalOpen(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFormError(null);
    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append('file', file);

      const res = await fetch('/api/department-hub/upload', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to upload document');
      }

      setUploadedFile({
        fileUrl: data.fileUrl,
        fileName: data.fileName,
        fileSize: data.fileSize || file.size,
        fileExt: data.fileExt || 'file',
      });
      if (!formTitle.trim()) {
        const cleanName = file.name.replace(/\.[^.]+$/, '');
        setFormTitle(cleanName);
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Document upload failed');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const toggleFormDepartmentId = (deptId: string) => {
    setFormDepartmentIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId]
    );
  };

  const toggleFormCategory = (cat: HubCategory) => {
    setFormCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSave = async () => {
    setFormError(null);
    if (!formTitle.trim()) {
      setFormError('Title is required.');
      return;
    }
    if (formCategories.length === 0) {
      setFormError('Please select at least one Document Type.');
      return;
    }
    if (editingItem && !formDepartmentId) {
      setFormError('Please select a Department or Sub-Department.');
      return;
    }
    if (!editingItem && formDepartmentIds.length === 0) {
      setFormError('Please select at least one Department or Sub-Department.');
      return;
    }
    if (!editingItem && formType === 'DOCUMENT' && !uploadedFile) {
      setFormError('Please upload a document file (PDF, Word, Excel, PPT, etc.).');
      return;
    }
    if (formType === 'VIDEO_LINK' && !formVideoUrl.trim()) {
      setFormError('Please enter a video link URL.');
      return;
    }

    setSaving(true);
    try {
      if (editingItem) {
        const res = await fetch(`/api/department-hub/${encodeURIComponent(editingItem.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: formTitle.trim(),
            description: formDescription.trim() || null,
            categories: formCategories,
            departmentId: formDepartmentId,
            ...(editingItem.resourceType === 'VIDEO_LINK'
              ? { videoUrl: formVideoUrl.trim() }
              : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update resource');
        setResources((prev) => prev.map((r) => (r.id === editingItem.id ? data.resource : r)));
      } else {
        const res = await fetch('/api/department-hub', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: formTitle.trim(),
            description: formDescription.trim() || null,
            resourceType: formType,
            categories: formCategories,
            departmentIds: formDepartmentIds,
            ...(formType === 'DOCUMENT' && uploadedFile
              ? {
                  fileUrl: uploadedFile.fileUrl,
                  fileName: uploadedFile.fileName,
                  fileSize: uploadedFile.fileSize,
                  fileExt: uploadedFile.fileExt,
                }
              : { videoUrl: formVideoUrl.trim() }),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save resource');
        const createdList: HubResourceItem[] = Array.isArray(data.resources)
          ? data.resources
          : data.resource
            ? [data.resource]
            : [];
        if (createdList.length > 0) {
          setResources((prev) => [...createdList, ...prev]);
        }
      }

      setModalOpen(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save resource');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: HubResourceItem) => {
    if (!confirm(`Delete "${item.title}"? This cannot be undone.`)) return;
    try {
      const res = await fetch(`/api/department-hub/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Failed to delete resource');
        return;
      }
      setResources((prev) => prev.filter((r) => r.id !== item.id));
    } catch {
      alert('Failed to delete resource');
    }
  };

  const getDocumentViewHref = (item: HubResourceItem): string => {
    if (!item.fileUrl) return '#';
    const ext = (item.fileExt || '').toLowerCase();
    if (ext === 'pdf' && item.fileUrl.startsWith('/uploads/')) {
      return `${item.fileUrl}?inline=1`;
    }
    return item.fileUrl;
  };

  const previewEmbedUrl = videoPreviewItem ? getEmbeddableVideoUrl(videoPreviewItem.videoUrl) : null;

  return (
    <div className="space-y-5 max-w-[1400px] mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 glass-card-95 rounded-2xl p-5 border border-white/40 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#1F2421] flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#D4AF37] to-[#A47148] text-white flex items-center justify-center shadow-sm">
              <BookOpen className="h-5 w-5" />
            </span>
            <span>Knowledge Hub</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#5C5449] mt-1">
            Sub-department KPI/KRA documents, training guides, scripts, SOPs & training video links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isAdmin && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50/90 border border-amber-300/70 px-3 py-1.5 text-xs font-bold text-[#7A4B12]">
              <Building2 className="h-3.5 w-3.5 text-[#C88A20]" />
              <span>Your Department: {currentDepartmentLabel}</span>
            </div>
          )}

          {isAdmin && (
            <Button
              type="button"
              onClick={openCreateModal}
              className="bg-gradient-to-r from-[#C88A20] to-[#A47148] hover:from-[#B27716] hover:to-[#8B5E3C] text-white font-bold shadow-md cursor-pointer"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Add Document / Video
            </Button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <Card className="glass-card-95 rounded-2xl border border-white/40">
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="relative md:col-span-5">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-500" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by title, filename, description..."
                className="pl-9 h-9 glass-input text-sm font-medium"
              />
            </div>

            {isAdmin && (
              <div className="md:col-span-4">
                <Select
                  value={selectedDepartmentId}
                  onValueChange={(val) => setSelectedDepartmentId(val || 'ALL')}
                >
                  <SelectTrigger className="h-9 glass-input text-sm font-semibold">
                    <SelectValue placeholder="Filter by Department">
                      {selectedDepartmentId === 'ALL'
                        ? 'All Departments & Sub-Departments'
                        : departmentOptions.find((d) => d.id === selectedDepartmentId)?.label ||
                          'Select Department'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-[#FFFDF7] border border-[#D4AF37]/40 shadow-xl z-[100] max-h-72">
                    <SelectItem value="ALL" className="font-bold">
                      All Departments & Sub-Departments
                    </SelectItem>
                    {departmentOptions.map((d) => (
                      <SelectItem
                        key={d.id}
                        value={d.id}
                        className={d.isSub ? 'pl-6 text-xs font-semibold text-amber-900' : 'font-bold'}
                      >
                        {d.isSub ? `↳ ${d.label}` : d.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className={isAdmin ? 'md:col-span-3' : 'md:col-span-7 flex md:justify-end'}>
              <div className="inline-flex rounded-xl bg-white/60 border border-black/10 p-0.5">
                {[
                  { id: 'ALL', label: 'All' },
                  { id: 'DOCUMENT', label: 'Docs' },
                  { id: 'VIDEO_LINK', label: 'Videos' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedResourceType(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      selectedResourceType === tab.id
                        ? 'bg-[#A47148] text-white shadow-xs'
                        : 'text-gray-700 hover:bg-white/70'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Document Type Filter Pills & View Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                  selectedCategory === 'ALL'
                    ? 'bg-[#2A2B2E] text-white border-[#2A2B2E]'
                    : 'bg-white/70 text-gray-700 border-black/10 hover:bg-white'
                }`}
              >
                All Types ({resources.length})
              </button>
              {HUB_CATEGORIES.map((cat) => (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() => setSelectedCategory(cat.value)}
                  className={`px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                    selectedCategory === cat.value
                      ? 'bg-[#A47148] text-white border-[#A47148]'
                      : 'bg-white/70 text-gray-700 border-black/10 hover:bg-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 rounded-xl bg-white/60 border border-black/10 p-0.5 shrink-0">
              {[
                { id: 'grid' as const, label: 'Grid', Icon: LayoutGrid },
                { id: 'list' as const, label: 'List', Icon: List },
                { id: 'table' as const, label: 'Table', Icon: Table2 },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewMode(id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewMode === id
                      ? 'bg-[#2A2B2E] text-white shadow-xs'
                      : 'text-gray-700 hover:bg-white/70'
                  }`}
                  title={`${label} View`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Resources Display (Grid / List / Table) */}
      {filteredResources.length === 0 ? (
        <Card className="glass-card-95 rounded-2xl border border-white/40">
          <CardContent className="py-14 flex flex-col items-center justify-center text-center">
            <div className="h-14 w-14 rounded-2xl bg-amber-100/80 text-[#9A631A] flex items-center justify-center mb-3">
              <FolderOpen className="h-7 w-7" />
            </div>
            <h3 className="text-base font-bold text-[#1F2421]">No documents or videos found</h3>
            <p className="text-xs text-[#6B6459] max-w-md mt-1">
              {isAdmin
                ? 'Click "Add Document / Video" to upload KPI/KRA PDFs, Word docs, scripts, or training video links for any department.'
                : `No Knowledge Hub items have been added for ${currentDepartmentLabel} yet.`}
            </p>
          </CardContent>
        </Card>
      ) : (() => {
        const renderPrimaryActions = (item: HubResourceItem, compact = false) => {
          const canPreviewPdf =
            item.resourceType === 'DOCUMENT' && (item.fileExt || '').toLowerCase() === 'pdf';
          return (
            <div className="flex items-center gap-1.5 shrink-0">
              {item.resourceType === 'DOCUMENT' && item.fileUrl && (
                <>
                  {canPreviewPdf && (
                    <a
                      href={getDocumentViewHref(item)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/80 hover:bg-white border border-black/15 text-xs font-bold text-gray-800 transition-colors"
                    >
                      <Eye className="h-3.5 w-3.5 text-[#A47148]" />
                      {!compact && <span>View</span>}
                    </a>
                  )}
                  <a
                    href={item.fileUrl}
                    download={item.fileName || undefined}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#A47148] hover:bg-[#8B5E3C] text-white text-xs font-bold shadow-2xs transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {!compact && <span>Download</span>}
                  </a>
                </>
              )}

              {item.resourceType === 'VIDEO_LINK' && item.videoUrl && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setVideoPreviewItem(item)}
                    className="h-7 px-3 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Video className="h-3.5 w-3.5 mr-1" />
                    Watch
                  </Button>
                  <a
                    href={item.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-white/80 hover:bg-white border border-black/15 text-gray-700"
                    title="Open Video in New Tab"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </>
              )}
            </div>
          );
        };

        const renderAdminButtons = (item: HubResourceItem) =>
          isAdmin ? (
            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => openEditModal(item)}
                className="h-7 w-7 text-gray-600 hover:text-amber-800 hover:bg-amber-50"
                title="Edit"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => handleDelete(item)}
                className="h-7 w-7 text-gray-500 hover:text-red-600 hover:bg-red-50"
                title="Delete"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : null;

        if (viewMode === 'list') {
          return (
            <div className="space-y-2.5">
              {filteredResources.map((item) => {
                const fileBadge = getFileTypeLabel(item);

                return (
                  <Card
                    key={item.id}
                    className="glass-card-95 rounded-2xl border border-white/50 hover:border-[#D4AF37]/60 transition-all shadow-xs"
                  >
                    <CardContent className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="flex items-start md:items-center gap-3 min-w-0 flex-1">
                        <div className="h-10 w-10 rounded-xl bg-amber-50 border border-[#D4AF37]/35 flex items-center justify-center shrink-0">
                          {renderResourceIcon(item)}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-sm font-extrabold text-[#1F2421] truncate max-w-full">
                              {item.title}
                            </h3>
                            {renderCategoryBadges(item.category, true)}
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-black/5 text-gray-800 border border-black/10">
                              {fileBadge}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-gray-600">
                            <span className="inline-flex items-center gap-1 font-bold text-[#8E5C1B]">
                              <Building2 className="h-3 w-3 shrink-0" />
                              {formatDeptName(item.department)}
                            </span>
                            <span className="truncate max-w-[260px] font-medium">
                              {item.resourceType === 'DOCUMENT'
                                ? `${item.fileName || 'Document'}${item.fileSize ? ` (${formatFileSize(item.fileSize)})` : ''}`
                                : item.videoUrl}
                            </span>
                            <span className="text-gray-500">By {item.createdBy.name}</span>
                          </div>
                          {item.description && (
                            <p className="text-xs text-[#575046] truncate">{item.description}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-black/10">
                        {renderPrimaryActions(item)}
                        {renderAdminButtons(item)}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          );
        }

        if (viewMode === 'table') {
          return (
            <Card className="glass-card-95 rounded-2xl border border-white/50 overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-amber-50/80 border-b border-black/10 text-[11px] font-extrabold uppercase tracking-wider text-[#5C4321]">
                      <th className="py-3 px-4">Resource</th>
                      <th className="py-3 px-3">Type</th>
                      <th className="py-3 px-3">Department</th>
                      <th className="py-3 px-3">Format / Size</th>
                      <th className="py-3 px-3">Added By</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5">
                    {filteredResources.map((item) => {
                      const fileBadge = getFileTypeLabel(item);

                      return (
                        <tr key={item.id} className="hover:bg-amber-50/40 transition-colors">
                          <td className="py-3 px-4 max-w-[300px]">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="h-8 w-8 rounded-lg bg-amber-50 border border-[#D4AF37]/30 flex items-center justify-center shrink-0">
                                {renderResourceIcon(item)}
                              </div>
                              <div className="min-w-0">
                                <p className="font-extrabold text-[#1F2421] truncate" title={item.title}>
                                  {item.title}
                                </p>
                                <p className="text-[11px] text-gray-500 truncate">
                                  {item.resourceType === 'DOCUMENT' ? item.fileName : item.videoUrl}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1">
                              {renderCategoryBadges(item.category, true)}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap font-bold text-[#8E5C1B]">
                            {formatDeptName(item.department)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-gray-700 font-semibold">
                            <span>{fileBadge}</span>
                            {item.fileSize ? (
                              <span className="text-gray-500 font-normal ml-1">
                                ({formatFileSize(item.fileSize)})
                              </span>
                            ) : null}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-gray-600 font-medium">
                            {item.createdBy.name}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              {renderPrimaryActions(item)}
                              {renderAdminButtons(item)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          );
        }

        return (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredResources.map((item) => {
              const fileBadge = getFileTypeLabel(item);

              return (
                <Card
                  key={item.id}
                  className="glass-card-95 rounded-2xl border border-white/50 hover:border-[#D4AF37]/60 transition-all shadow-sm flex flex-col justify-between"
                >
                  <CardContent className="p-4 space-y-3 flex-1 flex flex-col">
                    {/* Top Badges Row */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {renderCategoryBadges(item.category)}
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-black/5 text-gray-800 border border-black/10">
                          {fileBadge}
                        </span>
                      </div>

                      {renderAdminButtons(item)}
                    </div>

                    {/* Title & Icon */}
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 rounded-xl bg-amber-50 border border-[#D4AF37]/35 flex items-center justify-center shrink-0 mt-0.5">
                        {renderResourceIcon(item)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-extrabold text-[#1F2421] leading-snug line-clamp-2">
                          {item.title}
                        </h3>
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#8E5C1B]">
                          <Building2 className="h-3 w-3 shrink-0" />
                          <span className="truncate">{formatDeptName(item.department)}</span>
                        </p>
                      </div>
                    </div>

                    {/* Description */}
                    {item.description && (
                      <p className="text-xs text-[#575046] leading-relaxed line-clamp-3">
                        {item.description}
                      </p>
                    )}

                    {/* File Name / Video Link Details */}
                    <div className="mt-auto pt-2 border-t border-black/10 space-y-2.5">
                      {item.resourceType === 'DOCUMENT' ? (
                        <div className="flex items-center justify-between text-[11px] text-gray-600 gap-2">
                          <span className="truncate font-semibold">{item.fileName || 'Document'}</span>
                          {item.fileSize ? (
                            <span className="shrink-0 font-bold text-gray-500">
                              {formatFileSize(item.fileSize)}
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-[11px] text-gray-600">
                          <Link2 className="h-3.5 w-3.5 text-rose-700 shrink-0" />
                          <span className="truncate font-medium">{item.videoUrl}</span>
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-gray-500 font-medium truncate">
                          By {item.createdBy.name}
                        </span>
                        {renderPrimaryActions(item)}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        );
      })()}

      {/* Admin Add / Edit Resource Modal */}
      {isAdmin && (
        <Dialog open={modalOpen} onOpenChange={setModalOpen}>
          <DialogContent
            className="!flex !flex-col gap-3.5 p-6 !overflow-hidden rounded-2xl bg-[#FFFDF8]/95 backdrop-blur-xl border border-[#D4AF37]/40 shadow-2xl"
            style={{ width: 'min(820px, 94vw)', maxWidth: 'min(820px, 94vw)' }}
          >
            <DialogHeader className="shrink-0 pr-8">
              <DialogTitle className="flex items-center gap-2 text-lg font-extrabold text-[#1F2421]">
                <BookOpen className="h-5 w-5 text-[#C88A20] shrink-0" />
                <span>{editingItem ? 'Edit Knowledge Hub Resource' : 'Add to Knowledge Hub'}</span>
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-3.5 w-full min-w-0">
              {/* Resource Type Switcher (only when creating) */}
              {!editingItem && (
                <div className="space-y-1.5 w-full min-w-0">
                  <label className="text-xs font-bold text-gray-800 block">Upload Mode *</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setFormType('DOCUMENT');
                        setFormError(null);
                      }}
                      className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer w-full min-w-0 ${
                        formType === 'DOCUMENT'
                          ? 'bg-[#A47148] text-white border-[#A47148] shadow-sm'
                          : 'bg-white text-gray-700 border-black/15 hover:bg-amber-50'
                      }`}
                    >
                      <Upload className="h-4 w-4 shrink-0" />
                      <span className="truncate">Upload Document (PDF / Word / File)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormType('VIDEO_LINK');
                        if (
                          formCategories.length === 1 &&
                          (formCategories[0] === 'KPI_KRA' || formCategories[0] === 'TRAINING_DOC')
                        ) {
                          setFormCategories(['TRAINING_VIDEO']);
                        }
                        setFormError(null);
                      }}
                      className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer w-full min-w-0 ${
                        formType === 'VIDEO_LINK'
                          ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                          : 'bg-white text-gray-700 border-black/15 hover:bg-rose-50'
                      }`}
                    >
                      <Video className="h-4 w-4 shrink-0" />
                      <span className="truncate">Add Training / Script Video Link</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Target Department & Document Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full min-w-0">
                <div className="space-y-1 w-full min-w-0">
                  <label className="text-xs font-bold text-gray-800 block">
                    For Department / Sub-Department *
                  </label>
                  {editingItem ? (
                    <Select
                      value={formDepartmentId}
                      onValueChange={(val) => setFormDepartmentId(val || '')}
                    >
                      <SelectTrigger className="w-full h-9 bg-white border border-black/20 text-xs font-semibold">
                        <SelectValue placeholder="Select Department *">
                          {departmentOptions.find((d) => d.id === formDepartmentId)?.label ||
                            'Select Department *'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent className="bg-[#FFFDF7] border border-[#D4AF37]/40 shadow-xl z-[120] max-h-64">
                        {departmentOptions.map((d) => (
                          <SelectItem
                            key={d.id}
                            value={d.id}
                            className={d.isSub ? 'pl-6 text-xs font-semibold text-amber-900' : 'text-xs font-bold'}
                          >
                            {d.isSub ? `↳ ${d.label}` : d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Popover open={deptPickerOpen} onOpenChange={setDeptPickerOpen}>
                      <PopoverTrigger
                        type="button"
                        className="w-full h-9 px-3 rounded-md bg-white border border-black/20 text-xs font-semibold text-gray-800 flex items-center justify-between gap-2 hover:bg-amber-50/40 transition-colors cursor-pointer"
                      >
                        <span className="truncate">
                          {formDepartmentIds.length === 0
                            ? 'Select Department(s) *'
                            : formDepartmentIds.length === 1
                              ? (departmentOptions.find((d) => d.id === formDepartmentIds[0])?.label || '1 Department selected')
                              : formDepartmentIds.length === departmentOptions.length
                                ? `All Departments (${formDepartmentIds.length})`
                                : `${formDepartmentIds.length} Departments selected`}
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                      </PopoverTrigger>
                      <PopoverContent
                        align="start"
                        className="w-80 max-w-[90vw] p-2 bg-[#FFFDF7] border border-[#D4AF37]/40 shadow-xl z-[130] rounded-xl"
                      >
                        <div className="flex items-center justify-between px-2 py-1.5 border-b border-amber-100 mb-1.5 text-[11px] font-bold">
                          <span className="text-gray-600">{formDepartmentIds.length} selected</span>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => setFormDepartmentIds(departmentOptions.map((d) => d.id))}
                              className="text-[#A47148] hover:underline cursor-pointer"
                            >
                              Select All
                            </button>
                            {formDepartmentIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setFormDepartmentIds([])}
                                className="text-gray-500 hover:underline cursor-pointer"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="max-h-56 overflow-y-auto space-y-0.5 pr-1">
                          {departmentOptions.map((d) => {
                            const checked = formDepartmentIds.includes(d.id);
                            return (
                              <button
                                key={d.id}
                                type="button"
                                onClick={() => toggleFormDepartmentId(d.id)}
                                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                                  checked
                                    ? 'bg-amber-100/80 text-amber-950 font-bold'
                                    : 'hover:bg-amber-50 text-gray-800'
                                } ${d.isSub ? 'pl-6 text-[11px] font-semibold' : 'text-xs font-bold'}`}
                              >
                                <span className="truncate">{d.isSub ? `↳ ${d.label}` : d.label}</span>
                                <span
                                  className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                                    checked
                                      ? 'bg-[#A47148] border-[#A47148] text-white'
                                      : 'border-gray-300 bg-white'
                                  }`}
                                >
                                  {checked && <Check className="h-3 w-3" />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </PopoverContent>
                    </Popover>
                  )}
                  <p className="text-[10px] text-gray-500 leading-tight">
                    {editingItem
                      ? 'Only users in the selected department will see this item.'
                      : 'Select 1 or more departments — users in all selected departments will see this item.'}
                  </p>
                </div>

                <div className="space-y-1 w-full min-w-0">
                  <label className="text-xs font-bold text-gray-800 block">Document Type *</label>
                  <Popover open={catPickerOpen} onOpenChange={setCatPickerOpen}>
                    <PopoverTrigger
                      type="button"
                      className="w-full h-9 px-3 rounded-md bg-white border border-black/20 text-xs font-semibold text-gray-800 flex items-center justify-between gap-2 hover:bg-amber-50/40 transition-colors cursor-pointer"
                    >
                      <span
                        className="truncate"
                        title={formCategories.map((c) => HUB_CATEGORY_LABELS[c] || c).join(', ')}
                      >
                        {formCategories.length === 0
                          ? 'Select Document Type(s) *'
                          : formCategories.length === HUB_CATEGORIES.length
                            ? `All Document Types (${formCategories.length})`
                            : formCategories.map((c) => HUB_CATEGORY_LABELS[c] || c).join(', ')}
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-72 max-w-[90vw] p-2 bg-[#FFFDF7] border border-[#D4AF37]/40 shadow-xl z-[130] rounded-xl"
                    >
                      <div className="flex items-center justify-between px-2 py-1.5 border-b border-amber-100 mb-1.5 text-[11px] font-bold">
                        <span className="text-gray-600">{formCategories.length} selected</span>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setFormCategories(HUB_CATEGORIES.map((c) => c.value))}
                            className="text-[#A47148] hover:underline cursor-pointer"
                          >
                            Select All
                          </button>
                          {formCategories.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setFormCategories([])}
                              className="text-gray-500 hover:underline cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="max-h-56 overflow-y-auto space-y-0.5 pr-1">
                        {HUB_CATEGORIES.map((cat) => {
                          const checked = formCategories.includes(cat.value);
                          return (
                            <button
                              key={cat.value}
                              type="button"
                              onClick={() => toggleFormCategory(cat.value)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold transition-colors cursor-pointer ${
                                checked
                                  ? 'bg-amber-100/80 text-amber-950 font-bold'
                                  : 'hover:bg-amber-50 text-gray-800'
                              }`}
                            >
                              <span className="truncate">{cat.label}</span>
                              <span
                                className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                                  checked
                                    ? 'bg-[#A47148] border-[#A47148] text-white'
                                    : 'border-gray-300 bg-white'
                                }`}
                              >
                                {checked && <Check className="h-3 w-3" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </PopoverContent>
                  </Popover>
                  <p className="text-[10px] text-gray-500 leading-tight">
                    Select 1 or more document types for this resource.
                  </p>
                </div>
              </div>

              {/* Title */}
              <div className="space-y-1 w-full min-w-0">
                <label className="text-xs font-bold text-gray-800 block">Title *</label>
                <Input
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Monthly KRA & KPI Sheet / Reel Script Template"
                  className="w-full h-9 bg-white border border-black/20 text-sm font-medium"
                />
              </div>

              {/* File Picker OR Video URL Input */}
              {formType === 'DOCUMENT' ? (
                !editingItem ? (
                  <div className="space-y-1 w-full min-w-0">
                    <label className="text-xs font-bold text-gray-800 block">
                      Upload File (PDF, Word, Excel, PPT, TXT, CSV, ZIP, Images) *
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar,image/*"
                      className="hidden"
                      onChange={handleFileChange}
                    />
                    <div className="w-full min-w-0 overflow-hidden rounded-xl border-2 border-dashed border-[#D4AF37]/50 bg-amber-50/40 p-3 flex flex-col items-center justify-center text-center gap-1.5">
                      {uploadingFile ? (
                        <div className="flex items-center gap-2 text-xs font-bold text-[#9A631A]">
                          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                          <span>Uploading file...</span>
                        </div>
                      ) : uploadedFile ? (
                        <div className="flex items-center justify-between gap-3 w-full min-w-0 bg-white rounded-lg px-3 py-2 border border-amber-200 overflow-hidden">
                          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                            <FileText className="h-4 w-4 text-[#A47148] shrink-0" />
                            <span className="text-xs font-bold text-gray-800 truncate min-w-0 flex-1 text-left" title={uploadedFile.fileName}>
                              {uploadedFile.fileName}
                            </span>
                            <span className="text-[10px] text-gray-500 shrink-0 whitespace-nowrap">
                              ({formatFileSize(uploadedFile.fileSize)})
                            </span>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => fileInputRef.current?.click()}
                            className="h-7 text-xs shrink-0 cursor-pointer"
                          >
                            Replace
                          </Button>
                        </div>
                      ) : (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => fileInputRef.current?.click()}
                            className="bg-white border-[#D4AF37]/60 text-[#7A4B12] font-bold text-xs cursor-pointer"
                          >
                            <Upload className="h-3.5 w-3.5 mr-1.5" />
                            Choose Document File
                          </Button>
                          <p className="text-[11px] text-gray-500">
                            Supports PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, TXT, CSV, ZIP & Images
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="w-full min-w-0 overflow-hidden rounded-lg bg-amber-50/70 border border-amber-200 px-3 py-2 text-xs text-gray-700 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#A47148] shrink-0" />
                    <span className="truncate font-semibold min-w-0 flex-1">{editingItem.fileName}</span>
                  </div>
                )
              ) : (
                <div className="space-y-1 w-full min-w-0">
                  <label className="text-xs font-bold text-gray-800 block">Video Link URL *</label>
                  <Input
                    type="url"
                    value={formVideoUrl}
                    onChange={(e) => setFormVideoUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=... or Loom / Drive link"
                    className="w-full h-9 bg-white border border-black/20 text-sm"
                  />
                </div>
              )}

              {/* Description */}
              <div className="space-y-1 w-full min-w-0">
                <label className="text-xs font-bold text-gray-800 block">Notes / Description (Optional)</label>
                <Textarea
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  rows={2}
                  placeholder="Short instructions, KPI notes, or script context..."
                  className="w-full min-h-[58px] bg-white border border-black/20 text-sm resize-none"
                />
              </div>

              {formError && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-bold text-red-700">
                  {formError}
                </div>
              )}
            </div>

            <DialogFooter className="shrink-0 pt-1">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={saving || uploadingFile}
                onClick={handleSave}
                className="bg-[#A47148] hover:bg-[#8B5E3C] text-white font-bold cursor-pointer"
              >
                {saving ? 'Saving...' : editingItem ? 'Save Changes' : 'Save Resource'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Video Player Modal */}
      <Dialog open={Boolean(videoPreviewItem)} onOpenChange={(open) => !open && setVideoPreviewItem(null)}>
        <DialogContent
          className="!flex !flex-col bg-[#1A1612] border border-[#D4AF37]/50 text-white p-0 !overflow-hidden"
          style={{ width: 'min(860px, 94vw)', maxWidth: 'min(860px, 94vw)' }}
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/15">
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold truncate">{videoPreviewItem?.title}</h3>
              {videoPreviewItem && (
                <p className="text-[11px] text-amber-200/80 truncate">
                  {formatDeptName(videoPreviewItem.department)} •{' '}
                  {parseHubCategories(videoPreviewItem.category)
                    .map((c) => HUB_CATEGORY_LABELS[c] || c)
                    .join(', ')}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {videoPreviewItem?.videoUrl && (
                <a
                  href={videoPreviewItem.videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Original
                </a>
              )}
              <button
                type="button"
                onClick={() => setVideoPreviewItem(null)}
                className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
                aria-label="Close video"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="p-4">
            {previewEmbedUrl ? (
              <div className="w-full aspect-video rounded-xl overflow-hidden bg-black">
                <iframe
                  src={previewEmbedUrl}
                  title={videoPreviewItem?.title || 'Training Video'}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm text-amber-100">
                  Direct preview isn&apos;t supported for this host. Open the video in a new tab:
                </p>
                {videoPreviewItem?.videoUrl && (
                  <a
                    href={videoPreviewItem.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Watch External Video
                  </a>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
