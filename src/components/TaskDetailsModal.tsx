'use client';

import { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { 
  Calendar, 
  Briefcase, 
  Clock, 
  CircleDashed,
  X,
  MessageSquare,
  Flag,
  User,
  Trash2,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { deleteTeamTask } from '@/app/admin/departments/actions';
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { Button } from '@/components/ui/button';
import { adjustDueDateTime } from '@/lib/utils';
import { isWebinarCalendarTask } from '@/lib/webinar-task-helpers';

export function TaskDetailsModal({ task, onClose, onUpdate }: { task: any, onClose: () => void, onUpdate?: (updatedTask: any) => void }) {
  const router = useRouter();
  const [isUpdating, setIsUpdating] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);

  const [localTask, setLocalTask] = useState<any>(task);
  const [editTitle, setEditTitle] = useState(task.title);
  const [editDescription, setEditDescription] = useState(task.description || '');
  const isLockedTask = Boolean(localTask?.isSystem || isWebinarCalendarTask(localTask));
  const [activeTab, setActiveTab] = useState<'activity' | 'history'>('activity');

  useEffect(() => {
    setEditTitle(localTask.title);
    setEditDescription(localTask.description || '');
  }, [localTask.title, localTask.description]);

  const generateTaskHistory = () => {
    const days = [];
    const now = new Date();
    const createdAt = localTask.createdAt ? new Date(localTask.createdAt) : new Date();
    
    // Set createdAt to start of its day so we include the creation day
    createdAt.setHours(0, 0, 0, 0);

    for (let i = 0; i < 7; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      
      // Stop adding days if we go before the task creation date
      const dStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      if (dStart < createdAt) {
        break;
      }
      
      days.push(d);
    }
    
    return days.map(day => {
      const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate());
      const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999);
      
      const completionComment = localTask.comments?.find((c: any) => {
        const cDate = new Date(c.createdAt);
        return cDate >= dayStart && cDate <= dayEnd && 
               c.content.includes('to COMPLETE');
      });

      return {
        date: day,
        completed: !!completionComment,
        completedAt: completionComment ? new Date(completionComment.createdAt) : null
      };
    });
  };

  const handleFieldUpdate = async (field: string, value: any) => {
    if (isUpdating) return;
    setIsUpdating(true);
    try {
      const res = await fetch(`/api/tasks/${localTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: value }),
      });
      if (res.ok) {
        const updatedTask = await res.json();
        setLocalTask(updatedTask);
        if (onUpdate) onUpdate(updatedTask);
        router.refresh();
      }
    } catch (error) {
      console.error(error);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCommentSubmit = async () => {
    if (!commentText.trim() || isSubmittingComment) return;
    setIsSubmittingComment(true);
    try {
      const res = await fetch(`/api/tasks/${localTask.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: commentText.trim() }),
      });
      if (res.ok) {
        const newComment = await res.json();
        const updatedTask = { ...localTask, comments: [...(localTask.comments || []), newComment] };
        setLocalTask(updatedTask);
        if (onUpdate) onUpdate(updatedTask);
        setCommentText('');
        router.refresh();
      }
    } catch (error) {
      console.error(error);
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleDelete = async () => {
    if (confirm('Are you sure you want to delete this task? This cannot be undone.')) {
      setIsUpdating(true);
      try {
        const res = await deleteTeamTask(localTask.id);
        if (res.success) {
          onClose(); // close modal
          // we might need to tell the parent to remove it from the list
          // if we don't have a specific onUpdate for delete, router.refresh() should do it
          if (onUpdate) onUpdate({ id: localTask.id, deleted: true }); 
          router.refresh();
        }
      } catch (e) {
        console.error(e);
      } finally {
        setIsUpdating(false);
      }
    }
  };

  if (!localTask) return null;

  return (
    <Dialog open={true} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[95vw] sm:max-w-[1200px] w-full h-[90vh] p-0 overflow-hidden border border-[#FBF5EA]/40 rounded-3xl shadow-2xl flex flex-col bg-[#FBF5EA]/30 backdrop-blur-2xl [&>button]:hidden z-[99999]">
        {/* Top Bar */}
        <div className="h-14 border-b border-[#FBF5EA]/30 flex items-center justify-between px-6 shrink-0 bg-[#FBF5EA]/20 z-10">
          <div className="flex items-center text-xs text-slate-600 font-bold tracking-wider">
            <span>{localTask.department?.name || 'Department'}</span>
            <span className="mx-2">/</span>
            <span className="truncate max-w-[200px]">{localTask.title}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 mr-2">
              {localTask.createdAt ? format(new Date(localTask.createdAt), 'MMM d') : ''}
            </span>
            {!isLockedTask && (
              <button 
                onClick={handleDelete}
                className="flex items-center gap-1 h-8 px-2 rounded hover:bg-red-50 text-red-500 hover:text-red-600 transition-colors border border-transparent hover:border-red-200"
                title="Delete Task"
              >
                <Trash2 className="h-4 w-4" />
                <span className="text-xs font-semibold">Delete</span>
              </button>
            )}
            <button 
              onClick={onClose}
              className="h-8 w-8 flex items-center justify-center rounded hover:bg-slate-100 text-slate-500 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Main Content Area - 2 Columns */}
        <div className="flex flex-1 overflow-hidden">
          
          {/* Left Column - Task Info */}
          <div className="flex-1 overflow-y-auto p-8 md:p-12">
            
            <div className="mb-6 px-2">
              <input 
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                onBlur={() => {
                  if (!isLockedTask && editTitle !== localTask.title) {
                    handleFieldUpdate('title', editTitle);
                  }
                }}
                disabled={isLockedTask}
                className={`w-full text-3xl md:text-4xl font-extrabold text-slate-900 leading-tight bg-transparent border-0 focus:ring-0 focus:outline-none transition-colors px-0 placeholder-slate-400 ${isLockedTask ? 'cursor-not-allowed opacity-90' : ''}`}
              />
            </div>

            {/* Properties Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-12 gap-y-6 mb-8 bg-[#FBF5EA]/40 backdrop-blur-md border border-[#FBF5EA]/50 rounded-3xl p-6 shadow-sm">
              {/* Status */}
              <div className="flex items-center">
                <div className="w-32 flex items-center gap-2 text-sm text-slate-500">
                  <CircleDashed className="h-4 w-4" /> Status
                </div>
                <div className="flex-1">
                  <select
                    value={localTask.status}
                    onChange={(e) => handleFieldUpdate('status', e.target.value)}
                    disabled={isUpdating}
                    className={`appearance-none cursor-pointer outline-none pl-3 pr-8 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider border-0 ring-1 ring-inset focus:ring-2 focus:ring-inset focus:ring-brand-primary transition-all bg-[url("data:image/svg+xml;charset=US-ASCII,%3Csvg%20width%3D%2220%22%20height%3D%2220%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M5%207l5%205%205-5%22%20stroke%3D%22currentColor%22%20stroke-width%3D%222%22%20fill%3D%22none%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E")] bg-no-repeat bg-[position:right_0.2rem_center] bg-[length:1.25rem_1.25rem] ${
                      localTask.status === 'COMPLETED' ? 'bg-green-100 text-green-700 ring-green-200' :
                      localTask.status === 'IN_PROGRESS' ? 'bg-blue-100 text-blue-700 ring-blue-200' :
                      'bg-gray-100 text-gray-700 ring-gray-200'
                    } ${isUpdating ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <option value="ASSIGNED">TO DO</option>
                    <option value="IN_PROGRESS">IN PROGRESS</option>
                    <option value="COMPLETED">COMPLETE</option>
                  </select>
                </div>
              </div>

              {/* Assignee */}
              <div className="flex items-center">
                <div className="w-32 flex items-center gap-2 text-sm text-slate-500">
                  <User className="h-4 w-4" /> Assignee
                </div>
                <div className="flex-1 flex items-center gap-2">
                  <div className="h-6 w-6 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 text-xs font-bold">
                    {localTask.assignedTo?.name ? localTask.assignedTo.name.substring(0, 2).toUpperCase() : 'T'}
                  </div>
                  <span className="text-sm font-medium text-slate-900">
                    {localTask.assignedTo?.name || 'Entire Team'}
                  </span>
                </div>
              </div>

              {/* Created By */}
              <div className="flex items-center">
                <div className="w-32 flex items-center gap-2 text-sm text-slate-500">
                  <User className="h-4 w-4" /> Created By
                </div>
                <div className="flex-1 flex items-center gap-2">
                  <div className="h-6 w-6 rounded-full bg-brand-primary/10 flex items-center justify-center text-brand-primary text-xs font-bold">
                    {localTask.createdBy?.name ? localTask.createdBy.name.substring(0, 2).toUpperCase() : 'SA'}
                  </div>
                  <span className="text-sm font-medium text-slate-900">
                    {localTask.createdBy?.name || 'System Admin'}
                  </span>
                </div>
              </div>

              {/* Dates */}
              <div className="flex items-center">
                <div className="w-32 flex items-center gap-2 text-sm text-slate-500">
                  <Calendar className="h-4 w-4" /> Due Date
                </div>
                <div className="flex-1 flex items-center gap-2 text-sm font-medium text-slate-900">
                  <input 
                    type="datetime-local" 
                    value={localTask.dueDate ? format(new Date(localTask.dueDate), "yyyy-MM-dd'T'HH:mm") : ''}
                    onChange={(e) => {
                      const prevVal = localTask.dueDate ? format(new Date(localTask.dueDate), "yyyy-MM-dd'T'HH:mm") : '';
                      const adjusted = adjustDueDateTime(e.target.value, prevVal);
                      handleFieldUpdate('dueDate', adjusted ? new Date(adjusted).toISOString() : null);
                    }}
                    disabled={isUpdating || isLockedTask}
                    className={`border-0 bg-transparent focus:ring-1 focus:ring-brand-primary rounded p-1 -ml-1 ${isLockedTask ? 'cursor-not-allowed opacity-70' : 'hover:bg-slate-50 cursor-pointer'}`}
                  />
                </div>
              </div>

              {/* Priority */}
              <div className="flex items-center">
                <div className="w-32 flex items-center gap-2 text-sm text-slate-500">
                  <Flag className="h-4 w-4" /> Priority
                </div>
                <div className="flex-1">
                  <select
                    value={localTask.priority}
                    onChange={(e) => handleFieldUpdate('priority', e.target.value)}
                    disabled={isUpdating || isLockedTask}
                    className={`appearance-none outline-none pl-3 pr-8 py-1.5 rounded-md text-xs font-bold tracking-wider border-0 ring-1 ring-inset focus:ring-2 focus:ring-inset focus:ring-brand-primary transition-all bg-[url("data:image/svg+xml;charset=US-ASCII,%3Csvg%20width%3D%2220%22%20height%3D%2220%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M5%207l5%205%205-5%22%20stroke%3D%22currentColor%22%20stroke-width%3D%222%22%20fill%3D%22none%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E")] bg-no-repeat bg-[position:right_0.2rem_center] bg-[length:1.25rem_1.25rem] ${
                      localTask.priority === 'HIGH' ? 'bg-red-50 text-red-600 ring-red-200' :
                      localTask.priority === 'MEDIUM' ? 'bg-amber-50 text-amber-600 ring-amber-200' :
                      'bg-blue-50 text-blue-600 ring-blue-200'
                    } ${isUpdating || isLockedTask ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                  </select>
                </div>
              </div>

              {/* Frequency */}
              <div className="flex items-center">
                <div className="w-32 flex items-center gap-2 text-sm text-slate-500">
                  <Clock className="h-4 w-4" /> Frequency
                </div>
                <div className="flex-1">
                  <select
                    value={localTask.frequency || 'ONE_TIME'}
                    onChange={(e) => handleFieldUpdate('frequency', e.target.value)}
                    disabled={isUpdating || isLockedTask}
                    className={`appearance-none outline-none pl-3 pr-8 py-1.5 rounded-md text-xs font-bold tracking-wider border-0 ring-1 ring-inset focus:ring-2 focus:ring-inset focus:ring-brand-primary transition-all bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20width%3D%2220%22%20height%3D%2220%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M5%207l5%205%205-5%22%20stroke%3D%22currentColor%22%20stroke-width%3D%222%22%20fill%3D%22none%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E')] bg-no-repeat bg-[position:right_0.2rem_center] bg-[length:1.25rem_1.25rem] bg-slate-50 text-slate-700 ring-slate-200 ${isUpdating || isLockedTask ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <option value="ONE_TIME">ONE TIME</option>
                    <option value="DAILY">DAILY</option>
                    <option value="WEEKLY">WEEKLY</option>
                    <option value="MONTHLY">MONTHLY</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Description Area */}
            <div className="bg-[#FBF5EA]/40 backdrop-blur-md border border-[#FBF5EA]/50 rounded-3xl p-6 shadow-sm flex-1 flex flex-col min-h-[250px]">
              <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2"><Briefcase className="h-5 w-5" /> Description</h3>
              <textarea
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                onBlur={() => {
                  if (!isLockedTask && editDescription !== localTask.description) {
                    handleFieldUpdate('description', editDescription);
                  }
                }}
                disabled={isLockedTask}
                placeholder="No description provided. Add more details about the task here."
                className={`w-full text-slate-800 text-base leading-relaxed bg-[#FBF5EA]/30 border border-[#FBF5EA]/40 ${!isLockedTask && 'hover:bg-[#FBF5EA]/50 focus:bg-[#FBF5EA]/60 focus:border-[#FBF5EA] focus:ring-1 focus:ring-[#FBF5EA]'} rounded-xl p-4 transition-all flex-1 resize-none outline-none ${isLockedTask ? 'cursor-not-allowed opacity-90' : ''}`}
              />
            </div>
            
          </div>

          {/* Right Column - Activity & Comments (Fixed width) */}
          <div className="w-[400px] lg:w-[450px] border-l border-[#FBF5EA]/30 bg-[#FBF5EA]/20 backdrop-blur-md flex flex-col shrink-0 hidden md:flex">
            
            {/* Tabs Header */}
            <div className="flex m-6 p-1.5 bg-[#FBF5EA]/40 border border-[#FBF5EA]/50 rounded-full shadow-inner">
              <button 
                onClick={() => setActiveTab('activity')}
                className={`flex-1 py-2.5 px-4 font-bold text-sm text-center rounded-full transition-all ${activeTab === 'activity' ? 'bg-[#FBF5EA] shadow-md text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
              >
                Activity
              </button>
              <button 
                onClick={() => setActiveTab('history')}
                className={`flex-1 py-2.5 px-4 font-bold text-sm text-center rounded-full transition-all ${activeTab === 'history' ? 'bg-[#FBF5EA] shadow-md text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
              >
                Task History
              </button>
            </div>
            
            {/* Feed Area */}
            <div className="flex-1 overflow-y-auto px-6 pb-4 space-y-6">
              
              {activeTab === 'activity' && (
                <>
                  <div className="flex gap-3">
                <div className="h-8 w-8 rounded-full bg-brand-primary text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                  {localTask.createdBy?.name ? localTask.createdBy.name.substring(0, 2).toUpperCase() : 'SA'}
                </div>
                <div className="text-sm">
                  <p className="text-slate-900 font-medium">
                    {localTask.createdBy?.name || 'System Admin'} <span className="text-slate-500 font-normal">created this task</span>
                  </p>
                  <p className="text-slate-400 text-xs mt-1">
                    {localTask.createdAt ? format(new Date(localTask.createdAt), 'MMM d at h:mm a') : ''}
                  </p>
                </div>
              </div>

              {localTask.comments?.map((comment: any) => (
                <div key={comment.id} className="flex gap-3">
                  <div className="h-8 w-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    {comment.user?.name ? comment.user.name.substring(0, 2).toUpperCase() : 'U'}
                  </div>
                  <div className="text-sm flex-1">
                    <p className="text-slate-900 font-medium">
                      {comment.user?.name || 'User'} <span className="text-slate-400 font-normal ml-2 text-xs">{comment.createdAt ? format(new Date(comment.createdAt), 'MMM d at h:mm a') : ''}</span>
                    </p>
                    <div className="text-slate-700 mt-1.5 bg-[#FBF5EA] p-3 rounded-lg border border-slate-200 whitespace-pre-wrap">
                      {comment.content}
                    </div>
                  </div>
                </div>
              ))}
              </>
              )}

              {activeTab === 'history' && (
                <div className="space-y-4">
                  {generateTaskHistory().map((record, i) => (
                    <div key={i} className={`flex items-center justify-between p-3 border rounded-lg shadow-sm ${record.completed ? 'bg-green-50/50 border-green-200' : (i === 0 ? 'bg-[#FBF5EA] border-slate-200' : 'bg-red-50/50 border-red-200')}`}>
                      <div className="flex items-center gap-3">
                        {record.completed ? (
                          <CheckCircle2 className="h-5 w-5 text-green-600" />
                        ) : (
                          <XCircle className={`h-5 w-5 ${i === 0 ? 'text-slate-400' : 'text-red-500'}`} />
                        )}
                        <div>
                          <p className={`text-sm font-bold ${record.completed ? 'text-green-900' : (i === 0 ? 'text-slate-800' : 'text-red-900')}`}>
                            {format(record.date, 'EEEE, MMM d')}
                          </p>
                          <p className={`text-xs font-medium ${record.completed ? 'text-green-600' : (i === 0 ? 'text-slate-500' : 'text-red-600')}`}>
                            {record.completed ? 'Completed' : (i === 0 ? 'Pending Today' : 'Not Completed (Due)')}
                          </p>
                        </div>
                      </div>
                      {record.completed && record.completedAt && (
                        <div className="text-xs text-slate-400 font-medium bg-slate-50 px-2 py-1 rounded">
                          {format(record.completedAt, 'h:mm a')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Comment Input */}
            <div className="p-6 bg-[#FBF5EA]/30 border-t border-[#FBF5EA]/40">
              <div className="border border-[#FBF5EA]/60 shadow-sm rounded-2xl focus-within:border-[#FBF5EA] focus-within:ring-2 focus-within:ring-[#FBF5EA] overflow-hidden transition-all bg-[#FBF5EA]/50 backdrop-blur-sm">
                <textarea 
                  placeholder="Write a comment..."
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  className="w-full text-sm p-4 outline-none resize-none min-h-[90px] bg-transparent text-slate-800 placeholder-slate-500"
                />
                <div className="bg-[#FBF5EA]/40 px-4 py-3 flex justify-between items-center">
                  <div className="flex gap-2">
                    <button className="text-slate-500 hover:text-brand-primary p-1 transition-colors"><MessageSquare className="h-5 w-5" /></button>
                  </div>
                  <Button 
                    size="sm" 
                    onClick={handleCommentSubmit}
                    disabled={!commentText.trim() || isSubmittingComment}
                    className="bg-brand-primary hover:bg-brand-hover text-white rounded-full px-6 shadow-md transition-all font-bold tracking-wide disabled:opacity-50"
                  >
                    {isSubmittingComment ? 'Posting...' : 'Comment'}
                  </Button>
                </div>
              </div>
            </div>

          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
