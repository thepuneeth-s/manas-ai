'use client';

import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  BrainCircuit,
  Clock4,
  MessageSquare,
  Cloud,
  HardDrive,
  ShieldCheck,
  Lock,
  Menu,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect } from 'react';
import MobiusRingLogo from '@/components/animations/MobiusRingLogo';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/userStore';

const features = [
  {
    id: 'capture',
    title: 'Conversation Memory Graph',
    description: 'Manas continuously links your chats, notes, and decisions into one searchable memory timeline.',
    icon: MessageSquare,
  },
  {
    id: 'storage',
    title: 'Cloud + Local Sync',
    description: 'Your memory is available across devices with secure cloud sync plus local-first storage for reliability.',
    icon: Cloud,
  },
  {
    id: 'recall',
    title: 'Important Topic Recall',
    description: 'Recall people, promises, ideas, and key moments instantly, with proactive reminders at the right time.',
    icon: Clock4,
  },
];

const onboardingSteps = [
  {
    id: 'cloud',
    title: 'Connect Cloud Memory',
    description: 'Create your workspace and sync context across all your devices.',
    icon: Cloud,
  },
  {
    id: 'local',
    title: 'Enable Local Vault',
    description: 'Keep an encrypted local memory layer for speed, privacy, and offline reliability.',
    icon: HardDrive,
  },
  {
    id: 'conversation',
    title: 'Start Living Memory',
    description: 'Chat naturally while Manas remembers what matters and surfaces it when needed.',
    icon: BrainCircuit,
  },
];

const trustHighlights = [
  { id: 'private', label: 'Private by default', icon: ShieldCheck },
  { id: 'encrypted', label: 'Encrypted sync', icon: Lock },
  { id: 'hybrid', label: 'Cloud + local backup', icon: HardDrive },
];

// Professional easing curve (Apple/Vercel style)
const elegantEase: [number, number, number, number] = [0.22, 1, 0.36, 1];
const INTRO_ANIMATION_SEEN_KEY = 'manas-intro-animation-seen';
let introRunCompletedInThisDocument = false;

