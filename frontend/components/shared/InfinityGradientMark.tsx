'use client';

import { useId } from 'react';
import { cn } from '@/lib/utils';

type Props = {
  className?: string;
};

export function InfinityGradientMark({ className }: Props) {
  const gradientId = useId();
  const glowId = useId();

  return (
    <svg
      viewBox="0 0 128 72"
      aria-hidden="true"
      className={cn('h-5 w-10', className)}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={gradientId} x1="8" y1="8" x2="120" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22d3ee">
            <animate attributeName="stop-color" values="#22d3ee;#38bdf8;#10b981;#22d3ee" dur="3.4s" repeatCount="indefinite" />
          </stop>
          <stop offset="45%" stopColor="#38bdf8">
            <animate attributeName="stop-color" values="#38bdf8;#0ea5e9;#22d3ee;#38bdf8" dur="3.4s" repeatCount="indefinite" />
          </stop>
          <stop offset="100%" stopColor="#1e3a8a">
            <animate attributeName="stop-color" values="#1e3a8a;#0ea5e9;#2563eb;#1e3a8a" dur="3.4s" repeatCount="indefinite" />
          </stop>
          <animateTransform attributeName="gradientTransform" type="rotate" from="0 64 36" to="360 64 36" dur="9s" repeatCount="indefinite" />
        </linearGradient>
        <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.8" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <path
        d="M45 55C35 64 22 72 13 57C4 42 3 17 10 8C17 -1 28 2 40 14L84 56C95 68 111 72 121 57C131 42 130 16 122 7C115 -2 103 2 91 14L71 35"
        stroke={`url(#${gradientId})`}
        strokeWidth="11"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.36"
        filter={`url(#${glowId})`}
      >
        <animate attributeName="opacity" values="0.2;0.42;0.2" dur="2.4s" repeatCount="indefinite" />
      </path>
      <path
        d="M45 55C35 64 22 72 13 57C4 42 3 17 10 8C17 -1 28 2 40 14L84 56C95 68 111 72 121 57C131 42 130 16 122 7C115 -2 103 2 91 14L71 35"
        stroke={`url(#${gradientId})`}
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <animate attributeName="stroke-dasharray" values="0 340;340 0;0 340" dur="4.6s" repeatCount="indefinite" />
      </path>
    </svg>
  );
}
