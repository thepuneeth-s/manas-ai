'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useTheme } from 'next-themes';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

type Props = {
  className?: string;
};

function SunGradientIcon() {
  const gradientId = useId();

  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FACC15" />
          <stop offset="55%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#F97316" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="4.1" fill={`url(#${gradientId})`} />
      <path
        d="M12 2.75V5.2M12 18.8V21.25M21.25 12H18.8M5.2 12H2.75M18.55 5.45L16.8 7.2M7.2 16.8L5.45 18.55M18.55 18.55L16.8 16.8M7.2 7.2L5.45 5.45"
        stroke={`url(#${gradientId})`}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MoonGradientIcon() {
  const gradientId = useId();

  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="5" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="55%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
      </defs>
      <path
        d="M14.85 3.7C10.55 4.35 7.25 8.05 7.25 12.55C7.25 17.5 11.25 21.5 16.2 21.5C18.35 21.5 20.35 20.75 21.9 19.45C20.85 19.65 19.7 19.75 18.6 19.55C14.45 18.75 11.45 15.15 11.45 10.9C11.45 8.1 12.75 5.6 14.85 3.7Z"
        fill={`url(#${gradientId})`}
      />
      <circle cx="17.75" cy="6.25" r="1.1" fill={`url(#${gradientId})`} />
    </svg>
  );
}

export function ThemeToggle({ className }: Props) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const hasPaintedRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    hasPaintedRef.current = true;
  }, []);

  const isDark = (resolvedTheme ?? 'dark') === 'dark';

  const handleToggle = () => {
    if (!mounted) {
      return;
    }

    const root = document.documentElement;
    root.classList.add('theme-animate');
    setTheme(isDark ? 'light' : 'dark');
    window.setTimeout(() => {
      root.classList.remove('theme-animate');
    }, 360);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn(
        'relative inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition-all duration-300',
        isDark
          ? 'border-white/15 bg-white/[0.06] text-sky-100 hover:border-white/20 hover:bg-white/[0.12]'
          : 'border-slate-300/80 bg-white/80 text-sky-700 shadow-[0_6px_18px_rgba(14,116,144,0.12)] hover:bg-white',
        className
      )}
      disabled={!mounted}
    >
      <span className="relative inline-flex h-4 w-4 items-center justify-center overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {isDark ? (
            <motion.span
              key="moon"
              initial={hasPaintedRef.current ? { opacity: 0, rotate: -30, scale: 0.6, y: 4 } : false}
              animate={{ opacity: 1, rotate: 0, scale: 1, y: 0 }}
              exit={{ opacity: 0, rotate: 30, scale: 0.6, y: -4 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="absolute"
            >
              <MoonGradientIcon />
            </motion.span>
          ) : (
            <motion.span
              key="sun"
              initial={hasPaintedRef.current ? { opacity: 0, rotate: 30, scale: 0.6, y: 4 } : false}
              animate={{ opacity: 1, rotate: 0, scale: 1, y: 0 }}
              exit={{ opacity: 0, rotate: -30, scale: 0.6, y: -4 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="absolute"
            >
              <SunGradientIcon />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </button>
  );
}