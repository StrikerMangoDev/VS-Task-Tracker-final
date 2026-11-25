'use client';

import React, { useEffect, useState, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { Sparkles, X, CheckCircle2, Quote, ArrowRight } from 'lucide-react';

const emptySubscribe = () => () => {};

interface MangoCheckInCelebrationProps {
  userName: string;
  mode?: 'checkin' | 'quote';
  onClose: () => void;
}

interface QuoteData {
  id?: string;
  text: string;
  author?: string;
}

interface Particle {
  id: number;
  angle: number;
  distance: number;
  scale: number;
  char: string;
  color: string;
  delay: number;
}

const generateParticles = (): Particle[] => {
  const emojis = ['🥭', '✨', '⭐', '🌟', '🎉', '💫', '💛', '🎊'];
  const colors = ['#F59E0B', '#FBBF24', '#10B981', '#F97316', '#6366F1', '#EC4899', '#EAB308'];
  const pList: Particle[] = [];
  const count = 48;

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * 360 + (Math.random() * 12 - 6);
    const distance = 120 + Math.random() * 240;
    const char = emojis[Math.floor(Math.random() * emojis.length)];
    const color = colors[Math.floor(Math.random() * colors.length)];
    pList.push({
      id: i,
      angle,
      distance,
      scale: 0.8 + Math.random() * 0.9,
      char,
      color,
      delay: Math.random() * 0.1,
    });
  }
  return pList;
};

