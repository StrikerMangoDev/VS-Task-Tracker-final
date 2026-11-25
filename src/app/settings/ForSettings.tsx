'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRouter } from 'next/navigation';
import { Trash2, Pencil, Building2, Plus, Sparkles } from 'lucide-react';

interface ForSettingsProps {
  moduleObj?: any;
  departmentId?: string;
}

export default function ForSettings({ moduleObj, departmentId }: ForSettingsProps) {
  const router = useRouter();
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const channels = moduleObj?.channels || [];
  // For SEO, channels with platform FOR_CLIENT or BRAND_NAME represent 'For' items
  const forItems = channels.filter(
    (c: any) => (c.platform === 'FOR_CLIENT' || c.platform === 'BRAND_NAME') && c.isActive !== false
  );

  const handleOpenAdd = () => {
    setEditingId(null);
    setItemName('');
    setItemDesc('');
    setDialogOpen(true);
  };

  const handleOpenEdit = (item: any) => {
    setEditingId(item.id);
    setItemName(item.name || '');
    setItemDesc(item.description || '');
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!itemName.trim()) {
      alert("Please enter a name for this 'For' item");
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
            name: itemName.trim(),
            description: itemDesc.trim() || null
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update item");
        alert("'For' item updated successfully!");
      } else {
        const res = await fetch('/api/settings/channels', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: itemName.trim(),
            platform: 'FOR_CLIENT',
            description: itemDesc.trim() || null,
            moduleId: moduleObj?.id || null,
            departmentId: departmentId || moduleObj?.departmentId
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to create item");
        alert("'For' item added successfully!");
      }

      setItemName('');
      setItemDesc('');
      setEditingId(null);
      setDialogOpen(false);
      router.refresh();
    } catch (error: any) {
      console.error(error);
      alert(error?.message || "Failed to save item");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete "${name}"?`)) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/settings/channels?id=${id}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error("Failed to delete item");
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
      {/* For Settings Container */}
      <div className="rounded-2xl p-6 bg-white/40 backdrop-blur-xl border border-white/60 shadow-xs">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
          <div>
            <h3 className="text-lg font-bold text-[#2A2B2E] flex items-center gap-2">
              <Building2 className="h-5 w-5 text-[#A47148]" /> Manage &quot;For&quot; (Clients / Brands)
            </h3>
            <p className="text-xs text-gray-600 mt-1">
              Add and manage client or brand names for the SEO department. These will appear in the <strong>&quot;For&quot;</strong> dropdown when assigning SEO tasks.
            </p>
          </div>
          <Button 
            onClick={handleOpenAdd}
            className="bg-[#A47148] hover:bg-[#8B5E3C] text-white font-semibold shadow-xs px-4 py-2 h-9 text-xs rounded-lg flex items-center gap-1.5 transition-all shrink-0"
          >
            <Plus className="h-4 w-4" /> Add For
          </Button>
        </div>

        {forItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-gray-300/60 rounded-xl bg-white/20 text-center">
            <Building2 className="h-10 w-10 text-gray-400 mb-2" />
            <p className="text-gray-700 font-semibold text-sm">No &quot;For&quot; options added yet.</p>
            <p className="text-gray-500 text-xs mt-1">Click the &quot;+ Add For&quot; button above to add clients or brands (e.g. Vastu Shikhar).</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {forItems.map((item: any) => (
              <div 
                key={item.id} 
                className="p-4 rounded-xl border border-white/70 bg-white/50 backdrop-blur-md shadow-xs flex flex-col justify-between hover:bg-white/70 transition-all hover:shadow-sm"
              >
                <div className="min-w-0 mb-3">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                      SEO For
                    </span>
                  </div>
                  <h4 className="font-bold text-gray-800 text-sm truncate" title={item.name}>
                    {item.name}
                  </h4>
                  {item.description ? (
                    <p className="text-xs text-gray-600 mt-1 line-clamp-2" title={item.description}>
                      {item.description}
                    </p>
                  ) : (
                    <p className="text-[11px] text-gray-400 mt-1 italic">No description</p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-gray-200/50">
                  <Button 
                    variant="ghost" 
                    size="sm"
                    onClick={() => handleOpenEdit(item)}
                    className="h-8 px-2.5 text-xs text-gray-600 hover:text-[#A47148] hover:bg-white/80 rounded-lg flex items-center gap-1"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="sm"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item.id, item.name)}
                    className="h-8 px-2.5 text-xs text-red-500 hover:text-red-700 hover:bg-red-50/80 rounded-lg flex items-center gap-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) { setDialogOpen(false); setEditingId(null); } }}>
        <DialogContent className="border border-white/30 sm:max-w-[425px] bg-white/95 backdrop-blur-3xl shadow-2xl rounded-2xl p-6 text-gray-900">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#A47148]" />
              {editingId ? "Edit 'For' Item" : "Add New 'For' Item"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-3">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-gray-800">
                For (Client / Brand Name) <span className="text-red-500">*</span>
              </Label>
              <Input 
                value={itemName} 
                onChange={e => setItemName(e.target.value)} 
                placeholder="e.g. Vastu Shikhar / Client Name" 
                className="h-10 bg-white/70 backdrop-blur-md text-gray-900 font-semibold border border-gray-200 focus:bg-white focus:border-[#A47148] transition-all rounded-xl shadow-xs" 
                autoFocus
              />
              <p className="text-[11px] text-gray-500">
                This name will appear as a selectable option in the task assignment dropdown.
              </p>
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-bold text-gray-800">Description (Optional)</Label>
              <Textarea 
                value={itemDesc}
                onChange={e => setItemDesc(e.target.value)}
                placeholder="Client notes or description..."
                className="resize-none bg-white/70 backdrop-blur-md text-gray-900 font-semibold border border-gray-200 focus:bg-white focus:border-[#A47148] transition-all rounded-xl shadow-xs" 
                rows={3} 
              />
            </div>
            <div className="pt-2 flex justify-end">
              <Button 
                onClick={handleSave} 
                disabled={isSaving} 
                className="bg-[#A47148] hover:bg-[#8B5E3C] text-white w-full shadow-md rounded-xl h-10 font-bold"
              >
                {isSaving ? 'Saving...' : (editingId ? 'Update Item' : 'Add For Item')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
