'use client';

import React, { useEffect, useRef } from 'react';
import { ParticlesSwarm } from './mobius';

export default function MobiusLoop({ className = '' }: { className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const swarmRef = useRef<ParticlesSwarm | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // Initialize animation
    swarmRef.current = new ParticlesSwarm(containerRef.current, 15000);

    return () => {
      if (swarmRef.current) {
        swarmRef.current.dispose();
      }
    };
  }, []);

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden ${className}`}>
      {/* Canvas will be injected here */}
    </div>
  );
}
