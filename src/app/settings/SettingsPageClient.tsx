'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { format } from 'date-fns';
import { 
  User as UserIcon, Lock, Camera, ChevronRight, Building, Users, CalendarDays, ShieldCheck, Settings, Upload, Trash2, Palette, Sparkles,
  Eye, EyeOff, CheckCircle2, AlertCircle, Loader2, Cake
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { cropImageToSquareJpeg } from '@/lib/image-resize';
import { changeMyPassword } from './actions';
import DepartmentsClient from '../admin/departments/DepartmentsClient';
import UsersClient from './UsersClient';
import ChannelSettings from './ChannelSettings';
import BrandSettings from './BrandSettings';
import ForSettings from './ForSettings';
import ThemeSettings from '@/components/settings/ThemeSettings';
import TaskHistoryTab from '@/components/settings/TaskHistoryTab';
import DailyQuotesSettings from '@/components/settings/DailyQuotesSettings';
import NoticeBoardSettings from '@/components/settings/NoticeBoardSettings';
import RecurringTasksTab from '@/components/settings/RecurringTasksTab';
import MailSettingsTab from '@/components/settings/MailSettingsTab';
import TaskTypesSettingsTab from '@/components/settings/TaskTypesSettingsTab';
import MeetingMomsTab from '@/components/settings/MeetingMomsTab';
import SalesTodayReportsTab from '@/components/settings/SalesTodayReportsTab';
import { useTheme } from '@/lib/theme';

function extractLocalPhoneDigits(raw: string | null | undefined): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(2, 12);
  }
  return digits.slice(0, 10);
}

