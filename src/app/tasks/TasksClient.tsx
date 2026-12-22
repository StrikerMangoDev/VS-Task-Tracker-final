'use client';

import { useState, useEffect } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import { 
  ListTodo, 
  Calendar, 
  Briefcase, 
  CheckCircle2, 
  CircleDashed,
  PlusCircle,
  FileText,
  PlayCircle,
  Pin
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { TaskDetailsModal } from '@/components/TaskDetailsModal';
import { CreateTaskModal } from '@/components/CreateTaskModal';
import { isWebinarCalendarTask } from '@/lib/webinar-task-helpers';

export default function TasksClient({ tasks, users = [], currentUser }: { tasks: any[], users?: any[], currentUser?: any }) {
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [localTasks, setLocalTasks] = useState(tasks);
  const router = useRouter();

  useEffect(() => {
    setLocalTasks(tasks);
  }, [tasks]);

  // --- DRAG AND DROP HANDLERS ---
  const handleDragStart = (e: React.DragEvent, taskId: string) => {
    e.dataTransfer.setData('taskId', taskId);
    if (e.currentTarget instanceof HTMLElement) {
      e.currentTarget.style.opacity = '0.5';
    }
  };

  const handleDragEnd = (e: React.DragEvent) => {
    if (e.currentTarget instanceof HTMLElement) {
      e.currentTarget.style.opacity = '1';
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent, newStatus: string) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('taskId');
    if (!taskId) return;
    
    const taskToMove = localTasks.find(t => t.id === taskId);
    if (!taskToMove || taskToMove.status === newStatus) return;

    // Optimistic UI update
    setLocalTasks(prev => prev.map(t => 
      t.id === taskId ? { ...t, status: newStatus } : t
    ));

    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) {
        setLocalTasks(tasks);
      } else {
        router.refresh();
      }
    } catch (error) {
      console.error(error);
      setLocalTasks(tasks);
    }
  };

  const togglePin = async (e: React.MouseEvent, taskId: string, currentPin: boolean) => {
    e.stopPropagation();
    
    // Optimistic UI update
    setLocalTasks(prev => prev.map(t => 
      t.id === taskId ? { ...t, isPinned: !currentPin } : t
    ));

    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPinned: !currentPin }),
      });
      if (!res.ok) {
        setLocalTasks(tasks);
      }
    } catch (error) {
      console.error(error);
      setLocalTasks(tasks);
    }
  };

  const sortTasks = (tasksList: any[]) => {
    return [...tasksList].sort((a, b) => {
      const aPin = Boolean(a.isPinned || isWebinarCalendarTask(a));
      const bPin = Boolean(b.isPinned || isWebinarCalendarTask(b));
      if (aPin && !bPin) return -1;
      if (!aPin && bPin) return 1;
      return 0;
    });
  };

  const todoTasks = sortTasks(localTasks.filter(t => t.status === 'ASSIGNED'));
  const inProgressTasks = sortTasks(localTasks.filter(t => t.status === 'IN_PROGRESS' || t.status === 'IN_REVIEW'));
  const completedTasks = sortTasks(localTasks.filter(t => t.status === 'COMPLETED' || t.status === 'VERIFIED'));

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'HIGH': return 'bg-red-50 text-red-600 border-red-200';
      case 'MEDIUM': return 'bg-amber-50 text-amber-600 border-amber-200';
      case 'LOW': return 'bg-blue-50 text-blue-600 border-blue-200';
      default: return 'bg-gray-50 text-gray-600 border-gray-200';
    }
  };

  const TaskCard = ({ task }: { task: any }) => (
    <div 
      draggable
      onDragStart={(e) => handleDragStart(e, task.id)}
      onDragEnd={handleDragEnd}
      onClick={() => setSelectedTask(task)}
      className="glass-card-transparent bg-transparent p-3 rounded-2xl hover:brightness-105 cursor-grab active:cursor-grabbing transition-all group flex flex-col gap-2 relative z-10"
    >
      <div>
        <div className="flex justify-between items-start gap-2 mb-1">
          <h4 className="font-bold text-sm text-slate-900 leading-tight group-hover:text-brand-primary transition-colors flex items-center gap-1.5">
            {task.title}
          </h4>
          {(() => {
            const isLockedPin = Boolean(task.isSystem || isWebinarCalendarTask(task));
            const effectivePinned = Boolean(task.isPinned || isWebinarCalendarTask(task));
            return (
              <button
                onClick={(e) => {
                  if (isLockedPin) return e.stopPropagation();
                  togglePin(e, task.id, effectivePinned);
                }}
                className={`p-1 rounded-md transition-colors ${effectivePinned ? 'text-brand-primary hover:bg-brand-primary/10' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'} ${isLockedPin ? 'cursor-not-allowed opacity-80' : ''}`}
                title={isLockedPin ? "Pinned system task" : (effectivePinned ? "Unpin task" : "Pin task")}
              >
                <Pin className={`h-3.5 w-3.5 ${effectivePinned ? 'fill-current' : ''}`} />
              </button>
            );
          })()}
        </div>
        {task.description && (
          <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">
            {task.description}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[10px] sm:text-[10px]">
        <span className={`px-1.5 py-0.5 rounded border font-semibold ${getPriorityColor(task.priority)}`}>
          {task.priority}
        </span>
        <span className="px-1.5 py-0.5 rounded border bg-slate-50 text-slate-600 font-semibold">
          {task.frequency.replace('_', ' ')}
        </span>
        {task.status === 'COMPLETED' && task.dueDate && (task.completedAt || task.updatedAt) && new Date(task.dueDate) < new Date(task.completedAt || task.updatedAt) && (
          <span className="px-1.5 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-300 font-bold">
            Complete (Due)
          </span>
        )}
      </div>

      <div className="pt-2 border-t border-slate-100 flex items-center justify-between mt-auto">
        <div className="flex items-center gap-1.5 text-slate-500 font-medium text-[10px]">
          <Calendar className="h-3 w-3" /> 
          {task.dueDate ? (
            <span className={new Date(task.dueDate) < new Date() && task.status !== 'COMPLETED' ? 'text-red-600 font-bold' : ''}>
              {format(new Date(task.dueDate), 'MMM d')}
            </span>
          ) : (
            <span>No Due Date</span>
          )}
        </div>

        <div className="flex items-center gap-1 bg-slate-50 px-1.5 py-0.5 rounded border">
          <div className="h-4 w-4 rounded-full bg-brand-primary/10 flex items-center justify-center text-brand-primary font-bold text-[8px]" title={task.assignedTo?.name || 'Entire Team'}>
            {task.assignedTo?.name ? task.assignedTo.name.substring(0, 2).toUpperCase() : <Briefcase className="h-2 w-2" />}
          </div>
          <span className="text-gray-700 font-semibold text-[10px] truncate max-w-[80px]">
            {task.assignedTo?.name ? task.assignedTo.name.split(' ')[0] : 'Team'}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-full flex flex-col w-full pb-8">
      <div className="mb-6 flex justify-between items-start">
        <div>
          <h2 className="text-gray-900 text-xl font-bold tracking-tight flex items-center gap-2">
            <ListTodo className="h-6 w-6 text-brand-primary" /> Department Tasks
          </h2>
          <p className="text-gray-500 mt-1 text-sm">View and manage tasks assigned to your department.</p>
        </div>
        {currentUser?.departmentId && (
          <Button className="bg-brand-primary hover:bg-brand-hover text-white" onClick={() => setIsCreateModalOpen(true)}>
            <PlusCircle className="mr-2 h-4 w-4" /> Add Task
          </Button>
        )}
      </div>

      <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
        {/* TO DO Column */}
        <div 
          className="flex flex-col glass-card column-shade shade-todo bg-white/40 rounded-2xl p-4 h-full min-h-[500px]"
          onDragOver={handleDragOver}
          onDrop={(e) => handleDrop(e, 'ASSIGNED')}
        >
          <div className="flex items-center justify-between mb-4 px-1 relative z-10">
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <CircleDashed className="h-4 w-4 text-slate-400" /> To Do
            </h3>
            <Badge variant="secondary" className="bg-slate-200 text-slate-700">{todoTasks.length}</Badge>
          </div>
          <div className="flex flex-col gap-3 h-full relative z-10">
            {todoTasks.map(task => <TaskCard key={task.id} task={task} />)}
            {todoTasks.length === 0 && (
              <div className="text-center p-8 text-slate-400 text-sm border-2 border-dashed border-slate-200 rounded-xl">
                Drag tasks here
              </div>
            )}
          </div>
        </div>

        {/* IN PROGRESS Column */}
        <div 
          className="flex flex-col glass-card column-shade shade-in-progress bg-blue-50/40 rounded-2xl p-4 h-full min-h-[500px]"
          onDragOver={handleDragOver}
          onDrop={(e) => handleDrop(e, 'IN_PROGRESS')}
        >
          <div className="flex items-center justify-between mb-4 px-1 relative z-10">
            <h3 className="font-bold text-blue-900 flex items-center gap-2">
              <PlayCircle className="h-4 w-4 text-blue-500" /> In Progress
            </h3>
            <Badge variant="secondary" className="bg-blue-100 text-blue-700">{inProgressTasks.length}</Badge>
          </div>
          <div className="flex flex-col gap-3 h-full relative z-10">
            {inProgressTasks.map(task => <TaskCard key={task.id} task={task} />)}
            {inProgressTasks.length === 0 && (
              <div className="flex flex-col items-center justify-center text-center p-8 border-2 border-dashed border-blue-200/40 rounded-xl h-full min-h-[200px] mt-2 opacity-80">
                <FileText className="h-6 w-6 text-blue-400 mb-2" />
                <span className="font-semibold text-blue-100 text-sm">Drag tasks here</span>
                <span className="text-[10px] text-blue-300/70 mt-1 max-w-[200px]">Move tasks from To Do to mark them in progress</span>
              </div>
            )}
          </div>
        </div>

        {/* COMPLETED Column */}
        <div 
          className="flex flex-col glass-card column-shade shade-completed bg-green-50/40 rounded-2xl p-4 h-full min-h-[500px]"
          onDragOver={handleDragOver}
          onDrop={(e) => handleDrop(e, 'COMPLETED')}
        >
          <div className="flex items-center justify-between mb-4 px-1 relative z-10">
            <h3 className="font-bold text-green-900 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-green-500" /> Completed
            </h3>
            <Badge variant="secondary" className="bg-green-100 text-green-700">{completedTasks.length}</Badge>
          </div>
          <div className="flex flex-col gap-3 h-full relative z-10">
            {completedTasks.map(task => <TaskCard key={task.id} task={task} />)}
            {completedTasks.length === 0 && (
              <div className="text-center p-8 text-green-300 text-sm border-2 border-dashed border-green-100 rounded-xl">
                Drag tasks here
              </div>
            )}
          </div>
        </div>
      </div>

      {selectedTask && (
        <TaskDetailsModal 
          task={selectedTask} 
          onClose={() => setSelectedTask(null)}
          onUpdate={(updatedTask) => {
             if (updatedTask.deleted) {
               setLocalTasks(prev => prev.filter(t => t.id !== updatedTask.id));
             } else {
               setLocalTasks(prev => prev.map(t => t.id === updatedTask.id ? updatedTask : t));
             }
          }}
        />
      )}
      
      {currentUser?.departmentId && (
        <CreateTaskModal
          isOpen={isCreateModalOpen}
          setIsOpen={setIsCreateModalOpen}
          departmentId={currentUser.departmentId}
          users={users}
          createdById={currentUser.userId}
        />
      )}
    </div>
  );
}
