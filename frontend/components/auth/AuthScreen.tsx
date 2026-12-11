'use client';

import { ArrowRight, Loader2, Lock, Mail, Phone, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { useUserStore } from '@/store/userStore';

type AuthMode = 'login' | 'signup';
type AuthChannel = 'email' | 'phone';

type AuthScreenProps = {
  mode: AuthMode;
};

export function AuthScreen({ mode }: AuthScreenProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setUserId = useUserStore((state) => state.setUserId);

  const [channel, setChannel] = useState<AuthChannel>('email');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loadingAction, setLoadingAction] = useState<null | 'google' | 'email' | 'send-otp' | 'verify-otp'>(null);

  const redirectTarget = searchParams.get('next') || '/home';

  const isLogin = mode === 'login';
  const heading = isLogin ? 'Welcome back to Manas AI' : 'Create your Manas account';
  const subheading = isLogin
    ? 'Sign in with Google, email, or mobile number.'
    : 'Sign up instantly with Google, email, or mobile number.';

  const panelTitle = channel === 'email'
    ? isLogin ? 'Sign in with email' : 'Create account with email'
    : isLogin ? 'Sign in with mobile number' : 'Create account with mobile number';

  const submitLabel = isLogin ? 'Sign in' : 'Create account';
  const sanitizedRedirectTarget = redirectTarget.startsWith('/') ? redirectTarget : '/home';
  const alternateLink = isLogin
    ? `/register?next=${encodeURIComponent(sanitizedRedirectTarget)}`
    : `/login?next=${encodeURIComponent(sanitizedRedirectTarget)}`;
  const alternateLabel = isLogin ? 'Need an account? Sign up' : 'Already have an account? Login';

  const authDisabled = !isSupabaseConfigured;

  const canSubmitEmail = useMemo(() => {
    if (!email.trim() || !password.trim()) {
      return false;
    }

    if (!isLogin && !fullName.trim()) {
      return false;
    }

    return true;
  }, [email, fullName, isLogin, password]);

  const canSendOtp = useMemo(() => {
    if (!phone.trim()) {
      return false;
    }

    if (!isLogin && !fullName.trim()) {
      return false;
    }

    return true;
  }, [fullName, isLogin, phone]);

  const canVerifyOtp = otpCode.trim().length >= 4 && phone.trim().length > 0;

  const routeAfterAuth = useCallback(() => {
    router.replace(sanitizedRedirectTarget);
  }, [router, sanitizedRedirectTarget]);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let mounted = true;

    const syncExistingSession = async () => {
      if (!supabase) return;
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (!mounted || sessionError || !data.session?.user) {
        return;
      }

      const user = data.session.user;
      setUserId(user.email ?? user.phone ?? user.id);
      routeAfterAuth();
    };

    syncExistingSession();

    const {
      data: { subscription },
    } = supabase!.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        return;
      }

      const user = session.user;
      setUserId(user.email ?? user.phone ?? user.id);
      routeAfterAuth();
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [redirectTarget, routeAfterAuth, router, setUserId]);

  const resetMessages = () => {
    setError('');
    setNotice('');
  };

  const handleGoogle = async () => {
    resetMessages();

    if (!supabase) {
      setError('Direct authentication is currently unavailable.');
      return;
    }

    setLoadingAction('google');

    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}${redirectTarget.startsWith('/') ? redirectTarget : '/home'}`,
      },
    });

    if (oauthError) {
      setError(oauthError.message);
      setLoadingAction(null);
    }
  };

  const handleEmailSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetMessages();

    if (!supabase) {
      setError('Direct authentication is currently unavailable.');
      return;
    }

    setLoadingAction('email');

    if (isLogin) {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message);
        setLoadingAction(null);
        return;
      }

      if (data.user) {
        setUserId(data.user.email ?? data.user.phone ?? data.user.id);
      }

      routeAfterAuth();
      return;
    }

    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}${sanitizedRedirectTarget}`,
        data: {
          full_name: fullName.trim(),
        },
      },
    });

    if (signUpError) {
      setError(signUpError.message);
      setLoadingAction(null);
      return;
    }

    if (data.session?.user) {
      setUserId(data.session.user.email ?? data.session.user.phone ?? data.session.user.id);
      routeAfterAuth();
      return;
    }

    setNotice('Check your email for a confirmation link to finish account setup.');
    setLoadingAction(null);
  };

  const handleSendOtp = async () => {
    resetMessages();

    if (!supabase) {
      setError('Direct authentication is currently unavailable.');
      return;
    }

    setLoadingAction('send-otp');

    const { error: otpError } = await supabase.auth.signInWithOtp({
      phone: phone.trim(),
      options: {
        shouldCreateUser: true,
        data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
      },
    });

    if (otpError) {
      setError(otpError.message);
      setLoadingAction(null);
      return;
    }

    setOtpSent(true);
    setNotice('Verification code sent. Enter the OTP from SMS to continue.');
    setLoadingAction(null);
  };

  const handleVerifyOtp = async () => {
    resetMessages();

    if (!supabase) {
      setError('Direct authentication is currently unavailable.');
      return;
    }

    setLoadingAction('verify-otp');

    const { data, error: verifyError } = await supabase.auth.verifyOtp({
      phone: phone.trim(),
      token: otpCode.trim(),
      type: 'sms',
    });

    if (verifyError) {
      setError(verifyError.message);
      setLoadingAction(null);
      return;
    }

    if (data.user) {
      setUserId(data.user.email ?? data.user.phone ?? data.user.id);
    }

    routeAfterAuth();
  };

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="pointer-events-none absolute inset-0 opacity-70">
        <div className="absolute -top-24 left-1/2 h-[20rem] w-[20rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(14,165,233,0.34),transparent_70%)] blur-2xl" />
        <div className="absolute bottom-6 left-6 h-44 w-44 rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.22),transparent_72%)] blur-2xl" />
      </div>

      <div className="relative mx-auto grid w-full max-w-6xl overflow-hidden rounded-[2rem] border border-white/10 bg-[linear-gradient(145deg,rgba(8,11,20,0.96),rgba(11,15,24,0.94))] shadow-[0_22px_80px_rgba(0,0,0,0.48)] lg:grid-cols-[1.05fr_1fr]">
        <aside className="relative hidden overflow-hidden border-r border-white/10 p-10 lg:block">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(45,212,191,0.18),transparent_40%),radial-gradient(circle_at_bottom_left,rgba(34,211,238,0.12),transparent_42%)]" />
          <div className="relative z-10 flex h-full flex-col justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.26em] text-cyan-200/85">Manas Secure Access</p>
              <h1 className="mt-5 font-serif text-4xl leading-tight text-white">Unified auth for your memory workspace.</h1>
              <p className="mt-4 max-w-md text-sm leading-6 text-white/70">
                Connect with Google instantly, or use email/mobile with secure verification.
              </p>
            </div>

            <ul className="space-y-4 text-sm text-white/80">
              <li className="flex items-center gap-3">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-cyan-300/40 bg-cyan-400/15 text-cyan-200">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                OAuth + OTP-ready authentication
              </li>
              <li className="flex items-center gap-3">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-cyan-300/40 bg-cyan-400/15 text-cyan-200">
                  <Mail className="h-4 w-4" />
                </span>
                Email/password + verification support
              </li>
              <li className="flex items-center gap-3">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-cyan-300/40 bg-cyan-400/15 text-cyan-200">
                  <Phone className="h-4 w-4" />
                </span>
                Mobile number login with SMS OTP
              </li>
            </ul>
          </div>
        </aside>

        <section className="p-5 sm:p-8 lg:p-10">
          <div className="mx-auto max-w-md">
            <h2 className="text-3xl font-semibold tracking-tight text-white">{heading}</h2>
            <p className="mt-2 text-sm text-white/70">{subheading}</p>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={authDisabled || loadingAction !== null}
              className="group relative mt-6 inline-flex w-full items-center justify-center gap-3 overflow-hidden rounded-xl border border-white/18 bg-white/[0.04] px-4 py-3 text-sm font-semibold text-white transition-all duration-300 hover:-translate-y-0.5 hover:border-cyan-300/45 hover:bg-white/[0.1] hover:shadow-[0_18px_44px_rgba(34,211,238,0.18)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/45 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_20%,rgba(255,255,255,0.22),transparent_46%),radial-gradient(circle_at_85%_70%,rgba(34,211,238,0.2),transparent_50%)] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -left-1/3 top-0 h-full w-1/3 skew-x-[-20deg] bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.35),transparent)] opacity-0 transition-all duration-500 group-hover:left-[120%] group-hover:opacity-100"
              />

              {loadingAction === 'google' ? (
                <Loader2 className="relative z-10 h-4 w-4 animate-spin" />
              ) : (
                <span className="relative z-10 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-110">
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" xmlns="http://www.w3.org/2000/svg">
                    <path d="M21.6 12.23c0-.77-.07-1.5-.2-2.2H12v4.17h5.4a4.61 4.61 0 0 1-2 3.03v2.52h3.24c1.9-1.75 2.96-4.32 2.96-7.52Z" fill="#4285F4" />
                    <path d="M12 22c2.7 0 4.96-.9 6.62-2.44l-3.24-2.52c-.9.6-2.05.95-3.38.95-2.6 0-4.8-1.75-5.58-4.1H3.08v2.58A9.99 9.99 0 0 0 12 22Z" fill="#34A853" />
                    <path d="M6.42 13.89a5.99 5.99 0 0 1 0-3.78V7.53H3.08a9.99 9.99 0 0 0 0 8.94l3.34-2.58Z" fill="#FBBC05" />
                    <path d="M12 6.01c1.46 0 2.77.5 3.8 1.49l2.85-2.85A9.54 9.54 0 0 0 12 2a9.99 9.99 0 0 0-8.92 5.53l3.34 2.58c.77-2.36 2.98-4.1 5.58-4.1Z" fill="#EA4335" />
                  </svg>
                </span>
              )}
              <span className="relative z-10 transition-transform duration-300 group-hover:translate-x-0.5">Continue with Google</span>
            </button>

            <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-[0.2em] text-white/35">
              <span className="h-px flex-1 bg-white/10" />
              <span>Or continue with</span>
              <span className="h-px flex-1 bg-white/10" />
            </div>

            <div className="relative grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-1">
              <span
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute bottom-1 left-1 top-1 z-0 w-[calc(50%-0.375rem)] rounded-full border border-cyan-300/35 bg-[linear-gradient(135deg,rgba(34,211,238,0.28),rgba(16,185,129,0.2))] shadow-[0_8px_24px_rgba(14,165,233,0.22)] transition-transform duration-300 ease-out',
                  channel === 'phone' ? 'translate-x-full' : 'translate-x-0'
                )}
              />
              <button
                type="button"
                onClick={() => {
                  setChannel('email');
                  setOtpSent(false);
                  resetMessages();
                }}
                className={cn(
                  'relative z-10 rounded-lg px-3 py-2 text-sm font-semibold transition',
                  channel === 'email' ? 'text-cyan-100' : 'text-white/70 hover:text-white'
                )}
              >
                Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setChannel('phone');
                  resetMessages();
                }}
                className={cn(
                  'relative z-10 rounded-lg px-3 py-2 text-sm font-semibold transition',
                  channel === 'phone' ? 'text-cyan-100' : 'text-white/70 hover:text-white'
                )}
              >
                Mobile Number
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-4 sm:p-5">
              <h3 className="text-base font-semibold text-white">{panelTitle}</h3>

              {channel === 'email' ? (
                <form className="mt-4 space-y-3" onSubmit={handleEmailSubmit}>
                  {!isLogin ? (
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium uppercase tracking-[0.14em] text-white/45">Full name</span>
                      <input
                        type="text"
                        value={fullName}
                        onChange={(event) => setFullName(event.target.value)}
                        placeholder="Enter your full name"
                        className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-cyan-300/40"
                      />
                    </label>
                  ) : null}

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium uppercase tracking-[0.14em] text-white/45">Email</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="name@example.com"
                      className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-cyan-300/40"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium uppercase tracking-[0.14em] text-white/45">Password</span>
                    <input
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={isLogin ? 'Enter your password' : 'Create a secure password'}
                      className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-cyan-300/40"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={authDisabled || !canSubmitEmail || loadingAction !== null}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-300/35 bg-cyan-400/20 px-4 py-2.5 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/28 disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    {loadingAction === 'email' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {submitLabel}
                  </button>
                </form>
              ) : (
                <div className="mt-4 space-y-3">
                  {!isLogin ? (
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium uppercase tracking-[0.14em] text-white/45">Full name</span>
                      <input
                        type="text"
                        value={fullName}
                        onChange={(event) => setFullName(event.target.value)}
                        placeholder="Enter your full name"
                        className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-cyan-300/40"
                      />
                    </label>
                  ) : null}

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium uppercase tracking-[0.14em] text-white/45">Mobile number</span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      placeholder="+91XXXXXXXXXX"
                      className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-cyan-300/40"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleSendOtp}
                    disabled={authDisabled || !canSendOtp || loadingAction !== null}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-300/35 bg-cyan-400/20 px-4 py-2.5 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/28 disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    {loadingAction === 'send-otp' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Send OTP
                  </button>

                  {otpSent ? (
                    <>
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium uppercase tracking-[0.14em] text-white/45">OTP code</span>
                        <input
                          type="text"
                          value={otpCode}
                          onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="Enter 6-digit OTP"
                          className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-cyan-300/40"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={handleVerifyOtp}
                        disabled={authDisabled || !canVerifyOtp || loadingAction !== null}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-300/35 bg-emerald-400/18 px-4 py-2.5 text-sm font-semibold text-emerald-100 transition hover:bg-emerald-400/26 disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        {loadingAction === 'verify-otp' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        Verify OTP and Continue
                      </button>
                    </>
                  ) : null}
                </div>
              )}
            </div>

            {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}
            {notice ? <p className="mt-3 text-sm text-emerald-200">{notice}</p> : null}

            <Link href={alternateLink} className="mt-6 inline-flex items-center gap-2 text-sm text-white/75 transition hover:text-cyan-100">
              <span>{alternateLabel}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>

            <p className="mt-3 flex items-center gap-2 text-xs text-white/40">
              <Lock className="h-3.5 w-3.5" />
              Secure authentication powered by Supabase Auth.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
