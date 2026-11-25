'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { PlusCircle } from 'lucide-react';
import { createTeamTask } from '@/app/admin/departments/actions';
import { useRouter } from 'next/navigation';
import { adjustDueDateTime } from '@/lib/utils';
import { format } from 'date-fns';
import { TaskKeyPointsEditor, encodeChecklistIntoDesc, TaskChecklistItem } from '@/components/TaskChecklistSection';

export function CreateTaskModal({ isOpen, setIsOpen, departmentId, users, createdById }: { isOpen: boolean, setIsOpen: (val: boolean) => void, departmentId: string, users: any[], createdById: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [keyPoints, setKeyPoints] = useState<TaskChecklistItem[]>([]);
  const [priority, setPriority] = useState('MEDIUM');
  const [frequency, setFrequency] = useState('ONE_TIME');
  const [assignedToId, setAssignedToId] = useState('unassigned');
  const [dueDate, setDueDate] = useState('');
  const [attendanceMap, setAttendanceMap] = useState<Record<string, string>>({});
  const [holidays, setHolidays] = useState<{ date: string; name: string; type: string }[]>([]);

  useEffect(() => {
    if (isOpen) {
      const todayStr = format(new Date(), 'yyyy-MM-dd');
      fetch(`/api/attendance?date=${todayStr}`)
        .then(r => r.json())
        .then(d => {
          if (d.attendances) {
            const map: Record<string, string> = {};
            for (const a of d.attendances) {
              map[`${a.userId}_${a.date}`] = a.status;
            }
            setAttendanceMap(map);
          }
        })
        .catch(() => {});

      fetch('/api/holidays')
        .then(r => r.json())
        .then(d => {
          if (d.holidays && Array.isArray(d.holidays)) {
            setHolidays(d.holidays);
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  const handleSaveTask = async () => {
    if (!title.trim() || !departmentId || !dueDate.trim()) {
      alert("Due Date & Time is required.");
      return;
    }

    const targetDayStr = dueDate ? dueDate.split('T')[0] : format(new Date(), 'yyyy-MM-dd');
    const holidayOnDate = holidays.find(h => h.date === targetDayStr && h.type === 'HOLIDAY');
    if (holidayOnDate) {
      alert(`Cannot set task Due Date / End Date on ${targetDayStr}: This date is an Official Holiday (${holidayOnDate.name}). Tasks cannot end on an official holiday.`);
      return;
    }

    if (assignedToId !== 'unassigned') {
      if (attendanceMap[`${assignedToId}_${targetDayStr}`] === 'ABSENT') {
        const u = users.find(user => user.id === assignedToId);
        alert(`Cannot assign task to ${u?.name || 'Member'}: Member is marked Absent on ${targetDayStr}.`);
        return;
      }
    }

    setLoading(true);
    
    const finalDescription = encodeChecklistIntoDesc(description, keyPoints);
    const payload = {
      title,
      description: finalDescription,
      priority,
      frequency,
      departmentId,
      assignedToId: assignedToId === 'unassigned' ? undefined : assignedToId,
      createdById,
      dueDate: dueDate || undefined
    };

    const res = await createTeamTask(payload);
    
    if (res.success) {
      setIsOpen(false);
      setTitle('');
      setDescription('');
      setKeyPoints([]);
      setPriority('MEDIUM');
      setFrequency('ONE_TIME');
      setAssignedToId('unassigned');
      setDueDate('');
      router.refresh();
    } else {
      alert("Error: " + res.error);
    }
    setLoading(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="sm:max-w-[700px] w-[95vw] p-8 bg-white border-0 shadow-2xl rounded-2xl">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-[#2A2B2E]xl font-bold text-[#2A2B2E] flex items-center gap-2">
            <PlusCircle className="h-6 w-6 text-brand-primary" />
            Add New Task
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-6 py-2">
          <div className="space-y-2">
            <label className="text-sm font-medium">Task Title *</label>
            <Input placeholder="e.g. Q3 Marketing Strategy" value={title} onChange={e => setTitle(e.target.value)} />
          </div>

          <div className="space-y-2">
            <TaskKeyPointsEditor
              items={keyPoints}
              onChange={setKeyPoints}
              assignees={users}
            />
          </div>
          
          <div className="space-y-2">
            <label className="text-sm font-medium">Description</label>
            <Textarea placeholder="Task details..." value={description} onChange={e => setDescription(e.target.value)} rows={3} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 relative z-50">
            <div className="space-y-2 relative z-[40]">
              <label className="text-sm font-semibold text-gray-700">Assign to User (Optional)</label>
              {(() => {
                const targetDayStr = dueDate ? dueDate.split('T')[0] : format(new Date(), 'yyyy-MM-dd');
                const availableUsers = users.filter(u => attendanceMap[`${u.id}_${targetDayStr}`] !== 'ABSENT');
                const isSelectedAbsent = assignedToId !== 'unassigned' && attendanceMap[`${assignedToId}_${targetDayStr}`] === 'ABSENT';
                const selectedUser = users.find(u => u.id === assignedToId);

                return (
                  <Select value={assignedToId} onValueChange={(val) => setAssignedToId(val || '')}>
                    <SelectTrigger className={`bg-white ${isSelectedAbsent ? 'border-red-400 text-red-600 ring-1 ring-red-400' : ''}`}>
                      <SelectValue placeholder="Select User">
                        {isSelectedAbsent 
                          ? `${selectedUser?.name || 'User'} (Absent on this date)` 
                          : (assignedToId !== 'unassigned' ? selectedUser?.name : 'Any / Unassigned')
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-white border shadow-lg z-[100] max-h-60">
                      <SelectItem value="unassigned" className="hover:bg-gray-50">Any / Unassigned</SelectItem>
                      {availableUsers.map(u => (
                        <SelectItem key={u.id} value={u.id} className="hover:bg-gray-50">{u.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                );
              })()}
            </div>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-gray-700">Priority</label>
              <Select value={priority} onValueChange={(val) => setPriority(val || 'MEDIUM')}>
                <SelectTrigger className="bg-white">
                  <SelectValue placeholder="Priority">
                    {priority}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="bg-white border shadow-lg z-[100]">
                  <SelectItem value="LOW" className="hover:bg-gray-50">Low</SelectItem>
                  <SelectItem value="MEDIUM" className="hover:bg-gray-50">Medium</SelectItem>
                  <SelectItem value="HIGH" className="hover:bg-gray-50">High</SelectItem>
                  <SelectItem value="URGENT" className="hover:bg-gray-50 text-red-600 font-bold">Urgent</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 relative z-30">
            <div className="space-y-2">
              <label className="text-sm font-semibold text-gray-700">Frequency</label>
              <Select value={frequency} onValueChange={(val) => setFrequency(val || 'ONE_TIME')}>
                <SelectTrigger className="bg-white">
                  <SelectValue placeholder="Frequency">
                    {frequency.replace('_', ' ')}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="bg-white border shadow-lg z-[100]">
                  <SelectItem value="ONE_TIME" className="hover:bg-gray-50">One-Time</SelectItem>
                  <SelectItem value="DAILY" className="hover:bg-gray-50">Daily</SelectItem>
                  <SelectItem value="WEEKLY" className="hover:bg-gray-50">Weekly</SelectItem>
                  <SelectItem value="MONTHLY" className="hover:bg-gray-50">Monthly</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-semibold text-gray-700">Due Date & Time</label>
              <Input 
                type="datetime-local" 
                value={dueDate} 
                onChange={e => {
                  const nextVal = adjustDueDateTime(e.target.value, dueDate);
                  setDueDate(nextVal);
                  if (assignedToId !== 'unassigned') {
                    const nextDayStr = nextVal ? nextVal.split('T')[0] : format(new Date(), 'yyyy-MM-dd');
                    if (attendanceMap[`${assignedToId}_${nextDayStr}`] === 'ABSENT') {
                      const u = users.find(user => user.id === assignedToId);
                      alert(`${u?.name || 'Member'} is marked Absent on ${nextDayStr}. Please reassign.`);
                      setAssignedToId('unassigned');
                    }
                  }
                }} 
                className="bg-white"
              />
            </div>
          </div>
        </div>
        
        <DialogFooter className="pt-2 border-t mt-2">
          <Button variant="outline" onClick={() => setIsOpen(false)} className="px-6 font-medium">Cancel</Button>
          <Button 
            className="bg-brand-primary hover:bg-brand-hover text-white px-6 font-medium shadow-sm" 
            onClick={handleSaveTask}
            disabled={loading || !title.trim() || !dueDate.trim()}
          >
            {loading ? 'Saving...' : 'Create Task'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
