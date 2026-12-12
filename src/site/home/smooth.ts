import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

/**
 * The home page's scrolling (2026-12-12): one Lenis instance turns the wheel's steps into one continuous, eased glide
 * (the way premium WebGL sites scroll), and one frame loop runs everything that follows the scroll, in order: Lenis
 * moves the page first, then each subscriber draws from the page's new position in the same frame, so nothing lags a
 * frame behind the scroll. Touch keeps the device's own momentum. With reduced motion there is no smoothing.
 *
 * `onSettle` reports when the visitor's own input has ended, with where the page will come to rest (Lenis's target, so
 * a settling move can flow straight out of the glide instead of waiting for it to stop).
 */
let lenis: Lenis | null = null;
let raf = 0;
let users = 0;
const subs = new Set<(t: number) => void>();

function loop(t: number) {
  lenis?.raf(t);
  subs.forEach((cb) => cb(t));
  raf = requestAnimationFrame(loop);
}
function ensureLoop() { if (!raf) raf = requestAnimationFrame(loop); }

/** start smooth scrolling for as long as the caller is mounted (returns the stop) */
export function startSmoothScroll() {
  users++;
  if (!lenis && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    lenis = new Lenis({
      lerp: 0.09, smoothWheel: true, syncTouch: false, wheelMultiplier: 0.95,
      // panels with their own scrolling (the menu, a product's own view) keep their native wheel
      prevent: (node) => !!(node.classList?.contains('side__panel') || node.classList?.contains('dtl') || node.hasAttribute?.('data-lenis-prevent')),
    });
  }
  ensureLoop();
  return () => {
    users--;
    if (users > 0) return;
    lenis?.destroy(); lenis = null;
    if (!subs.size) { cancelAnimationFrame(raf); raf = 0; }
  };
}

/** run cb on every frame, after the page has scrolled for that frame (returns the unsubscribe) */
export function onFrame(cb: (t: number) => void) {
  subs.add(cb); ensureLoop();
  return () => { subs.delete(cb); if (!subs.size && !lenis) { cancelAnimationFrame(raf); raf = 0; } };
}

export const smoothing = () => lenis;

// ------------------------------------------------------------------ eased moves of the page (settling, chapters)
let moving = false;
let stopNative: (() => void) | null = null;
const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

export function stopScroll() { moving = false; stopNative?.(); stopNative = null; }

/** move the page to y over ms, eased. Normally the visitor's own wheel, touch or keys take over at once; with `lock`
 *  (the hero's slides) nothing interrupts it */
export function scrollToY(y: number, ms = 900, ease: (u: number) => number = easeInOut, done?: () => void, opts: { lock?: boolean } = {}) {
  stopScroll();
  const max = document.documentElement.scrollHeight - innerHeight, y1 = Math.max(0, Math.min(max, y));
  if (Math.abs(y1 - window.scrollY) < 1) { done?.(); return; }
  moving = true;
  const listen = (stop: () => void) => {
    if (opts.lock) return () => {};
    addEventListener('wheel', stop, { passive: true }); addEventListener('touchstart', stop, { passive: true }); addEventListener('keydown', stop);
    return () => { removeEventListener('wheel', stop); removeEventListener('touchstart', stop); removeEventListener('keydown', stop); };
  };
  if (lenis) {
    let detach = () => {};
    lenis.scrollTo(y1, { duration: ms / 1000, easing: ease, force: true, lock: !!opts.lock, onComplete: () => { moving = false; detach(); done?.(); } });
    detach = listen(() => { moving = false; detach(); });
    stopNative = () => detach();
    return;
  }
  const y0 = window.scrollY, dy = y1 - y0, t0 = performance.now();
  let id = 0;
  const detach = listen(() => { cancelAnimationFrame(id); moving = false; detach(); });
  stopNative = () => { cancelAnimationFrame(id); detach(); };
  const step = (now: number) => {
    const u = Math.min(1, (now - t0) / ms);
    window.scrollTo(0, y0 + dy * ease(u));
    if (u < 1) id = requestAnimationFrame(step); else { moving = false; detach(); done?.(); }
  };
  id = requestAnimationFrame(step);
}

/** the page's position as drawn this frame (Lenis's exact, unrounded value while it glides) */
export const scrollPos = () => (lenis ? lenis.animatedScroll : window.scrollY);

/**
 * Tells one wheel gesture from the next, whatever the device: a mouse spun fast, a trackpad flick with its long fading
 * momentum tail, or a new push made while that tail is still fading. A gesture starts after a quiet gap, or when the
 * wheel suddenly pushes harder than the tail it interrupts.
 */
export function wheelGestures() {
  let last = 0, id = 0;
  const hist: number[] = [];
  return {
    /** the gesture this event belongs to (call once per wheel event) */
    of(e: WheelEvent) {
      const now = performance.now(), d = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1);
      const gap = now - last; last = now;
      const prev = hist.slice(-5); hist.push(d); if (hist.length > 10) hist.shift();
      let fresh = gap > 220;
      if (!fresh && prev.length >= 5) {
        const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
        fresh = d > Math.max(40, avg * 2.2) && prev[0] >= prev[prev.length - 1];   // a hard new push into a fading tail
      }
      if (fresh) { id++; hist.length = 0; hist.push(d); }
      return id;
    },
  };
}

/** stop any glide (Lenis's, or an eased move of ours), leaving the page where it is */
export function haltGlide() {
  stopScroll();
  if (lenis && lenis.isScrolling) lenis.scrollTo(window.scrollY, { immediate: true, force: true });
}

/** jump without easing (Lenis kept in step) */
export function jumpTo(y: number) {
  stopScroll();
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else window.scrollTo(0, y);
}

/** an eased move of ours is running (the visitor's own scrolling never counts) */
export const scrollTweening = () => moving;

/**
 * Calls cb(restY, dir) once the visitor's input has ended: the wheel quiet for 140 ms (restY: where Lenis's glide will
 * rest), or any other scrolling (touch momentum, keys, the scrollbar) quiet for 170 ms. Returns the unsubscribe.
 */
export function onSettle(cb: (restY: number, dir: number) => void) {
  let lastWheel = 0, lastY = window.scrollY, dir = 0, t = 0;
  const fire = () => { if (moving) return; cb(lenis ? lenis.targetScroll : window.scrollY, dir); };
  const onWheel = (e: WheelEvent) => { if (e.ctrlKey) return; lastWheel = performance.now(); if (e.deltaY) dir = Math.sign(e.deltaY); clearTimeout(t); t = window.setTimeout(fire, 140); };
  const onScroll = () => {
    const y = window.scrollY; if (y !== lastY) { if (performance.now() - lastWheel > 400) dir = Math.sign(y - lastY); lastY = y; }
    if (performance.now() - lastWheel < 400) return;                      // a wheel glide: the wheel's own timer decides
    clearTimeout(t); t = window.setTimeout(fire, 170);
  };
  addEventListener('wheel', onWheel, { passive: true }); addEventListener('scroll', onScroll, { passive: true });
  return () => { clearTimeout(t); removeEventListener('wheel', onWheel); removeEventListener('scroll', onScroll); };
}
