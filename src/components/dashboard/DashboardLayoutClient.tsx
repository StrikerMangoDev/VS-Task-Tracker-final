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
          "relative isolate flex h-screen overflow-hidden transition-colors duration-150",
          isSimple 
            ? "bg-[#F5F3ED] text-[#111827]" 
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
        {children}
      </div>
    </SidebarProvider>
  );
}
