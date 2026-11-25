'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PlusCircle, Building2, FolderTree, MoreHorizontal, User as UserIcon, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { createDepartment } from './actions';

export default function DepartmentsClient({ initialDepartments, availableManagers, hasGlobalAccess, currentUserDeptId }: { initialDepartments: any[], availableManagers: any[], hasGlobalAccess?: boolean, currentUserDeptId?: string }) {
  const router = useRouter();
  const [depts, setDepts] = useState(initialDepartments);
  
  useEffect(() => {
    setDepts(initialDepartments);
  }, [initialDepartments]);
  
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubOpen, setIsSubOpen] = useState(false);
  const [selectedParentId, setSelectedParentId] = useState<string | undefined>();
  
  const [name, setName] = useState('');
  const [managerId, setManagerId] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const handleCreate = async () => {
    if (!name.trim()) return;
    setLoading(true);
    const res = await createDepartment({ name, managerId: managerId || undefined, parentId: selectedParentId });
    if (res.success) {
      setIsCreateOpen(false);
      setIsSubOpen(false);
      setName('');
      setManagerId('');
      router.refresh();
    }
    setLoading(false);
  };
  
  return (
    <div className="space-y-6 max-w-[1200px] mx-auto pb-12">
      <div className="flex justify-between items-start">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-950">Department Management</h2>
          <p className="text-sm font-semibold text-gray-800 mt-1">Create and manage departments, sub-departments, and assign managers.</p>
        </div>
        {hasGlobalAccess && (
          <Button className="h-9 bg-[#CC9630] hover:bg-[#B3832A] text-white border-0 shadow-md rounded-xl font-semibold text-xs" onClick={() => { setSelectedParentId(undefined); setIsCreateOpen(true); }}>
            <PlusCircle className="mr-2 h-4 w-4" /> Create Department
          </Button>
        )}
      </div>

      <div className="grid gap-6">
        {depts.map(dept => (
          <Card key={dept.id} className="glass-card-95 rounded-3xl bg-transparent overflow-hidden">
            <div className="flex justify-between items-center p-4 border-b border-white/20 bg-transparent">
              <div className="flex items-center gap-3">
                <Building2 className="h-5 w-5 text-[#8B5A2B]" />
                <h3 className="text-lg font-bold text-gray-950">{dept.name}</h3>
                {!dept.isActive && <span className="px-2.5 py-0.5 bg-red-100 text-red-700 border border-red-200 rounded-md text-xs font-semibold">Inactive</span>}
              </div>
              <div className="flex gap-2">
                {(hasGlobalAccess || dept.id === currentUserDeptId) && (
                  <Button variant="outline" size="sm" className="h-8 text-xs font-semibold bg-[#FBF5EA]/40 border-[#FBF5EA]/50 hover:bg-[#FBF5EA]/60 text-gray-900 rounded-lg shadow-xs" onClick={() => { setSelectedParentId(dept.id); setIsSubOpen(true); }}>
                    <PlusCircle className="mr-1.5 h-3.5 w-3.5" /> Add Sub-department
                  </Button>
                )}
                <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-[#FBF5EA]/60 text-gray-700 rounded-full"><MoreHorizontal className="h-4 w-4" /></Button>
              </div>
            </div>
            
            <CardContent className="p-0">
              <div className="p-4 flex flex-col gap-3 bg-transparent border-b border-white/20 text-sm">
                 <div className="flex items-center gap-2">
                   <UserIcon className="w-4 h-4 text-gray-800 shrink-0" />
                   <span className="font-bold text-gray-950">Manager:</span>
                   {dept.users && dept.users.find((u: any) => u.role?.name === 'DEPARTMENT_MANAGER') ? (
                     <span className="font-bold text-gray-950">
                       {dept.users.find((u: any) => u.role?.name === 'DEPARTMENT_MANAGER').name}
                     </span>
                   ) : (
                     <span className="text-gray-700 font-semibold italic text-xs">Unassigned</span>
                   )}
                 </div>
                 
                 <div className="flex items-start gap-2">
                   <Users className="w-4 h-4 text-gray-800 mt-0.5 shrink-0" />
                   <span className="font-bold text-gray-950">Employees:</span>
                   <div className="flex flex-wrap gap-2">
                     {dept.users && dept.users.filter((u: any) => u.role?.name !== 'DEPARTMENT_MANAGER').length > 0 ? (
                       dept.users.filter((u: any) => u.role?.name !== 'DEPARTMENT_MANAGER').map((emp: any) => (
                         <span key={emp.id} className="bg-[#FBF5EA]/50 border border-[#FBF5EA]/60 px-2.5 py-0.5 rounded-md text-gray-950 font-bold shadow-xs text-xs">
                           {emp.name}
                         </span>
                       ))
                     ) : (
                       <span className="text-gray-800 font-semibold italic text-xs mt-0.5">No employees assigned</span>
                     )}
                   </div>
                 </div>
              </div>
              
              {dept.subDepartments && dept.subDepartments.length > 0 && (
                <div className="p-4 bg-transparent">
                  <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                    <FolderTree className="h-3.5 w-3.5 text-gray-800"/> Sub-departments
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {dept.subDepartments.map((sub: any) => (
                      <div key={sub.id} className="bg-[#FBF5EA]/40 border border-[#FBF5EA]/50 shadow-sm rounded-2xl hover:bg-[#FBF5EA]/60 transition-all p-3 flex justify-between items-center">
                        <span className="font-bold text-sm text-gray-950">{sub.name}</span>
                        {hasGlobalAccess && <Button variant="ghost" size="icon" className="h-6 w-6 text-gray-700 hover:text-gray-950"><MoreHorizontal className="h-3.5 w-3.5" /></Button>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
        
        {depts.length === 0 && (
           <div className="p-12 text-center text-gray-700 font-semibold bg-[#FBF5EA]/20 rounded-2xl border border-dashed border-gray-300">
             No departments found. Click &quot;Create Department&quot; to get started.
           </div>
        )}
      </div>

      <Dialog open={isCreateOpen || isSubOpen} onOpenChange={(open) => {
        if (!open) {
          setIsCreateOpen(false);
          setIsSubOpen(false);
          setName('');
          setManagerId('');
        }
      }}>
        <DialogContent className="max-w-md bg-[#FBF5EA] backdrop-blur-3xl border border-[#FBF5EA]/40 rounded-3xl">
          <DialogHeader>
            <DialogTitle>{isSubOpen ? 'Add Sub-department' : 'Create Department'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Department Name *</label>
              <Input placeholder="e.g. Marketing" value={name} onChange={e => setName(e.target.value)} />
            </div>
            <div className="space-y-2 relative z-50">
              <label className="text-sm font-medium">Assign Manager (Optional)</label>
              <Select value={managerId} onValueChange={(val) => setManagerId(val || '')}>
                <SelectTrigger className="">
                  <SelectValue placeholder="Select a manager">
                    {managerId && managerId !== 'unassigned' ? availableManagers.find(m => m.id === managerId)?.name : 'None / Unassigned'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className=" border shadow-lg z-[100] max-h-60">
                  <SelectItem value="unassigned" className="hover:bg-[#FBF5EA]/20">None / Unassigned</SelectItem>
                  {availableManagers.map(m => (
                    <SelectItem key={m.id} value={m.id} className="hover:bg-[#FBF5EA]/20">{m.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setIsCreateOpen(false); setIsSubOpen(false); }}>Cancel</Button>
            <Button onClick={handleCreate} disabled={loading || !name.trim()} className="bg-[#CC9630] hover:bg-[#B3832A] text-white border-0 shadow-md rounded-xl">
              {loading ? 'Saving...' : 'Save Department'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
