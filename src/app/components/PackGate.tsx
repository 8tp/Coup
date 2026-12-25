'use client';

import React from 'react';
import { useResourcePackStore } from '@/app/stores/resourcePackStore';

/**
 * Withholds the page body until resource-pack overrides finish loading, so
 * there is no flash of default assets before the pack takes effect.
 */
export function PackGate({ children }: { children: React.ReactNode }) {
  const packsReady = useResourcePackStore((s) => s.packsReady);
  if (!packsReady) return null;
  return children;
}
