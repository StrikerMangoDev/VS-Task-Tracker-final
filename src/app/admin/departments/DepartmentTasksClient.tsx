'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import TeamReportDashboard from '@/app/departments/my/TeamReportDashboard';

export default function DepartmentTasksClient({ 
  departments = [], 
  currentUser 
}: { 
  departments: any[], 
  currentUser: any 
}) {
  const searchParams = useSearchParams();
  const deptParam = searchParams.get('dept');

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

  return (
    <div className="space-y-6 max-w-[1700px] mx-auto pb-12">
      <div className="w-full min-w-0 mt-4">
        {activeDept ? (
          <TeamReportDashboard 
            key={activeDept.id}
            teamReports={activeDept.teamReports || []} 
            tasks={activeDept.tasks || []}
            modules={activeDept.modules || []} 
            teamMembers={activeDept.teamMembers || []}
            departmentName={activeDept.name} 
            currentUserRole={currentUser?.role || 'ADMIN'}
            currentUserId={currentUser?.id || ''}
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
