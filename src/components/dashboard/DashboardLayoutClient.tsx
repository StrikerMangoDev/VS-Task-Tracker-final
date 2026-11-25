'use client';

import React from 'react';
import { useTheme } from '@/lib/theme';
import { SidebarProvider } from '@/lib/sidebar';
import { cn } from '@/lib/utils';

export default function DashboardLayoutClient({ children }: { children: React.ReactNode }) {
  const { isSimple, isLuxury } = useTheme();

  return (
    <SidebarProvider>
      <div
        className={cn(
          "flex h-screen overflow-hidden transition-colors duration-150",
          isSimple 
            ? "bg-[#F5F3ED] text-[#111827]" 
            : isLuxury 
              ? "bg-cover bg-center bg-no-repeat bg-fixed text-gray-900" 
              : "bg-glass-mesh text-gray-900"
        )}
        style={isLuxury ? { backgroundImage: "url('/login-luxury-bg.jpg')" } : undefined}
      >
        {children}
      </div>
    </SidebarProvider>
  );
}
