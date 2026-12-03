/** The walk's touch stick, kept apart from three.js so the page can show it without loading the 3D code. */
import { useEffect, useRef, type MutableRefObject } from 'react';

export interface WalkInput { x: number; y: number }

/** the on-screen stick for touch screens: drag the knob; it springs back when let go */
export function Joystick({ input }: { input: MutableRefObject<WalkInput> }) {
  const base = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = base.current!; let id: number | null = null;
    const set = (e: PointerEvent) => {
      const r = el.getBoundingClientRect(); const max = r.width / 2;
      let x = e.clientX - (r.left + max), y = e.clientY - (r.top + max); const d = Math.hypot(x, y);
      if (d > max) { x = (x / d) * max; y = (y / d) * max; }
      input.current = { x: x / max, y: y / max }; knob.current!.style.transform = `translate(${x}px, ${y}px)`;
    };
    const down = (e: PointerEvent) => { e.preventDefault(); e.stopPropagation(); id = e.pointerId; try { el.setPointerCapture(id); } catch { /* not a live pointer */ } set(e); };
    const move = (e: PointerEvent) => { if (e.pointerId === id) set(e); };
    const up = (e: PointerEvent) => { if (e.pointerId !== id) return; id = null; input.current = { x: 0, y: 0 }; knob.current!.style.transform = ''; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, [input]);
  return <div ref={base} className="walk__stick" aria-label="Walk: drag to move" role="slider" aria-valuetext="Drag to walk"><div ref={knob} className="walk__knob" /></div>;
}
