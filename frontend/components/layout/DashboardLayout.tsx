import type { ReactNode } from 'react';

export function DashboardLayout({ children }: { children: ReactNode }) {
  return <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">{children}</div>;
}