export default function SettingsPageClient({ user, modules, initialDepartments, availableManagers, initialUsers, roles, hasGlobalAccess, initialTaskTypeConfigs = [] }: any) {
  const router = useRouter();
  const { theme } = useTheme();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatarUrl || null);
  const [isUploading, setIsUploading] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('Profile');

  // Profile Information Form State
  const [fullName, setFullName] = useState<string>(user?.name || '');
  const [phoneNumber, setPhoneNumber] = useState<string>(() => extractLocalPhoneDigits(user?.phone));
  const [dateOfBirth, setDateOfBirth] = useState<string>(user?.dateOfBirth || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileStatusMsg, setProfileStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Change Password Modal & Form State
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!oldPassword.trim()) {
      setPasswordError('Please enter your current password.');
      return;
    }
    if (!newPassword.trim()) {
      setPasswordError('Please enter your new password.');
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirm password do not match.');
      return;
    }
    if (oldPassword === newPassword) {
      setPasswordError('New password cannot be the same as your old password.');
      return;
    }

    setPasswordLoading(true);
    try {
      const res = await changeMyPassword({
        oldPassword,
        newPassword,
        confirmPassword,
      });

      if (!res.success) {
        setPasswordError(res.error || 'Failed to change password');
      } else {
        setPasswordSuccess(res.message || 'Password changed successfully!');
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setTimeout(() => {
          setIsPasswordModalOpen(false);
          setPasswordSuccess(null);
        }, 1600);
      }
    } catch (err: any) {
      setPasswordError(err.message || 'An unexpected error occurred.');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const originalFile = e.target.files?.[0];
    if (!originalFile) return;

    if (originalFile.size > 50 * 1024 * 1024) {
      alert('File size exceeds 50MB limit.');
      return;
    }

    setIsUploading(true);
    try {
      const uploadFile = await cropImageToSquareJpeg(originalFile);

      const formData = new FormData();
      formData.append('file', uploadFile);

      const res = await fetch('/api/user/avatar', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload avatar');

      setAvatarUrl(data.avatarUrl);
      setPopoverOpen(false);
      window.dispatchEvent(new Event('birthdays-updated'));
      router.refresh();
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Error uploading image');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveAvatar = async () => {
    setIsUploading(true);
    try {
      const res = await fetch('/api/user/avatar', {
        method: 'DELETE',
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove avatar');

      setAvatarUrl(null);
      setPopoverOpen(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      window.dispatchEvent(new Event('birthdays-updated'));
      router.refresh();
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Error removing image');
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveProfile = async () => {
    setProfileStatusMsg(null);
    if (!fullName.trim()) {
      setProfileStatusMsg({ type: 'error', text: 'Full Name is required.' });
      return;
    }
    const cleanPhoneDigits = extractLocalPhoneDigits(phoneNumber);
    if (cleanPhoneDigits.length > 0 && cleanPhoneDigits.length !== 10) {
      setProfileStatusMsg({ type: 'error', text: 'Please enter a valid 10-digit phone number.' });
      return;
    }

    setSavingProfile(true);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: fullName.trim(),
          phone: cleanPhoneDigits ? `+91 ${cleanPhoneDigits}` : null,
          dateOfBirth: dateOfBirth.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save profile changes');
      }

      setProfileStatusMsg({ type: 'success', text: 'Profile updated successfully.' });
      window.dispatchEvent(new Event('birthdays-updated'));
      router.refresh();
    } catch (err: unknown) {
      setProfileStatusMsg({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save changes.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const userRoleName = (user?.role?.name || '').toUpperCase();
  const userDeptName = (user?.department?.name || '').toLowerCase();
  const managedDeptNames: string[] = Array.isArray(user?.managedDepartments)
    ? user.managedDepartments.map((md: any) => (md.department?.name || '').toLowerCase()).filter(Boolean)
    : [];
  const allUserDeptNames = [userDeptName, ...managedDeptNames].filter(Boolean);

  const isSuperAdminOrGlobal = ['SUPER_ADMIN', 'ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST'].includes(userRoleName);
  const isNoticeAdmin = ['SUPER_ADMIN', 'ADMIN', 'SUPERADMIN', 'CEO'].includes(userRoleName);
  const isSocialMediaManager = (userRoleName === 'DEPARTMENT_MANAGER' || userRoleName === 'MANAGER' || userRoleName === 'SUPER_MANAGER') && allUserDeptNames.some((n) => n.includes('social'));
  const isSalesDeptUser = allUserDeptNames.some((n) => n.includes('sales') || n.includes('recovery'));
  const isSEODepartment = allUserDeptNames.some((n) => n.includes('seo'));
  const canAccessSocialMediaTabs = isSuperAdminOrGlobal || isSocialMediaManager;

  const isManagerOrAdmin = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'MANAGER', 'TL', 'ADMIN', 'CEO', 'SUPER_ADMIN', 'SUPERADMIN', 'DATA_ANALYST'].includes(userRoleName);
  const canManageTaskTypes = ['SUPER_ADMIN', 'ADMIN', 'SUPERADMIN', 'CEO', 'DATA_ANALYST', 'SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'MANAGER'].includes(userRoleName);

  const baseTabs = ['Profile', 'Theme', 'Department View', 'Users'];
  if (isManagerOrAdmin) {
    baseTabs.push('Tasks');
  }
  if (canManageTaskTypes) {
    baseTabs.push('Task Type');
  }
  baseTabs.push('History');
  baseTabs.push('Meeting MOM');
  if (isSuperAdminOrGlobal || isSalesDeptUser) {
    baseTabs.push('Sales Today Report');
  }
  const socialMediaTabs = ['Social Channel', 'Ad Creative', 'Brand', 'Podcast'];

  const availableTabs = [...baseTabs];
  if (isSuperAdminOrGlobal) {
    availableTabs.push('Daily Quotes');
  }
  if (isNoticeAdmin) {
    availableTabs.push('Notice Board');
    availableTabs.push('Mail');
  }
  if (isSEODepartment) {
    availableTabs.push('For');
  } else if (canAccessSocialMediaTabs) {
    availableTabs.push(...socialMediaTabs);
  }

  return (
    <div className="w-full pb-12 lg:-ml-2">
      <div className="flex flex-col lg:flex-row items-start gap-4">
        {/* Vertical Settings Navigation */}
        <aside className="w-full lg:w-48 shrink-0 bg-white/45 backdrop-blur-xl border border-white/60 rounded-2xl p-1.5 shadow-sm lg:sticky lg:top-2">
          <div className="flex flex-col gap-0.5">
            {availableTabs.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`w-full flex items-center justify-between px-3 py-2 text-[13px] rounded-xl transition-all text-left cursor-pointer ${
                  activeTab === tab
                    ? 'bg-white text-black shadow-md font-black'
                    : 'text-black/85 hover:text-black font-bold hover:bg-white/60'
                }`}
              >
                <span className="truncate">{tab}</span>
                {activeTab === tab && (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#A47148]" />
                )}
              </button>
            ))}
          </div>
        </aside>

        {/* Active Settings Content */}
        <div className="flex-1 min-w-0 w-full grid grid-cols-12 gap-5">
        {/* Profile Tab Content */}
        {activeTab === 'Profile' && (
          <>
            {/* Left Column (8/12) */}
            <div className="col-span-12 lg:col-span-8 space-y-6">
              
              {/* Profile Information */}
          <Card className="glass-card-static border-0 rounded-2xl overflow-hidden">
            <CardHeader className="border-b border-white/20 bg-transparent pb-4">
              <CardTitle className="text-lg flex items-center gap-2 text-black font-extrabold">
                <UserIcon className="h-5 w-5 text-[#A47148]" /> Profile Information
              </CardTitle>
              <p className="text-xs text-black font-bold">Update your personal information and profile details.</p>
            </CardHeader>
            <CardContent className="p-6">
              <div className="flex flex-col md:flex-row gap-8">
                {/* Avatar Section */}
                <div className="flex flex-col items-center gap-3">
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    onChange={handleFileUpload} 
                    accept="image/jpeg,image/png,image/webp,image/gif" 
                    className="hidden" 
                  />

                  <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
                    <PopoverTrigger 
                      render={
                        <button type="button" className="relative group cursor-pointer w-32 h-32 rounded-full glass-card border-4 border-white shadow-md flex items-center justify-center overflow-hidden transition-all hover:shadow-lg">
                          {avatarUrl ? (
                            <img src={avatarUrl} alt={user?.name || 'Avatar'} className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-4xl text-black font-black">{user?.name?.substring(0,2).toUpperCase()}</span>
                          )}
                          {isUploading && (
                            <div className="absolute inset-0 bg-black/40 flex items-center justify-center backdrop-blur-xs">
                              <span className="text-white text-xs font-semibold animate-pulse">Uploading...</span>
                            </div>
                          )}
                          <div className="absolute bottom-2 right-2 bg-white rounded-full p-2 shadow-md border hover:bg-gray-100 transition-transform group-hover:scale-110">
                            <Camera className="h-4 w-4 text-black" />
                          </div>
                        </button>
                      }
                    />
                    <PopoverContent className="w-52 p-2 bg-white/95 backdrop-blur-md shadow-xl border rounded-xl" align="center">
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPopoverOpen(false);
                            fileInputRef.current?.click();
                          }}
                          disabled={isUploading}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-black font-bold hover:bg-amber-50 hover:text-[#A47148] rounded-lg transition-colors text-left cursor-pointer"
                        >
                          <Upload className="h-4 w-4 text-[#A47148]" />
                          <span>Add New Picture</span>
                        </button>

                        {avatarUrl && (
                          <button
                            type="button"
                            onClick={handleRemoveAvatar}
                            disabled={isUploading}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors font-bold text-left cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4 text-red-500" />
                            <span>Remove Picture</span>
                          </button>
                        )}
                      </div>
                    </PopoverContent>
                  </Popover>

                  <div className="flex items-center gap-2 mt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading}
                      className="h-8 text-xs bg-white/60 border-black/20 text-black font-bold hover:bg-white hover:text-black cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 mr-1 text-[#A47148]" />
                      {avatarUrl ? 'Change Pic' : 'Add Pic'}
                    </Button>
                    {avatarUrl && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleRemoveAvatar}
                        disabled={isUploading}
                        className="h-8 text-xs text-red-600 font-bold hover:text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5 mr-1" />
                        Remove
                      </Button>
                    )}
                  </div>

                  <div className="text-center">
                    <p className="text-[10px] text-black font-semibold">Recommended: 400 x 400 px</p>
                    <p className="text-[10px] text-black font-semibold">(JPG, PNG - Max 50MB)</p>
                  </div>
                </div>

                {/* Form Fields */}
                <div className="flex-1 grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-black">Full Name <span className="text-red-500">*</span></Label>
                    <Input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="h-9 glass-input text-black font-bold focus-visible:ring-[#D4AF37]"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-black">Email <span className="text-red-500">*</span></Label>
                    <Input defaultValue={user?.email} className="h-9 glass-input text-black font-bold focus-visible:ring-[#D4AF37] disabled:opacity-100 disabled:text-black disabled:bg-white/40" disabled />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-black">Phone Number</Label>
                    <div className="flex items-center h-9 rounded-lg glass-input overflow-hidden focus-within:ring-2 focus-within:ring-[#D4AF37]">
                      <span className="h-full px-3 flex items-center text-sm font-bold text-gray-700 border-r border-black/10 bg-black/[0.03] select-none shrink-0">
                        +91
                      </span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        value={phoneNumber}
                        placeholder="98765 43211"
                        onChange={(e) => setPhoneNumber(extractLocalPhoneDigits(e.target.value))}
                        className="h-full w-full min-w-0 bg-transparent px-3 text-sm text-black font-bold outline-none placeholder:font-normal placeholder:text-gray-400/75 placeholder:[-webkit-text-fill-color:rgba(107,114,128,0.6)]"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-black flex items-center gap-1.5">
                      <Cake className="h-3.5 w-3.5 text-[#A47148]" />
                      <span>Date of Birth (D.O.B)</span>
                    </Label>
                    <Input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="h-9 glass-input text-black font-bold focus-visible:ring-[#D4AF37]"
                    />
                  </div>
                  <div className="col-span-2 grid grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label className="text-xs font-bold text-black">Department</Label>
                      <Input defaultValue={user?.department?.name || 'N/A'} className="h-9 glass-input text-black font-bold disabled:opacity-100 disabled:text-black disabled:bg-white/40" disabled />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs font-bold text-black">Role</Label>
                      <Input defaultValue={user?.role?.name?.replace('_', ' ')} className="h-9 glass-input text-black font-bold disabled:opacity-100 disabled:text-black disabled:bg-white/40" disabled />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs font-bold text-black">Reporting To</Label>
                      <Input defaultValue="CEO" className="h-9 glass-input text-black font-bold disabled:opacity-100 disabled:text-black disabled:bg-white/40" disabled />
                    </div>
                  </div>
                  <div className="col-span-2 space-y-2">
                    <Label className="text-xs font-bold text-black">Bio / About</Label>
                    <Textarea 
                      defaultValue={`${user?.department?.name || ''} Manager responsible for overall team reporting and performance.`} 
                      className="resize-none glass-input text-black font-bold focus-visible:ring-[#D4AF37]" 
                      rows={2} 
                    />
                  </div>
                  {profileStatusMsg && (
                    <div
                      className={`col-span-2 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold ${
                        profileStatusMsg.type === 'success'
                          ? 'bg-emerald-50/90 text-emerald-800 border border-emerald-200'
                          : 'bg-red-50/90 text-red-700 border border-red-200'
                      }`}
                    >
                      {profileStatusMsg.type === 'success' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0" />
                      )}
                      <span>{profileStatusMsg.text}</span>
                    </div>
                  )}
                  <div className="col-span-2 flex items-center justify-between mt-2 pt-2 border-t border-black/10">
                    <Button 
                      type="button"
                      variant="outline"
                      onClick={() => setIsPasswordModalOpen(true)}
                      className="bg-white/60 border-black/20 text-black font-bold hover:bg-white hover:text-[#A47148] cursor-pointer flex items-center gap-1.5"
                    >
                      <Lock className="h-4 w-4 text-[#A47148]" />
                      <span>Change Password</span>
                    </Button>
                    <Button
                      type="button"
                      disabled={savingProfile}
                      onClick={handleSaveProfile}
                      className="bg-[#A47148] hover:bg-[#8B5E3C] text-white font-bold cursor-pointer"
                    >
                      {savingProfile ? 'Saving...' : 'Save Changes'}
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Change Password */}
        </div>

            {/* Right Column (4/12) */}
            <div className="col-span-12 lg:col-span-4 space-y-6">
              
              {/* Account Summary */}
              <Card className="glass-card-static border-0 rounded-2xl overflow-hidden">
                <CardHeader className="border-b border-white/20 bg-transparent pb-4">
                  <CardTitle className="text-lg flex items-center gap-2 text-black font-extrabold">
                    <UserIcon className="h-5 w-5 text-[#A47148]" /> Account Summary
                  </CardTitle>
                  <p className="text-xs text-black font-bold">Your role and department details.</p>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="divide-y divide-white/20">
                    <div className="flex items-center justify-between p-4 hover:bg-white/40 transition-colors">
                      <div className="flex items-center gap-3 text-black font-bold">
                        <UserIcon className="h-4 w-4 text-[#A47148]" />
                        <span className="text-sm font-bold text-black">Role</span>
                      </div>
                      <span className="text-sm font-black text-black">{user?.role?.name?.replace('_', ' ')}</span>
                    </div>
                    <div className="flex items-center justify-between p-4 hover:bg-white/40 transition-colors">
                      <div className="flex items-center gap-3 text-black font-bold">
                        <Building className="h-4 w-4 text-[#A47148]" />
                        <span className="text-sm font-bold text-black">Department</span>
                      </div>
                      <span className="text-sm font-black text-black">{user?.department?.name || 'N/A'}</span>
                    </div>
                    <div className="flex items-center justify-between p-4 hover:bg-white/40 transition-colors">
                      <div className="flex items-center gap-3 text-black font-bold">
                        <Users className="h-4 w-4 text-[#A47148]" />
                        <span className="text-sm font-bold text-black">Reporting To</span>
                      </div>
                      <span className="text-sm font-black text-black">CEO</span>
                    </div>
                    <div className="flex items-center justify-between p-4 hover:bg-white/40 transition-colors">
                      <div className="flex items-center gap-3 text-black font-bold">
                        <CalendarDays className="h-4 w-4 text-[#A47148]" />
                        <span className="text-sm font-bold text-black">Member Since</span>
                      </div>
                      <span className="text-sm font-black text-black">{format(new Date(user?.createdAt || new Date()), 'dd MMM yyyy')}</span>
                    </div>
                    <div className="flex items-center justify-between p-4 hover:bg-white/40 transition-colors">
                      <div className="flex items-center gap-3 text-black font-bold">
                        <ShieldCheck className="h-4 w-4 text-green-600" />
                        <span className="text-sm font-bold text-black">Account Status</span>
                      </div>
                      <span className="flex items-center text-sm font-black text-green-700">
                        <span className="w-1.5 h-1.5 rounded-full bg-green-600 mr-1.5"></span> Active
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Quick Preferences */}
              <Card className="glass-card-static border-0 rounded-2xl overflow-hidden">
                <CardHeader className="border-b border-white/20 bg-transparent pb-4">
                  <CardTitle className="text-lg flex items-center gap-2 text-black font-extrabold">
                    <Settings className="h-5 w-5 text-[#A47148]" /> Quick Preferences
                  </CardTitle>
                  <p className="text-xs text-black font-bold">Quick access to important settings.</p>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="divide-y divide-white/20">
                    <button onClick={() => setActiveTab('Theme')} className="w-full flex items-center justify-between p-4 hover:bg-white/40 transition-colors group cursor-pointer">
                      <div className="flex items-center gap-3 text-black font-bold">
                        <Palette className="h-5 w-5 text-[#A47148] group-hover:scale-110 transition-transform" />
                        <span className="text-sm font-bold text-black">Theme Appearance</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-amber-100 text-black border border-amber-300 capitalize">
                          {theme === 'luxury' ? 'Luxury' : theme === 'sunrise' ? 'Sunrise' : theme === 'simple' ? 'Simple' : 'Glassy'}
                        </span>
                        <ChevronRight className="h-4 w-4 text-black group-hover:text-black transition-colors" />
                      </div>
                    </button>
                    <button 
                      onClick={() => setIsPasswordModalOpen(true)} 
                      className="w-full flex items-center justify-between p-4 hover:bg-white/40 transition-colors group cursor-pointer"
                    >
                      <div className="flex items-center gap-3 text-black font-bold">
                        <Lock className="h-5 w-5 text-[#A47148] group-hover:scale-110 transition-transform" />
                        <span className="text-sm font-bold text-black">Change Password</span>
                      </div>
                      <ChevronRight className="h-4 w-4 text-black group-hover:text-black transition-colors" />
                    </button>

                    <button 
                      onClick={() => setActiveTab('Department View')} 
                      className="w-full flex items-center justify-between p-4 hover:bg-white/40 transition-colors group cursor-pointer"
                    >
                      <div className="flex items-center gap-3 text-black font-bold">
                        <Users className="h-5 w-5 text-[#A47148] group-hover:scale-110 transition-transform" />
                        <span className="text-sm font-bold text-black">Department View</span>
                      </div>
                      <ChevronRight className="h-4 w-4 text-black group-hover:text-black transition-colors" />
                    </button>
                    {isSuperAdminOrGlobal && (
                      <button onClick={() => setActiveTab('Daily Quotes')} className="w-full flex items-center justify-between p-4 hover:bg-white/40 transition-colors group cursor-pointer">
                        <div className="flex items-center gap-3 text-black font-bold">
                          <Sparkles className="h-5 w-5 text-[#A47148] group-hover:scale-110 transition-transform" />
                          <span className="text-sm font-bold text-black">Daily Check-In Quotes</span>
                        </div>
                        <ChevronRight className="h-4 w-4 text-black group-hover:text-black transition-colors" />
                      </button>
                    )}
                  </div>
                </CardContent>
              </Card>

            </div>
          </>
        )}

        {/* Theme Tab Content */}
        {activeTab === 'Theme' && (
          <div className="col-span-12">
            <ThemeSettings />
          </div>
        )}

        {/* Department View Tab Content (replaces old Departments tab) */}
        {activeTab === 'Department View' && (
          <div className="col-span-12">
            <div className="glass-card-static rounded-2xl p-6">
              <DepartmentsClient 
                initialDepartments={initialDepartments} 
                availableManagers={availableManagers} 
                hasGlobalAccess={hasGlobalAccess}
                currentUserDeptId={user?.departmentId}
              />
            </div>
          </div>
        )}

        {/* Render Users Tab Content Below */}
        {activeTab === 'Users' && (
          <div className="col-span-12">
            <div className="glass-card-static rounded-2xl p-6">
              <UsersClient 
                initialUsers={initialUsers} 
                departments={initialDepartments} 
                roles={roles} 
                availableManagers={availableManagers || []}
                currentUserRole={user?.role?.name} 
                currentUserDeptId={user?.departmentId} 
                currentUserId={user?.id} 
              />
            </div>
          </div>
        )}

        {/* Render Social Channel Tab Content Below */}
        {activeTab === 'Social Channel' && (
          <div className="col-span-12">
            <ChannelSettings 
              title="Social Channels" 
              description="Manage your connected social media channels." 
              moduleObj={modules.find((m: any) => m.name.toLowerCase().includes('social'))} 
              departmentId={user?.departmentId} 
            />
          </div>
        )}

        {/* Render Ad Creative Tab Content Below */}
        {activeTab === 'Ad Creative' && (
          <div className="col-span-12">
            <ChannelSettings 
              title="Ad Creatives" 
              description="Manage your ad creative channels and campaigns." 
              moduleObj={modules.find((m: any) => m.name.toLowerCase().includes('creative'))} 
              departmentId={user?.departmentId} 
            />
          </div>
        )}

        {/* Render Brand Tab Content Below */}
        {activeTab === 'Brand' && (
          <div className="col-span-12">
            <BrandSettings 
              moduleObj={modules.find((m: any) => m.name.toLowerCase().includes('brand'))} 
              departmentId={user?.departmentId} 
            />
          </div>
        )}

        {/* Render Podcast Tab Content Below */}
        {activeTab === 'Podcast' && (
          <div className="col-span-12">
            <ChannelSettings 
              title="Podcast Task Types & Channels" 
              description="Manage your podcast channels and production task categories." 
              moduleObj={modules.find((m: any) => m.name.toLowerCase().includes('podcast'))} 
              departmentId={user?.departmentId} 
            />
          </div>
        )}

        {/* Render For Tab Content Below (SEO Department Only) */}
        {activeTab === 'For' && (
          <div className="col-span-12">
            <ForSettings 
              moduleObj={modules?.find((m: any) => m.name.toLowerCase().includes('seo')) || modules?.[0]} 
              departmentId={user?.departmentId} 
            />
          </div>
        )}

        {/* Render Recurring Tasks Tab Content */}
        {activeTab === 'Tasks' && (
          <div className="col-span-12">
            <RecurringTasksTab 
              currentUser={user}
              departments={initialDepartments}
              users={initialUsers}
              hasGlobalAccess={isSuperAdminOrGlobal}
            />
          </div>
        )}

        {/* Render Task Type Tab Content */}
        {activeTab === 'Task Type' && canManageTaskTypes && (
          <div className="col-span-12">
            <TaskTypesSettingsTab initialDepartments={initialTaskTypeConfigs} />
          </div>
        )}

        {/* Render Task History Tab Content */}
        {activeTab === 'History' && (
          <div className="col-span-12">
            <TaskHistoryTab 
              departments={initialDepartments} 
              currentUser={user}
              hasGlobalAccess={hasGlobalAccess}
            />
          </div>
        )}

        {/* Render Meeting MOM Tab Content */}
        {activeTab === 'Meeting MOM' && (
          <div className="col-span-12">
            <MeetingMomsTab />
          </div>
        )}

        {/* Render Sales Today Report Tab Content */}
        {activeTab === 'Sales Today Report' && (isSuperAdminOrGlobal || isSalesDeptUser) && (
          <div className="col-span-12">
            <SalesTodayReportsTab />
          </div>
        )}

        {/* Render Daily Quotes Tab Content */}
        {activeTab === 'Daily Quotes' && (
          <div className="col-span-12">
            <DailyQuotesSettings 
              currentUserName={user?.name} 
            />
          </div>
        )}

        {/* Render Notice Board Tab Content (Admin only) */}
        {activeTab === 'Notice Board' && isNoticeAdmin && (
          <div className="col-span-12">
            <NoticeBoardSettings />
          </div>
        )}

        {/* Render Outlook Mail Configuration Tab Content (Admin only) */}
        {activeTab === 'Mail' && isNoticeAdmin && (
          <div className="col-span-12">
            <MailSettingsTab teamUsers={initialUsers} />
          </div>
        )}

        </div>
      </div>

      {/* Change Password Modal Dialog */}
      <Dialog open={isPasswordModalOpen} onOpenChange={(open) => {
        setIsPasswordModalOpen(open);
        if (!open) {
          setPasswordError(null);
          setPasswordSuccess(null);
          setOldPassword('');
          setNewPassword('');
          setConfirmPassword('');
          setShowOldPassword(false);
          setShowNewPassword(false);
          setShowConfirmPassword(false);
        }
      }}>
        <DialogContent className="max-w-md w-[95vw] p-6 rounded-3xl !bg-white/95 backdrop-blur-2xl border-2 border-white/80 shadow-[0_20px_60px_rgba(0,0,0,0.18),0_0_24px_rgba(255,255,255,0.7)] text-black">
          <DialogHeader className="pb-3 border-b border-black/10">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-100 text-[#A47148] border border-amber-200 shadow-2xs">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-black text-black">Change Password</DialogTitle>
                <p className="text-xs text-black/80 font-bold mt-0.5">
                  Enter your old password, then choose and confirm your new password.
                </p>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleChangePassword} className="space-y-4 pt-3">
            {passwordError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordSuccess && (
              <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-green-800 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            {/* 1. Old Password */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-black flex items-center justify-between">
                <span>Old Password <span className="text-red-500">*</span></span>
              </Label>
              <div className="relative">
                <Input
                  type={showOldPassword ? "text" : "password"}
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="h-10 pr-10 bg-white/90 border-black/20 text-black font-bold placeholder:text-gray-500 focus-visible:ring-[#D4AF37]"
                  disabled={passwordLoading}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowOldPassword(!showOldPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600 hover:text-black cursor-pointer p-1"
                  tabIndex={-1}
                >
                  {showOldPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* 2. New Password */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-black flex items-center justify-between">
                <span>New Password <span className="text-red-500">*</span></span>
                <span className="text-[10px] text-gray-600 font-semibold">(Min. 6 characters)</span>
              </Label>
              <div className="relative">
                <Input
                  type={showNewPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="h-10 pr-10 bg-white/90 border-black/20 text-black font-bold placeholder:text-gray-500 focus-visible:ring-[#D4AF37]"
                  disabled={passwordLoading}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600 hover:text-black cursor-pointer p-1"
                  tabIndex={-1}
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* 3. Confirm Password */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-black">
                Confirm New Password <span className="text-red-500">*</span>
              </Label>
              <div className="relative">
                <Input
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="h-10 pr-10 bg-white/90 border-black/20 text-black font-bold placeholder:text-gray-500 focus-visible:ring-[#D4AF37]"
                  disabled={passwordLoading}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600 hover:text-black cursor-pointer p-1"
                  tabIndex={-1}
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <DialogFooter className="pt-3 border-t border-black/10 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsPasswordModalOpen(false)}
                disabled={passwordLoading}
                className="bg-white/80 border-black/20 text-black font-bold hover:bg-white cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={passwordLoading}
                className="bg-[#A47148] hover:bg-[#8B5E3C] text-white font-bold cursor-pointer flex items-center gap-2"
              >
                {passwordLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                {passwordLoading ? 'Updating...' : 'Update Password'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