export default function HomePage() {
  const userId = useUserStore((state) => state.userId);
  const setUserId = useUserStore((state) => state.setUserId);
  const [phase, setPhase] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [skipFinalReveals, setSkipFinalReveals] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const isLoggedIn = Boolean(userId);

  const finalRevealTransition = (duration: number, delay = 0) => {
    if (skipFinalReveals) {
      return { duration: 0, delay: 0 };
    }

    return { duration, delay, ease: elegantEase };
  };

  const introHeaderTransition = (duration: number) => {
    if (skipFinalReveals) {
      return { duration: 0 };
    }

    return { duration, ease: elegantEase };
  };

  useEffect(() => {
    let isReload = false;

    try {
      const navEntries = window.performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      if (navEntries.length > 0) {
        isReload = navEntries[0]?.type === 'reload';
      } else {
        const legacyNav = (window.performance as Performance & { navigation?: { type?: number } }).navigation;
        isReload = legacyNav?.type === 1;
      }
    } catch {
      isReload = false;
    }

    let hasSeenIntro = false;

    try {
      hasSeenIntro = window.localStorage.getItem(INTRO_ANIMATION_SEEN_KEY) === '1';
    } catch {
      hasSeenIntro = false;
    }

    const shouldPlayIntro = (isReload && !introRunCompletedInThisDocument) || !hasSeenIntro;

    if (!shouldPlayIntro) {
      setSkipFinalReveals(true);
      setPhase(7);
      introRunCompletedInThisDocument = true;
      return;
    }

    setSkipFinalReveals(false);
    setPhase(0);

    // 1. Sleek Logo Fade & Glow in center
    const t1 = setTimeout(() => setPhase(1), 300);   
    // 2. `Manas Ai /` wipes right
    const t2 = setTimeout(() => setPhase(2), 1200);  
    // 3. `Manas Ai /` wipes left to close into the logo
    const t3 = setTimeout(() => setPhase(3), 3200);  
    // 4. Logo moves to Top Left Nav Position (Takes 1.4s to finish)
    const t4 = setTimeout(() => setPhase(4), 4100);  
    // 5. 'Manas Ai /' wipes right again in the Nav Bar AFTER logo lands
    const t5 = setTimeout(() => setPhase(5), 5500);  
    // 6. The '/' disappears
    const t6 = setTimeout(() => setPhase(6), 6300);  
    // 7. Full Neural Net & Content reveal
    const t7 = setTimeout(() => {
      setPhase(7);
      introRunCompletedInThisDocument = true;
      try {
        window.localStorage.setItem(INTRO_ANIMATION_SEEN_KEY, '1');
      } catch {
        // Ignore storage errors.
      }
    }, 6900);

    return () => { [t1, t2, t3, t4, t5, t6, t7].forEach(clearTimeout); };
  }, []);

  useEffect(() => {
    if (phase < 7 && menuOpen) {
      setMenuOpen(false);
    }
  }, [phase, menuOpen]);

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
      // Continue local logout when remote sign-out fails.
    }

    setUserId(null);
    setMenuOpen(false);
    setIsLoggingOut(false);
  };

  const topRightNavContent = (
    <>
      <nav className="hidden items-center gap-2 text-sm text-white/80 lg:flex">
        <ThemeToggle />
        {isLoggedIn ? (
          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="transition hover:text-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoggingOut ? 'Logging out...' : 'Logout'}
          </button>
        ) : (
          <>
            <Link href="/login" className="transition hover:text-sky-300">
              Login
            </Link>
            <span className="text-white/45">/</span>
            <Link href="/register" className="transition hover:text-sky-300">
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
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white transition hover:bg-white/[0.12]"
        >
          {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: 0.2, ease: elegantEase }}
              className="absolute right-0 top-11 z-50 w-40 rounded-xl border border-white/10 bg-slate-950/95 p-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl"
            >
              {isLoggedIn ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm text-white/90 transition hover:bg-white/10 hover:text-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isLoggingOut ? 'Logging out...' : 'Logout'}
                </button>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-lg px-3 py-2 text-sm text-white/90 transition hover:bg-white/10 hover:text-sky-300"
                  >
                    Login
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMenuOpen(false)}
                    className="mt-1 block rounded-lg px-3 py-2 text-sm text-white/90 transition hover:bg-white/10 hover:text-sky-300"
                  >
                    Sign up
                  </Link>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );

  return (
    <div className="relative min-h-screen bg-[#060607] text-white overflow-hidden font-sans">
      
      {/* 
        =======================================================================
        1. LOGO & TYPOGRAPHY ANIMATION ORCHESTRATION 
        =======================================================================
      */}
      <motion.div
        layout={!skipFinalReveals}
        className={`fixed w-full z-50 flex ${
          phase < 4 
            ? 'inset-0 items-center justify-center' 
            : 'top-0 left-0 pt-5 px-5 sm:px-6 lg:px-8 items-center justify-between'
        }`}
        transition={introHeaderTransition(1.4)}
      >
        <AnimatePresence mode="wait">
          {phase >= 1 && (
            <motion.div
              layoutId="brand-lockup"
              className="flex items-center"
              style={{ gap: (phase === 2 || phase >= 5) ? (phase < 4 ? '1.5rem' : '0.5rem') : '0px' }}
              transition={introHeaderTransition(1.4)}
            >
              {/* The Logo */}
              <motion.div
                layout
                className="group/intro-logo relative flex items-center justify-center shrink-0 cursor-pointer"
                initial={skipFinalReveals ? false : { opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={introHeaderTransition(1.4)}
              >
                {/* Layered glow: soft outer atmosphere + brighter neon core */}
                <div className={`absolute -inset-2 bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.24),rgba(14,116,144,0.16),rgba(6,182,212,0.12),transparent_80%)] blur-[40px] rounded-[2.2rem] transition-all duration-500 ${phase < 4 ? 'opacity-100 group-hover/intro-logo:scale-105 group-hover/intro-logo:opacity-100' : 'opacity-0 group-hover/intro-logo:opacity-90 group-hover/intro-logo:scale-105'}`} />
                <div className={`absolute inset-1 bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.44),rgba(14,165,233,0.26),rgba(6,182,212,0.1),transparent_68%)] blur-[18px] rounded-[1.8rem] mix-blend-screen transition-all duration-500 ${phase < 4 ? 'opacity-95 group-hover/intro-logo:opacity-100 group-hover/intro-logo:scale-110' : 'opacity-0 group-hover/intro-logo:opacity-95 group-hover/intro-logo:scale-105'}`} />
                <div className="pointer-events-none absolute -inset-3 rounded-[2.4rem] bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.34),rgba(14,165,233,0.24),rgba(6,182,212,0.2),rgba(12,74,110,0.16),transparent_74%)] opacity-0 blur-[26px] transition-all duration-300 group-hover/intro-logo:opacity-100 group-hover/intro-logo:scale-105" />
                
                <Image
                  src="/brand/manas-ai-logo.png" 
                  width={128}
                  height={128}
                  alt="Manas AI Logo" 
                  className={`relative z-10 object-cover transition-all [transition-duration:1.4s] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] ${
                    phase < 4 
                      ? 'w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 rounded-[1.5rem] shadow-[0_0_14px_rgba(56,189,248,0.5),0_0_28px_rgba(56,189,248,0.28),0_0_38px_rgba(14,116,144,0.18),0_0_18px_rgba(6,182,212,0.08),0_0_12px_rgba(12,74,110,0.14)] border border-sky-200/18 group-hover/intro-logo:border-sky-300/40 group-hover/intro-logo:shadow-[0_0_18px_rgba(56,189,248,0.58),0_0_34px_rgba(14,165,233,0.32),0_0_24px_rgba(6,182,212,0.2),0_0_18px_rgba(12,74,110,0.18)]' 
                      : 'w-8 h-8 lg:w-9 lg:h-9 rounded-lg shadow-none border-transparent group-hover/intro-logo:border-sky-300/45 group-hover/intro-logo:shadow-[0_0_10px_rgba(56,189,248,0.48),0_0_18px_rgba(14,116,144,0.28),0_0_12px_rgba(6,182,212,0.18)]'
                  }`} 
                />
              </motion.div>

              {/* The Slash and Name wrapper */}
              <motion.div
                layout
                initial={skipFinalReveals ? false : { opacity: 0 }}
                animate={{ opacity: (phase === 2 || phase >= 5) ? 1 : 0 }}
                transition={introHeaderTransition(1.2)}
                className="flex items-center py-2"
              >
                {/* The Name */}
                <motion.div
                  layout
                  initial={skipFinalReveals ? false : { width: 0 }}
                  animate={{ width: (phase === 2 || phase >= 5) ? "auto" : 0 }}
                  transition={introHeaderTransition(1.0)}
                  className="overflow-hidden whitespace-nowrap shrink-0 flex items-center"
                >
                  <span
                    className={`tracking-[0.15em] text-slate-100 inline-block transition-all [transition-duration:1.4s] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] sirin-stencil-regular ${
                      phase < 4 
                        ? 'pr-3 sm:pr-5 text-4xl sm:text-5xl md:text-6xl pt-[4px] md:pt-[6px]'
                        : 'pr-0 lg:pr-0.5 text-xl lg:text-2xl pt-0'
                    }`}
                  >
                    Manas Ai
                  </span>
                </motion.div>

                {/* The Slash / */}
                <motion.div
                  layout
                  initial={skipFinalReveals ? false : { opacity: 0, width: 0 }}
                  animate={{ 
                    opacity: (phase === 2 || phase === 5) ? 1 : 0,
                    width: (phase === 2 || phase === 5) ? "auto" : 0
                  }}
                  transition={introHeaderTransition(1.0)}
                  className={`font-extralight overflow-hidden text-[#7dd3fc] drop-shadow-[0_0_12px_rgba(14,165,233,0.42)] flex-shrink-0 flex items-center transition-all [transition-duration:1.4s] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] ${
                    phase < 4
                      ? 'text-5xl sm:text-6xl md:text-7xl pt-1 md:pt-1 pr-2'
                      : 'text-2xl lg:text-3xl pt-0 pr-0 ml-1'
                  }`}
                >
                  /
                </motion.div>
              </motion.div>

            </motion.div>
          )}
        </AnimatePresence>

        {/* 
          =================================================
          RIGHT SIDE NAVIGATION (Reveals in Phase 7)
          =================================================
        */}
        {phase >= 7 &&
          (skipFinalReveals ? (
            <div className="flex items-center">{topRightNavContent}</div>
          ) : (
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={finalRevealTransition(1)}
              className="flex items-center"
            >
              {topRightNavContent}
            </motion.div>
          ))}
      </motion.div>


      {/* 
        =======================================================================
        2. MAIN CONTENT REVEAL (Rotating Neural Design + Info)
        =======================================================================
      */}
      <AnimatePresence>
        {phase >= 7 && (
          <motion.div
            initial={skipFinalReveals ? false : { opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={finalRevealTransition(1.6)}
            className="relative pt-32 sm:pt-36 pb-20 z-10 w-full"
          >
            {/* Embedded Logo Element */}
            <div className="group/ring-center relative mx-auto mt-2 sm:mt-4 w-[225px] h-[225px] sm:w-[272px] sm:h-[272px] mb-16 flex items-center justify-center">

              {/* Mobius Infinite Loop (From client's code) wrapping entirely around the logo */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] sm:w-[620px] sm:h-[620px] z-0 pointer-events-none opacity-90 mix-blend-screen">
                <MobiusRingLogo className="w-full h-full" />
              </div>

              {/* Subtle static circles around logo */}
              <div className="absolute z-10 h-[162px] w-[162px] sm:h-[192px] sm:w-[192px] rounded-full border border-cyan-400/20" />
              <div className="absolute z-10 h-[184px] w-[184px] sm:h-[216px] sm:w-[216px] rounded-full border border-cyan-500/10" />
              
              {/* Core Image Container */}
              <div className="relative z-20">
                <div className="pointer-events-none absolute -inset-6 rounded-full bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.36),rgba(14,116,144,0.24),rgba(6,182,212,0.2),rgba(12,74,110,0.16),transparent_74%)] opacity-0 blur-[26px] transition-all duration-500 group-hover/ring-center:opacity-100 group-hover/ring-center:scale-105" />
                <div className="pointer-events-none absolute -inset-3 rounded-full bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.28),rgba(6,182,212,0.2),transparent_68%)] opacity-0 blur-[14px] transition-all duration-500 group-hover/ring-center:opacity-100" />
                <div className="relative flex h-44 w-44 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-white/[0.12] bg-[#060607] shadow-[0_0_45px_rgba(34,211,238,0.16)] transition-all duration-500 group-hover/ring-center:scale-105 group-hover/ring-center:border-sky-300/45 group-hover/ring-center:shadow-[0_0_22px_rgba(56,189,248,0.45),0_0_34px_rgba(14,116,144,0.28),0_0_26px_rgba(6,182,212,0.22),0_0_16px_rgba(12,74,110,0.16)] sm:h-52 sm:w-52">
                  <Image
                    src="/brand/manas-ai-logo.png" 
                    fill
                    sizes="(max-width: 640px) 176px, 208px"
                    alt="Manas AI" 
                    className="h-full w-full object-cover scale-[1.07]" 
                  />
                </div>
              </div>
            </div>

            {/* App Info & Intro Header */}
            <div className="mx-auto max-w-4xl text-center px-6 mt-2 sm:mt-4">
              <motion.div
                initial={skipFinalReveals ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={finalRevealTransition(1, 0.2)}
                className="mb-5 flex justify-center"
              >
                <span className="inline-flex items-center rounded-full border border-cyan-500/20 bg-cyan-500/10 px-4 py-1.5 text-xs tracking-[0.2em] font-medium text-cyan-300 backdrop-blur-md">
                  PERSONAL MEMORY ASSISTANT
                </span>
              </motion.div>

              <motion.h1
                initial={skipFinalReveals ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={finalRevealTransition(1, 0.4)}
                className="text-4xl font-serif font-medium tracking-tight text-white sm:text-5xl md:text-6xl"
              >
                Your AI memory for <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500">everything.</span>
              </motion.h1>
              
              <motion.p
                initial={skipFinalReveals ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={finalRevealTransition(1, 0.6)}
                className="mx-auto mt-6 text-lg text-white/70 max-w-[650px] leading-relaxed font-light"
              >
                Manas AI remembers your important conversations, topics, and context automatically, then stores them in both cloud and local memory so nothing valuable is ever lost.
              </motion.p>
              
              <motion.div
                initial={skipFinalReveals ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={finalRevealTransition(1, 0.8)}
                className="mt-10 flex justify-center"
              >
                <Link
                  href="/home"
                  className="group inline-flex items-center gap-2 rounded-full border border-sky-300/35 bg-[linear-gradient(120deg,rgba(16,185,129,0.3),rgba(56,189,248,0.28),rgba(30,64,175,0.34))] py-3.5 pl-8 pr-6 text-sm font-medium text-white backdrop-blur-md shadow-[0_10px_28px_rgba(14,165,233,0.25)] transition-all hover:scale-105 hover:border-cyan-200/55 hover:bg-[linear-gradient(120deg,rgba(16,185,129,0.38),rgba(56,189,248,0.34),rgba(30,64,175,0.42))] hover:shadow-[0_14px_34px_rgba(14,165,233,0.34),0_0_22px_rgba(16,185,129,0.18)] active:scale-95"
                >
                  Start Remembering
                  <ArrowRight className="h-4 w-4 text-cyan-100 transition-transform group-hover:translate-x-1" />
                </Link>
              </motion.div>
            </div>

            {/* Feature Cards fading in bottom up */}
            <div className="mx-auto mt-24 max-w-6xl px-6">
              <div className="grid gap-6 md:grid-cols-3">
                {features.map((feature, idx) => (
                  <motion.div
                    key={feature.id}
                    initial={skipFinalReveals ? false : { opacity: 0, y: 40 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={finalRevealTransition(1, 1 + (idx * 0.15))}
                    className="rounded-[2rem] border border-white/5 bg-white/[0.02] p-8 backdrop-blur-md transition-all hover:border-white/15 hover:bg-white/[0.04]"
                  >
                    <div className="mb-6 h-14 w-14 flex items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                      <feature.icon className="h-6 w-6 stroke-[1.5]" />
                    </div>
                    <h3 className="mb-3 text-2xl font-serif font-medium text-white/90">{feature.title}</h3>
                    <p className="text-sm leading-loose text-white/60">{feature.description}</p>
                  </motion.div>
                ))}
              </div>

              <motion.div
                initial={skipFinalReveals ? false : { opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={finalRevealTransition(1, 1.6)}
                className="mt-10 rounded-[2rem] border border-white/5 bg-gradient-to-b from-white/[0.05] to-white/[0.02] p-8 backdrop-blur-md"
              >
                <div className="mb-6 flex items-center justify-between gap-4">
                  <h2 className="text-3xl font-serif font-medium text-white/90">How Manas Works</h2>
                  <span className="rounded-full border border-cyan-500/20 bg-cyan-500/10 px-4 py-1 text-xs tracking-[0.16em] text-cyan-300">
                    MEMORY PIPELINE
                  </span>
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                  {onboardingSteps.map((step, idx) => (
                    <div
                      key={step.id}
                      className="rounded-2xl border border-white/10 bg-black/20 p-5 transition-all hover:border-cyan-500/25 hover:bg-black/30"
                    >
                      <div className="mb-4 flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-300">
                          <step.icon className="h-5 w-5" />
                        </div>
                        <span className="text-xs tracking-[0.2em] text-cyan-300/80">0{idx + 1}</span>
                      </div>
                      <h3 className="mb-2 text-lg font-medium text-white/90">{step.title}</h3>
                      <p className="text-sm leading-relaxed text-white/60">{step.description}</p>
                    </div>
                  ))}
                </div>
              </motion.div>

              <motion.div
                initial={skipFinalReveals ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={finalRevealTransition(1, 1.9)}
                className="mt-7 flex flex-wrap items-center justify-center gap-3"
              >
                {trustHighlights.map((item) => (
                  <div
                    key={item.id}
                    className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-xs text-white/75"
                  >
                    <item.icon className="h-4 w-4 text-cyan-300" />
                    {item.label}
                  </div>
                ))}
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
