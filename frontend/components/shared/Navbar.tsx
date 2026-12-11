'use client';

import { LogOut, Menu, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/userStore';

export function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const userId = useUserStore((state) => state.userId);
  const setUserId = useUserStore((state) => state.setUserId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const isLoggedIn = Boolean(userId);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const handleLogout = async () => {
    if (isLoggingOut) {
      return;
    }

    setIsLoggingOut(true);

    try {
      if (supabase) {
        await supabase.auth.signOut();
      }
    } catch {
      // Continue local logout if remote sign-out fails.
    }

    setUserId(null);
    setMenuOpen(false);
    router.push('/login');
    setIsLoggingOut(false);
  };

  if (
    pathname === '/' ||
    pathname === '/home' ||
    pathname === '/vista-demo' ||
    pathname.startsWith('/new') ||
    pathname.startsWith('/customize') ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/memories') ||
    pathname.startsWith('/reminders') ||
    pathname.startsWith('/projects') ||
    pathname.startsWith('/recents')
  ) {
    return null;
  }

  return (
    <header className="sticky top-0 z-50 border-b border-black/10 bg-white/70 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/70">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6 lg:px-8">
        <Link href="/" className="group/nav-logo flex items-center gap-3 text-sm font-semibold tracking-[0.1em] text-slate-900 dark:text-white">
          <span className="relative inline-flex items-center justify-center">
            <span className="pointer-events-none absolute -inset-1 rounded-lg bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.42),rgba(14,116,144,0.28),rgba(6,182,212,0.2),transparent_75%)] opacity-0 blur-md transition duration-300 group-hover/nav-logo:opacity-100" />
            <Image
              src="/brand/manas-ai-logo2.png"
              alt="Manas AI"
              width={30}
              height={30}
              className="relative rounded-md border border-transparent transition-all duration-300 group-hover/nav-logo:border-sky-300/45 group-hover/nav-logo:shadow-[0_0_10px_rgba(56,189,248,0.42),0_0_16px_rgba(14,116,144,0.22),0_0_12px_rgba(6,182,212,0.16)]"
            />
          </span>
          MANAS AI
        </Link>
        <nav className="hidden items-center gap-2 text-sm text-slate-700 dark:text-white/80 lg:flex">
          <ThemeToggle />
          {isLoggedIn ? (
            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="inline-flex items-center gap-1 transition hover:text-sky-600 dark:hover:text-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" />
              {isLoggingOut ? 'Logging out...' : 'Logout'}
            </button>
          ) : (
            <>
              <Link href="/login" className="transition hover:text-sky-600 dark:hover:text-sky-300">
                Login
              </Link>
              <span className="text-slate-500 dark:text-white/45">/</span>
              <Link href="/register" className="transition hover:text-sky-600 dark:hover:text-sky-300">
                Sign up
              </Link>
            </>
          )}
        </nav>

        <div className="relative flex items-center gap-2 lg:hidden">
          <ThemeToggle />
          <button
            type="button"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/10 bg-white/80 text-slate-800 transition hover:bg-white dark:border-white/15 dark:bg-white/[0.06] dark:text-white"
          >
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-11 z-50 w-40 rounded-xl border border-black/10 bg-white/95 p-1.5 shadow-[0_14px_40px_rgba(15,23,42,0.18)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/95 dark:shadow-[0_14px_40px_rgba(0,0,0,0.45)]">
              {isLoggedIn ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm text-slate-800 transition hover:bg-slate-100 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-60 dark:text-white/90 dark:hover:bg-white/10 dark:hover:text-sky-300"
                >
                  {isLoggingOut ? 'Logging out...' : 'Logout'}
                </button>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-lg px-3 py-2 text-sm text-slate-800 transition hover:bg-slate-100 hover:text-sky-700 dark:text-white/90 dark:hover:bg-white/10 dark:hover:text-sky-300"
                  >
                    Login
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMenuOpen(false)}
                    className="mt-1 block rounded-lg px-3 py-2 text-sm text-slate-800 transition hover:bg-slate-100 hover:text-sky-700 dark:text-white/90 dark:hover:bg-white/10 dark:hover:text-sky-300"
                  >
                    Sign up
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
