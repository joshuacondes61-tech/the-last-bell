import type { GameSettings } from './types';

export function isMobileDevice(): boolean {
  return typeof navigator !== 'undefined' && (
    /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && typeof window !== 'undefined' &&
      window.matchMedia('(any-pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) <= 1024)
  );
}

/** Babylon hardware scaling is CSS pixels / scale, independent of device pixel ratio. */
export function renderScale(width: number, height: number, graphics: GameSettings['graphics'], mobile: boolean, emergency = false): number {
  const preset = { low: 2, medium: 1.4, high: 1, ultra: 0.85 }[graphics];
  if (!mobile && !emergency) return preset;
  const longSide = emergency ? 480 : graphics === 'low' ? 640 : graphics === 'medium' ? 800 : 1000;
  const budget = emergency ? 85000 : graphics === 'low' ? 160000 : graphics === 'medium' ? 260000 : 450000;
  // Use more of the existing pixel budget on small screens without raising its cap.
  const minimum=emergency?preset:graphics==='low'?1.55:graphics==='medium'?1.15:1;
  return Math.max(minimum, Math.max(width, height) / longSide, Math.sqrt(width * height / budget), emergency ? 1.8 : 1);
}
