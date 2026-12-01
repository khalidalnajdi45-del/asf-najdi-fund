'use client';
import type { ReactNode } from 'react';
import { vtPending } from '@/lib/vt';

/** Destination of a shared-element transition: takes the name only when we arrived from the matching card. */
export function VtHero({ k, children, className }: { k: string; children: ReactNode; className?: string }) {
  const named = vtPending() === k;
  return <div data-vt-hero={k} data-vt-named={named ? '' : undefined} className={className} style={named ? { viewTransitionName: 'vt-hero' } : undefined}>{children}</div>;
}
