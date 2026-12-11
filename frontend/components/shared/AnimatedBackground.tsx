"use client";

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { cn } from '@/lib/utils';

export function AnimatedBackground() {
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isLight = mounted && resolvedTheme === 'light';

  if (pathname === '/home') {
    return (
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none fixed inset-0 -z-10 transition-colors duration-500',
          isLight ? 'bg-[#eef4ff]' : 'bg-[#060607]'
        )}
      />
    );
  }

  if (pathname === '/') {
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div
          className={cn(
            'absolute left-[-6rem] top-[-8rem] h-80 w-80 rounded-full blur-3xl transition-colors duration-500',
            isLight ? 'bg-sky-400/25' : 'bg-cyan-300/20'
          )}
        />
        <div
          className={cn(
            'absolute right-[-8rem] top-[20%] h-96 w-96 rounded-full blur-3xl transition-colors duration-500',
            isLight ? 'bg-blue-500/20' : 'bg-blue-400/20'
          )}
        />
        <div
          className={cn(
            'absolute bottom-[-12rem] left-1/3 h-[28rem] w-[28rem] rounded-full blur-3xl transition-colors duration-500',
            isLight ? 'bg-emerald-300/12' : 'bg-emerald-300/15'
          )}
        />
        <div
          className={cn(
            'absolute inset-0 bg-[size:88px_88px] transition-colors duration-500',
            isLight
              ? 'bg-[linear-gradient(rgba(15,23,42,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.045)_1px,transparent_1px)]'
              : 'bg-[linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)]'
          )}
        />
      </div>
    );
  }

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div
        className={cn(
          'absolute left-1/2 top-0 h-80 w-[42rem] -translate-x-1/2 rounded-full blur-3xl transition-colors duration-500',
          isLight ? 'bg-cyan-500/14' : 'bg-cyan-400/10'
        )}
      />
      <div
        className={cn(
          'absolute right-0 top-24 h-72 w-72 rounded-full blur-3xl transition-colors duration-500',
          isLight ? 'bg-sky-500/14' : 'bg-sky-500/10'
        )}
      />
      <div
        className={cn(
          'absolute inset-0 bg-[size:72px_72px] opacity-20 transition-colors duration-500',
          isLight
            ? 'bg-[linear-gradient(rgba(15,23,42,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.04)_1px,transparent_1px)]'
            : 'bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)]'
        )}
      />
    </div>
  );
}
