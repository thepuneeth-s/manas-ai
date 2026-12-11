import type { SVGProps } from 'react';
import { cn } from '@/lib/utils';

export function VoiceWaveIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 21 21"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('inline-block overflow-visible', className)}
      aria-hidden="true"
      {...props}
    >
      <rect className="voice-eq-bar voice-eq-bar-0" x="0" y="7.5" width="1" height="6" rx="0.5" ry="0.5" fill="currentColor" fillOpacity="1" />
      <rect className="voice-eq-bar voice-eq-bar-1" x="4" y="5.5" width="1" height="10" rx="0.5" ry="0.5" fill="currentColor" fillOpacity="1" />
      <rect className="voice-eq-bar voice-eq-bar-2" x="8" y="2.5" width="1" height="16" rx="0.5" ry="0.5" fill="currentColor" fillOpacity="1" />
      <rect className="voice-eq-bar voice-eq-bar-3" x="12" y="5.5" width="1" height="10" rx="0.5" ry="0.5" fill="currentColor" fillOpacity="1" />
      <rect className="voice-eq-bar voice-eq-bar-4" x="16" y="2.5" width="1" height="16" rx="0.5" ry="0.5" fill="currentColor" fillOpacity="1" />
      <rect className="voice-eq-bar voice-eq-bar-5" x="20" y="7.5" width="1" height="6" rx="0.5" ry="0.5" fill="currentColor" fillOpacity="1" />
    </svg>
  );
}
