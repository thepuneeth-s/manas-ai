'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/userStore';

type RequireAuthProps = {
  children: React.ReactNode;
};

export function RequireAuth({ children }: RequireAuthProps) {
  const router = useRouter();
  const pathname = usePathname();
  const setUserId = useUserStore((state) => state.setUserId);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setUserId(null);
      router.replace('/login');
      return;
    }

    let isMounted = true;

    const ensureSession = async () => {
      if (!supabase) return;
      const { data, error } = await supabase.auth.getSession();
      if (!isMounted) {
        return;
      }

      const user = data.session?.user;
      if (error || !user) {
        setUserId(null);
        const nextTarget = encodeURIComponent(pathname || '/home');
        router.replace(`/login?next=${nextTarget}`);
        return;
      }

      setUserId(user.email ?? user.phone ?? user.id);
      setIsCheckingSession(false);
    };

    ensureSession();

    const {
      data: { subscription },
    } = supabase!.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      if (!user) {
        setUserId(null);
        const nextTarget = encodeURIComponent(pathname || '/home');
        router.replace(`/login?next=${nextTarget}`);
        return;
      }

      setUserId(user.email ?? user.phone ?? user.id);
      setIsCheckingSession(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [pathname, router, setUserId]);

  if (isCheckingSession) {
    return (
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-6 text-sm text-white/70">
        Checking secure session...
      </div>
    );
  }

  return <>{children}</>;
}
