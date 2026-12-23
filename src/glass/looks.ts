import { createStore } from '../state/persistence';

/**
 * Surface looks (V4 prototype). `liquid` is the original glass; the others
 * render shapes as solid acrylic tiles (see shadeTile in shaders.ts).
 * Only studies that opt in (Solar 01, Thermal 04) offer the switch.
 */
export type Look = 'ceramic' | 'block' | 'liquid' | 'frosted' | 'reeded' | 'window';

export const LOOKS: { id: Look; label: string; hint: string }[] = [
  { id: 'ceramic', label: 'Glazed ceramic', hint: 'Handmade glazed tiles on a tiled wall: the icon is glazed in' },
  { id: 'block', label: 'Glass block', hint: 'Pressed glass bricks: thick frame, stepped recess, moulded face' },
  { id: 'frosted', label: 'Frosted tile', hint: 'Option A: evenly frosted acrylic, polished edge' },
  { id: 'reeded', label: 'Reeded tile', hint: 'Option B: vertical ribs slice what is behind' },
  { id: 'window', label: 'Clear window', hint: 'Option D: frosted tile with a polished window' },
  { id: 'liquid', label: 'Liquid (v3)', hint: 'The current liquid glass, for comparison' },
];

export const LOOK_INDEX: Record<Look, number> = { liquid: 0, frosted: 1, reeded: 2, window: 3, block: 4, ceramic: 5 };

export const lookStore = createStore<Look>('look-v3', 'ceramic', (raw) => (raw === 'ceramic' || raw === 'block' || raw === 'liquid' || raw === 'frosted' || raw === 'reeded' || raw === 'window' ? raw : null));

/** Moulded face of a glass block. */
export type BlockPattern = 'wave' | 'diamond' | 'reeds' | 'clear';
export const BLOCK_PATTERNS: { id: BlockPattern; label: string }[] = [
  { id: 'wave', label: 'Wave' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'reeds', label: 'Reeds' },
  { id: 'clear', label: 'Clear' },
];
export const PATTERN_INDEX: Record<BlockPattern, number> = { wave: 0, diamond: 1, reeds: 2, clear: 3 };
export const patternStore = createStore<BlockPattern>('block-pattern', 'wave', (raw) => (raw === 'wave' || raw === 'diamond' || raw === 'reeds' || raw === 'clear' ? raw : null));

export const isTile = (l: Look): boolean => l !== 'liquid';
