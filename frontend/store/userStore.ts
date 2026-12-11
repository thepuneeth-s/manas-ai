import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type UserState = {
  userId: string | null;
  hasHydrated: boolean;
  setUserId: (userId: string | null) => void;
  setHasHydrated: (hasHydrated: boolean) => void;
};

export const useUserStore = create<UserState>()(
  persist(
    (set) => ({
      userId: null,
      hasHydrated: false,
      setUserId: (userId) => set({ userId }),
      setHasHydrated: (hasHydrated) => set({ hasHydrated }),
    }),
    {
      name: 'manas:user-store',
      partialize: (state) => ({ userId: state.userId }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
