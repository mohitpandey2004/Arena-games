import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';

/** Draws the scene at a capped frame rate (and not at all while the tab is hidden) so phones stay cool. */
export function FpsCap({ fps }: { fps: number }) {
  const advance = useThree((s) => s.advance);
  const setFrameloop = useThree((s) => s.setFrameloop);
  const get = useThree((s) => s.get);
  useEffect(() => {
    if (fps >= 60) return;
    setFrameloop('never');
    const base = get().clock.elapsedTime, t0 = performance.now();
    let raf = 0, last = 0;
    const gap = 1000 / fps - 3;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      if (t - last >= gap) { last = t; advance(base + (t - t0) / 1000); }
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); setFrameloop('always'); };
  }, [fps, advance, setFrameloop, get]);
  return null;
}
export const fpsFor = (q: 'high' | 'medium' | 'low') => (q === 'high' ? 60 : 30);
