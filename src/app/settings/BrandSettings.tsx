'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRouter } from 'next/navigation';
import { Trash2, Pencil, Tag, Building2 } from 'lucide-react';

export default function BrandSettings({ moduleObj, departmentId }: any) {
  const router = useRouter();
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [dialogType, setDialogType] = useState<'TASK_TYPE' | 'BRAND_NAME' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const channels = moduleObj?.channels || [];
  const taskTypes = channels.filter((c: any) => c.platform === 'TASK_TYPE');
  const brandNames = channels.filter((c: any) => c.platform === 'BRAND_NAME');

  const handleOpenAdd = (type: 'TASK_TYPE' | 'BRAND_NAME') => {
    setEditingId(null);
    setItemName('');
    setItemDesc('');
    setDialogType(type);
  };

  const handleOpenEdit = (item: any, type: 'TASK_TYPE' | 'BRAND_NAME') => {
    setEditingId(item.id);
    setItemName(item.name || '');
    setItemDesc(item.description || '');
    setDialogType(type);
  };

  const handleSave = async () => {
    if (!itemName.trim() || !dialogType) {
      alert("Name is required");
      return;
    }

    setIsSaving(true);
    try {
      if (editingId) {
        const res = await fetch('/api/settings/channels', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editingId,
            name: itemName,
            description: itemDesc
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update");
        alert(`${dialogType === 'TASK_TYPE' ? 'Task Type' : 'Brand Name'} updated successfully!`);
      } else {
        const res = await fetch('/api/settings/channels', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: itemName,
            platform: dialogType,
            description: itemDesc,
            moduleId: moduleObj?.id || null,
            departmentId
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to save");
        alert(`${dialogType === 'TASK_TYPE' ? 'Task Type' : 'Brand Name'} added successfully!`);
      }

      setItemName('');
      setItemDesc('');
      setEditingId(null);
      setDialogType(null);
      router.refresh();
    } catch (error: any) {
      console.error(error);
      alert(error?.message || "Failed to save item");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this item?")) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/settings/channels?id=${id}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error("Failed to delete");
      router.refresh();
    } catch (error) {
      console.error(error);
      alert("Failed to delete item");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Task Types */}
      <div className="rounded-2xl p-5 bg-white/30 backdrop-blur-xl border border-white/50 shadow-xs">
        <div className="flex justify-between items-center mb-5">
          <div>
            <h3 className="text-base font-bold text-[#2A2B2E] flex items-center gap-2">
              <Tag className="h-4.5 w-4.5 text-[#A47148]" /> 1. Brand Task Types
            </h3>
            <p className="text-xs text-gray-600 mt-0.5">Manage task categories (e.g. Graphic Design, Video Editing). These appear in the Task Type dropdown when assigning Brand tasks.</p>
          </div>
          <Button 
            onClick={() => handleOpenAdd('TASK_TYPE')}
            className="bg-[#A47148] hover:bg-[#8B5E3C] text-white font-semibold shadow-xs px-3.5 py-1.5 h-9 text-xs rounded-lg"
          >
            + Add Task Type
          </Button>
        </div>

        {taskTypes.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[110px] border-2 border-dashed border-gray-300/60 rounded-xl bg-white/20">
            <p className="text-gray-600 font-medium text-xs">No Task Types added yet. Click &quot;+ Add Task Type&quot; to create one.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {taskTypes.map((t: any) => (
              <div key={t.id} className="p-3 rounded-xl border border-white/60 bg-white/30 backdrop-blur-md shadow-xs flex items-center justify-between hover:bg-white/50 transition-all">
                <div className="pr-2 min-w-0">
                  <h4 className="font-bold text-gray-800 text-xs truncate">{t.name}</h4>
                  {t.description && <p className="text-[11px] text-gray-600 mt-0.5 truncate">{t.description}</p>}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button 
                    variant="ghost" 
                    size="icon"
                    onClick={() => handleOpenEdit(t, 'TASK_TYPE')}
                    className="h-7 w-7 text-gray-600 hover:text-[#A47148] hover:bg-white/60"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="icon"
                    disabled={deletingId === t.id}
                    onClick={() => handleDelete(t.id)}
                    className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50/80"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 2: Brand Names */}
      <div className="rounded-2xl p-5 bg-white/30 backdrop-blur-xl border border-white/50 shadow-xs">
        <div className="flex justify-between items-center mb-5">
          <div>
            <h3 className="text-base font-bold text-[#2A2B2E] flex items-center gap-2">
              <Building2 className="h-4.5 w-4.5 text-[#A47148]" /> 2. Brand Names
            </h3>
            <p className="text-xs text-gray-600 mt-0.5">Manage brand names (e.g. Vastu Shikhar, Project A). These appear in the Brand Name dropdown when assigning Brand tasks.</p>
          </div>
          <Button 
            onClick={() => handleOpenAdd('BRAND_NAME')}
            className="bg-[#A47148] hover:bg-[#8B5E3C] text-white font-semibold shadow-xs px-3.5 py-1.5 h-9 text-xs rounded-lg"
          >
            + Add Brand Name
          </Button>
        </div>

        {brandNames.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[110px] border-2 border-dashed border-gray-300/60 rounded-xl bg-white/20">
            <p className="text-gray-600 font-medium text-xs">No Brand Names added yet. Click &quot;+ Add Brand Name&quot; to create one.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {brandNames.map((b: any) => (
              <div key={b.id} className="p-3 rounded-xl border border-white/60 bg-white/30 backdrop-blur-md shadow-xs flex items-center justify-between hover:bg-white/50 transition-all">
                <div className="pr-2 min-w-0">
                  <h4 className="font-bold text-gray-800 text-xs truncate">{b.name}</h4>
                  {b.description && <p className="text-[11px] text-gray-600 mt-0.5 truncate">{b.description}</p>}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button 
                    variant="ghost" 
                    size="icon"
                    onClick={() => handleOpenEdit(b, 'BRAND_NAME')}
                    className="h-7 w-7 text-gray-600 hover:text-[#A47148] hover:bg-white/60"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="icon"
                    disabled={deletingId === b.id}
                    onClick={() => handleDelete(b.id)}
                    className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50/80"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={!!dialogType} onOpenChange={(open) => { if (!open) { setDialogType(null); setEditingId(null); } }}>
        <DialogContent className="border border-white/30 sm:max-w-[425px] bg-white/10 backdrop-blur-3xl shadow-2xl rounded-2xl p-6 text-gray-900">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-gray-900">
              {editingId 
                ? (dialogType === 'TASK_TYPE' ? 'Edit Task Type' : 'Edit Brand Name') 
                : (dialogType === 'TASK_TYPE' ? 'Add New Task Type' : 'Add New Brand Name')}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-gray-800">
                {dialogType === 'TASK_TYPE' ? 'Task Type Name' : 'Brand Name'} <span className="text-red-500">*</span>
              </Label>
              <Input 
                value={itemName} 
                onChange={e => setItemName(e.target.value)} 
                placeholder={dialogType === 'TASK_TYPE' ? 'e.g. Graphic Design' : 'e.g. Vastu Shikhar'} 
                className="h-10 bg-white/40 backdrop-blur-md text-gray-900 font-semibold border border-white/50 focus:bg-white/60 focus:border-[#A47148] transition-all rounded-xl shadow-xs" 
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-bold text-gray-800">Description (Optional)</Label>
              <Textarea 
                value={itemDesc}
                onChange={e => setItemDesc(e.target.value)}
                placeholder="Brief description..."
                className="resize-none bg-white/40 backdrop-blur-md text-gray-900 font-semibold border border-white/50 focus:bg-white/60 focus:border-[#A47148] transition-all rounded-xl shadow-xs" 
                rows={3} 
              />
            </div>
            <div className="pt-2 flex justify-end">
              <Button onClick={handleSave} disabled={isSaving} className="bg-[#A47148] hover:bg-[#8B5E3C] text-white w-full shadow-md rounded-xl h-10 font-bold">
                {isSaving ? 'Saving...' : (editingId ? 'Update Item' : `Save ${dialogType === 'TASK_TYPE' ? 'Task Type' : 'Brand Name'}`)}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
