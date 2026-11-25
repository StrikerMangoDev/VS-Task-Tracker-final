'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'glassi' | 'simple' | 'luxury';

interface ThemeContextType {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  isGlassy: boolean;
  isSimple: boolean;
  isLuxury: boolean;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'luxury',
  setTheme: () => {},
  isGlassy: false,
  isSimple: false,
  isLuxury: true,
});

export function ThemeProvider({ 
  children, 
  initialTheme = 'luxury' 
}: { 
  children: React.ReactNode; 
  initialTheme?: string;
}) {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('app-theme') as ThemeMode;
      if (stored === 'glassi' || stored === 'simple' || stored === 'luxury') return stored;
    }
    return (initialTheme === 'simple' ? 'simple' : initialTheme === 'glassi' ? 'glassi' : 'luxury');
  });

  const applyTheme = (mode: ThemeMode) => {
    setThemeState(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('app-theme', mode);
      document.cookie = `app_theme=${mode}; path=/; max-age=31536000; SameSite=Lax`;
      
      const root = document.documentElement;
      root.classList.remove('theme-glassi', 'theme-simple', 'theme-luxury');
      root.classList.add(`theme-${mode}`);

      // Also set on body
      document.body.classList.remove('theme-glassi', 'theme-simple', 'theme-luxury');
      document.body.classList.add(`theme-${mode}`);
    }
  };

  useEffect(() => {
    // Ensure the new Luxury theme is applied by default on first load
    const luxuryApplied = localStorage.getItem('luxury-theme-applied-v1');
    if (!luxuryApplied) {
      localStorage.setItem('luxury-theme-applied-v1', 'true');
      applyTheme('luxury');
      return;
    }

    const stored = localStorage.getItem('app-theme') as ThemeMode;
    const effective = (stored === 'glassi' || stored === 'simple' || stored === 'luxury') 
      ? stored 
      : (initialTheme === 'simple' ? 'simple' : initialTheme === 'glassi' ? 'glassi' : 'luxury');
    applyTheme(effective);
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme: applyTheme,
        isGlassy: theme === 'glassi',
        isSimple: theme === 'simple',
        isLuxury: theme === 'luxury',
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
