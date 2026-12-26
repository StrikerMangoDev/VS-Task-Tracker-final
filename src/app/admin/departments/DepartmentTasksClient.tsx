'use client';

import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import TeamReportDashboard from '@/app/departments/my/TeamReportDashboard';
import DepartmentFilterBar from '@/components/dashboard/DepartmentFilterBar';

interface SubDepartmentItem {
  id: string;
  name: string;
}

interface DepartmentDataset {
  id: string;
  name: string;
  subDepartments?: SubDepartmentItem[];
  tasks?: unknown[];
  modules?: unknown[];
  teamMembers?: unknown[];
  teamReports?: unknown[];
  taskTypes?: string[];
  isTaskTypesCustomized?: boolean;
}

interface AssignableUserItem {
  id: string;
  name: string;
  email?: string | null;
  departmentId?: string | null;
  role?: { id?: string; name?: string } | null;
  department?: { id?: string; name?: string } | null;
}

interface CurrentUserProp {
  id?: string;
  name?: string;
  role?: string;
  departmentId?: string;
  departmentName?: string;
  subDepartmentId?: string | null;
  subDepartmentName?: string | null;
}

export default function DepartmentTasksClient({ 
  departments = [], 
  allAssignableMembers = [],
  currentUser 
}: { 
  departments: DepartmentDataset[], 
  allAssignableMembers?: AssignableUserItem[],
  currentUser: CurrentUserProp 
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const deptParam = searchParams.get('dept');
  const viewParam = searchParams.get('view');

  const [departmentView, setDepartmentView] = useState<'dashboard' | 'team_performance'>(() =>
    viewParam === 'team_performance' ? 'team_performance' : 'dashboard'
  );

  const [activeDeptId, setActiveDeptId] = useState(() => {
    if (deptParam && departments.some(d => d.id === deptParam)) return deptParam;
    if (currentUser?.departmentId && departments.some(d => d.id === currentUser.departmentId)) {
      return currentUser.departmentId;
    }
    return departments[0]?.id || '';
  });

  useEffect(() => {
    if (deptParam && departments.some(d => d.id === deptParam)) {
      setActiveDeptId(deptParam);
    } else if (!deptParam && departments.length > 0) {
      if (currentUser?.departmentId && departments.some(d => d.id === currentUser.departmentId)) {
        setActiveDeptId(currentUser.departmentId);
      } else {
        setActiveDeptId(departments[0].id);
      }
    }
  }, [deptParam, departments, currentUser]);

  const activeDept = departments.find(d => d.id === activeDeptId) || departments[0];

  const buildDeptUrl = (deptId: string, view: 'dashboard' | 'team_performance') => {
    const params = new URLSearchParams();
    params.set('dept', deptId);
    if (view === 'team_performance') {
      params.set('view', 'team_performance');
    }
    return `/admin/departments?${params.toString()}`;
  };

  const [selectedSubDeptId, setSelectedSubDeptId] = useState<string>('all');

  const handleSelectDepartment = (deptId: string) => {
    setActiveDeptId(deptId);
    setSelectedSubDeptId('all');
    router.replace(buildDeptUrl(deptId, departmentView), { scroll: false });
  };

  const handleViewChange = (nextView: 'dashboard' | 'team_performance') => {
    setDepartmentView(nextView);
    if (activeDept?.id) {
      router.replace(buildDeptUrl(activeDept.id, nextView), { scroll: false });
    }
  };

  const activeSubDepts = activeDept?.subDepartments || [];
  const hasSocialSubDepts =
    Boolean(activeDept?.name?.toLowerCase().includes('social media')) &&
    activeSubDepts.length > 0;

  return (
    <div className="space-y-3 max-w-[1700px] mx-auto pb-12">
      <DepartmentFilterBar
        departments={departments.map((d) => ({ id: d.id, name: d.name }))}
        selectedId={activeDept?.id || ''}
        onSelect={handleSelectDepartment}
      />

      {hasSocialSubDepts && !currentUser?.subDepartmentId && (
        <DepartmentFilterBar
          label="SUB-DEPARTMENTS"
          includeAll
          allLabel="All"
          departments={activeSubDepts.map((s) => ({ id: s.id, name: s.name }))}
          selectedId={selectedSubDeptId}
          onSelect={(subId) => setSelectedSubDeptId(subId || 'all')}
        />
      )}

      <div className="w-full min-w-0">
        {activeDept ? (
          <TeamReportDashboard 
            key={activeDept.id}
            teamReports={activeDept.teamReports || []} 
            tasks={activeDept.tasks || []}
            modules={activeDept.modules || []} 
            teamMembers={activeDept.teamMembers || []}
            assignableMembers={allAssignableMembers.length > 0 ? allAssignableMembers : (activeDept.teamMembers || [])}
            departmentName={activeDept.name} 
            subDepartments={hasSocialSubDepts ? activeSubDepts : []}
            lockedSubDepartment={
              hasSocialSubDepts && currentUser?.subDepartmentId && currentUser?.subDepartmentName
                ? { id: currentUser.subDepartmentId, name: currentUser.subDepartmentName }
                : null
            }
            selectedSubDeptIdProp={hasSocialSubDepts ? selectedSubDeptId : 'all'}
            onSubDeptChange={hasSocialSubDepts ? (subId: string) => setSelectedSubDeptId(subId || 'all') : undefined}
            departmentTaskTypes={activeDept.taskTypes}
            isDepartmentTaskTypesCustomized={activeDept.isTaskTypesCustomized}
            currentUserRole={currentUser?.role || 'ADMIN'}
            currentUserDepartmentName={currentUser?.departmentName || ''}
            currentUserId={currentUser?.id || ''}
            departmentViewProp={departmentView}
            onDepartmentViewChange={handleViewChange}
          />
        ) : (
          <div className="p-8 text-center text-gray-500 bg-white/60 rounded-3xl border">
            No department selected.
          </div>
        )}
      </div>
    </div>
  );
}
