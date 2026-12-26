'use client';

import { useState, useEffect, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { User as UserIcon, Building2, ShieldCheck, Mail, Search, Users, UserPlus, Power, PowerOff, Trash2, Edit, KeyRound, Eye, EyeOff, Cake, Upload, Check } from 'lucide-react';
import { createUser, updateUserStatus, deleteUser, updateUser } from './actions';
import { validateStrongPassword, PASSWORD_POLICY_HINT } from '@/lib/auth/password-policy';
import { useRouter } from 'next/navigation';
import { cropImageToSquareJpeg } from '@/lib/image-resize';

function AttendanceSlideControls({
  autoBreakEnabled,
  onChangeAutoBreak,
  checkInRequired,
  onChangeCheckIn,
}: {
  autoBreakEnabled: boolean;
  onChangeAutoBreak: (next: boolean) => void;
  checkInRequired: boolean;
  onChangeCheckIn: (next: boolean) => void;
}) {
  return (
    <div className="space-y-2.5 rounded-2xl border border-[#CC9630]/35 bg-[#FBF5EA]/70 p-3.5">
      <div className="text-xs font-bold uppercase tracking-wider text-[#8B6508]">
        Attendance &amp; Activity Controls
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl bg-white/80 px-3 py-2.5 border border-[#CC9630]/20">
        <div className="min-w-0">
          <div className="text-xs font-bold text-gray-900">Auto Break</div>
          <p className="text-[11px] text-gray-600 leading-snug">
            {autoBreakEnabled
              ? 'ON — Auto break applies on laptop lock / sleep or inactivity.'
              : 'OFF — Laptop lock ya off hone par bhi auto break nahi lagega.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoBreakEnabled}
          aria-label="Toggle Auto Break"
          onClick={() => onChangeAutoBreak(!autoBreakEnabled)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ${
            autoBreakEnabled ? 'bg-emerald-600' : 'bg-gray-300'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 ${
              autoBreakEnabled ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl bg-white/80 px-3 py-2.5 border border-[#CC9630]/20">
        <div className="min-w-0">
          <div className="text-xs font-bold text-gray-900">Check In</div>
          <p className="text-[11px] text-gray-600 leading-snug">
            {checkInRequired
              ? 'ON — Portal use karne ke liye daily Check In zaroori hai.'
              : 'OFF — Bina Check In kiye bhi portal me work kar sakte hain.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checkInRequired}
          aria-label="Toggle Check In Requirement"
          onClick={() => onChangeCheckIn(!checkInRequired)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ${
            checkInRequired ? 'bg-emerald-600' : 'bg-gray-300'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 ${
              checkInRequired ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>
    </div>
  );
}

export default function UsersClient({ 
  initialUsers, 
  departments, 
  roles, 
  availableManagers = [],
  currentUserRole, 
  currentUserDeptId, 
  currentUserId 
}: { 
  initialUsers: any[]; 
  departments: any[]; 
  roles: any[]; 
  availableManagers?: any[];
  currentUserRole?: string; 
  currentUserDeptId?: string; 
  currentUserId?: string; 
}) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const isAdminControlUser = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO'].includes(
    (currentUserRole || '').toUpperCase()
  );
  
  useEffect(() => {
    setUsers(initialUsers);
  }, [initialUsers]);

  const [search, setSearch] = useState('');
  
  // Modal State
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Edit Modal State
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [editingUserId, setEditingUserId] = useState('');
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editDateOfBirth, setEditDateOfBirth] = useState('');
  const [editUserAvatarUrl, setEditUserAvatarUrl] = useState<string | null>(null);
  const [editBirthdayAvatarUrl, setEditBirthdayAvatarUrl] = useState<string | null>(null);
  const [uploadingBirthdayPic, setUploadingBirthdayPic] = useState(false);
  const editBirthdayFileRef = useRef<HTMLInputElement>(null);
  const [editPassword, setEditPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editRoleId, setEditRoleId] = useState('');
  const [editDepartmentId, setEditDepartmentId] = useState('unassigned');
  const [editDepartmentIds, setEditDepartmentIds] = useState<string[]>([]);
  const [editSubDepartmentId, setEditSubDepartmentId] = useState('unassigned');
  const [editManagerId, setEditManagerId] = useState('unassigned');
  const [editAutoBreakEnabled, setEditAutoBreakEnabled] = useState(true);
  const [editCheckInRequired, setEditCheckInRequired] = useState(true);

  const handleToggleStatus = async (user: any) => {
    const newStatus = user.status === 'ACTIVE' || !user.status ? 'INACTIVE' : 'ACTIVE';
    await updateUserStatus(user.id, newStatus);
    router.refresh();
  };

  const handleDelete = async (userId: string) => {
    if (confirm('Are you sure you want to delete this user?')) {
      await deleteUser(userId);
      router.refresh();
    }
  };
  
  // Form State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [createBirthdayFile, setCreateBirthdayFile] = useState<File | null>(null);
  const [createBirthdayPreview, setCreateBirthdayPreview] = useState<string | null>(null);
  const createBirthdayFileRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState('');
  const [departmentId, setDepartmentId] = useState('unassigned');
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [subDepartmentId, setSubDepartmentId] = useState('unassigned');
  const [managerId, setManagerId] = useState('unassigned');
  const [autoBreakEnabled, setAutoBreakEnabled] = useState(true);
  const [checkInRequired, setCheckInRequired] = useState(true);
  
  const isDeptManager = currentUserRole === 'DEPARTMENT_MANAGER' || currentUserRole === 'MANAGER' || currentUserRole === 'SUPER_MANAGER';

  useEffect(() => {
    if (isDeptManager) {
      if (currentUserDeptId) {
        setDepartmentId(currentUserDeptId);
      }
      const teamMemberRole = roles.find(r => r.name === 'TEAM_MEMBER');
      if (teamMemberRole) {
        setRoleId(teamMemberRole.id);
      }
    }
  }, [currentUserRole, currentUserDeptId, isOpen, roles, isDeptManager]);

  // Auto-suggest department manager when creating a Team Member / TL
  useEffect(() => {
    const currentRole = roles.find(r => r.id === roleId);
    const isDeptManagerRole = currentRole?.name === 'DEPARTMENT_MANAGER' || currentRole?.name === 'MANAGER' || currentRole?.name === 'SUPER_MANAGER';
    if (!isDeptManagerRole && departmentId && departmentId !== 'unassigned') {
      const deptHead = availableManagers.find((m: any) => 
        (m.departmentId === departmentId || m.department?.id === departmentId) &&
        (m.role?.name === 'DEPARTMENT_MANAGER' || m.role?.name === 'MANAGER')
      );
      if (deptHead && (managerId === 'unassigned' || !managerId)) {
        setManagerId(deptHead.id);
      }
    }
  }, [departmentId, roleId, availableManagers, managerId, roles]);

  const allowedRoles = roles.filter(r => {
    if (isDeptManager) {
      return r.name === 'TEAM_MEMBER' || r.name === 'TL';
    }
    return true;
  });

  const editAllowedRoles = roles.filter(r => {
    if (isDeptManager) {
      return r.name === 'TEAM_MEMBER' || r.name === 'TL' || r.id === editRoleId;
    }
    return true;
  });

  const allowedDepartments = departments.filter((d: any) => {
    if (currentUserRole === 'DEPARTMENT_MANAGER' || currentUserRole === 'MANAGER') {
      return d.id === currentUserDeptId || d.parentId === currentUserDeptId;
    }
    return true;
  });

  const selectedDeptObj = allowedDepartments.find((d: any) => d.id === departmentId);
  const availableSubDepts = [...(selectedDeptObj?.subDepartments || [])].sort((a: any, b: any) => {
    if (a.name?.toLowerCase().includes('edit')) return -1;
    if (b.name?.toLowerCase().includes('edit')) return 1;
    if (a.name?.toLowerCase().includes('graph')) return -1;
    if (b.name?.toLowerCase().includes('graph')) return 1;
    return a.name.localeCompare(b.name);
  });

  const handleOpenEdit = (user: any) => {
    setEditingUserId(user.id);
    setEditName(user.name || '');
    setEditEmail(user.email || '');
    const rawPhoneDigits = (user.phone || '').replace(/\D/g, '');
    setEditPhone(
      rawPhoneDigits.length > 10 && rawPhoneDigits.startsWith('91')
        ? rawPhoneDigits.slice(2, 12)
        : rawPhoneDigits.slice(0, 10)
    );
    setEditDateOfBirth(user.dateOfBirth || '');
    setEditUserAvatarUrl(user.avatarUrl || null);
    setEditBirthdayAvatarUrl(user.birthdayAvatarUrl || null);
    setEditPassword('');
    setShowEditPassword(false);
    const rId = user.roleId || user.role?.id || '';
    setEditRoleId(rId);
    const userRole = roles.find(r => r.id === rId);
    const isUserGlobalRole = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST'].includes(userRole?.name || '');
    const isUserSuperManager = userRole?.name === 'SUPER_MANAGER';
    const isUserDeptManager = userRole?.name === 'DEPARTMENT_MANAGER' || userRole?.name === 'MANAGER' || isUserSuperManager;

    const existingManagedIds: string[] = Array.isArray(user.managedDepartments)
      ? user.managedDepartments
          .map((md: any) => md.departmentId || md.department?.id)
          .filter(Boolean)
      : [];
    if (existingManagedIds.length > 0) {
      setEditDepartmentIds(Array.from(new Set(existingManagedIds)));
    } else if (user.department?.parentId || user.departmentId) {
      setEditDepartmentIds([user.department?.parentId || user.departmentId]);
    } else {
      setEditDepartmentIds([]);
    }

    let initialMgrId = user.managerId || user.manager?.id || 'unassigned';
    // If user is a team member / TL and has no manager assigned yet, auto-suggest their department head!
    if (initialMgrId === 'unassigned' && !isUserDeptManager) {
      const uDeptId = user.department?.parentId || user.departmentId;
      const deptHead = availableManagers.find((m: any) => 
        m.id !== user.id &&
        (m.departmentId === uDeptId || m.department?.id === uDeptId) &&
        (m.role?.name === 'DEPARTMENT_MANAGER' || m.role?.name === 'MANAGER')
      );
      if (deptHead) {
        initialMgrId = deptHead.id;
      }
    }
    setEditManagerId(initialMgrId);
    setEditAutoBreakEnabled(user.autoBreakEnabled !== false);
    setEditCheckInRequired(user.checkInRequired !== false);

    if (isUserDeptManager) {
      setEditDepartmentId(user.department?.parentId || user.departmentId || 'unassigned');
      setEditSubDepartmentId('unassigned');
    } else if (isUserGlobalRole && !user.departmentId) {
      setEditDepartmentId('all');
      setEditSubDepartmentId('unassigned');
    } else if (user.department?.parentId) {
      setEditDepartmentId(user.department.parentId);
      setEditSubDepartmentId(user.department.id);
    } else {
      setEditDepartmentId(user.departmentId || 'unassigned');
      setEditSubDepartmentId('unassigned');
    }
    setIsEditOpen(true);
  };

  const editDeptObj = allowedDepartments.find((d: any) => d.id === editDepartmentId);
  const editAvailableSubDepts = [...(editDeptObj?.subDepartments || [])].sort((a: any, b: any) => {
    if (a.name?.toLowerCase().includes('edit')) return -1;
    if (b.name?.toLowerCase().includes('edit')) return 1;
    if (a.name?.toLowerCase().includes('graph')) return -1;
    if (b.name?.toLowerCase().includes('graph')) return 1;
    return a.name.localeCompare(b.name);
  });

  const editSelectedRole = roles.find((r: any) => r.id === editRoleId);
  const isEditGlobalRole = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST'].includes(editSelectedRole?.name || '');
  const isEditSuperManagerRole = editSelectedRole?.name === 'SUPER_MANAGER';
  const isEditDeptManagerRole = editSelectedRole?.name === 'DEPARTMENT_MANAGER' || editSelectedRole?.name === 'MANAGER' || isEditSuperManagerRole;
  const showEditSubDept = !isEditGlobalRole && !isEditDeptManagerRole && editAvailableSubDepts.length > 0;
  const editSocialSubDeptNames = (isEditSuperManagerRole
    ? Array.from(
        new Set(
          allowedDepartments
            .filter((d: any) => editDepartmentIds.includes(d.id) && (d.subDepartments || []).length > 0)
            .flatMap((d: any) =>
              [...(d.subDepartments || [])]
                .sort((a: any, b: any) => {
                  if (a.name?.toLowerCase().includes('edit')) return -1;
                  if (b.name?.toLowerCase().includes('edit')) return 1;
                  if (a.name?.toLowerCase().includes('graph')) return -1;
                  if (b.name?.toLowerCase().includes('graph')) return 1;
                  return a.name.localeCompare(b.name);
                })
                .map((s: any) => s.name)
            )
        )
      )
    : editAvailableSubDepts.map((s: any) => s.name)
  );
  const isEditSubDeptAllForRole = (isEditGlobalRole || isEditDeptManagerRole) && editSocialSubDeptNames.length > 0;

  const toggleEditDepartmentId = (deptId: string) => {
    setEditDepartmentIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId]
    );
  };

  const handleSaveEdit = async () => {
    if (!editingUserId || !editName.trim() || !editEmail.trim() || !editRoleId) {
      alert("Full Name, Email ID, and Role are required.");
      return;
    }
    if (isEditSuperManagerRole && editDepartmentIds.length === 0) {
      alert("Please select at least 1 department for Super Manager.");
      return;
    }
    if (!isEditGlobalRole && !isEditSuperManagerRole && (!editDepartmentId || editDepartmentId === 'unassigned' || editDepartmentId === 'all')) {
      alert("Please select a department.");
      return;
    }
    const normalizedEmail = editEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      alert("Please enter a valid Email ID.");
      return;
    }
    if (editPassword.trim()) {
      const passwordError = validateStrongPassword(editPassword);
      if (passwordError) {
        alert(passwordError);
        return;
      }
    }
    setEditLoading(true);
    const finalDeptId = isEditSuperManagerRole
      ? editDepartmentIds[0]
      : (isEditGlobalRole && (editDepartmentId === 'all' || editDepartmentId === 'unassigned'))
        ? null
        : (showEditSubDept && editSubDepartmentId !== 'unassigned')
          ? editSubDepartmentId
          : (editDepartmentId === 'unassigned' ? undefined : editDepartmentId);

    const res = await updateUser(editingUserId, {
      name: editName.trim(),
      email: normalizedEmail,
      phone: editPhone.trim() || undefined,
      dateOfBirth: editDateOfBirth.trim() || null,
      roleId: editRoleId,
      departmentId: finalDeptId,
      departmentIds: isEditSuperManagerRole ? editDepartmentIds : undefined,
      password: editPassword.trim() || undefined,
      managerId: editManagerId === 'unassigned' ? null : editManagerId,
      ...(isAdminControlUser
        ? {
            autoBreakEnabled: editAutoBreakEnabled,
            checkInRequired: editCheckInRequired,
          }
        : {}),
    });

    if (res.success) {
      setIsEditOpen(false);
      setEditingUserId('');
      setEditName('');
      setEditEmail('');
      setEditDateOfBirth('');
      setEditUserAvatarUrl(null);
      setEditBirthdayAvatarUrl(null);
      setEditPassword('');
      setShowEditPassword(false);
      setEditDepartmentIds([]);
      setEditManagerId('unassigned');
      setEditAutoBreakEnabled(true);
      setEditCheckInRequired(true);
      window.dispatchEvent(new Event('birthdays-updated'));
      router.refresh();
    } else {
      alert("Error: " + res.error);
    }
    setEditLoading(false);
  };

  const handleUploadEmployeeBirthdayPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const originalFile = e.target.files?.[0];
    if (!originalFile || !editingUserId) return;

    if (originalFile.size > 50 * 1024 * 1024) {
      alert('File size exceeds 50MB limit.');
      return;
    }

    setUploadingBirthdayPic(true);
    try {
      const uploadFile = await cropImageToSquareJpeg(originalFile);
      const formData = new FormData();
      formData.append('file', uploadFile);

      const res = await fetch(
        `/api/user/avatar?targetUserId=${encodeURIComponent(editingUserId)}&type=birthday`,
        { method: 'POST', body: formData }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload birthday photo');

      setEditBirthdayAvatarUrl(data.birthdayAvatarUrl || null);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === editingUserId ? { ...u, birthdayAvatarUrl: data.birthdayAvatarUrl || null } : u
        )
      );
      window.dispatchEvent(new Event('birthdays-updated'));
      router.refresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Error uploading employee birthday photo');
    } finally {
      setUploadingBirthdayPic(false);
      if (editBirthdayFileRef.current) editBirthdayFileRef.current.value = '';
    }
  };

  const handleRemoveEmployeeBirthdayPhoto = async () => {
    if (!editingUserId) return;
    setUploadingBirthdayPic(true);
    try {
      const res = await fetch(
        `/api/user/avatar?targetUserId=${encodeURIComponent(editingUserId)}&type=birthday`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove birthday photo');

      setEditBirthdayAvatarUrl(null);
      setUsers((prev) =>
        prev.map((u) => (u.id === editingUserId ? { ...u, birthdayAvatarUrl: null } : u))
      );
      window.dispatchEvent(new Event('birthdays-updated'));
      router.refresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Error removing employee birthday photo');
    } finally {
      setUploadingBirthdayPic(false);
    }
  };

  const filteredUsers = users.filter((u: any) => 
    u.name?.toLowerCase().includes(search.toLowerCase()) || 
    u.email?.toLowerCase().includes(search.toLowerCase())
  );

  const selectedRole = roles.find((r: any) => r.id === roleId);
  const isGlobalRole = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST'].includes(selectedRole?.name || '');
  const isSuperManagerRole = selectedRole?.name === 'SUPER_MANAGER';
  const isDeptManagerRole = selectedRole?.name === 'DEPARTMENT_MANAGER' || selectedRole?.name === 'MANAGER' || isSuperManagerRole;
  const showSubDept = !isGlobalRole && !isDeptManagerRole && availableSubDepts.length > 0;
  const socialSubDeptNames = (isSuperManagerRole
    ? Array.from(
        new Set(
          allowedDepartments
            .filter((d: any) => departmentIds.includes(d.id) && (d.subDepartments || []).length > 0)
            .flatMap((d: any) =>
              [...(d.subDepartments || [])]
                .sort((a: any, b: any) => {
                  if (a.name?.toLowerCase().includes('edit')) return -1;
                  if (b.name?.toLowerCase().includes('edit')) return 1;
                  if (a.name?.toLowerCase().includes('graph')) return -1;
                  if (b.name?.toLowerCase().includes('graph')) return 1;
                  return a.name.localeCompare(b.name);
                })
                .map((s: any) => s.name)
            )
        )
      )
    : availableSubDepts.map((s: any) => s.name)
  );
  const isSubDeptAllForRole = (isGlobalRole || isDeptManagerRole) && socialSubDeptNames.length > 0;
  
  const isDeptValid = isGlobalRole || (isSuperManagerRole ? departmentIds.length > 0 : Boolean(departmentId && departmentId !== 'unassigned' && departmentId !== 'all'));
  const isSubDeptValid = isGlobalRole || isDeptManagerRole || availableSubDepts.length === 0 || Boolean(subDepartmentId && subDepartmentId !== 'unassigned');
  const isFormDisabled = loading || !name.trim() || !email.trim() || !password || !roleId || !isDeptValid || !isSubDeptValid;

  const toggleCreateDepartmentId = (deptId: string) => {
    setDepartmentIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId]
    );
  };

  const handleCreateUser = async () => {
    if (isFormDisabled) return;
    const passwordError = validateStrongPassword(password);
    if (passwordError) {
      alert(passwordError);
      return;
    }
    setLoading(true);
    
    const finalDeptId = isSuperManagerRole
      ? departmentIds[0]
      : (isGlobalRole && (departmentId === 'all' || departmentId === 'unassigned'))
        ? null
        : (showSubDept && subDepartmentId !== 'unassigned') 
          ? subDepartmentId 
          : (departmentId === 'unassigned' ? undefined : departmentId);

    const res = await createUser({
      name, 
      email, 
      phone, 
      dateOfBirth: dateOfBirth.trim() || null,
      password, 
      roleId, 
      departmentId: finalDeptId,
      departmentIds: isSuperManagerRole ? departmentIds : undefined,
      managerId: managerId === 'unassigned' ? null : managerId,
      ...(isAdminControlUser
        ? {
            autoBreakEnabled,
            checkInRequired,
          }
        : {}),
    });
    
    if (res.success) {
      if (createBirthdayFile && res.user?.id) {
        try {
          const uploadFile = await cropImageToSquareJpeg(createBirthdayFile);
          const formData = new FormData();
          formData.append('file', uploadFile);
          await fetch(
            `/api/user/avatar?targetUserId=${encodeURIComponent(res.user.id)}&type=birthday`,
            { method: 'POST', body: formData }
          );
        } catch (err) {
          console.error('Optional birthday photo upload failed:', err);
        }
      }
      setIsOpen(false);
      setName('');
      setEmail('');
      setPhone('');
      setDateOfBirth('');
      setCreateBirthdayFile(null);
      setCreateBirthdayPreview(null);
      if (createBirthdayFileRef.current) createBirthdayFileRef.current.value = '';
      setPassword('');
      setRoleId('');
      setDepartmentId('unassigned');
      setDepartmentIds([]);
      setSubDepartmentId('unassigned');
      setManagerId('unassigned');
      setAutoBreakEnabled(true);
      setCheckInRequired(true);
      window.dispatchEvent(new Event('birthdays-updated'));
      router.refresh();
    } else {
      alert("Error: " + res.error);
    }
    setLoading(false);
  };

  return (
    <div className="space-y-6 max-w-[1200px] mx-auto pb-12">
      <div className="flex justify-between items-center bg-[#FBF5EA]/30 backdrop-blur-md border border-[#FBF5EA]/40 p-6 rounded-xl shadow-sm border border-[#FBF5EA]/30">
        <div>
          <h2 className="text-[#2A2B2E]xl font-bold tracking-tight text-[#2A2B2E] flex items-center gap-2">
            <UserIcon className="h-6 w-6 text-brand-primary" /> User Management
          </h2>
          <p className="text-[#737373] mt-1">Manage system users, their roles, and department assignments.</p>
        </div>
        <Button className="glass-pill bg-[#CC9630]/80 hover:bg-[#CC9630] text-white shadow-md border-0 h-9" onClick={() => setIsOpen(true)}>
          <UserPlus className="mr-2 h-4 w-4" /> Add New User
        </Button>
      </div>

      <Card className="glass-card-95 rounded-xl bg-transparent overflow-hidden">
        <div className="p-4 border-b border-white/20 bg-transparent flex items-center justify-between">
          <div className="relative w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-800" />
            <Input 
              placeholder="Search by name or email..." 
              className="pl-9 h-9 glass-input text-black font-medium placeholder:text-gray-600"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="glass-pill px-4 py-2 inline-flex items-center gap-2 text-sm text-black font-semibold bg-white/20">
            <Users className="h-4 w-4 text-gray-800" /> Total Users: {filteredUsers.length}
          </div>
        </div>
        <CardContent className="p-4">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-separate" style={{ borderSpacing: '0 12px' }}>
              <thead className="bg-transparent text-black uppercase text-xs font-bold px-4">
                <tr>
                  <th className="px-6 py-2">User</th>
                  <th className="px-6 py-4">Role</th>
                  <th className="px-6 py-4">Department</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length > 0 ? (
                  filteredUsers.map((u) => (
                    <tr key={u.id} className="glass-row hover:scale-[1.01] transition-transform">
                      <td className="px-6 py-3 rounded-l-2xl">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-full glass-pill flex items-center justify-center text-black font-bold text-base shadow-sm" style={{ 
                            background: u.role?.name === 'SUPER_MANAGER' ? '#CCFBF1' : u.role?.name === 'TL' || u.role?.name === 'DEPARTMENT_MANAGER' ? '#DCD8FF' : '#FAD9A1',
                            boxShadow: `0 0 15px ${u.role?.name === 'SUPER_MANAGER' ? 'rgba(20, 184, 166, 0.35)' : u.role?.name === 'TL' || u.role?.name === 'DEPARTMENT_MANAGER' ? 'rgba(130, 100, 255, 0.4)' : 'rgba(255, 170, 0, 0.4)'}, inset 0 0 6px 1px rgba(255, 255, 255, 0.9)` 
                          }}>
                            {u.name?.substring(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-bold text-black">{u.name}</p>
                            <p className="text-xs text-gray-800 font-medium flex items-center gap-1 mt-0.5"><Mail className="h-3 w-3 text-black"/> {u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-3">
                        <div className="inline-flex items-center gap-2 glass-pill px-3 py-1.5 text-indigo-900" style={{ 
                          background: u.role?.name === 'SUPER_MANAGER' ? '#99F6E4' :
                                     u.role?.name === 'DEPARTMENT_MANAGER' ? '#B8AAFF' : 
                                     u.role?.name === 'TL' ? '#A3BFFF' : 
                                     u.role?.name === 'TEAM_MEMBER' ? '#FCE1B6' : 
                                     'rgba(255,255,255,0.2)',
                          boxShadow: u.role?.name === 'SUPER_MANAGER' ? '0 0 12px rgba(20,184,166,0.45), inset 0 0 6px 1px rgba(255,255,255,0.9)' :
                                     u.role?.name === 'DEPARTMENT_MANAGER' ? '0 0 12px rgba(184,170,255,0.6), inset 0 0 6px 1px rgba(255,255,255,0.9)' :
                                     u.role?.name === 'TL' ? '0 0 12px rgba(163,191,255,0.6), inset 0 0 6px 1px rgba(255,255,255,0.9)' :
                                     u.role?.name === 'TEAM_MEMBER' ? '0 0 12px rgba(252,225,182,0.6), inset 0 0 6px 1px rgba(255,255,255,0.9)' :
                                     'inset 0 0 6px 1px rgba(255,255,255,0.9)'
                        }}>
                          <ShieldCheck className="h-4 w-4 bg-white/50 rounded-full p-0.5" />
                          <span className="font-bold text-xs uppercase tracking-wide">{u.role?.name?.replace(/_/g, ' ')}</span>
                        </div>
                      </td>
                      <td className="px-6 py-3">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-start gap-2">
                            <Building2 className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" />
                            <span className="font-bold text-black">
                              {u.role?.name === 'SUPER_MANAGER' ? (() => {
                                const managedNames: string[] = Array.isArray(u.managedDepartments) && u.managedDepartments.length > 0
                                  ? u.managedDepartments
                                      .map((md: any) => md.department?.name)
                                      .filter(Boolean)
                                  : (u.department?.name ? [u.department.name] : []);
                                return managedNames.length > 0 ? (
                                  <span className="flex flex-wrap gap-1">
                                    {managedNames.map((dName: string) => (
                                      <span key={dName} className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-900 border border-teal-200">
                                        {dName}
                                      </span>
                                    ))}
                                  </span>
                                ) : (
                                  <span className="italic text-gray-500">Unassigned</span>
                                );
                              })() : u.department ? (
                                u.department.parent ? (
                                  <span>{u.department.parent.name} <span className="text-xs text-amber-900 font-semibold bg-amber-100/80 px-2 py-0.5 rounded-full ml-1 border border-amber-200">({u.department.name})</span></span>
                                ) : (
                                  <span>{u.department.name}</span>
                                )
                              ) : (
                                ['ADMIN', 'CEO', 'DATA_ANALYST'].includes(u.role?.name) ? (
                                  <span className="font-semibold text-brand-primary">All Departments</span>
                                ) : (
                                  <span className="italic text-gray-500">Unassigned</span>
                                )
                              )}
                            </span>
                          </div>
                          {u.manager ? (
                            <div className="text-[11px] text-gray-700 flex items-center gap-1.5 bg-amber-50/90 border border-amber-200/80 rounded-md px-2 py-0.5 w-fit shadow-2xs">
                              <span className="font-semibold text-[#8B6508]">Reports to:</span>
                              <span className="font-bold text-gray-900">{u.manager.name}</span>
                            </div>
                          ) : (
                            !['ADMIN', 'CEO', 'SUPER_ADMIN'].includes(u.role?.name) && (
                              <div className="text-[10px] text-gray-400 italic">
                                No manager assigned
                              </div>
                            )
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="glass-pill inline-flex items-center px-3 py-1.5 rounded-full text-xs font-bold text-black w-fit" style={{ 
                            background: u.status === 'ACTIVE' || !u.status ? '#D1F4D9' : '#FDE8E8',
                            boxShadow: u.status === 'ACTIVE' || !u.status ? '0 0 10px rgba(74, 222, 128, 0.4), inset 0 0 6px 1px rgba(255, 255, 255, 0.9)' : '0 0 10px rgba(248, 113, 113, 0.4), inset 0 0 6px 1px rgba(255, 255, 255, 0.9)'
                          }}>
                            <span className={`w-2 h-2 rounded-full mr-2 ${u.status === 'ACTIVE' || !u.status ? 'bg-green-500 shadow-[0_0_5px_#22c55e]' : 'bg-red-500 shadow-[0_0_5px_#ef4444]'}`}></span>
                            {u.status || 'ACTIVE'}
                          </span>
                          {isAdminControlUser && (u.checkInRequired === false || u.autoBreakEnabled === false) && (
                            <span
                              className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
                              title={[
                                u.autoBreakEnabled === false ? 'Auto Break Off' : null,
                                u.checkInRequired === false ? 'Check-In Off' : null,
                              ]
                                .filter(Boolean)
                                .join(' • ')}
                            />
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-3 text-right rounded-r-2xl">
                        <div className="flex justify-end gap-2">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            className="h-8 w-8 glass-pill hover:bg-amber-50 hover:text-amber-700"
                            onClick={() => handleOpenEdit(u)}
                            title="Edit User"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            disabled={u.id === currentUserId}
                            className={`h-8 w-8 glass-pill ${u.status === 'ACTIVE' || !u.status ? 'hover:bg-red-50 hover:text-red-600' : 'hover:bg-green-50 hover:text-green-600'} disabled:opacity-30`}
                            onClick={() => handleToggleStatus(u)}
                            title={u.status === 'ACTIVE' || !u.status ? 'Deactivate User' : 'Activate User'}
                          >
                            {u.status === 'ACTIVE' || !u.status ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            disabled={u.id === currentUserId}
                            className="h-8 w-8 glass-pill hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                            onClick={() => handleDelete(u.id)}
                            title="Delete User"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                      No users found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Create User Modal */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto bg-[#FBF5EA]/95 backdrop-blur-md border border-[#FBF5EA]/40">
          <DialogHeader>
            <DialogTitle>Add New User</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Full Name *</label>
              <Input placeholder="John Doe" value={name} onChange={e => setName(e.target.value)} className="glass-input text-gray-800" />
            </div>
            
            <div className="space-y-2">
              <label className="text-sm font-medium">Email Address *</label>
              <Input type="email" placeholder="john@company.com" autoCapitalize="none" autoCorrect="off" value={email} onChange={e => setEmail(e.target.value.toLowerCase())} className="glass-input text-gray-800" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-sm font-medium">Phone Number</label>
                <Input 
                  placeholder="Enter 10 digit number" 
                  value={phone} 
                  maxLength={10}
                  onChange={e => {
                    const val = e.target.value.replace(/\D/g, '');
                    if (val.length <= 10) setPhone(val);
                  }} 
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-1.5">
                  <Cake className="h-3.5 w-3.5 text-[#CC9630]" /> Date of Birth
                </label>
                <Input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="glass-input text-gray-800"
                />
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-[#CC9630]/30 bg-white/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-gray-800">Admin Birthday Fallback Pic</p>
                  <p className="text-[11px] text-gray-500">Shown if user has no profile pic on their birthday.</p>
                </div>
                <input
                  ref={createBirthdayFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    setCreateBirthdayFile(file);
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = () => setCreateBirthdayPreview(reader.result as string);
                      reader.readAsDataURL(file);
                    } else {
                      setCreateBirthdayPreview(null);
                    }
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => createBirthdayFileRef.current?.click()}
                  className="h-8 text-xs shrink-0"
                >
                  <Upload className="h-3.5 w-3.5 mr-1.5" />
                  {createBirthdayFile ? 'Change' : 'Upload Pic'}
                </Button>
              </div>
              {createBirthdayPreview && (
                <div className="flex items-center justify-between pt-2 border-t border-black/10">
                  <div className="flex items-center gap-2">
                    <img src={createBirthdayPreview} alt="Preview" className="h-9 w-9 rounded-full object-cover border border-[#CC9630]/40" />
                    <span className="text-xs font-medium text-gray-700 truncate max-w-[180px]">{createBirthdayFile?.name}</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs text-red-600 hover:bg-red-50"
                    onClick={() => {
                      setCreateBirthdayFile(null);
                      setCreateBirthdayPreview(null);
                      if (createBirthdayFileRef.current) createBirthdayFileRef.current.value = '';
                    }}
                  >
                    Remove
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Password *</label>
              <Input type="password" placeholder="Strong temporary password" value={password} onChange={e => setPassword(e.target.value)} className="glass-input text-gray-800" />
              <p className="text-[11px] text-gray-500">{PASSWORD_POLICY_HINT}</p>
            </div>

            <div className={`grid gap-4 ${isSuperManagerRole ? 'grid-cols-1' : 'grid-cols-2'}`}>
              <div className="space-y-2 relative z-50">
                <label className="text-sm font-medium">Role *</label>
                <Select 
                  value={roleId} 
                  onValueChange={(val) => {
                    setRoleId(val || '');
                    const newRole = roles.find(r => r.id === val);
                    const isNewGlobal = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST'].includes(newRole?.name || '');
                    if (newRole?.name === 'SUPER_MANAGER') {
                      setSubDepartmentId('unassigned');
                      if (departmentId && departmentId !== 'unassigned' && departmentId !== 'all' && departmentIds.length === 0) {
                        setDepartmentIds([departmentId]);
                      }
                    } else if (isNewGlobal) {
                      setSubDepartmentId('unassigned');
                      if (!departmentId || departmentId === 'unassigned') {
                        setDepartmentId('all');
                      }
                    } else {
                      if (departmentId === 'all') {
                        setDepartmentId('unassigned');
                      }
                      if (newRole?.name === 'DEPARTMENT_MANAGER' || newRole?.name === 'MANAGER') {
                        setSubDepartmentId('unassigned');
                      }
                    }
                  }}
                >
                  <SelectTrigger className="bg-[#FBF5EA]/30 backdrop-blur-md border border-[#FBF5EA]/40">
                    <SelectValue placeholder="Select Role">
                      {roleId ? (roles.find(r => r.id === roleId)?.name?.replace(/_/g, ' ') || 'Select Role') : 'Select Role'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-[#FBF5EA]/95 backdrop-blur-md border border-[#FBF5EA]/40 border shadow-lg z-[100] max-h-60">
                    {allowedRoles.map(r => (
                      <SelectItem key={r.id} value={r.id} className="hover:bg-[#FBF5EA]/40">{r.name.replace(/_/g, ' ')}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {isSuperManagerRole ? (
                <div className="space-y-2 rounded-lg border border-[#CC9630]/35 bg-white/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-sm font-medium flex items-center gap-1.5 text-[#2A2B2E]">
                      <Building2 className="h-4 w-4 text-orange-600" /> Departments *
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        {departmentIds.length} selected
                      </span>
                    </label>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setDepartmentIds(allowedDepartments.map((d: any) => d.id))}
                        className="font-semibold text-[#A47148] hover:underline cursor-pointer"
                      >
                        Select All
                      </button>
                      {departmentIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setDepartmentIds([])}
                          className="font-semibold text-gray-500 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1 max-h-40 overflow-y-auto">
                    {allowedDepartments.map((d: any) => {
                      const isChecked = departmentIds.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => toggleCreateDepartmentId(d.id)}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left text-xs font-semibold transition-all cursor-pointer ${
                            isChecked
                              ? 'bg-[#CC9630] text-white border-[#B88224] shadow-xs'
                              : 'bg-white/80 text-gray-800 border-gray-200 hover:border-[#CC9630]/60'
                          }`}
                        >
                          <span className="truncate">{d.name}</span>
                          {isChecked && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-gray-500">
                    Super Manager ke liye 1 se jyada departments select kar sakte hain.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 relative z-50">
                  <label className="text-sm font-medium">Department *</label>
                  <Select 
                    value={departmentId} 
                    onValueChange={(val) => {
                      setDepartmentId(val || '');
                      setSubDepartmentId('unassigned');
                    }}
                  >
                    <SelectTrigger className="bg-[#FBF5EA]/30 backdrop-blur-md border border-[#FBF5EA]/40">
                      <SelectValue placeholder="Select Dept *">
                        {departmentId === 'all'
                          ? 'All Departments'
                          : (departmentId && departmentId !== 'unassigned' ? allowedDepartments.find((d: any) => d.id === departmentId)?.name : 'Select Dept *')}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-[#FBF5EA]/90 backdrop-blur-md border border-[#FBF5EA]/40 border shadow-lg z-[100] max-h-60">
                      {isGlobalRole && (
                        <SelectItem value="all" className="hover:bg-[#FBF5EA]/40 font-semibold text-brand-primary">
                          All Departments
                        </SelectItem>
                      )}
                      {allowedDepartments.map((d: any) => (
                        <SelectItem key={d.id} value={d.id} className="hover:bg-[#FBF5EA]/40 font-medium">{d.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {showSubDept && (
              <div className="space-y-2 relative z-50">
                <label className="text-sm font-medium text-[#2A2B2E] flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-orange-600" /> Sub Department *
                </label>
                <Select value={subDepartmentId} onValueChange={(val) => setSubDepartmentId(val || 'unassigned')}>
                  <SelectTrigger className="bg-[#FBF5EA]/50 backdrop-blur-md border border-[#CC9630]/40">
                    <SelectValue placeholder="Select Sub Department *">
                      {subDepartmentId && subDepartmentId !== 'unassigned' 
                        ? availableSubDepts.find((s: any) => s.id === subDepartmentId)?.name 
                        : 'Select Sub Department *'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-[#FBF5EA] border border-[#CC9630]/40 shadow-lg z-[100] max-h-60">
                    {availableSubDepts.map((sub: any) => (
                      <SelectItem key={sub.id} value={sub.id} className="hover:bg-[#FBF5EA]/40 font-semibold">{sub.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {isSubDeptAllForRole && (
              <div className="space-y-1.5 rounded-lg border border-amber-300/70 bg-amber-50/70 px-3 py-2.5">
                <label className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-orange-600" /> Sub Department
                </label>
                <div className="text-sm font-bold text-[#2A2B2E]">
                  All ({socialSubDeptNames.join(' & ')})
                </div>
                <p className="text-[11px] text-amber-800/80">
                  Is role ko all sub-departments ka access milega (Dashboard &amp; Team Performance me sab show honge).
                </p>
              </div>
            )}

            {/* Reporting Manager Dropdown */}
            <div className="space-y-2 relative z-50">
              <label className="text-sm font-medium text-[#2A2B2E] flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-[#CC9630]" /> Reporting Manager
                </span>
                <span className="text-[11px] text-gray-500 font-normal">
                  {isDeptManagerRole ? '(Senior/Admin/CEO)' : '(Dept Manager/TL)'}
                </span>
              </label>
              <Select value={managerId} onValueChange={(val) => setManagerId(val || 'unassigned')}>
                <SelectTrigger className="bg-[#FBF5EA]/50 backdrop-blur-md border border-[#CC9630]/40">
                  <SelectValue placeholder="Select Reporting Manager">
                    {managerId && managerId !== 'unassigned'
                      ? (availableManagers.find((m: any) => m.id === managerId)?.name || 'Selected Manager')
                      : 'None / Direct Report'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="bg-[#FBF5EA] border border-[#CC9630]/40 shadow-lg z-[100] max-h-60">
                  <SelectItem value="unassigned" className="hover:bg-[#FBF5EA]/40 font-medium text-gray-600">
                    None / Direct Report
                  </SelectItem>
                  {availableManagers.map((mgr: any) => {
                    const isDeptHead = !isDeptManagerRole && (mgr.departmentId === departmentId || mgr.department?.id === departmentId || (Array.isArray(mgr.managedDepartments) && mgr.managedDepartments.some((md: any) => (md.departmentId || md.department?.id) === departmentId))) && (mgr.role?.name === 'DEPARTMENT_MANAGER' || mgr.role?.name === 'MANAGER' || mgr.role?.name === 'SUPER_MANAGER');
                    return (
                      <SelectItem key={mgr.id} value={mgr.id} className="hover:bg-[#FBF5EA]/40 font-semibold">
                        {isDeptHead ? '⭐ ' : ''}{mgr.name} ({mgr.role?.name?.replace(/_/g, ' ')}{mgr.department?.name ? ` • ${mgr.department.name}` : ''}){isDeptHead ? ' - Dept Head' : ''}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-gray-500 font-normal">
                {isDeptManagerRole 
                  ? 'Super Manager / Department Manager ka reporting manager koi bhi ho sakta hai (e.g. System Admin, CEO).'
                  : 'Team member ka reporting manager unke department ka Department Manager ya TL hota hai.'}
              </p>
            </div>

            {isAdminControlUser && (
              <AttendanceSlideControls
                autoBreakEnabled={autoBreakEnabled}
                onChangeAutoBreak={setAutoBreakEnabled}
                checkInRequired={checkInRequired}
                onChangeCheckIn={setCheckInRequired}
              />
            )}
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsOpen(false)}>Cancel</Button>
            <Button 
              className="bg-brand-primary hover:bg-brand-hover text-white" 
              onClick={handleCreateUser}
              disabled={isFormDisabled}
            >
              {loading ? 'Creating...' : 'Create User'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit User Modal */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent
          className="!flex !flex-col max-h-[90vh] overflow-y-auto bg-[#FBF5EA]/95 backdrop-blur-md border border-[#FBF5EA]/40"
          style={{ width: 'min(560px, 94vw)', maxWidth: 'min(560px, 94vw)' }}
        >
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-sm font-medium">Full Name *</label>
                <Input placeholder="John Doe" value={editName} onChange={e => setEditName(e.target.value)} className="glass-input text-gray-800" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-[#CC9630]" /> Email ID *
                </label>
                <Input
                  type="email"
                  placeholder="name@mangotreetechnology.com"
                  value={editEmail}
                  onChange={e => setEditEmail(e.target.value)}
                  className="glass-input text-gray-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-sm font-medium">Phone Number</label>
                <Input 
                  placeholder="Enter 10 digit number" 
                  value={editPhone} 
                  maxLength={10}
                  onChange={e => {
                    const val = e.target.value.replace(/\D/g, '');
                    if (val.length <= 10) setEditPhone(val);
                  }} 
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-1.5">
                  <Cake className="h-3.5 w-3.5 text-[#CC9630]" /> Date of Birth
                </label>
                <Input
                  type="date"
                  value={editDateOfBirth}
                  onChange={(e) => setEditDateOfBirth(e.target.value)}
                  className="glass-input text-gray-800"
                />
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-[#CC9630]/35 bg-white/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {editUserAvatarUrl || editBirthdayAvatarUrl ? (
                    <img
                      src={editUserAvatarUrl || editBirthdayAvatarUrl || ''}
                      alt={editName || 'Employee'}
                      className="h-10 w-10 rounded-full object-cover border border-[#CC9630]/50 shrink-0"
                    />
                  ) : (
                    <div className="h-10 w-10 rounded-full bg-amber-100 text-amber-800 font-bold text-xs flex items-center justify-center shrink-0">
                      {(editName || 'U').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-gray-800">Admin Birthday Fallback Pic</p>
                    <p className="text-[11px] text-gray-500 leading-tight">
                      {editUserAvatarUrl
                        ? 'Using their own profile pic (fallback stored if they remove it).'
                        : editBirthdayAvatarUrl
                          ? 'Admin fallback pic will show on their birthday.'
                          : 'Upload a pic if they have no profile pic.'}
                    </p>
                  </div>
                </div>
                <input
                  ref={editBirthdayFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadEmployeeBirthdayPhoto}
                />
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={uploadingBirthdayPic}
                    onClick={() => editBirthdayFileRef.current?.click()}
                    className="h-8 text-xs"
                  >
                    <Upload className="h-3.5 w-3.5 mr-1" />
                    {uploadingBirthdayPic ? '...' : editBirthdayAvatarUrl ? 'Change' : 'Upload'}
                  </Button>
                  {editBirthdayAvatarUrl && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={uploadingBirthdayPic}
                      onClick={handleRemoveEmployeeBirthdayPhoto}
                      title="Remove Admin Birthday Pic"
                      className="h-8 w-8 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium flex items-center gap-1.5 text-gray-800">
                  <KeyRound className="h-4 w-4 text-[#CC9630]" /> Change Password
                </label>
                <span className="text-[11px] text-gray-500 font-normal">Leave blank to keep current</span>
              </div>
              <div className="relative">
                <Input 
                  type={showEditPassword ? "text" : "password"} 
                  placeholder="Leave blank to keep unchanged" 
                  value={editPassword} 
                  onChange={e => setEditPassword(e.target.value)} 
                  className="glass-input text-gray-800 pr-10" 
                />
                <button
                  type="button"
                  onClick={() => setShowEditPassword(!showEditPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-800 focus:outline-none"
                  tabIndex={-1}
                >
                  {showEditPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {editPassword && validateStrongPassword(editPassword) && (
                <p className="text-[11px] text-red-600 font-medium">{validateStrongPassword(editPassword)}</p>
              )}
            </div>

            <div className={`grid gap-4 ${isEditSuperManagerRole ? 'grid-cols-1' : 'grid-cols-2'}`}>
              <div className="space-y-2 relative z-50">
                <label className="text-sm font-medium">Role *</label>
                <Select 
                  value={editRoleId} 
                  onValueChange={(val) => {
                    setEditRoleId(val || '');
                    const newRole = roles.find(r => r.id === val);
                    const isNewGlobal = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST'].includes(newRole?.name || '');
                    if (newRole?.name === 'SUPER_MANAGER') {
                      setEditSubDepartmentId('unassigned');
                      if (editDepartmentId && editDepartmentId !== 'unassigned' && editDepartmentId !== 'all' && editDepartmentIds.length === 0) {
                        setEditDepartmentIds([editDepartmentId]);
                      }
                    } else if (isNewGlobal) {
                      setEditSubDepartmentId('unassigned');
                      if (!editDepartmentId || editDepartmentId === 'unassigned') {
                        setEditDepartmentId('all');
                      }
                    } else {
                      if (editDepartmentId === 'all') {
                        setEditDepartmentId('unassigned');
                      }
                      if (newRole?.name === 'DEPARTMENT_MANAGER' || newRole?.name === 'MANAGER') {
                        setEditSubDepartmentId('unassigned');
                      }
                    }
                  }}
                >
                  <SelectTrigger className="bg-[#FBF5EA]/30 backdrop-blur-md border border-[#FBF5EA]/40">
                    <SelectValue placeholder="Select Role">
                      {editRoleId ? (roles.find(r => r.id === editRoleId)?.name?.replace(/_/g, ' ') || 'Select Role') : 'Select Role'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-[#FBF5EA]/90 backdrop-blur-md border border-[#FBF5EA]/40 border shadow-lg z-[100] max-h-60">
                    {editAllowedRoles.map(r => (
                      <SelectItem key={r.id} value={r.id} className="hover:bg-[#FBF5EA]/40">{r.name.replace(/_/g, ' ')}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {isEditSuperManagerRole ? (
                <div className="space-y-2 rounded-lg border border-[#CC9630]/35 bg-white/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-sm font-medium flex items-center gap-1.5 text-[#2A2B2E]">
                      <Building2 className="h-4 w-4 text-orange-600" /> Departments *
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        {editDepartmentIds.length} selected
                      </span>
                    </label>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setEditDepartmentIds(allowedDepartments.map((d: any) => d.id))}
                        className="font-semibold text-[#A47148] hover:underline cursor-pointer"
                      >
                        Select All
                      </button>
                      {editDepartmentIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setEditDepartmentIds([])}
                          className="font-semibold text-gray-500 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 max-h-40 overflow-y-auto">
                    {allowedDepartments.map((d: any) => {
                      const isChecked = editDepartmentIds.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => toggleEditDepartmentId(d.id)}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left text-xs font-semibold transition-all cursor-pointer ${
                            isChecked
                              ? 'bg-[#CC9630] text-white border-[#B88224] shadow-xs'
                              : 'bg-white/80 text-gray-800 border-gray-200 hover:border-[#CC9630]/60'
                          }`}
                        >
                          <span className="truncate">{d.name}</span>
                          {isChecked && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-gray-500">
                    Super Manager ke liye 1 se jyada departments select kar sakte hain.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 relative z-50">
                  <label className="text-sm font-medium">Department *</label>
                  <Select 
                    value={editDepartmentId} 
                    onValueChange={(val) => {
                      setEditDepartmentId(val || '');
                      setEditSubDepartmentId('unassigned');
                    }}
                  >
                    <SelectTrigger className="bg-[#FBF5EA]/30 backdrop-blur-md border border-[#FBF5EA]/40">
                      <SelectValue placeholder="Select Dept *">
                        {editDepartmentId === 'all'
                          ? 'All Departments'
                          : (editDepartmentId && editDepartmentId !== 'unassigned' ? allowedDepartments.find((d: any) => d.id === editDepartmentId)?.name : 'Select Dept *')}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-[#FBF5EA]/90 backdrop-blur-md border border-[#FBF5EA]/40 border shadow-lg z-[100] max-h-60">
                      {isEditGlobalRole && (
                        <SelectItem value="all" className="hover:bg-[#FBF5EA]/40 font-semibold text-brand-primary">
                          All Departments
                        </SelectItem>
                      )}
                      {allowedDepartments.map((d: any) => (
                        <SelectItem key={d.id} value={d.id} className="hover:bg-[#FBF5EA]/40 font-medium">{d.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {showEditSubDept && (
              <div className="space-y-2 relative z-50">
                <label className="text-sm font-medium text-[#2A2B2E] flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-orange-600" /> Sub Department *
                </label>
                <Select value={editSubDepartmentId} onValueChange={(val) => setEditSubDepartmentId(val || 'unassigned')}>
                  <SelectTrigger className="bg-[#FBF5EA]/50 backdrop-blur-md border border-[#CC9630]/40">
                    <SelectValue placeholder="Select Sub Department *">
                      {editSubDepartmentId && editSubDepartmentId !== 'unassigned' 
                        ? editAvailableSubDepts.find((s: any) => s.id === editSubDepartmentId)?.name 
                        : 'Select Sub Department *'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-[#FBF5EA] border border-[#CC9630]/40 shadow-lg z-[100] max-h-60">
                    {editAvailableSubDepts.map((sub: any) => (
                      <SelectItem key={sub.id} value={sub.id} className="hover:bg-[#FBF5EA]/40 font-semibold">{sub.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {isEditSubDeptAllForRole && (
              <div className="space-y-1.5 rounded-lg border border-amber-300/70 bg-amber-50/70 px-3 py-2.5">
                <label className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-orange-600" /> Sub Department
                </label>
                <div className="text-sm font-bold text-[#2A2B2E]">
                  All ({editSocialSubDeptNames.join(' & ')})
                </div>
                <p className="text-[11px] text-amber-800/80">
                  Is role ko all sub-departments ka access milega (Dashboard &amp; Team Performance me sab show honge).
                </p>
              </div>
            )}

            {/* Reporting Manager Dropdown */}
            <div className="space-y-2 relative z-50">
              <label className="text-sm font-medium text-[#2A2B2E] flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-[#CC9630]" /> Reporting Manager
                </span>
                <span className="text-[11px] text-gray-500 font-normal">
                  {isEditDeptManagerRole ? '(Can report to any Senior/Admin)' : '(Usually Department Head)'}
                </span>
              </label>
              <Select value={editManagerId} onValueChange={(val) => setEditManagerId(val || 'unassigned')}>
                <SelectTrigger className="bg-[#FBF5EA]/50 backdrop-blur-md border border-[#CC9630]/40">
                  <SelectValue placeholder="Select Reporting Manager">
                    {editManagerId && editManagerId !== 'unassigned'
                      ? (availableManagers.find((m: any) => m.id === editManagerId)?.name || 'Selected Manager')
                      : 'None / Direct Report'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="bg-[#FBF5EA] border border-[#CC9630]/40 shadow-lg z-[100] max-h-60">
                  <SelectItem value="unassigned" className="hover:bg-[#FBF5EA]/40 font-medium text-gray-600">
                    None / Direct Report
                  </SelectItem>
                  {availableManagers.filter((m: any) => m.id !== editingUserId).map((mgr: any) => {
                    const isDeptHead = !isEditDeptManagerRole && (mgr.departmentId === editDepartmentId || mgr.department?.id === editDepartmentId || (Array.isArray(mgr.managedDepartments) && mgr.managedDepartments.some((md: any) => (md.departmentId || md.department?.id) === editDepartmentId))) && (mgr.role?.name === 'DEPARTMENT_MANAGER' || mgr.role?.name === 'MANAGER' || mgr.role?.name === 'SUPER_MANAGER');
                    return (
                      <SelectItem key={mgr.id} value={mgr.id} className="hover:bg-[#FBF5EA]/40 font-semibold">
                        {isDeptHead ? '⭐ ' : ''}{mgr.name} ({mgr.role?.name?.replace(/_/g, ' ')}{mgr.department?.name ? ` • ${mgr.department.name}` : ''}){isDeptHead ? ' - Dept Head' : ''}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-gray-500 font-normal">
                {isEditDeptManagerRole 
                  ? 'Super Manager / Department Manager ka reporting manager koi bhi ho sakta hai (e.g. System Admin, CEO).'
                  : 'Team member ka reporting manager unke department ka Department Manager ya TL hota hai.'}
              </p>
            </div>

            {isAdminControlUser && (
              <AttendanceSlideControls
                autoBreakEnabled={editAutoBreakEnabled}
                onChangeAutoBreak={setEditAutoBreakEnabled}
                checkInRequired={editCheckInRequired}
                onChangeCheckIn={setEditCheckInRequired}
              />
            )}
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditOpen(false)}>Cancel</Button>
            <Button 
              className="bg-brand-primary hover:bg-brand-hover text-white" 
              onClick={handleSaveEdit}
              disabled={editLoading || !editName.trim() || !editRoleId || (isEditSuperManagerRole && editDepartmentIds.length === 0) || (Boolean(editPassword) && Boolean(validateStrongPassword(editPassword)))}
            >
              {editLoading ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
