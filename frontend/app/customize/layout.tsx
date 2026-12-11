'use client';

import { RequireAuth } from '@/components/auth/RequireAuth';

export default function CustomizeLayout({ children }: { children: React.ReactNode }) {
  return <RequireAuth>{children}</RequireAuth>;
}
