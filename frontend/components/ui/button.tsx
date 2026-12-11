import { cn } from '@/lib/utils';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: 'default' | 'secondary';
};

export function Button({ className, variant = 'default', children, ...props }: ButtonProps) {
  const variantClass = variant === 'default'
    ? 'bg-white text-slate-950 hover:bg-white/90'
    : 'bg-white/5 text-white border border-white/10 hover:bg-white/10';

  return (
    <button
      className={cn(
        'inline-flex items-center justify-center rounded-full px-4 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-cyan-400/60',
        variantClass,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
