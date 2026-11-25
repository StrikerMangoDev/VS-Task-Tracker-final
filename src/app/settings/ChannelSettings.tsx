'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useRouter } from 'next/navigation';

export default function ChannelSettings({ title, description, moduleObj, departmentId }: any) {
  const router = useRouter();
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([]);
  const [channelName, setChannelName] = useState('');
  const [channelDesc, setChannelDesc] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  const togglePlatform = (platform: string) => {
    if (selectedPlatforms.includes(platform)) {
      setSelectedPlatforms(selectedPlatforms.filter(p => p !== platform));
    } else {
      setSelectedPlatforms([...selectedPlatforms, platform]);
    }
  };

  const handleSave = async () => {
    if (!channelName.trim()) {
      alert("Channel Name is required");
      return;
    }
    
    setIsSaving(true);
    try {
      const res = await fetch('/api/settings/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: channelName,
          platform: selectedPlatforms.join(', '),
          description: channelDesc,
          moduleId: moduleObj?.id,
          departmentId
        })
      });
      if (!res.ok) throw new Error("Failed to save channel");
      
      setChannelName('');
      setChannelDesc('');
      setSelectedPlatforms([]);
      setDialogOpen(false);
      alert("Channel added successfully!");
      router.refresh();
    } catch (error) {
      console.error(error);
      alert("Failed to save channel");
    } finally {
      setIsSaving(false);
    }
  };

  const channels = moduleObj?.channels || [];

  return (
    <div className="glass-card-static rounded-2xl p-6 min-h-[400px]">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h3 className="text-lg font-bold text-[#2A2B2E]">{title}</h3>
          <p className="text-sm text-gray-500">{description}</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger 
            render={<Button className="bg-[#A47148] hover:bg-[#8B5E3C] text-white font-semibold shadow-md px-4 py-2 rounded-lg">+ Add Channel</Button>} 
          />
          <DialogContent className="glass-card-static border-white/20 sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle className="text-xl font-semibold text-[#2A2B2E]">Add New Channel</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label className="text-xs font-medium text-gray-700">Channel Name <span className="text-red-500">*</span></Label>
                <Input value={channelName} onChange={e => setChannelName(e.target.value)} placeholder="e.g. Main Facebook Page" className="h-9 glass-input focus-visible:ring-[#D4AF37]" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium text-gray-700">Platforms (Select Multiple)</Label>
                <div className="flex flex-wrap gap-2 mt-1">
                  {['Facebook', 'Instagram', 'Twitter / X', 'LinkedIn', 'YouTube', 'TikTok', 'Google Ads', 'Other'].map(platform => (
                    <button
                      key={platform}
                      type="button"
                      onClick={() => togglePlatform(platform)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-full transition-all border ${
                        selectedPlatforms.includes(platform)
                          ? 'bg-[#A47148] text-white border-[#A47148] shadow-md shadow-[#A47148]/20'
                          : 'bg-white/50 text-gray-600 border-white/60 hover:bg-white/80 hover:border-white/80'
                      }`}
                    >
                      {platform}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium text-gray-700">Description</Label>
                <Textarea 
                  value={channelDesc}
                  onChange={e => setChannelDesc(e.target.value)}
                  placeholder="Brief description..."
                  className="resize-none glass-input focus-visible:ring-[#D4AF37]" 
                  rows={3} 
                />
              </div>
              <div className="pt-2 flex justify-end">
                <Button onClick={handleSave} disabled={isSaving} className="bg-[#A47148] hover:bg-[#8B5E3C] text-white w-full shadow-sm">
                  {isSaving ? 'Saving...' : 'Save Channel'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      
      {channels.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-[250px] border-2 border-dashed border-white/40 rounded-xl bg-white/5">
          <p className="text-gray-500 font-medium">No channels added yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {channels.map((c: any) => (
            <div key={c.id} className="p-4 rounded-xl border border-gray-100 bg-white shadow-sm flex flex-col justify-between">
              <div>
                <h4 className="font-bold text-gray-800">{c.name}</h4>
                {c.platform && <p className="text-xs text-gray-500 mt-1 font-medium">{c.platform}</p>}
                {c.description && <p className="text-xs text-gray-600 mt-2 line-clamp-2">{c.description}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
