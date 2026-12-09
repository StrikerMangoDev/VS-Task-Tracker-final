'use client';

import React from 'react';
import { Building2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTheme } from '@/lib/theme';

export interface DepartmentFilterItem {
  id: string;
  name: string;
  count?: number;
}

interface DepartmentFilterBarProps {
  departments: DepartmentFilterItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  includeAll?: boolean;
  allLabel?: string;
  allCount?: number;
  label?: string;
  className?: string;
}

export default function DepartmentFilterBar({
  departments,
  selectedId,
  onSelect,
  includeAll = false,
  allLabel = 'All Departments',
  allCount,
  label = 'Departments',
  className,
}: DepartmentFilterBarProps) {
  const { isSimple, isSunrise } = useTheme();

  if (departments.length === 0 && !includeAll) {
    return null;
  }

  const renderButton = (item: DepartmentFilterItem) => {
    const isSelected = selectedId.toLowerCase() === item.id.toLowerCase();

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelect(item.id)}
        className={cn(
          'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0',
          isSelected
            ? isSimple
              ? 'bg-[#DE5B49] text-white shadow-xs'
              : isSunrise
                ? 'bg-gradient-to-r from-[#FF7A18] to-[#EA580C] text-white shadow-sm'
                : 'bg-gradient-to-r from-[#D8A738] to-[#BD8A20] text-white shadow-sm'
            : isSimple
              ? 'bg-[#F7F5F0] hover:bg-[#EFECE4] text-gray-700 border border-[#E8E5DF]'
              : 'bg-white/90 hover:bg-white text-gray-800 border border-amber-200/60 hover:border-amber-300 shadow-2xs'
        )}
      >
        <Building2
          className={cn(
            'h-3.5 w-3.5 shrink-0',
            isSelected ? 'text-white' : isSunrise ? 'text-amber-600' : 'text-gray-500'
          )}
        />
        <span>{item.name}</span>
        {typeof item.count === 'number' && (
          <span
            className={cn(
              'px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none',
              isSelected
                ? 'bg-black/20 text-white'
                : isSimple
                  ? 'bg-[#EAE6DF] text-gray-700'
                  : 'bg-amber-100/80 text-amber-900'
            )}
          >
            {item.count}
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      className={cn(
        'rounded-2xl px-3 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar transition-all',
        isSimple
          ? 'bg-white border border-[#E8E5DF] shadow-xs'
          : isSunrise
            ? 'bg-white/80 backdrop-blur-xl border border-amber-200/75 shadow-sm'
            : 'bg-white/45 backdrop-blur-xl border border-white/60 shadow-sm',
        className
      )}
    >
      <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-500 px-1.5 shrink-0">
        {label}
      </span>
      <div className="flex items-center gap-2 flex-nowrap">
        {includeAll &&
          renderButton({
            id: 'all',
            name: allLabel,
            count: allCount,
          })}
        {departments.map(renderButton)}
      </div>
    </div>
  );
}
