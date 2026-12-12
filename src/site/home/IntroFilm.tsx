import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FILMS, type Cue } from '../content';
import { haltGlide, onFrame, scrollToY, scrollTweening, smoothing, wheelGestures } from './smooth';

/**
 * The home hero (2026-12-12). The page really scrolls through it: the hero is three screens tall and its stage stays
 * pinned while the page moves, so the scrollbar moves with every chapter. Each chapter is a solid panel with a sharp,
 * diagonal edge (pure black with the words on the left, brand yellow with the words on the right) beside the chapter's
 * film. Scrolling drives the change: the panel slides across (changing colour as it crosses a line in the middle of the
 * screen), the next film is revealed behind it, and the words ride on it, rising out and in word by word. When the
 * first or second film ends the page moves on by itself; the last film holds on its closing lockup (nothing leaves it
 * but the visitor's own hand). Labels pin to what they name inside the film; statements play as captions on the film.
 * One pause control. Phones stack the film over the panel and cross-fade.
 *
 * The scroll is the visitor's: their wheel, trackpad, finger or keys set where the page goes and nothing pulls it back or
 * pushes it on; the page follows at a steady, capped pace (about a second for a slide's change), so the black-to-yellow
 * crossing always plays out where it can be seen, however fast the gesture. One gesture reaches at most the next slide,
 * and (2026-12-12) a slide holds once the page has come to it: a gesture made while a change still runs can finish it or
 * take it back but never go past it, and a new gesture only moves on once the page has rested on the slide a moment
 * (a beat between the films; about a second and a half on the last film before the page leaves for the range). A
 * trackpad's fading momentum never counts as a new gesture. The gesture that leaves the slides stops on the range below
 * them; from below, a gesture running up stops on the range too, and the next one goes up onto the last film.
 * The scrollbar moves with every slide.
 *
 * Smoothness: the page glides (Lenis, smooth.ts) and every moving part is drawn from the page's position in the same
 * frame; the films never move (each is masked by a clip that runs inside the panel, so the picture is never resampled);
 * the panel's shapes are exact polygons (anti-aliased, no clip masks); nothing reads layout while the page moves.
 */
type Anchors = { fps: number; frames: Record<string, Record<string, [number, number, number]>> };
type Label = Extract<Cue, { kind: 'label' }>;
type Side = 'a' | 'b';
type Pt = [number, number];
type Geo = { stack: boolean; w: number; h: number; top: number; bot: number; D: number; W: number; E: Pt[]; minE: number; maxE: number; col: number; g: number };

const N = FILMS.length, LAST = N - 1;
const sideOf = (i: number): Side => (i % 2 ? 'b' : 'a');
/** each chapter's panel: pure black when the words are on the left, brand yellow when they are on the right */
const PANEL = FILMS.map((_, i) => (sideOf(i) === 'a' ? 'black' : 'yellow'));
const FILL = { black: '#000000', yellow: '#fcd301' } as const;
/** the hero's scroll: the fastest it moves (screens a second, so a slide's change always takes about a second) and its spring */
const VMAX = 1.0, SPRING = 55;
/** how long the page must rest on a slide before a new gesture may move it on (ms): a beat between the films (so a
 *  second flick or a trackpad's momentum never skips a slide), longer on the last film before the page leaves it */
const HOLD_MS = 380, LAST_HOLD_MS = 1800;
/** within this much of a slide (fraction of a screen) the page counts as resting on it */
const LANDED = 0.03;
/** a gesture held back gives a little all the same (a rubber band, never dead input): the page leans this far towards
 *  where the visitor pushes (at the last film, a sliver of the screen below shows) and springs back when they let go;
 *  the hold's clock keeps running through it (NEAR: still counts as resting on the slide) */
const BAND = 0.07, NEAR = 0.1;
/** the rubber band's give for a push of x px (iOS's curve: hard to pull far) */
const give = (x: number, d: number) => (1 - 1 / ((x * 0.55) / d + 1)) * d;
/** where each film starts (s): film 2 skips its first two seconds hanging over the roofs and starts on its way down to the site */
const START: Record<string, number> = { s1: 0, s2: 2.0, s3: 0 };
/** where each shot's subject sits across the frame (0..1), from the film's cut times; the crop changes only on a cut */
const FOCUS: Record<string, [number, number][]> = {
  s1: [[0, 0.6], [4.6, 0.5], [9.0, 0.56], [13.4, 0.5]],
  s2: [[0, 0.5], [4.6, 0.45], [8.4, 0.5], [11.7, 0.5], [15.5, 0.5]],
  s3: [[0, 0.45], [4.0, 0.45], [8.0, 0.5], [11.6, 0.45], [15.17, 0.5], [19.0, 0.47]],
};

const prefersReduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
const easeIO = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const easeOut = (u: number) => 1 - Math.pow(1 - u, 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const shift = (pts: Pt[], dx: number): Pt[] => pts.map(([x, y]) => [x + dx, y]);
const svgPts = (pts: Pt[]) => (pts.length < 3 ? '' : pts.map(([x, y]) => `${(x * 1000).toFixed(2)},${(y * 1000).toFixed(2)}`).join(' '));
/** keep the part of a polygon where f(x, y) <= 0 (one straight cut, Sutherland-Hodgman) */
function cut(poly: Pt[], f: (p: Pt) => number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
    if (fa <= 0) out.push(a);
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
/** phones: the film takes what the words leave (about 340 px) */
const stackFilm = (h: number) => Math.min(0.62, Math.max(0.48, 1 - 340 / h));

/** the panel's edge, top to bottom (x as a fraction of the width at height y): one straight blade, leaning as the logo's split does */
const edgePts = (top: number, bot: number): Pt[] => [[top, 0], [bot, 1]];
const edgeAt = (E: Pt[], y: number) => E[0][0] + (E[1][0] - E[0][0]) * y;
function geoFor(w: number, h: number): Geo {
  const stack = w < 900 || w / h < 1.15;
  const wide = w >= 1280;
  const top = wide ? 0.47 : 0.53, bot = wide ? 0.33 : 0.39;
  const E = edgePts(top, bot), minE = Math.min(top, bot), maxE = Math.max(top, bot);
  const D = 1 - top - bot;                                  // how much further right the edge sits in the second layout
  const W = Math.max(maxE, 1 - D - minE) + 0.06;            // the panel's width: its far edge is always off screen
  const g = Math.min(64, Math.max(20, w * 0.04)), gap = 0.035 * w;
  // the words' column: as wide as the panel is wherever the block stands, in both layouts
  let col = 600;
  for (let y = 0.27; y <= 0.76; y += 0.01) col = Math.min(col, edgeAt(E, y) * w - g - gap, (1 - D - edgeAt(E, y)) * w - g - gap);
  return { stack, w, h, top, bot, D, W, E, minE, maxE, col: Math.round(Math.max(280, col)), g };
}
const offFor = (s: Side, g: Geo) => (s === 'a' ? 0 : g.D + g.W);
const offEnter = (g: Geo) => -(g.maxE + 0.04);              // before the entrance: the panel wholly off to the left
/** the film's box: the part of the screen its side leaves for the picture (px) */
function filmBox(g: Geo, s: Side) {
  if (g.stack) return { left: 0, width: g.w, top: 0, height: g.h * (stackFilm(g.h) + 0.04) };   // reaching under the panel's edge
  return s === 'a' ? { left: g.minE * g.w, width: (1 - g.minE) * g.w, top: 0, height: g.h } : { left: 0, width: (g.maxE + g.D) * g.w, top: 0, height: g.h };
}
const targetX = (g: Geo, s: Side) => (g.stack ? g.w / 2 : s === 'a' ? ((edgeAt(g.E, 0.5) + 1) / 2) * g.w : ((edgeAt(g.E, 0.5) + g.D) / 2) * g.w);
// ------------------------------------------------------------------ the panel's shapes (0..1 both ways; the SVG stretches them)
const bandAt = (g: Geo, off: number): Pt[] => [...shift(g.E, off), ...shift(g.E, off - g.W).reverse()];
/** a shard of the opposite colour on the edge that faces the film, as in the logo: a yellow blade on the black panel by
 *  its leading edge, widening to the foot; a black one on the yellow panel by its trailing edge, widening to the top */
const shardAAt = (g: Geo, off: number): Pt[] => { const E = shift(g.E, off); return [E[0], E[1], [E[1][0] - 0.016, 1]]; };
const shardBAt = (g: Geo, off: number): Pt[] => { const T = shift(g.E, off - g.W); return [T[0], [T[0][0] + 0.016, 0], T[1]]; };
/** the colour line in the middle of the screen: black left of it, yellow right of it (> 0 on the yellow side) */
const gateF = (g: Geo) => ([x, y]: Pt) => x - edgeAt(g.E, y) - g.D / 2;
/** phones: the panel fills the bottom, its top edge a blade too */
const stackEdge = (h: number): Pt[] => { const f = stackFilm(h); return [[0, f - 0.035], [1, f + 0.03]]; };
function pickVariant() {
  const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (w / h < 0.82) return 'portrait';
  // the film is shown about as tall as the screen: anything but a small screen gets the full-resolution cut
  return h * dpr > 700 || w * dpr > 1300 ? '1080' : '720';
}
/** the header follows what is under its logo (html[data-stage]: 'a' the black panel, 'b' the film) */
const setStage = (s: Side) => { if (document.documentElement.dataset.stage !== s) document.documentElement.dataset.stage = s; };
/** the headline as words, each in a mask so it can rise; the `mark` words take the accent */
function wordsOf(f: (typeof FILMS)[number]) {
  const words = f.headline.split(' '), marked = new Set<number>();
  if (f.mark) { const m = f.mark.split(' '); for (let i = 0; i + m.length <= words.length; i++) if (m.every((w, k) => words[i + k] === w)) m.forEach((_, k) => marked.add(i + k)); }
  return words.map((w, i) => ({ w, mark: marked.has(i) }));
}

export function IntroFilm({ next }: { next: string }) {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const poly = useRef<{ black: SVGPolygonElement | null; yellow: SVGPolygonElement | null; sa: SVGPolygonElement | null; sb: SVGPolygonElement | null }>({ black: null, yellow: null, sa: null, sb: null });
  const rail = useRef<HTMLDivElement>(null);
  const wraps = useRef<(HTMLDivElement | null)[]>([]);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const blocks = useRef<(HTMLDivElement | null)[]>([]);
  const spans = useRef<HTMLElement[][]>([]);
  const tags = useRef<Record<string, HTMLDivElement | null>>({});
  const bar = useRef<HTMLSpanElement>(null);
  const anchors = useRef<(Anchors | null)[]>([]);
  const [geo, setGeo] = useState<Geo>(() => geoFor(document.documentElement.clientWidth, window.innerHeight));
  const geoRef = useRef(geo); geoRef.current = geo;
  const metrics = useRef({ top: 0, vh: window.innerHeight, dpr: Math.min(2, window.devicePixelRatio || 1) });
  const [variant] = useState(pickVariant);
  const [reduced] = useState(prefersReduced);
  const [active, setActive] = useState(0);             // the chapter whose film plays (nearest to the scroll)
  const activeRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const mayPlay = useRef(!reduced);                    // reduced motion: only once the visitor presses play
  const blocked = useRef(false);
  const userPaused = useRef(false);
  const [cap, setCap] = useState<string | null>(null);  // the statement playing as a caption
  const capRef = useRef<string | null>(null);
  const [lock, setLock] = useState(false);              // the last film's closing lockup
  const lockRef = useRef(false);
  const framed = useRef<string[]>([]);
  const portrait = variant === 'portrait';
  const pv = portrait ? '-portrait' : '';
  const words = useMemo(() => FILMS.map(wordsOf), []);
  const labels = useMemo(() => FILMS.map((f) => f.cues.filter((c): c is Label => c.kind === 'label')), []);
  // statements become captions on the film (not those that are the chapter's headline already)
  const statements = useMemo(() => FILMS.map((f) => f.cues.filter((c): c is Extract<Cue, { kind: 'statement' }> => c.kind === 'statement' && c.text !== f.headline)), []);
  const lockAt = useMemo(() => FILMS.map((f) => f.cues.find((c) => c.kind === 'lockup')?.from ?? Infinity), []);
  const ps = useRef(0);                                 // the scroll's progress through the chapters (0..LAST)
  const entr = useRef<{ t0: number; u: number }>({ t0: -1, u: reduced ? 1 : 0 });

  /** where the hero is on the page and how tall a screen is: read once, not while the page moves */
  const measure = useCallback(() => {
    const R = root.current, St = stage.current; if (!R || !St) return;
    metrics.current = { top: R.getBoundingClientRect().top + window.scrollY, vh: St.clientHeight || window.innerHeight, dpr: Math.min(2, window.devicePixelRatio || 1) };
  }, []);
  useEffect(() => {
    measure();
    const ro = new ResizeObserver(() => { const r = stage.current?.getBoundingClientRect(); if (r) setGeo(geoFor(r.width, r.height)); measure(); });
    if (stage.current) ro.observe(stage.current);
    addEventListener('load', measure);
    return () => { ro.disconnect(); removeEventListener('load', measure); };
  }, [measure]);
  useEffect(() => {
    FILMS.forEach((f, i) => { fetch(`/films/${f.id}${pv}-anchors.json`).then((r) => (r.ok ? r.json() : null)).then((j) => { anchors.current[i] = j; }).catch(() => {}); });
  }, [pv]);
  useEffect(() => () => { delete document.documentElement.dataset.stage; }, []);
  // each headline's word spans, found once
  useEffect(() => { spans.current = blocks.current.map((b) => (b ? Array.from(b.querySelectorAll<HTMLElement>('.hro__w > span')) : [])); }, [geo]);
  // the entrance: the film first, then the panel sweeps in from the left carrying the headline (after the loader)
  useEffect(() => {
    if (reduced || geoRef.current.stack) { entr.current.u = 1; return; }
    const t = window.setTimeout(() => { entr.current.t0 = performance.now(); }, document.querySelector('.loader') ? 1500 : 300);
    return () => clearTimeout(t);
  }, [reduced]);

  /** frame film i on its current shot's subject (object-position in whole px, kept inside the picture) */
  const frameFilm = useCallback((i: number, t: number) => {
    const v = videos.current[i]; if (!v) return;
    const g = geoRef.current, s = g.stack ? 'a' : sideOf(i), box = filmBox(g, s);
    const vw = v.videoWidth || (portrait ? 720 : 1920), vh = v.videoHeight || (portrait ? 1280 : 1080);
    const k = Math.max(box.width / vw, box.height / vh), dw = vw * k;
    let f = 0.5; for (const [at, x] of FOCUS[FILMS[i].id]) if (t >= at - 0.02) f = x;
    const x = Math.round(Math.min(0, Math.max(box.width - dw, targetX(g, s) - box.left - f * dw)));
    const pos = `${x}px 50%`;
    if (framed.current[i] !== pos) { framed.current[i] = pos; v.style.objectPosition = pos; }
  }, [portrait]);
  useEffect(() => { FILMS.forEach((_, i) => frameFilm(i, videos.current[i]?.currentTime ?? 0)); }, [geo, frameFilm]);
  // frame-accurate crops: each film re-frames on the frame its cut lands on
  useEffect(() => {
    const ids: number[] = [];
    videos.current.forEach((v, i) => {
      if (!v || !('requestVideoFrameCallback' in v)) return;
      const rv = v as HTMLVideoElement & { requestVideoFrameCallback: (cb: (n: number, m: { mediaTime: number }) => void) => number };
      const cb = (_: number, m: { mediaTime: number }) => { frameFilm(i, m.mediaTime); ids[i] = rv.requestVideoFrameCallback(cb); };
      ids[i] = rv.requestVideoFrameCallback(cb);
    });
    return () => videos.current.forEach((v, i) => { const c = (v as unknown as { cancelVideoFrameCallback?: (n: number) => void })?.cancelVideoFrameCallback; if (v && c && ids[i] !== undefined) c.call(v, ids[i]); });
  }, [frameFilm]);

  // ---- the hero's own scroll, in the visitor's hands. Their wheel, trackpad, finger or keys set where the page should
  // be; the page follows on a critically damped spring capped at about one slide a second, so the change between slides
  // always plays out where it can be seen, however fast the gesture, and nothing pulls back or pushes on by itself.
  // One gesture reaches at most the next slide either way. The page is set in whole device pixels, so the pinned stage
  // never jitters.
  const phys = useRef({ on: false, pos: 0, target: 0, vel: 0, set: NaN });
  /** the slide the page last came to rest on (0..N, N being the range just below the slides; -1 between) and since when */
  const resting = useRef({ k: -1, t: 0 });
  /** aim the page at y (px), kept between the first slide and the products' top */
  const aim = useCallback((y: number) => {
    const ph = phys.current, { top, vh } = metrics.current;
    if (!ph.on) { ph.on = true; ph.pos = window.scrollY; ph.vel = 0; ph.set = NaN; haltGlide(); }
    ph.target = Math.min(top + N * vh, Math.max(top, y));
  }, []);
  /** the page moves on to chapter i at the hero's own pace (the last film is never left but by the visitor) */
  const toChapter = useCallback((i: number) => {
    const { top, vh } = metrics.current;
    if (i <= LAST) aim(top + i * vh);
  }, [aim]);

  useEffect(() => {
    const gestures = wheelGestures();
    let gid: number | string = -1, owned = false, lo = 0, hi = N, held = false, pushed = 0, back = 0;
    const menuOpen = () => !!document.querySelector('.side.is-open');
    /** where the hero is heading: its target while it moves, else where the page is */
    const heading = () => (phys.current.on ? phys.current.target : window.scrollY);
    /** where the page is (a) and where it is heading (b), in slides */
    const where = () => { const { top, vh } = metrics.current, ph = phys.current; return { a: ((ph.on ? ph.pos : window.scrollY) - top) / vh, b: (heading() - top) / vh }; };
    /**
     * A new gesture: how far it may take the page. From a slide the page rests on, one slide either way, but only once
     * it has rested there long enough (the hold); a gesture begun sooner moves nothing, to its very end, so a second
     * flick or a trackpad's fading momentum never carries the page past a slide it has just come to. Between two slides
     * (a change still running, or left there by the hand) it may finish the change or take it back, never go past it.
     */
    const startGesture = (id: number | string, dir: number) => {
      gid = id; owned = true;
      const { a, b } = where(), k = Math.round(b);
      held = false; pushed = 0;
      if (Math.abs(a - k) < NEAR && Math.abs(b - k) < NEAR) {
        const hold = k === LAST && dir > 0 ? LAST_HOLD_MS : HOLD_MS;
        held = resting.current.k !== k || performance.now() - resting.current.t < hold;
        lo = held ? k : Math.max(0, k - 1); hi = held ? k : Math.min(N, k + 1);
      } else {
        lo = Math.max(0, Math.floor(Math.min(a, b) + LANDED)); hi = Math.min(N, Math.ceil(Math.max(a, b) - LANDED));
      }
    };
    const limit = (y: number) => { const { top, vh } = metrics.current; return Math.min(top + hi * vh, Math.max(top + lo * vh, y)); };
    /** is this move for the slides? (a gesture they took stays theirs to its end; else: in them, or running up into
     *  them from below) */
    const ours = (dir: number, nextY: number, id: number | string) => {
      if (owned && id === gid) return true;
      const { top, vh } = metrics.current, after = top + N * vh, y = window.scrollY;
      if (phys.current.on || y < after - 1) return true;
      return dir < 0 && nextY < after;
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || menuOpen()) return;
      const dPx = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1);
      const id = gestures.of(e), dir = Math.sign(dPx); if (!dir) return;
      if (id !== gid) owned = false;
      const L = smoothing();
      if (!ours(dir, (L ? L.targetScroll : window.scrollY) + dPx, id)) return;   // the page beyond the slides: the usual glide
      e.preventDefault(); e.stopImmediatePropagation();                         // neither the page nor Lenis moves on its own
      if (id !== gid || !owned) startGesture(id, dir);
      // a mouse wheel turns in notches (whole steps of 100 or 120): a little more per notch; a trackpad about 1:1
      const notch = e.deltaMode !== 0 || (Math.abs(dPx) >= 50 && (Math.abs(dPx) % 100 < 0.01 || Math.abs(dPx) % 120 < 0.01));
      if (held) { lean(dPx * (notch ? 1.6 : 1.1)); return; }
      aim(limit(heading() + dPx * (notch ? 1.6 : 1.1)));
    };
    /** a held gesture: the page leans a little the way it is pushed, and springs back once the pushing stops */
    const lean = (d: number) => {
      const { top, vh } = metrics.current;
      pushed += d;
      aim(top + lo * vh + Math.sign(pushed) * give(Math.abs(pushed), BAND * vh));
      clearTimeout(back); back = window.setTimeout(() => { if (held) aim(top + lo * vh); }, 160);
    };
    // touch: the page follows the finger at the same pace; on lifting, a little of the swipe's speed carries on
    const T = { state: 'idle' as 'idle' | 'undecided' | 'free' | 'ours', y0: 0, base: 0, samples: [] as [number, number][] };
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || menuOpen()) { T.state = 'free'; return; }
      T.state = 'undecided'; T.y0 = e.touches[0].clientY; T.samples = [[performance.now(), T.y0]];
    };
    const onTouchMove = (e: TouchEvent) => {
      if (T.state === 'free' || T.state === 'idle') return;
      const y = e.touches[0]?.clientY ?? T.y0, dy = T.y0 - y;
      if (T.state === 'undecided') {
        if (Math.abs(dy) < 6) return;
        const id = `t${performance.now()}`;
        if (!ours(Math.sign(dy), window.scrollY + dy, id)) { T.state = 'free'; return; }
        T.state = 'ours'; startGesture(id, Math.sign(dy)); T.base = heading();
      }
      e.preventDefault();
      if (held) { const { top, vh } = metrics.current; aim(top + lo * vh + Math.sign(dy) * give(Math.abs(dy), BAND * vh)); }
      else aim(limit(T.base + dy));
      T.samples.push([performance.now(), y]); if (T.samples.length > 6) T.samples.shift();
    };
    const onTouchEnd = () => {
      if (T.state === 'ours') {
        const S = T.samples, a0 = S[0], b0 = S[S.length - 1], v = a0 && b0 && b0[0] > a0[0] ? (a0[1] - b0[1]) / (b0[0] - a0[0]) : 0;   // px/ms
        if (held) { const { top, vh } = metrics.current; aim(top + lo * vh); }
        else aim(limit(heading() + v * 180));
      }
      T.state = 'idle';
    };
    // keys: one slide a press, from where the page is (a press while a change runs finishes it, never skips a slide)
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || menuOpen()) return;
      const el = e.target as HTMLElement;
      if (el.closest?.('input, textarea, select, [contenteditable], .side')) return;
      const down = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey && !el.closest?.('button, a'));
      const up = e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey && !el.closest?.('button, a'));
      const dir = down ? 1 : up ? -1 : 0; if (!dir) return;
      if (!ours(dir, window.scrollY + dir * innerHeight, `k${performance.now()}`)) return;
      e.preventDefault();
      if (e.repeat) return;
      const { top, vh } = metrics.current, { a } = where(), k0 = Math.round(a);
      const k = Math.abs(a - k0) < LANDED ? k0 + dir : dir > 0 ? Math.ceil(a) : Math.floor(a);
      owned = false;
      aim(top + Math.min(N, Math.max(0, k)) * vh);
    };
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    window.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    window.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    window.addEventListener('touchend', onTouchEnd, { capture: true, passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: true });
    window.addEventListener('keydown', onKey, { capture: true });
    return () => {
      clearTimeout(back);
      window.removeEventListener('wheel', onWheel, { capture: true }); window.removeEventListener('touchstart', onTouchStart, { capture: true });
      window.removeEventListener('touchmove', onTouchMove, { capture: true }); window.removeEventListener('touchend', onTouchEnd, { capture: true });
      window.removeEventListener('touchcancel', onTouchEnd, { capture: true }); window.removeEventListener('keydown', onKey, { capture: true });
    };
  }, [aim]);

  const play = useCallback((v: HTMLVideoElement) => { v.play().then(() => { blocked.current = false; }).catch(() => { blocked.current = true; }); }, []);

  // one frame loop, run right after the page has scrolled for the frame: the scroll's progress drives the panel, its
  // colour, the films' reveal, the words and the labels
  useEffect(() => {
    let t0 = performance.now(), lastTheme = '', lastOff = NaN, lastStack = '';
    const vis: boolean[] = [], clips: string[] = [], blockV: number[] = [];
    return onFrame((now) => {
      const dt = Math.min(0.1, (now - t0) / 1000); t0 = now;
      const g = geoRef.current, R = root.current, St = stage.current; if (!R || !St) return;
      const { top, vh: H, dpr } = metrics.current;
      // the hero's own scroll: the page follows its target on a damped spring capped at VMAX screens a second
      const ph = phys.current;
      if (ph.on) {
        if (Number.isFinite(ph.set) && Math.abs(window.scrollY - ph.set) > 2) { ph.on = false; ph.vel = 0; ph.set = NaN; }   // moved by something else (the scrollbar): let go
        else {
          const vmax = VMAX * H, x = ph.target - ph.pos, side0 = Math.sign(x);
          ph.vel = Math.max(-vmax, Math.min(vmax, ph.vel + (SPRING * x - 2 * Math.sqrt(SPRING) * ph.vel) * dt));
          ph.pos += ph.vel * dt;
          if (Math.sign(ph.target - ph.pos) !== side0 || (Math.abs(ph.target - ph.pos) < 0.3 && Math.abs(ph.vel) < 6)) { ph.pos = ph.target; ph.vel = 0; ph.on = false; }
          const yy = Math.round(ph.pos * dpr) / dpr;
          if (yy !== ph.set) { window.scrollTo(0, yy); ph.set = yy; }
          if (!ph.on) ph.set = NaN;
        }
      }
      const Ls = smoothing(), sNow = ph.on ? ph.pos : Ls && Ls.isScrolling === 'smooth' ? Ls.animatedScroll : window.scrollY;
      // ---- the slide the page rests on, and since when (the hold before a new gesture may move it on)
      {
        const a = (sNow - top) / H, kk = Math.round(a);
        const landed = kk >= 0 && kk <= N && Math.abs(a - kk) < NEAR && (!ph.on || Math.abs((ph.target - top) / H - kk) < NEAR);
        if (landed) { if (resting.current.k !== kk) resting.current = { k: kk, t: now }; }
        else if (resting.current.k !== -1) resting.current = { k: -1, t: now };
      }
      const pRaw = Math.min(LAST, Math.max(0, (sNow - top) / H));
      // the page's glide is already smooth: follow it exactly; only a sudden jump (keys, the scrollbar) is eased
      if (!reduced && Math.abs(pRaw - ps.current) > 0.2) ps.current += (pRaw - ps.current) * (1 - Math.exp(-dt * 12));
      else ps.current = pRaw;
      const p = ps.current, k = Math.min(LAST - 1, Math.floor(p)), u = p - k;
      const t = reduced ? (u < 0.5 ? 0 : 1) : easeIO(clamp01((u - 0.06) / 0.88));
      const E = entr.current;
      if (E.u < 1 && E.t0 >= 0) E.u = clamp01((now - E.t0) / 1250);
      // ---- the panel and the words riding on it
      if (!g.stack) {
        let off = lerp(offFor(sideOf(k), g), offFor(sideOf(k + 1), g), t);
        if (E.u < 1) off = lerp(offEnter(g), off, easeIO(E.u));
        if (off !== lastOff) {
          lastOff = off;
          const f = gateF(g), P = poly.current, band = bandAt(g, off);
          P.black?.setAttribute('points', svgPts(cut(band, f)));
          P.yellow?.setAttribute('points', svgPts(cut(band, (q) => -f(q))));
          P.sa?.setAttribute('points', svgPts(cut(shardAAt(g, off), f)));
          P.sb?.setAttribute('points', svgPts(cut(shardBAt(g, off), (q) => -f(q))));
          if (rail.current) rail.current.style.transform = `translate3d(${(Math.round(off * g.w * dpr) / dpr).toFixed(2)}px, 0, 0)`;
          // ---- the films stay where they are: each is clipped to its own side of a line that runs inside the panel
          const xm = Math.round((off + (g.maxE - g.W + g.minE) / 2) * g.w * dpr) / dpr;
          FILMS.forEach((_, j) => {
            const wr = wraps.current[j]; if (!wr) return;
            const cp = sideOf(j) === 'a' ? `inset(0 0 0 ${Math.max(0, xm).toFixed(2)}px)` : `inset(0 ${Math.max(0, g.w - xm).toFixed(2)}px 0 0)`;
            if (clips[j] !== cp) { clips[j] = cp; wr.style.clipPath = cp; }
          });
        }
        // the pictures themselves never move or scale: rock still while the panel crosses them
        FILMS.forEach((_, j) => {
          const wr = wraps.current[j]; if (!wr) return;
          const on = Math.abs(p - j) < 0.999 || (j === 0 && E.u < 1);
          if (vis[j] !== on) { vis[j] = on; wr.style.visibility = on ? 'visible' : 'hidden'; }
        });
      } else if (`${k}|${t}` !== lastStack) {
        lastStack = `${k}|${t}`;                                              // which pair of chapters, and how far
        // phones: the next film fades in over the one before; the panel's colour wipes across from the left
        FILMS.forEach((_, j) => {
          const wr = wraps.current[j]; if (!wr) return;
          const on = Math.abs(p - j) < 0.999;
          if (vis[j] !== on) { vis[j] = on; wr.style.visibility = on ? 'visible' : 'hidden'; }
          wr.style.opacity = j === k + 1 ? t.toFixed(3) : '1';
        });
        const P = poly.current, panel: Pt[] = [...stackEdge(g.h), [1, 1.2], [0, 1.2]], sx = lerp(-0.25, 1.25, t);
        const wipe = ([x, y]: Pt) => x - (sx + 0.12 - 0.2 * y);                  // > 0: right of the wipe
        P.black?.setAttribute('points', svgPts(cut(panel, wipe)));                // left of the wipe
        P.yellow?.setAttribute('points', svgPts(cut(panel, (q) => -wipe(q))));   // right of it
        P.black?.setAttribute('fill', FILL[PANEL[k + 1] as keyof typeof FILL]);  // left of the wipe: the chapter arriving
        P.yellow?.setAttribute('fill', FILL[PANEL[k] as keyof typeof FILL]);
      }
      // ---- the words: the chapter leaving rises out word by word, the one arriving rises in
      FILMS.forEach((_, j) => {
        const b = blocks.current[j]; if (!b) return;
        let v = j < k ? -1 : j > k + 1 ? 1 : j === k ? -clamp01(u / 0.34) : 1 - clamp01((u - 0.6) / 0.36);
        if (reduced) v = j === Math.round(p) ? 0 : j < Math.round(p) ? -1 : 1;
        if (!g.stack && E.u < 1 && j === 0) v = 0;
        const key = Math.round(v * 2000);
        if (blockV[j] === key) return;
        blockV[j] = key;
        b.style.visibility = Math.abs(v) >= 1 ? 'hidden' : 'visible';
        b.setAttribute('aria-hidden', String(Math.abs(v) > 0.5));
        const ws = spans.current[j] ?? [], n = ws.length, s = 0.07, S = (n - 1) * s;
        ws.forEach((w, i) => {
          const a = v <= 0 ? -clamp01(-v * (1 + S) - i * s) : clamp01(v * (1 + S) - (n - 1 - i) * s);
          w.style.transform = reduced || a === 0 ? '' : `translate3d(0, ${(a * 112).toFixed(2)}%, 0)`;
        });
        b.style.setProperty('--fade', (1 - Math.min(1, Math.abs(v) * 1.5)).toFixed(3));
        b.style.setProperty('--lift', `${(v * 16).toFixed(2)}px`);
      });
      // ---- the header: light logo throughout; where it sits on the film it gets a dark chip of its own
      const rest = Math.round(p), over: Side = !g.stack && sideOf(rest) === 'a' && E.u > 0.5 ? 'a' : 'b';
      if (over !== lastTheme) { lastTheme = over; R.dataset.theme = 'dark'; setStage(over); }
      // ---- the chapter in front changes only past 60% of the way (no flicking back and forth around the middle)
      let act = activeRef.current;
      if (p > act + 0.6 || p < act - 0.6) act = Math.min(LAST, Math.max(0, Math.round(p)));
      if (act !== activeRef.current) {
        activeRef.current = act; setActive(act);
        if (act === LAST) window.dispatchEvent(new Event('h1:hero-last'));
      }
      const shown = window.scrollY < top + LAST * H + H * 0.55 && !document.hidden;
      // ---- playback: every film that can be seen plays (both, while the panel crosses), so none starts and stops
      // mid-way; a film is rewound only while it cannot be seen
      FILMS.forEach((_, j) => {
        const v = videos.current[j]; if (!v) return;
        const s0 = START[FILMS[j].id] ?? 0, seen = Math.abs(p - j) < 0.999 || (j === 0 && E.u < 1);
        if (!seen && v.paused && v.readyState >= 1 && Math.abs(v.currentTime - s0) > 0.05) v.currentTime = s0;
        if (seen && shown && mayPlay.current && !userPaused.current && !blocked.current && v.paused && !v.ended) play(v);
        else if ((!seen || !shown) && !v.paused) v.pause();
      });
      // ---- the playing film: progress, labels pinned in the frame, captions, the lockup
      const v = videos.current[act]; if (!v) return;
      const s0 = START[FILMS[act].id] ?? 0, time = v.currentTime, dur = v.duration || FILMS[act].duration, settled = Math.abs(p - act) < 0.04 && E.u >= 1;
      if (bar.current) bar.current.style.transform = `scaleX(${clamp01((time - s0) / Math.max(0.1, dur - s0)).toFixed(4)})`;
      const st = settled ? statements[act].find((c) => time >= c.from && time < (c.to > 90 ? 999 : c.to)) : undefined;
      const capNow = st?.text ?? null;
      if (capNow !== capRef.current) { capRef.current = capNow; setCap(capNow); }
      const lk = settled && time >= lockAt[act] - 0.1;
      if (lk !== lockRef.current) { lockRef.current = lk; setLock(lk); }
      const A = anchors.current[act], box = filmBox(g, g.stack ? 'a' : sideOf(act));
      const vw = v.videoWidth || (portrait ? 720 : 1920), vhh = v.videoHeight || (portrait ? 1280 : 1080);
      const kk = Math.max(box.width / vw, box.height / vhh), dw = vw * kk, dh = vhh * kk, ox = parseFloat(framed.current[act] ?? '0') || 0;
      const fr = A ? String(Math.min(Math.round(time * A.fps), Object.keys(A.frames).length - 1)) : null;
      labels.forEach((L, fi) => L.forEach((c, li) => {
        const el = tags.current[`${fi}-${li}`]; if (!el) return;
        let o = 0;
        if (fi === act && settled && A && fr && !lk) {
          const pp = A.frames[fr]?.[c.anchor];
          const a = clamp01((time - c.from) / 0.5), z = 1 - clamp01((time - (c.to - 0.4)) / 0.4);
          if (pp && pp[2] && a > 0 && z > 0) {
            const x = box.left + ox + pp[0] * dw, y = box.top + (box.height - dh) / 2 + pp[1] * dh;
            // the film's own room at this height (the panel covers the rest); the box goes where there is room for it
            const fl = g.stack || sideOf(act) === 'b' ? 16 : edgeAt(g.E, y / g.h) * g.w + 16;
            const frR = g.stack || sideOf(act) === 'a' ? g.w - 16 : (edgeAt(g.E, y / g.h) + g.D) * g.w - 16;
            if (x > fl + 8 && x < frR - 8 && y > 96 && y < (g.stack ? box.height - 30 : g.h - 110)) {
              o = Math.min(a, z);
              const right = frR - x >= 300 || frR - x >= x - fl;
              el.style.transform = `translate3d(${(Math.round(x * dpr) / dpr).toFixed(2)}px, ${(Math.round(y * dpr) / dpr).toFixed(2)}px, 0)`;
              el.classList.toggle('is-left', !right);
              el.classList.toggle('is-below', y < 190);
              // keep the box inside the film's room (narrow screens): slide it back along its line's end
              const bw = (el.lastElementChild as HTMLElement | null)?.offsetWidth ?? 220;
              const bx0 = right ? x + 54 : x - 54 - bw, nudge = Math.max(fl - bx0, 0) - Math.max(bx0 + bw - frR, 0);
              el.style.setProperty('--nudge', `${nudge.toFixed(0)}px`);
            }
          }
        }
        const os = o.toFixed(3);
        if (el.dataset.o !== os) { el.dataset.o = os; el.style.opacity = os; el.style.setProperty('--draw', os); el.style.visibility = o > 0.002 ? 'visible' : 'hidden'; }
      }));
    });
  }, [labels, statements, lockAt, play, portrait, reduced]);

  const onEnded = (i: number) => {
    // a film still half in view while the page is held between slides goes round again rather than freeze
    if (i !== activeRef.current) { const v = videos.current[i]; if (v) { v.currentTime = START[FILMS[i].id] ?? 0; play(v); } return; }
    // the last film stays on its closing lockup: the page leaves it only by the visitor's own hand
    if (i >= LAST || scrollTweening() || phys.current.on) return;
    const { top, vh } = metrics.current;
    if (Math.abs((window.scrollY - top) / vh - i) > LANDED) return;   // the visitor is between chapters: leave it to them
    toChapter(i + 1);
  };
  const toggle = () => {
    const v = videos.current[activeRef.current]; if (!v) return;
    if (v.paused || v.ended) { userPaused.current = false; mayPlay.current = true; blocked.current = false; setStarted(true); if (v.ended) v.currentTime = START[FILMS[activeRef.current].id] ?? 0; play(v); }
    else { userPaused.current = true; videos.current.forEach((x) => x?.pause()); }
  };
  const explore = (e: React.MouseEvent) => {
    e.preventDefault();
    window.dispatchEvent(new Event('h1:intro-done'));
    phys.current.on = false;
    const el = document.getElementById(next); if (!el) return;
    scrollToY(el.getBoundingClientRect().top + window.scrollY, 1300, easeIO);
  };
  const talk = () => window.dispatchEvent(new CustomEvent('h1:inquiry'));

  const g = geo, side = g.stack ? 'a' : sideOf(active);
  const blockStyle = (s: Side): React.CSSProperties | undefined => g.stack ? undefined
    : s === 'a' ? { left: g.g, width: g.col } : { left: Math.round(g.w - g.g - g.col - (g.D + g.W) * g.w), width: g.col };
  const showBigPlay = !playing && !started && reduced;
  return (
    <section ref={root} id="story" className={`hro ${g.stack ? 'hro--stack' : 'hro--split'}`} data-theme="dark"
      style={{ height: `${N * 100}svh` }} aria-label={`Hemisphere One, ${FILMS[active].chapter}`}>
      <div ref={stage} className={`hro__stage hro__stage--${side}`} style={g.stack ? ({ ['--film-h' as string]: `${(stackFilm(g.h) * g.h).toFixed(0)}px` }) : undefined}>
        {FILMS.map((f, i) => {
          const b = filmBox(g, g.stack ? 'a' : sideOf(i));
          return (
            <div key={f.id} ref={(n) => { wraps.current[i] = n; }} className="hro__film" style={{ zIndex: 1 + i }} aria-hidden="true">
              <video
                ref={(n) => { videos.current[i] = n; }} muted playsInline disablePictureInPicture tabIndex={-1}
                style={{ left: b.left, width: b.width, top: b.top, height: b.height }}
                preload={i <= active + 1 ? 'auto' : 'metadata'} poster={`/films/${f.id}${pv}-poster.webp`}
                onLoadedMetadata={() => { const v = videos.current[i]; if (!v) return; const s0 = START[f.id] ?? 0; if (s0 && v.paused && v.currentTime < s0 - 0.05) v.currentTime = s0; frameFilm(i, v.currentTime); }}
                onPlay={() => { if (i === activeRef.current) { setPlaying(true); setStarted(true); } }}
                onPause={() => { if (i === activeRef.current) setPlaying(false); }} onEnded={() => onEnded(i)}
              >
                <source src={`/films/${f.id}-${portrait ? 'portrait' : variant}.mp4`} type="video/mp4" />
              </video>
            </div>
          );
        })}

        {/* labels pinned to what they name in the frame */}
        {labels.map((L, fi) => L.map((c, li) => (
          <div key={`${fi}-${li}`} ref={(n) => { tags.current[`${fi}-${li}`] = n; }} className="hro__tag" aria-hidden="true">
            <i className="hro__tag-dot" /><i className="hro__tag-line" />
            <span className="hro__tag-box">{c.text}</span>
          </div>
        )))}
        {cap && <p key={cap} className={`hro__cap hro__cap--${side}`}>{cap}</p>}

        {/* the panel, drawn as exact polygons each frame it moves: black left of the middle line, yellow right of it,
            a shard of the opposite colour on the edge that faces the film */}
        <svg className="hro__shape" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <polygon ref={(n) => { poly.current.black = n; }} fill={FILL.black} />
          <polygon ref={(n) => { poly.current.yellow = n; }} fill={FILL.yellow} />
          {!g.stack && <polygon ref={(n) => { poly.current.sa = n; }} fill={FILL.yellow} />}
          {!g.stack && <polygon ref={(n) => { poly.current.sb = n; }} fill={FILL.black} />}
        </svg>

        <div ref={rail} className="hro__rail">
          {FILMS.map((f, i) => {
            const s: Side = g.stack ? 'a' : sideOf(i), Heading = i === 0 ? 'h1' : 'h2';
            return (
              <div key={f.id} ref={(n) => { blocks.current[i] = n; }} className={`hro__copy hro__copy--${s} hro__copy--${PANEL[i]} ${i === active && lock ? 'is-lock' : ''}`} style={blockStyle(s)}>
                <div className="hro__words">
                  <p className="hro__eyebrow">{f.chapter}</p>
                  <Heading className="hro__title">
                    {words[i].map((w, k) => <span key={k}><span className={`hro__w ${w.mark ? 'is-mark' : ''}`}><span>{w.w}</span></span>{k < words[i].length - 1 ? ' ' : ''}</span>)}
                  </Heading>
                </div>
                {lockAt[i] < Infinity && (
                  <div className="hro__lockup" aria-hidden={!(i === active && lock)}>
                    <img src={PANEL[i] === 'black' ? '/brand/hemisphere-one-logo.png' : '/brand/hemisphere-one-logo-ink.png'} alt="Hemisphere One" width={460} height={87} />
                    <p>Building Future. Together.</p>
                  </div>
                )}
                <div className="hro__cta">
                  <a className="hro__go" href={`#${next}`} onClick={explore}>
                    Explore products
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
                  </a>
                  <button className="hro__talk" onClick={talk}>Talk to us</button>
                </div>
              </div>
            );
          })}
        </div>

        {showBigPlay && (
          <button className="hro__play" onClick={toggle}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2 12.6 8 5 12.8Z" /></svg>
            <span>Play the film</span>
          </button>
        )}
        <button className={`hro__pp hro__pp--${side}`} onClick={toggle} aria-label={playing ? 'Pause the film' : 'Play the film'}>
          {playing ? <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4.5" y="3.5" width="2.4" height="9" /><rect x="9.1" y="3.5" width="2.4" height="9" /></svg>
            : <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3.5 12 8l-6.5 4.5Z" /></svg>}
          <span className="hro__pp-bar" aria-hidden="true"><span ref={bar} /></span>
        </button>
      </div>
    </section>
  );
}
