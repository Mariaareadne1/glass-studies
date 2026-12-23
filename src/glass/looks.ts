import { createStore } from '../state/persistence';

/**
 * Surface looks (V4 prototype). `liquid` is the original glass; the others
 * render shapes as solid acrylic tiles (see shadeTile in shaders.ts).
 * Only studies that opt in (Solar 01, Thermal 04) offer the switch.
 */
export type Look = 'liquid' | 'frosted' | 'reeded' | 'window';

export const LOOKS: { id: Look; label: string; hint: string }[] = [
  { id: 'frosted', label: 'Frosted tile', hint: 'Option A: evenly frosted acrylic, polished edge' },
  { id: 'reeded', label: 'Reeded tile', hint: 'Option B: vertical ribs slice what is behind' },
  { id: 'window', label: 'Clear window', hint: 'Option D: frosted tile with a polished window' },
  { id: 'liquid', label: 'Liquid (v3)', hint: 'The current liquid glass, for comparison' },
];

export const LOOK_INDEX: Record<Look, number> = { liquid: 0, frosted: 1, reeded: 2, window: 3 };

export const lookStore = createStore<Look>('look', 'frosted', (raw) => (raw === 'liquid' || raw === 'frosted' || raw === 'reeded' || raw === 'window' ? raw : null));

export const isTile = (l: Look): boolean => l !== 'liquid';
