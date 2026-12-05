import { useEffect, useRef, useState } from 'react';

export function useCountUp(target, duration = 550, enabled = true) {
  const safeTarget = Number.isFinite(target) ? target : 0;
  const [display, setDisplay] = useState(safeTarget);
  const prevRef = useRef(safeTarget);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!enabled || prefersReduced) {
      prevRef.current = safeTarget;
      setDisplay(safeTarget);
      return undefined;
    }

    const startValue = prevRef.current;
    const delta = safeTarget - startValue;
    if (Math.abs(delta) < 0.0001) {
      setDisplay(safeTarget);
      return undefined;
    }

    let rafId = 0;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Ease out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(startValue + delta * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        prevRef.current = safeTarget;
        setDisplay(safeTarget);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [safeTarget, duration, enabled]);

  return display;
}
