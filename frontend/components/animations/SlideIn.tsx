import type { ReactNode } from 'react';

export function SlideIn({ children }: { children: ReactNode }) {
  return <div className="animate-in slide-in-from-bottom-4 duration-500">{children}</div>;
}
