'use client';

import React from 'react';
import { useTheme } from '@/lib/theme';
import { SidebarProvider } from '@/lib/sidebar';
import { cn } from '@/lib/utils';

export default function DashboardLayoutClient({ children }: { children: React.ReactNode }) {
  const { isSimple, isLuxury, isSunrise } = useTheme();

  return (
    <SidebarProvider>
      <div
        className={cn(
          "relative isolate flex h-screen overflow-hidden transition-colors duration-150",
          isSimple 
            ? "bg-[#F5F3ED] text-[#111827]" 
            : isSunrise
              ? "bg-[#FFF8F0] text-[#1E2430]"
              : isLuxury 
                ? "text-gray-900" 
                : "bg-glass-mesh text-gray-900"
        )}
      >
        {isLuxury && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed -inset-6 -z-10 bg-cover bg-center bg-no-repeat"
            style={{
              backgroundImage: "url('/login-luxury-bg.jpg')",
              filter: 'blur(10px)',
            }}
          />
        )}
        {isSunrise && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat"
            style={{
              backgroundImage: "url('/sunrise-bg.jpg')",
            }}
          />
        )}
        {children}
      </div>
    </SidebarProvider>
  );
}