export default function MangoCheckInCelebration({
  userName,
  mode = 'checkin',
  onClose,
}: MangoCheckInCelebrationProps) {
  const isMounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Stages: 'zoom' -> 'burst' -> 'card'
  const [stage, setStage] = useState<'zoom' | 'burst' | 'card'>('zoom');
  const [quote, setQuote] = useState<QuoteData>({
    text: "Mango check! Are we making some sweet progress today?",
    author: "Mango Tree Technology",
  });
  const [particles] = useState<Particle[]>(() => generateParticles());

  useEffect(() => {
    let isCurrent = true;
    fetch('/api/quotes?daily=true')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isCurrent && data?.quote) {
          setQuote(data.quote);
        }
      })
      .catch((err) => {
        console.error('Failed to load check-in quote:', err);
      });

    // Snappy Timeline:
    // 0ms -> 450ms: Mango emerges and zooms huge
    // 450ms: Burst / Pop occurs
    // 850ms: Card emerges with spring animation
    const timer1 = setTimeout(() => {
      setStage('burst');
    }, 450);

    const timer2 = setTimeout(() => {
      setStage('card');
    }, 850);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      isCurrent = false;
      clearTimeout(timer1);
      clearTimeout(timer2);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Time-based sweet greeting
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) {
      return { time: 'Good Morning', icon: '🌅' };
    }
    if (hour < 17) {
      return { time: 'Good Afternoon', icon: '☀️' };
    }
    return { time: 'Good Evening', icon: '🌙' };
  };

  const greeting = getGreeting();

  if (!isMounted || typeof document === 'undefined') {
    return null;
  }

  const modalContent = (
    <div 
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 overflow-hidden select-none"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Dimmed backdrop with soft atmospheric radial glow */}
      <div 
        className="absolute inset-0 bg-slate-950/70 backdrop-blur-md transition-opacity duration-500"
        style={{
          background: 'radial-gradient(circle at center, rgba(245, 158, 11, 0.12) 0%, rgba(15, 23, 42, 0.8) 60%, rgba(2, 6, 23, 0.95) 100%)',
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (stage === 'card') onClose();
        }}
      />

      {/* STAGE 1: Mango Zooming in Center */}
      {stage === 'zoom' && (
        <div className="relative z-10 flex flex-col items-center justify-center pointer-events-none">
          {/* Radiating golden pulse waves */}
          <div className="absolute w-56 h-56 rounded-full bg-emerald-400/25 animate-ping" />
          <div className="absolute w-40 h-40 rounded-full bg-amber-400/35 blur-xl animate-pulse" />

          {/* Zooming 3D Mango */}
          <div 
            className="relative w-28 h-32 transition-all ease-out"
            style={{
              animation: 'mangoZoomGrow 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) forwards',
              filter: 'drop-shadow(0 0 45px rgba(245, 158, 11, 0.85)) drop-shadow(0 15px 30px rgba(0,0,0,0.4))',
            }}
          >
            <Image
              src="/mango-3d.png"
              alt="Celebration Mango"
              fill
              sizes="180px"
              className="object-contain"
              priority
            />
          </div>

          <div className="mt-8 flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 backdrop-blur-md border border-emerald-400/40 text-emerald-200 text-xs font-bold tracking-widest uppercase animate-pulse">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>{mode === 'quote' ? 'Opening Today\'s Quote... 🥭' : 'Checking You In...'}</span>
          </div>
        </div>
      )}

      {/* STAGE 2: Mango Burst / Pop Particles */}
      {stage === 'burst' && (
        <div className="relative z-10 pointer-events-none">
          {/* Shockwave expanding ring */}
          <div 
            className="absolute -translate-x-1/2 -translate-y-1/2 w-32 h-32 rounded-full border-4 border-amber-300"
            style={{
              animation: 'shockwaveBurst 0.5s ease-out forwards',
            }}
          />
          <div 
            className="absolute -translate-x-1/2 -translate-y-1/2 w-24 h-24 rounded-full bg-amber-400/70 blur-2xl"
            style={{
              animation: 'glowFlash 0.45s ease-out forwards',
            }}
          />

          {/* 360-degree exploding particles */}
          {particles.map((p) => {
            const rad = (p.angle * Math.PI) / 180;
            const targetX = Math.cos(rad) * p.distance;
            const targetY = Math.sin(rad) * p.distance;

            return (
              <span
                key={p.id}
                className="absolute text-xl font-bold select-none"
                style={{
                  transform: `translate(${targetX}px, ${targetY}px) scale(${p.scale})`,
                  transition: `transform 0.5s cubic-bezier(0.12, 0.8, 0.32, 1) ${p.delay}s, opacity 0.5s ease-out ${p.delay}s`,
                  color: p.color,
                  textShadow: '0 0 12px rgba(251, 191, 36, 0.8)',
                  opacity: 1,
                }}
              >
                {p.char}
              </span>
            );
          })}
        </div>
      )}

      {/* STAGE 3: Clean, Premium Golden Card UI/UX (Exact Image 3 Reference) */}
      {stage === 'card' && (
        <div 
          onClick={(e) => {
            e.stopPropagation();
          }}
          className="relative z-20 w-full max-w-[460px] sm:max-w-[480px] bg-gradient-to-b from-[#FFFDF8] via-[#FFFBF0] to-[#FFF9E6] rounded-[28px] sm:rounded-[32px] px-6 sm:px-8 pt-9 sm:pt-10 pb-6 sm:pb-7 border border-amber-200/80 shadow-[0_22px_55px_rgba(245,158,11,0.28),0_12px_28px_rgba(0,0,0,0.18)] flex flex-col items-center text-center transition-all select-none"
          style={{
            animation: 'cardSpringReveal 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) forwards',
          }}
        >
          {/* 3D Mango Perched on Top Edge with gentle up-and-down floating motion */}
          <div className="absolute -top-8 sm:-top-9 left-1/2 -translate-x-1/2 pointer-events-none z-30">
            <div 
              className="relative w-16 h-16 sm:w-20 sm:h-20"
              style={{
                animation: 'mangoCardFloat 2.6s ease-in-out infinite',
              }}
            >
              <Image
                src="/mango-3d.png"
                alt="Mango Tree"
                fill
                sizes="80px"
                className="object-contain"
                priority
              />
            </div>
          </div>

          {/* Top-Right Close Button */}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }}
            className="absolute top-4 right-4 sm:top-5 sm:right-5 p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-amber-100/60 transition-colors cursor-pointer"
            title="Close"
          >
            <X className="h-5 w-5" />
          </button>

          {/* Pill Badge: Attendance Checked In / Daily Quote */}
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F8F0] border border-[#A7F3D0] text-[#059669] text-[11px] sm:text-xs font-bold tracking-wider uppercase mb-3 shadow-2xs mt-2">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
            <span>
              {mode === 'quote' ? 'DAILY INSPIRATION' : 'ATTENDANCE CHECKED IN SUCCESSFULLY'}
            </span>
          </div>

          {/* Dynamic Two-Line Sweet Greeting */}
          <div className="mb-2.5 text-center">
            <h3 className="text-[19px] sm:text-[22px] font-black text-[#1F2937] tracking-tight leading-tight">
              Have a sweet {greeting.time},
            </h3>
            <h2 className="text-[21px] sm:text-[25px] font-black tracking-tight leading-tight mt-0.5 text-transparent bg-clip-text bg-gradient-to-r from-amber-600 via-orange-500 to-amber-600 flex items-center justify-center gap-1.5 flex-wrap">
              <span>{userName}!</span>
              <span className="text-xl sm:text-2xl">{greeting.icon}</span>
            </h2>
          </div>

          {/* Decorative Divider: ── 🍂 Quote of the Day 🍂 ── */}
          <div className="w-full flex items-center justify-center gap-2.5 my-1.5 mb-3.5">
            <div className="h-[1px] flex-1 max-w-[65px] sm:max-w-[80px] bg-gradient-to-r from-transparent to-[#F59E0B]/50" />
            <span className="text-[11px] sm:text-xs text-[#B45309] font-bold tracking-wide flex items-center gap-1 select-none">
              <span className="text-sm">🍂</span> Quote of the Day <span className="text-sm">🍂</span>
            </span>
            <div className="h-[1px] flex-1 max-w-[65px] sm:max-w-[80px] bg-gradient-to-l from-transparent to-[#F59E0B]/50" />
          </div>

          {/* Inner Quote Card Box (Native Clean React Component) */}
          <div className="w-full bg-white/85 backdrop-blur-xs rounded-2xl p-4 sm:p-5 border border-amber-200/70 shadow-xs text-left relative mb-4 sm:mb-5">
            {/* Top quote icon */}
            <Quote className="h-5 w-5 text-amber-500 fill-amber-500/20 mb-1.5 rotate-180" />

            {/* Quote Text */}
            <p className="font-serif italic text-gray-800 text-[13.5px] sm:text-[15px] leading-relaxed font-medium mb-3">
              &ldquo;{quote.text}&rdquo;
            </p>

            {/* Bottom Row inside Quote Card */}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-amber-100/70">
              <span className="text-xs font-semibold text-[#78350F] truncate">
                — Mango Tree Technology
              </span>
              <span className="px-2 py-0.5 rounded-sm bg-amber-100 text-[#C2410C] text-[10px] font-extrabold tracking-wider uppercase shrink-0">
                TODAY&apos;S QUOTE
              </span>
            </div>
          </div>

          {/* Primary Action Button */}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }}
            className="w-full py-3.5 px-6 rounded-xl sm:rounded-2xl bg-gradient-to-r from-[#FF7A00] to-[#E65100] hover:from-[#FF8A00] hover:to-[#F57C00] text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg shadow-orange-500/25 active:scale-[0.98] transition-all cursor-pointer"
            title="Let's Begin Today's Work"
          >
            <span>Let&apos;s Begin Today&apos;s Work</span>
            <ArrowRight className="h-4 w-4 stroke-[2.5]" />
          </button>
        </div>
      )}

      {/* Global CSS keyframes for the celebration animations */}
      <style jsx global>{`
        @keyframes mangoZoomGrow {
          0% {
            transform: scale(0.1) rotate(-15deg);
            opacity: 0;
          }
          60% {
            transform: scale(2.8) rotate(8deg);
            opacity: 1;
          }
          85% {
            transform: scale(2.65) rotate(-4deg);
          }
          100% {
            transform: scale(2.9) rotate(0deg);
          }
        }

        @keyframes shockwaveBurst {
          0% {
            transform: translate(-50%, -50%) scale(0.3);
            opacity: 1;
          }
          100% {
            transform: translate(-50%, -50%) scale(6.5);
            opacity: 0;
          }
        }

        @keyframes glowFlash {
          0% {
            transform: translate(-50%, -50%) scale(0.4);
            opacity: 1;
          }
          100% {
            transform: translate(-50%, -50%) scale(5.5);
            opacity: 0;
          }
        }

        @keyframes cardSpringReveal {
          0% {
            transform: scale(0.7) translateY(30px);
            opacity: 0;
          }
          75% {
            transform: scale(1.02) translateY(-4px);
            opacity: 1;
          }
          100% {
            transform: scale(1) translateY(0);
            opacity: 1;
          }
        }

        @keyframes mangoCardFloat {
          0%, 100% {
            transform: translateY(0px) rotate(0deg);
            filter: drop-shadow(0 10px 16px rgba(245, 158, 11, 0.45));
          }
          50% {
            transform: translateY(-9px) rotate(2deg);
            filter: drop-shadow(0 18px 24px rgba(245, 158, 11, 0.6));
          }
        }
      `}</style>
    </div>
  );

  return createPortal(modalContent, document.body);
}
