'use client';

import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/userStore';

export function AuthSessionBridge() {
  const setUserId = useUserStore((state) => state.setUserId);

  useEffect(() => {
    if (!supabase) {
      setUserId(null);
      return;
    }

    let isMounted = true;

    const syncSession = async () => {
      if (!supabase) return;
      const { data, error } = await supabase.auth.getSession();
      if (!isMounted || error) {
        return;
      }

      const user = data.session?.user;
      setUserId(user ? (user.email ?? user.phone ?? user.id) : null);
    };

    syncSession();

    const {
      data: { subscription },
    } = supabase!.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      setUserId(user ? (user.email ?? user.phone ?? user.id) : null);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [setUserId]);

  return null;
}
