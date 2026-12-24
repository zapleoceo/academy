import { useEffect, useRef, useState } from 'react';

const DURATION_MS = 450;

/** Число досчитывает до нового значения. При запрете анимации меняется сразу. */
export function useCount(target: number): number {
  const [shown, setShown] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const from = current.current;
    if (from === target) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      current.current = target;
      setShown(target);
      return;
    }
    const startedAt = performance.now();
    let frame = 0;
    const tick = (now: number): void => {
      const part = Math.min(1, Math.max(0, (now - startedAt) / DURATION_MS));
      current.current = part === 1 ? target : Math.round(from + (target - from) * (1 - (1 - part) ** 3));
      setShown(current.current);
      if (part < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}
