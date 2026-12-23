import { useEffect, useState } from 'react';

const STEP_MS = 220;

const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Сколько будущих свечей уже показано; при отключённой анимации показывает все сразу. */
export function usePlayback(total: number, isPlaying: boolean) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!isPlaying || shown >= total) return;
    const timer = setTimeout(() => setShown(prefersReducedMotion() ? total : shown + 1), prefersReducedMotion() ? 0 : STEP_MS);
    return () => clearTimeout(timer);
  }, [isPlaying, shown, total]);
  return { shown, isFinished: shown >= total, showAll: () => setShown(total), rewind: () => setShown(0) };
}
