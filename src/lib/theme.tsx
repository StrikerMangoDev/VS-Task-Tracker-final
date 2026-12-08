'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'glassi' | 'simple' | 'luxury' | 'sunrise';

interface ThemeContextType {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  isGlassy: boolean;
  isSimple: boolean;
  isLuxury: boolean;
  isSunrise: boolean;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'luxury',
  setTheme: () => {},
  isGlassy: false,
  isSimple: false,
  isLuxury: true,
  isSunrise: false,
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
      if (stored === 'glassi' || stored === 'simple' || stored === 'luxury' || stored === 'sunrise') return stored;
    }
    return (
      initialTheme === 'simple'
        ? 'simple'
        : initialTheme === 'glassi'
          ? 'glassi'
          : initialTheme === 'sunrise'
            ? 'sunrise'
            : 'luxury'
    );
  });

  const applyTheme = (mode: ThemeMode) => {
    setThemeState(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('app-theme', mode);
      document.cookie = `app_theme=${mode}; path=/; max-age=31536000; SameSite=Lax`;
      
      const root = document.documentElement;
      root.classList.remove('theme-glassi', 'theme-simple', 'theme-luxury', 'theme-sunrise');
      root.classList.add(`theme-${mode}`);

      // Also set on body
      document.body.classList.remove('theme-glassi', 'theme-simple', 'theme-luxury', 'theme-sunrise');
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
    const effective: ThemeMode = (stored === 'glassi' || stored === 'simple' || stored === 'luxury' || stored === 'sunrise')
      ? stored
      : (initialTheme === 'simple'
          ? 'simple'
          : initialTheme === 'glassi'
            ? 'glassi'
            : initialTheme === 'sunrise'
              ? 'sunrise'
              : 'luxury');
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
        isSunrise: theme === 'sunrise',
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
