'use client';

import { useState, useEffect, useMemo } from 'react';
import { Cake, ChevronLeft, ChevronRight, Users } from 'lucide-react';
import { cn } from '@/lib/utils';

interface TodayBirthday {
  id: string;
  name: string;
  displayAvatarUrl: string | null;
  departmentName: string | null;
  roleName: string | null;
}

export default function BirthdayRobotWidget() {
  const [birthdays, setBirthdays] = useState<TodayBirthday[]>([]);
  const [isBoardOpen, setIsBoardOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [typedCount, setTypedCount] = useState(0);

  // Load today's birthdays from API and keep in sync with profile/admin edits
  useEffect(() => {
    let active = true;

    const loadTodayBirthdays = () => {
      fetch('/api/birthdays/today', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (active && Array.isArray(data?.birthdays)) {
            setBirthdays(data.birthdays);
          }
        })
        .catch(() => {});
    };

    loadTodayBirthdays();
    const pollTimer = setInterval(loadTodayBirthdays, 600000);

    const handleRefresh = () => loadTodayBirthdays();
    const handleVisibility = () => {
      if (!document.hidden) loadTodayBirthdays();
    };

    window.addEventListener('birthdays-updated', handleRefresh);
    window.addEventListener('focus', handleRefresh);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      clearInterval(pollTimer);
      window.removeEventListener('birthdays-updated', handleRefresh);
      window.removeEventListener('focus', handleRefresh);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const safeIndex = birthdays.length > 0 ? activeIndex % birthdays.length : 0;
  const activePerson = birthdays[safeIndex] || null;

  const speechText = useMemo(() => {
    if (!activePerson) return '';
    return `Happy Birthday, ${activePerson.name}!`;
  }, [activePerson]);

  // Cycle automatically between multiple birthday colleagues when card is closed
  useEffect(() => {
    if (isBoardOpen || birthdays.length <= 1) return;
    const cycleTimer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % birthdays.length);
    }, 5500);
    return () => clearInterval(cycleTimer);
  }, [isBoardOpen, birthdays.length]);

  // Typewriter effect for the robot's birthday speech bubble
  useEffect(() => {
    if (!speechText) return;
    let count = 0;
    const resetTimer = setTimeout(() => {
      setTypedCount(0);
    }, 0);

    const typeInterval = setInterval(() => {
      count += 1;
      setTypedCount(count);
      if (count >= speechText.length) {
        clearInterval(typeInterval);
      }
    }, 45);

    return () => {
      clearTimeout(resetTimer);
      clearInterval(typeInterval);
    };
  }, [speechText]);

  if (!activePerson) {
    return null;
  }

  const visibleSpeech = speechText.slice(0, Math.min(typedCount, speechText.length));
  const initials =
    activePerson.name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'HB';

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev - 1 + birthdays.length) % birthdays.length);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev + 1) % birthdays.length);
  };

  return (
    <div className="fixed bottom-4 right-5 z-[65] flex flex-col items-end select-none pointer-events-none">
      {/* Exact Reference Luxury Birthday Card directly above the Robot */}
      {isBoardOpen && (
        <div className="pointer-events-auto relative -mb-3 w-[360px] sm:w-[440px] md:w-[470px] max-w-[calc(100vw-2rem)] aspect-[942/950] rounded-2xl overflow-hidden shadow-[0_24px_60px_-12px_rgba(40,18,4,0.65)] origin-bottom-right animate-in fade-in zoom-in-95 slide-in-from-bottom-4 duration-300">
          {/* Reference Artwork Base Layer */}
          <img
            src="/images/birthday-card-template.png"
            alt="Happy Birthday Card"
            className="w-full h-full object-cover block"
          />

          {/* Header Counter Pill (1/N) in Header Bar */}
          {birthdays.length > 1 && (
            <div
              style={{ left: '72.5%', top: '3.05%', width: '15.5%', height: '6.3%' }}
              className="absolute flex items-center justify-center px-2 rounded-full border border-[#D4AF37]/80 bg-[#3B1B07]/75 text-[#FBE7B2] shadow-inner"
            >
              <span className="text-[11px] sm:text-xs font-bold tabular-nums leading-none">
                {safeIndex + 1}/{birthdays.length}
              </span>
            </div>
          )}

          {/* Left & Right Side Navigation Buttons (< >) */}
          {birthdays.length > 1 && (
            <>
              <button
                type="button"
                onClick={handlePrev}
                className="absolute left-2 sm:left-3 top-[45%] -translate-y-1/2 z-20 h-8 w-8 sm:h-9 sm:w-9 rounded-full border border-[#D4AF37]/85 bg-[#3B1B07]/80 hover:bg-[#52270C] text-[#FBE7B2] hover:text-white shadow-lg backdrop-blur-sm flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer"
                aria-label="Previous birthday colleague"
                title="Previous"
              >
                <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="absolute right-2 sm:right-3 top-[45%] -translate-y-1/2 z-20 h-8 w-8 sm:h-9 sm:w-9 rounded-full border border-[#D4AF37]/85 bg-[#3B1B07]/80 hover:bg-[#52270C] text-[#FBE7B2] hover:text-white shadow-lg backdrop-blur-sm flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer"
                aria-label="Next birthday colleague"
                title="Next"
              >
                <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>
            </>
          )}

          {/* Close Button Click Target directly over Header X */}
          <button
            type="button"
            onClick={() => setIsBoardOpen(false)}
            style={{ left: '91.5%', top: '3.0%', width: '6.2%', height: '6.3%' }}
            className="absolute rounded-full hover:bg-white/15 transition-colors cursor-pointer"
            aria-label="Close birthday card"
          />

          {/* Center Circular Medallion (Profile Pic || Admin Fallback Pic || Crisp Initials) */}
          <div
            style={{ left: '50%', top: '31.16%', width: '20.17%' }}
            className="absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full overflow-hidden flex items-center justify-center"
          >
            {activePerson.displayAvatarUrl ? (
              <img
                src={activePerson.displayAvatarUrl}
                alt={activePerson.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-sans font-extrabold text-[32px] sm:text-[40px] tracking-wider text-[#FAF0D7] drop-shadow-sm">
                {initials}
              </span>
            )}
          </div>

          {/* Golden Ribbon Banner Content: Name + Department */}
          <div
            style={{ left: '21.66%', top: '41.1%', width: '56.69%', height: '10.6%' }}
            className="absolute flex flex-col items-center justify-center text-center px-2.5"
          >
            <h3 className="font-serif text-[16px] sm:text-[21px] font-bold text-[#221105] leading-tight truncate w-full">
              {activePerson.name}
            </h3>
            <div className="mt-0.5 flex items-center justify-center gap-1.5 w-full text-[10px] sm:text-[12px] font-medium text-[#4A2B11]">
              <span className="h-[1px] w-4 bg-[#9E6E2B]/55 shrink-0" />
              <Users className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-[#6E4016] shrink-0" />
              <span className="truncate">{activePerson.departmentName || 'Mango Tree Team'}</span>
              <span className="h-[1px] w-4 bg-[#9E6E2B]/55 shrink-0" />
            </div>
          </div>

          {/* Cream Wish Card Text Overlay */}
          <div
            style={{ left: '7.5%', top: '58.4%', width: '85%', height: '13.8%' }}
            className="absolute flex flex-col items-center justify-center text-center px-3.5"
          >
            <p className="font-serif italic text-[12.5px] sm:text-[15.5px] font-bold text-[#291506] leading-tight whitespace-nowrap">
              Wishing You a Very{' '}
              <span className="not-italic font-extrabold text-[#C96412]">Happy Birthday!</span>
            </p>
            <p className="mt-1.5 text-[10px] sm:text-[12px] font-medium text-[#3D2512] leading-snug max-w-[92%]">
              May this year bring you good health, endless happiness, and great success with our team!
            </p>
          </div>
        </div>
      )}

      {/* Bottom-Right Speech Bubble + Interactive 3D Mango Tree Robot */}
      <div className="pointer-events-auto flex items-end gap-2">
        {!isBoardOpen && (
          <button
            type="button"
            onClick={() => setIsBoardOpen(true)}
            className="mb-4 max-w-[250px] sm:max-w-[290px] rounded-2xl rounded-br-sm px-4 py-2.5 border border-[#D4AF37]/80 bg-gradient-to-br from-[#FFFDF7]/95 to-[#FAEDD2]/95 backdrop-blur-md shadow-lg text-left transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
            title="Click to see birthday card!"
          >
            <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-[#9A5F16] mb-0.5">
              <Cake className="h-3.5 w-3.5 text-[#C87D16] shrink-0" />
              <span>Birthday Wish</span>
              {birthdays.length > 1 && (
                <span className="ml-auto rounded-full bg-[#D4AF37]/25 px-1.5 py-0.2 text-[9.5px] text-[#6E4409]">
                  {safeIndex + 1}/{birthdays.length}
                </span>
              )}
            </div>
            <p className="text-[12.5px] sm:text-[13.5px] font-extrabold leading-snug text-[#231407] min-h-[19px]">
              {visibleSpeech}
              <span className="inline-block w-[2px] h-3.5 bg-[#C87D16] ml-0.5 align-middle animate-pulse" />
            </p>
            <p className="text-[10.5px] font-semibold text-[#8C5B20] mt-0.5">
              Tap robot to open card 🎉
            </p>
          </button>
        )}

        {/* Robot Mascot Image Button */}
        <button
          type="button"
          onClick={() => setIsBoardOpen((prev) => !prev)}
          aria-expanded={isBoardOpen}
          aria-label={isBoardOpen ? 'Close birthday card' : `Open birthday card for ${activePerson.name}`}
          title={isBoardOpen ? 'Click to close card' : `Happy Birthday ${activePerson.name}! Click to open`}
          className={cn(
            'group relative flex items-center justify-center cursor-pointer transition-all duration-300 focus:outline-none',
            isBoardOpen
              ? '-translate-y-1 scale-105 -rotate-2'
              : 'hover:scale-105 active:scale-95 animate-[bounce_3.5s_ease-in-out_infinite]'
          )}
        >
          <span
            className={cn(
              'absolute inset-1 rounded-full blur-md transition-opacity duration-300 pointer-events-none',
              isBoardOpen ? 'bg-[#D4AF37]/55 opacity-100' : 'bg-[#D4AF37]/25 opacity-75 group-hover:opacity-100'
            )}
          />
          <img
            src="/images/birthday-robot.png"
            alt="Birthday Robot"
            className="relative w-[104px] h-[104px] sm:w-[122px] sm:h-[122px] object-contain drop-shadow-[0_12px_22px_rgba(68,38,10,0.3)]"
          />
        </button>
      </div>
    </div>
  );
}
