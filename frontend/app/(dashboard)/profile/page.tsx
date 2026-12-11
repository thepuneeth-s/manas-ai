'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Mail, Phone, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Card } from '@/components/ui/card';
import { useUserStore } from '@/store/userStore';

type StoredProfile = {
  name?: string;
  plan?: string;
  phone?: string;
  email?: string;
  bio?: string;
  avatarUrl?: string;
};

export default function ProfilePage() {
  const router = useRouter();
  const userId = useUserStore((state) => state.userId);
  const isLoggedIn = Boolean(userId);
  const profileStorageKey = useMemo(() => `manas:profile:${userId ?? 'guest'}`, [userId]);
  const [profile, setProfile] = useState<StoredProfile>({});

  const handleBack = () => {
    if (window.history.length > 1) {
      router.back();
      return;
    }

    router.push('/home');
  };

  useEffect(() => {
    if (!isLoggedIn) {
      setProfile({});
      return;
    }

    try {
      const raw = window.localStorage.getItem(profileStorageKey);
      if (!raw) {
        setProfile({});
        return;
      }

      const parsed = JSON.parse(raw) as StoredProfile;
      setProfile(parsed);
    } catch {
      setProfile({});
    }
  }, [isLoggedIn, profileStorageKey]);

  const fallbackEmail = userId?.includes('@') ? userId : '';
  const displayName = profile.name || (userId?.includes('@') ? userId.split('@')[0] : userId) || 'User';
  const displayEmail = profile.email || fallbackEmail || 'Not available';
  const displayPhone = profile.phone || 'Not available';
  const displayPlan = profile.plan || 'Starter';
  const initials = displayName.trim().charAt(0).toUpperCase();

  return (
    <section className="mx-auto max-w-6xl px-6 py-12 lg:px-8">
      <button
        type="button"
        onClick={handleBack}
        className="group mb-4 inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-cyan-300/35 bg-[linear-gradient(135deg,rgba(6,182,212,0.16),rgba(14,116,144,0.12))] px-3.5 py-2 text-sm font-semibold text-cyan-100 shadow-[0_8px_22px_rgba(6,182,212,0.16)] transition hover:border-cyan-200/55 hover:bg-[linear-gradient(135deg,rgba(6,182,212,0.26),rgba(14,116,144,0.2))] hover:shadow-[0_10px_28px_rgba(6,182,212,0.24)]"
      >
        <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
        Back
      </button>
      <PageHeader title="Profile" description="View your account identity and contact details." />

      {!isLoggedIn ? (
        <Card className="mt-8 border-white/15 bg-gradient-to-br from-white/[0.08] to-white/[0.02] p-8">
          <p className="text-lg font-semibold text-white">Please login to view your profile details.</p>
          <div className="mt-4 flex items-center gap-3">
            <Link href="/login" className="rounded-xl border border-cyan-300/35 bg-cyan-400/18 px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/26">
              Login
            </Link>
            <Link href="/register" className="rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-white/85 transition hover:bg-white/10">
              Sign up
            </Link>
          </div>
        </Card>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <Card className="border-white/15 bg-gradient-to-br from-[#151d2b] to-[#101722] p-6 sm:p-8">
            <div className="relative inline-flex h-20 w-20 items-center justify-center">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1 rounded-full bg-[repeating-conic-gradient(from_0deg,rgba(56,189,248,0)_0deg,rgba(56,189,248,0.88)_12deg,rgba(56,189,248,0)_24deg)] opacity-75 blur-[1px] animate-[spin_4.2s_linear_infinite_reverse]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full bg-[conic-gradient(from_120deg,rgba(14,165,233,0.95),rgba(59,130,246,0.35),rgba(6,182,212,0.9),rgba(14,165,233,0.95))] animate-[spin_6.5s_linear_infinite]"
              />
              <span aria-hidden="true" className="pointer-events-none absolute inset-[3px] rounded-full bg-[#0f1622]" />

              {profile.avatarUrl ? (
                <Image src={profile.avatarUrl} alt="Profile avatar" width={64} height={64} unoptimized className="relative z-10 h-16 w-16 rounded-full object-cover" />
              ) : (
                <div className="relative z-10 inline-flex h-16 w-16 items-center justify-center rounded-full bg-white/85 text-2xl font-semibold text-black/80">{initials}</div>
              )}
            </div>

            <h2 className="mt-4 text-2xl font-semibold text-white">{displayName}</h2>
            <p className="text-sm text-white/60">{displayPlan}</p>

            <Link href="/settings" className="mt-5 inline-flex rounded-xl border border-cyan-300/35 bg-cyan-400/18 px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/26">
              Open Settings
            </Link>
          </Card>

          <Card className="border-white/15 bg-gradient-to-br from-[#111722] via-[#0f151f] to-[#0c1119] p-6 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200/80">User Details</p>

            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-xs uppercase tracking-[0.14em] text-white/45">Name</p>
                <p className="mt-1 text-lg font-semibold text-white">{displayName}</p>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-xs uppercase tracking-[0.14em] text-white/45">Email</p>
                <p className="mt-1 flex items-center gap-2 text-base text-white/90">
                  <Mail className="h-4 w-4 text-cyan-200/80" />
                  {displayEmail}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-xs uppercase tracking-[0.14em] text-white/45">Mobile Number</p>
                <p className="mt-1 flex items-center gap-2 text-base text-white/90">
                  <Phone className="h-4 w-4 text-cyan-200/80" />
                  {displayPhone}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-xs uppercase tracking-[0.14em] text-white/45">User ID</p>
                <p className="mt-1 flex items-center gap-2 text-base text-white/90">
                  <UserRound className="h-4 w-4 text-cyan-200/80" />
                  {userId}
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}
    </section>
  );
}
