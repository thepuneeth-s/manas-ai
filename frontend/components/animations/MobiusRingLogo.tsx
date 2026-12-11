'use client';

import React, { useEffect, useRef } from 'react';
import { MobiusRingSwarm } from './mobiusRingLogic';

export default function MobiusRingLogo({ className = '' }: { className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const swarmRef = useRef<MobiusRingSwarm | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // Keep particle count moderate for smoother hero rendering.
    swarmRef.current = new MobiusRingSwarm(containerRef.current, 12000);

    return () => {
      if (swarmRef.current) {
        swarmRef.current.dispose();
      }
    };
  }, []);

  return (
    <div ref={containerRef} className={`relative overflow-hidden rounded-full isolate ${className}`}>
      {/* Canvas injected here */}
    </div>
  );
}
