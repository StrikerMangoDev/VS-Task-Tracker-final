'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import MangoCheckInCelebration from './MangoCheckInCelebration';
import { cn } from '@/lib/utils';

interface MangoLogoProps {
  className?: string;
  priority?: boolean;
  userName?: string;
  darkMode?: boolean;
}

export default function MangoLogo({ className = '', priority = false, userName, darkMode = false }: MangoLogoProps) {
  const pendulumRef = useRef<HTMLDivElement>(null);
  const mangoRef = useRef<HTMLDivElement>(null);
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [currentUser, setCurrentUser] = useState<{ name: string } | null>(null);

  // Load user for greeting if not provided
  useEffect(() => {
    if (userName) {
      setCurrentUser({ name: userName });
      return;
    }
    if (typeof window !== 'undefined' && window.location.pathname.includes('/login')) {
      return;
    }
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && d.name) {
          setCurrentUser({ name: d.name });
        }
      })
      .catch(() => {});
  }, [userName]);

  useEffect(() => {
    let animId: number;

    // 360-degree Target & Physics coordinates
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let velX = 0;
    let velY = 0;
    let lastTime = performance.now();

    // Drag interaction tracking (360-degree)
    let isDragging = false;
    let hasMovedSignificantly = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragStartPosX = 0;
    let dragStartPosY = 0;
    let lastDragX = 0;
    let lastDragY = 0;
    let lastDragTime = 0;
    let dragVelocityX = 0;
    let dragVelocityY = 0;

    // Detect screen orientation
    const getScreenAngle = () => {
      if (typeof window === 'undefined') return 0;
      if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
        return window.screen.orientation.angle;
      }
      if (typeof window.orientation === 'number') {
        return window.orientation;
      }
      return 0;
    };

    // 1. Device Orientation handler (full 360-degree tilt on mobile)
    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null && e.beta === null) return;

      const screenAngle = getScreenAngle();
      const rawGamma = e.gamma ?? 0;
      // Baseline phone holding angle is ~55 deg
      const rawBeta = (e.beta ?? 55) - 55;

      let tiltX = rawGamma;
      let tiltY = rawBeta;

      // Adjust based on screen orientation
      if (screenAngle === 90) {
        tiltX = -rawBeta;
        tiltY = rawGamma;
      } else if (screenAngle === -90 || screenAngle === 270) {
        tiltX = rawBeta;
        tiltY = -rawGamma;
      } else if (screenAngle === 180) {
        tiltX = -rawGamma;
        tiltY = -rawBeta;
      }

      const dist = Math.hypot(tiltX, tiltY);
      if (dist < 2.0) {
        targetX = 0;
        targetY = 0;
      } else {
        // Clamp and map to full 360 offset
        targetX = Math.max(-16, Math.min(16, tiltX * 0.55));
        targetY = Math.max(-14, Math.min(14, tiltY * 0.5));
      }
    };

    // 2. Device Motion handler (360-degree jerk, shake & inertia on mobile)
    const handleMotion = (e: DeviceMotionEvent) => {
      if (!e.acceleration) return;
      const ax = e.acceleration.x;
      const ay = e.acceleration.y;

      if (typeof ax === 'number' && !Number.isNaN(ax) && Math.abs(ax) > 0.35) {
        velX -= ax * 2.8;
        velX = Math.max(-140, Math.min(140, velX));
      }
      if (typeof ay === 'number' && !Number.isNaN(ay) && Math.abs(ay) > 0.35) {
        velY += ay * 2.8;
        velY = Math.max(-140, Math.min(140, velY));
      }
    };

    // 3. Desktop Mouse tracking: Full 360-degree movement (Up, Down, Left, Right & Circular)
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) return;
      const screenCenterX = window.innerWidth / 2;
      const screenCenterY = window.innerHeight / 2;

      const deltaX = e.clientX - screenCenterX;
      const deltaY = e.clientY - screenCenterY;
      const distFromCenter = Math.hypot(deltaX, deltaY);

      // Deadband around screen center so it rests perfectly straight when mouse is in the middle
      if (distFromCenter < 35) {
        targetX = 0;
        targetY = 0;
      } else {
        // Normalize -1 to +1 relative to screen radius
        const normX = deltaX / (screenCenterX || 1);
        const normY = deltaY / (screenCenterY || 1);

        // Circular clamp so diagonals don't exceed boundary
        const radius = Math.hypot(normX, normY);
        const scale = radius > 1 ? 1 / radius : 1;

        const clampedNormX = normX * scale;
        const clampedNormY = normY * scale;

        // Up: targetY < 0 | Down: targetY > 0 | Left: targetX < 0 | Right: targetX > 0
        targetX = clampedNormX * 16;
        targetY = clampedNormY * 14;
      }
    };

    const handleMouseLeave = () => {
      if (isDragging) return;
      targetX = 0;
      targetY = 0;
    };

    // 4. iOS Permission Request on first interaction
    const requestMotionPermission = async () => {
      const DOE = typeof DeviceOrientationEvent !== 'undefined' ? (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }) : null;
      if (DOE && typeof DOE.requestPermission === 'function') {
        try {
          const res = await DOE.requestPermission();
          if (res === 'granted') {
            window.addEventListener('deviceorientation', handleOrientation, true);
          }
        } catch {
          // ignore
        }
      }

      const DME = typeof DeviceMotionEvent !== 'undefined' ? (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }) : null;
      if (DME && typeof DME.requestPermission === 'function') {
        try {
          const res = await DME.requestPermission();
          if (res === 'granted') {
            window.addEventListener('devicemotion', handleMotion, true);
          }
        } catch {
          // ignore
        }
      }
    };

    // 5. Interactive 360-degree Drag & Flick events on the pendulum
    const onPointerDown = (clientX: number, clientY: number) => {
      isDragging = true;
      hasMovedSignificantly = false;
      dragStartX = clientX;
      dragStartY = clientY;
      dragStartPosX = currentX;
      dragStartPosY = currentY;
      lastDragX = clientX;
      lastDragY = clientY;
      lastDragTime = performance.now();
      dragVelocityX = 0;
      dragVelocityY = 0;
    };

    const onPointerMove = (clientX: number, clientY: number) => {
      if (!isDragging) return;
      const now = performance.now();
      const dt = Math.max((now - lastDragTime) / 1000, 0.001);

      const deltaX = clientX - dragStartX;
      const deltaY = clientY - dragStartY;

      if (Math.hypot(deltaX, deltaY) > 5) {
        hasMovedSignificantly = true;
      }

      currentX = Math.max(-24, Math.min(24, dragStartPosX + deltaX * 0.42));
      currentY = Math.max(-20, Math.min(20, dragStartPosY + deltaY * 0.42));

      dragVelocityX = ((clientX - lastDragX) * 0.42) / dt;
      dragVelocityY = ((clientY - lastDragY) * 0.42) / dt;
      lastDragX = clientX;
      lastDragY = clientY;
      lastDragTime = now;
    };

    const onPointerUp = () => {
      if (!isDragging) return;
      isDragging = false;

      // If user tapped/clicked without dragging, open Quote of the Day!
      if (!hasMovedSignificantly) {
        setShowQuoteModal(true);
      }

      velX = Math.max(-120, Math.min(120, dragVelocityX * 0.45));
      velY = Math.max(-120, Math.min(120, dragVelocityY * 0.45));
    };

    // Event listeners
    window.addEventListener('deviceorientation', handleOrientation, true);
    window.addEventListener('devicemotion', handleMotion, true);
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mouseleave', handleMouseLeave);
    window.addEventListener('touchstart', requestMotionPermission, { once: true, passive: true });
    window.addEventListener('click', requestMotionPermission, { once: true, passive: true });

    const pendulumEl = pendulumRef.current;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        onPointerDown(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        onPointerMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const handleTouchEnd = () => onPointerUp();

    const handleMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      onPointerDown(e.clientX, e.clientY);
      const onWindowMouseMove = (we: MouseEvent) => onPointerMove(we.clientX, we.clientY);
      const onWindowMouseUp = () => {
        onPointerUp();
        window.removeEventListener('mousemove', onWindowMouseMove);
        window.removeEventListener('mouseup', onWindowMouseUp);
      };
      window.addEventListener('mousemove', onWindowMouseMove);
      window.addEventListener('mouseup', onWindowMouseUp);
    };

    if (pendulumEl) {
      pendulumEl.addEventListener('touchstart', handleTouchStart, { passive: true });
      window.addEventListener('touchmove', handleTouchMove, { passive: true });
      window.addEventListener('touchend', handleTouchEnd, { passive: true });
      pendulumEl.addEventListener('mousedown', handleMouseDown);
    }

    // 6. Physics Animation Loop: 2D Spring + Damping for 360-degree Motion
    const updatePhysics = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (!isDragging) {
        const springStiffness = 70;
        const damping = 7.0;

        // X-axis spring
        const springForceX = -springStiffness * (currentX - targetX);
        const dampingForceX = -damping * velX;
        velX += (springForceX + dampingForceX) * dt;
        currentX += velX * dt;

        // Y-axis spring
        const springForceY = -springStiffness * (currentY - targetY);
        const dampingForceY = -damping * velY;
        velY += (springForceY + dampingForceY) * dt;
        currentY += velY * dt;

        // Snap to center when resting near origin
        if (targetX === 0 && Math.abs(currentX) < 0.12 && Math.abs(velX) < 0.22) {
          currentX = 0;
          velX = 0;
        }
        if (targetY === 0 && Math.abs(currentY) < 0.12 && Math.abs(velY) < 0.22) {
          currentY = 0;
          velY = 0;
        }

        // Hard boundary protection
        currentX = Math.max(-26, Math.min(26, currentX));
        currentY = Math.max(-22, Math.min(22, currentY));
      }

      // Compute 3D rotations from (currentX, currentY)
      // rotZ: left/right pendulum swing angle
      // rotX: forward/backward pitch angle (tilt when moving up/down)
      // rotY: subtle yaw turn angle
      const rotZ = (currentX / 16) * 25;
      const rotX = -(currentY / 14) * 18;
      const rotY = (currentX / 16) * 12;

      // Update DOM directly for 60/120fps performance without React re-render overhead
      if (pendulumEl) {
        pendulumEl.style.transform = `translate3d(${currentX.toFixed(2)}px, ${currentY.toFixed(2)}px, 0px) rotateZ(${rotZ.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
      }

      // Dynamic 360-degree light and shadow tracking
      if (mangoRef.current) {
        const shadowX = (-currentX * 0.35).toFixed(1);
        const shadowY = (2.5 - currentY * 0.3).toFixed(1);
        const blur = (3.5 + Math.hypot(currentX, currentY) * 0.12).toFixed(1);
        mangoRef.current.style.filter = `drop-shadow(${shadowX}px ${shadowY}px ${blur}px rgba(0,0,0,0.24))`;
      }

      animId = requestAnimationFrame(updatePhysics);
    };

    animId = requestAnimationFrame(updatePhysics);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('deviceorientation', handleOrientation, true);
      window.removeEventListener('devicemotion', handleMotion, true);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseleave', handleMouseLeave);
      window.removeEventListener('touchstart', requestMotionPermission);
      window.removeEventListener('click', requestMotionPermission);

      if (pendulumEl) {
        pendulumEl.removeEventListener('touchstart', handleTouchStart);
        pendulumEl.removeEventListener('mousedown', handleMouseDown);
      }
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, []);

  return (
    <div 
      className={cn(
        '@container relative w-full aspect-[600/616] select-none [perspective:600px]',
        className
      )}
    >
      {/* Base Logo */}
      {darkMode ? (
        <>
          {/* Exact circular white seal backing matching /mango-tree-base.png (425px diameter at 50%, 34.82%) */}
          <div
            aria-hidden="true"
            className="absolute rounded-full bg-white shadow-[0_6px_18px_rgba(0,0,0,0.4)] pointer-events-none"
            style={{
              left: '14.6%',
              top: '0.35%',
              width: '70.8%',
              aspectRatio: '1 / 1',
            }}
          />
          <Image
            src="/mango-tree-base.png"
            alt="Mango Tree Technology"
            fill
            sizes="222px"
            className="w-full h-full object-contain pointer-events-none"
            style={{ clipPath: 'circle(34.7% at 50% 34.82%)' }}
            priority={priority}
          />
          {/* Light-on-dark wordmark aligned cleanly around the hanging 3D mango at left=52.83% */}
          <div className="absolute inset-0 pointer-events-none select-none">
            <span
              className="absolute font-black tracking-tight text-white leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]"
              style={{
                right: '53.6%',
                top: '75.5%',
                fontSize: '10.6cqw',
              }}
            >
              MANG
            </span>
            <span
              className="absolute font-black tracking-tight bg-gradient-to-b from-[#86EFAC] via-[#4ADE80] to-[#22C55E] bg-clip-text text-transparent leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
              style={{
                left: '59.8%',
                top: '75.5%',
                fontSize: '10.6cqw',
              }}
            >
              TREE
            </span>

            <div
              className="absolute inset-x-0 text-center font-bold text-white leading-none"
              style={{
                top: '88.2%',
                fontSize: '5cqw',
                letterSpacing: '0.28em',
              }}
            >
              TECHNOLOGY
            </div>

            <div
              className="absolute left-[4%] right-[4%] h-[2px] bg-gradient-to-r from-[#4ADE80] via-amber-400 to-[#EA7B12] rounded-full opacity-95"
              style={{ top: '94.2%' }}
            />

            <div
              className="absolute inset-x-0 text-center font-bold text-white leading-none"
              style={{
                top: '96.8%',
                fontSize: '4.1cqw',
                letterSpacing: '0.15em',
              }}
            >
              PLAN <span className="text-[#F59E0B]">|</span> TRACK <span className="text-[#F59E0B]">|</span> ACHIEVE
            </div>
          </div>
        </>
      ) : (
        <Image
          src="/mango-tree-base.png"
          alt="Mango Tree Technology"
          fill
          sizes="205px"
          className="w-full h-full object-contain drop-shadow-xs pointer-events-none"
          priority={priority}
        />
      )}

      {/* Anchor point at bottom edge of the circular seal: x=317px (52.83%), y=427px (69.32%) */}
      <div 
        className="absolute z-10"
        style={{
          left: '52.83%',
          top: '69.32%',
          width: '0px',
          height: '0px',
        }}
      >
        {/* The Swinging Pendulum Assembly (Dor + 3D Mango) - 360-degree Motion & 3D Tilt */}
        <div 
          ref={pendulumRef}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setShowQuoteModal(true);
          }}
          className="flex flex-col items-center pointer-events-auto cursor-pointer select-none [transform-style:preserve-3d] hover:scale-110 active:scale-95 transition-transform duration-150"
          style={{
            transformOrigin: '50% 0px',
            width: 'clamp(20px, 13cqw, 40px)',
            marginLeft: 'calc(-1 * clamp(20px, 13cqw, 40px) / 2)',
            marginTop: '-1px',
            willChange: 'transform',
            touchAction: 'none',
          }}
          title="Click to view Quote of the Day! 🥭✨"
        >
          {/* Top golden anchor knot / bead connecting string to circular logo */}
          <div 
            className="rounded-full bg-gradient-to-tr from-amber-600 via-amber-400 to-amber-200 border border-amber-800/80 shadow-2xs z-20 shrink-0"
            style={{
              width: 'clamp(3px, 1cqw, 5px)',
              height: 'clamp(3px, 1cqw, 5px)',
            }}
          />

          {/* The Dor (Hanging String / Cord) */}
          <div 
            className="w-[1.5px] bg-gradient-to-b from-[#1C3B68] via-[#B88728] to-[#543D15] shadow-2xs shrink-0"
            style={{ 
              height: 'clamp(5px, 3.25cqw, 12px)' 
            }}
          />

          {/* The 3D Mango Fruit hanging precisely into the 'O' slot */}
          <div 
            ref={mangoRef}
            className="relative shrink-0 -mt-[1px] transition-transform duration-75"
            style={{
              width: 'clamp(19px, 11cqw, 36px)',
              height: 'clamp(22px, 12.5cqw, 42px)',
              // Shift slightly right so stem tip (at 43.5% of width) connects exactly to center string
              marginLeft: 'calc(clamp(19px, 11cqw, 36px) * 0.07)',
            }}
          >
            <Image
              src="/mango-3d.png"
              alt="3D Mango"
              fill
              sizes="40px"
              className="object-contain hover:scale-105 transition-transform"
              priority
            />
          </div>
        </div>
      </div>

      {/* Quote of the Day Celebration Modal on Click */}
      {showQuoteModal && (
        <MangoCheckInCelebration
          userName={userName || currentUser?.name || 'Team Member'}
          mode="quote"
          onClose={() => setShowQuoteModal(false)}
        />
      )}
    </div>
  );
}
