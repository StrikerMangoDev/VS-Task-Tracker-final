'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/lib/theme';
import { Check, Sparkles, Layout, Palette, CheckCircle2, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function ThemeSettings() {
  const { setTheme, isGlassy, isSimple, isLuxury, isSunrise } = useTheme();

  return (
    <div className="space-y-6">
      <Card className="glass-card-static border-0 rounded-2xl overflow-hidden shadow-sm">
        <CardHeader className="border-b border-white/20 bg-transparent pb-4">
          <CardTitle className="text-lg flex items-center gap-2">
            <Palette className="h-5 w-5 text-[#A47148]" /> Theme Appearance
          </CardTitle>
          <p className="text-xs text-gray-500">
            Select your preferred visual theme for the daily work portal. Preferences are saved automatically.
          </p>
        </CardHeader>
        <CardContent className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">

            {/* Sunrise Theme Card */}
            <div 
              onClick={() => setTheme('sunrise')}
              className={cn(
                "relative flex flex-col justify-between p-5 rounded-2xl border-2 transition-all cursor-pointer group overflow-hidden",
                isSunrise 
                  ? "border-[#EA7B12] ring-2 ring-[#EA7B12]/25 shadow-xl scale-[1.01] bg-white/95" 
                  : "border-gray-200/80 hover:border-orange-300/80 bg-white/60 hover:bg-white/80 shadow-xs"
              )}
            >
              {isSunrise && (
                <div className="absolute top-4 right-4 bg-[#EA7B12] text-white p-1 rounded-full shadow-xs z-10">
                  <Check className="h-4 w-4" />
                </div>
              )}

              <div>
                {/* Visual Preview Banner */}
                <div 
                  className="w-full h-32 rounded-xl mb-4 overflow-hidden relative p-3 flex flex-col justify-between border border-white/80 shadow-inner bg-cover bg-center"
                  style={{
                    backgroundImage: "url('/sunrise-bg.jpg')"
                  }}
                >
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900/75 text-amber-100 backdrop-blur-xs shadow-2xs">
                      Warm Horizon
                    </span>
                    <span className="h-2 w-2 rounded-full bg-[#F59E0B] animate-ping"></span>
                  </div>

                  <div className="flex gap-2 items-center bg-white/75 backdrop-blur-md p-2 rounded-lg border border-white/80 shadow-xs">
                    <div className="h-6 w-16 rounded bg-gradient-to-r from-[#F59E0B] to-[#EA7B12] flex items-center justify-center text-[10px] text-white font-bold shadow-xs">
                      Sunrise
                    </div>
                    <div className="h-4 w-20 rounded bg-white/85"></div>
                  </div>
                </div>

                <div className="flex items-center gap-2 mb-1.5">
                  <Sun className="h-4 w-4 text-[#EA7B12]" />
                  <h3 className="text-base font-bold text-gray-900">Sunrise Theme</h3>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed mb-4">
                  Warm mountain sunrise backdrop with dark contrast sidebar, crisp frosted white cards, and amber accents.
                </p>

                <div className="flex flex-wrap gap-1.5 text-[11px] text-gray-500 font-medium">
                  <span className="px-2 py-0.5 rounded-md bg-orange-100/80 text-orange-900">Horizon Backdrop</span>
                  <span className="px-2 py-0.5 rounded-md bg-orange-100/80 text-orange-900">Dark Sidebar</span>
                  <span className="px-2 py-0.5 rounded-md bg-orange-100/80 text-orange-900">Amber Accents</span>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-gray-200/60">
                <Button 
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTheme('sunrise');
                  }}
                  className={cn(
                    "w-full text-xs font-bold rounded-xl transition-all cursor-pointer",
                    isSunrise 
                      ? "bg-gradient-to-r from-[#F59E0B] to-[#EA7B12] hover:brightness-105 text-white shadow-sm" 
                      : "bg-gray-100 hover:bg-orange-50 text-gray-700 hover:text-orange-800"
                  )}
                >
                  {isSunrise ? (
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" /> Active (Sunrise)
                    </span>
                  ) : 'Select Sunrise'}
                </Button>
              </div>
            </div>

            {/* Luxury Theme Card (New Executive Frosted Glass Theme) */}
            <div 
              onClick={() => setTheme('luxury')}
              className={cn(
                "relative flex flex-col justify-between p-6 rounded-2xl border-2 transition-all cursor-pointer group overflow-hidden",
                isLuxury 
                  ? "border-[#D4AF37] ring-2 ring-[#D4AF37]/25 shadow-xl scale-[1.01] bg-white/90" 
                  : "border-gray-200/80 hover:border-amber-300/80 bg-white/60 hover:bg-white/80 shadow-xs"
              )}
            >
              {isLuxury && (
                <div className="absolute top-4 right-4 bg-[#D4AF37] text-white p-1 rounded-full shadow-xs z-10">
                  <Check className="h-4 w-4" />
                </div>
              )}

              <div>
                {/* Visual Preview Banner */}
                <div 
                  className="w-full h-32 rounded-xl mb-4 overflow-hidden relative p-3 flex flex-col justify-between border border-white/80 shadow-inner bg-cover bg-center"
                  style={{
                    backgroundImage: "url('/login-luxury-bg.jpg')"
                  }}
                >
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/85 text-slate-900 backdrop-blur-xs shadow-2xs">
                      Executive Luxury
                    </span>
                    <span className="h-2 w-2 rounded-full bg-[#D4AF37] animate-ping"></span>
                  </div>

                  <div className="flex gap-2 items-center bg-white/70 backdrop-blur-md p-2 rounded-lg border border-white/80 shadow-xs">
                    <div className="h-6 w-16 rounded bg-gradient-to-r from-[#D8A738] to-[#BD8A20] flex items-center justify-center text-[10px] text-white font-bold shadow-xs">
                      Gold Btn
                    </div>
                    <div className="h-4 w-20 rounded bg-white/80"></div>
                  </div>
                </div>

                <div className="flex items-center gap-2 mb-1.5">
                  <Sparkles className="h-4 w-4 text-[#D4AF37]" />
                  <h3 className="text-base font-bold text-gray-900">Luxury Theme</h3>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed mb-4">
                  Executive modern workspace wallpaper with warm morning sunlight, marble desk, and floating frosted glass cards.
                </p>

                <div className="flex flex-wrap gap-1.5 text-[11px] text-gray-500 font-medium">
                  <span className="px-2 py-0.5 rounded-md bg-amber-100/70 text-amber-900">Executive Workspace</span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-100/70 text-amber-900">Frosted Glass</span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-100/70 text-amber-900">Floating Cards</span>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-gray-200/60">
                <Button 
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTheme('luxury');
                  }}
                  className={cn(
                    "w-full text-xs font-bold rounded-xl transition-all cursor-pointer",
                    isLuxury 
                      ? "bg-gradient-to-r from-[#D8A738] to-[#BD8A20] hover:brightness-105 text-white shadow-sm" 
                      : "bg-gray-100 hover:bg-amber-50 text-gray-700 hover:text-amber-800"
                  )}
                >
                  {isLuxury ? (
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" /> Active (Luxury)
                    </span>
                  ) : 'Select Luxury'}
                </Button>
              </div>
            </div>
            
            {/* Glassy Theme Card */}
            <div 
              onClick={() => setTheme('glassi')}
              className={cn(
                "relative flex flex-col justify-between p-6 rounded-2xl border-2 transition-all cursor-pointer group overflow-hidden",
                isGlassy 
                  ? "border-amber-500 ring-2 ring-amber-500/20 shadow-lg scale-[1.01] bg-gradient-to-br from-white/90 to-amber-50/40" 
                  : "border-gray-200/80 hover:border-amber-300/80 bg-white/60 hover:bg-white/80 shadow-xs"
              )}
            >
              {isGlassy && (
                <div className="absolute top-4 right-4 bg-amber-500 text-white p-1 rounded-full shadow-xs">
                  <Check className="h-4 w-4" />
                </div>
              )}

              <div>
                {/* Visual Preview Banner */}
                <div className="w-full h-32 rounded-xl mb-4 overflow-hidden relative p-3 flex flex-col justify-between border border-white/80 shadow-inner"
                  style={{
                    background: 'linear-gradient(135deg, #E6D8C0 20%, #4C3FB8 50%, #E6D8C0 80%)'
                  }}
                >
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/80 text-gray-800 backdrop-blur-xs">
                      Glassmorphism
                    </span>
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping"></span>
                  </div>

                  <div className="flex gap-2 items-center bg-white/40 backdrop-blur-md p-2 rounded-lg border border-white/60">
                    <div className="h-6 w-16 rounded bg-gradient-to-r from-[#E6AF45] to-[#B38122] flex items-center justify-center text-[10px] text-white font-bold shadow-xs">
                      Gold Btn
                    </div>
                    <div className="h-4 w-20 rounded bg-white/60"></div>
                  </div>
                </div>

                <div className="flex items-center gap-2 mb-1.5">
                  <Sparkles className="h-4 w-4 text-amber-600" />
                  <h3 className="text-base font-bold text-gray-900">Glassy Theme</h3>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed mb-4">
                  Rich, vibrant aesthetics with translucent glassmorphic blur, 3D golden metallic buttons, and ambient violet mesh background.
                </p>

                <div className="flex flex-wrap gap-1.5 text-[11px] text-gray-500 font-medium">
                  <span className="px-2 py-0.5 rounded-md bg-amber-100/70 text-amber-900">Frosted Glass</span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-100/70 text-amber-900">Gold Accents</span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-100/70 text-amber-900">Mesh Gradients</span>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-gray-200/60">
                <Button 
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTheme('glassi');
                  }}
                  className={cn(
                    "w-full text-xs font-bold rounded-xl transition-all cursor-pointer",
                    isGlassy 
                      ? "bg-amber-600 hover:bg-amber-700 text-white shadow-sm" 
                      : "bg-gray-100 hover:bg-amber-50 text-gray-700 hover:text-amber-800"
                  )}
                >
                  {isGlassy ? (
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" /> Active (Glassy)
                    </span>
                  ) : 'Select Glassy'}
                </Button>
              </div>
            </div>

            {/* Simple Theme Card */}
            <div 
              onClick={() => setTheme('simple')}
              className={cn(
                "relative flex flex-col justify-between p-6 rounded-2xl border-2 transition-all cursor-pointer group overflow-hidden",
                isSimple 
                  ? "border-[#DE5B49] ring-2 ring-[#DE5B49]/20 shadow-lg scale-[1.01] bg-white" 
                  : "border-gray-200/80 hover:border-[#DE5B49]/50 bg-white/60 hover:bg-white/80 shadow-xs"
              )}
            >
              {isSimple && (
                <div className="absolute top-4 right-4 bg-[#DE5B49] text-white p-1 rounded-full shadow-xs">
                  <Check className="h-4 w-4" />
                </div>
              )}

              <div>
                {/* Visual Preview Banner */}
                <div className="w-full h-32 rounded-xl mb-4 overflow-hidden relative p-3 flex flex-col justify-between border border-gray-200 bg-[#F4F6F9] shadow-inner">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-gray-800 border border-gray-200 shadow-2xs">
                      Clean & Flat
                    </span>
                    <span className="h-2 w-2 rounded-full bg-[#DE5B49]"></span>
                  </div>

                  <div className="flex gap-2 items-center bg-white p-2 rounded-lg border border-gray-200 shadow-xs">
                    <div className="h-6 w-16 rounded bg-[#DE5B49] flex items-center justify-center text-[10px] text-white font-bold shadow-xs">
                      Coral Btn
                    </div>
                    <div className="h-4 w-20 rounded bg-gray-100"></div>
                  </div>
                </div>

                <div className="flex items-center gap-2 mb-1.5">
                  <Layout className="h-4 w-4 text-[#DE5B49]" />
                  <h3 className="text-base font-bold text-gray-900">Simple Theme</h3>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed mb-4">
                  Clean, minimalist flat design with solid white cards, subtle gray borders, off-white background, and high-contrast coral red buttons.
                </p>

                <div className="flex flex-wrap gap-1.5 text-[11px] text-gray-500 font-medium">
                  <span className="px-2 py-0.5 rounded-md bg-red-50 text-red-700">Solid White Cards</span>
                  <span className="px-2 py-0.5 rounded-md bg-red-50 text-red-700">Coral Red Buttons</span>
                  <span className="px-2 py-0.5 rounded-md bg-red-50 text-red-700">Flat Minimalist</span>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-gray-200/60">
                <Button 
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTheme('simple');
                  }}
                  className={cn(
                    "w-full text-xs font-bold rounded-xl transition-all cursor-pointer",
                    isSimple 
                      ? "bg-[#DE5B49] hover:bg-[#C84A35] text-white shadow-sm" 
                      : "bg-gray-100 hover:bg-red-50 text-gray-700 hover:text-[#DE5B49]"
                  )}
                >
                  {isSimple ? (
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" /> Active (Simple)
                    </span>
                  ) : 'Select Simple'}
                </Button>
              </div>
            </div>

          </div>
        </CardContent>
      </Card>
    </div>
  );
}
