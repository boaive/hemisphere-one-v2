import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RANGE } from '../content';
import { navigate } from '../sitemap';
import { SOLUTIONS } from '../solutions/data';

const PossibleField = lazy(() => import('./PossibleField'));
const webgl = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();

/**
 * What can be built with the five (2026-12-12, second pass; the owner: the stacked list "looks like a Claude").
 * One screen, laid out like a drawing sheet: the headline top left, a short lead top right, the form in points in the
 * middle (PossibleField: a house, a wall of panels, standing precast panels, a floor slab, a bridge, each in turn) and
 * a callout tied to it by a leader line, as on a technical drawing, naming what is shown with the way to its page.
 * Along the foot, the five as tabs; a fine line over the one on show fills while it is shown, then the next one comes.
 * Pointing at or focusing a tab shows its form and holds it. The pointer pushes the points aside.
 */
const pad = (n: number) => String(n).padStart(2, '0');
const SHOW_MS = 4200;
/** the drawing-sheet layout (else the words, the form and the tabs stack); the same query as in the styles */
const SHEET = '(min-width: 901px) and (min-aspect-ratio: 6/5)';

export function Possibilities({ id }: { id: string }) {
  const root = useRef<HTMLElement>(null);
  const callout = useRef<HTMLDivElement>(null);
  const lead = useRef<SVGPathElement>(null), dot = useRef<SVGCircleElement>(null), ring = useRef<SVGCircleElement>(null);
  const box = useRef({ x: 0, y: 0, on: false });
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(false);
  const [round, setRound] = useState(0);
  const [live, setLive] = useState(false);
  const [near, setNear] = useState(false);
  const [reduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [sheet, setSheet] = useState(() => window.matchMedia(SHEET).matches);
  useEffect(() => { const m = window.matchMedia(SHEET), f = () => setSheet(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  useEffect(() => {
    const el = root.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => setLive(e.isIntersecting), { threshold: 0.15 });
    const io2 = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true); }, { rootMargin: '100% 0px' });
    io.observe(el); io2.observe(el);
    return () => { io.disconnect(); io2.disconnect(); };
  }, []);
  // where the leader line meets the callout (just left of its name), kept in step with the layout
  useLayoutEffect(() => {
    const el = root.current, c = callout.current; if (!el || !c) return;
    const measure = () => {
      const r = el.getBoundingClientRect(), b = c.getBoundingClientRect();
      box.current = { x: b.left - r.left - 18, y: b.top - r.top + 44, on: getComputedStyle(c).position === 'absolute' };
    };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el); ro.observe(c);
    return () => ro.disconnect();
  }, [active]);
  /** each frame, from the form: the point on it the callout points at (px, in the section) */
  const onAnchor = useCallback((ax: number, ay: number) => {
    const B = box.current, p = lead.current; if (!p) return;
    if (!B.on) { p.setAttribute('d', ''); dot.current?.setAttribute('r', '0'); ring.current?.setAttribute('r', '0'); return; }
    const ex = B.x - Math.min(56, Math.max(0, B.x - ax) * 0.4);
    p.setAttribute('d', `M${ax.toFixed(1)} ${ay.toFixed(1)} L${ex.toFixed(1)} ${B.y.toFixed(1)} L${B.x.toFixed(1)} ${B.y.toFixed(1)}`);
    dot.current?.setAttribute('cx', ax.toFixed(1)); dot.current?.setAttribute('cy', ay.toFixed(1)); dot.current?.setAttribute('r', '3.5');
    ring.current?.setAttribute('cx', ax.toFixed(1)); ring.current?.setAttribute('cy', ay.toFixed(1)); ring.current?.setAttribute('r', '9');
  }, []);
  const next = () => { if (!held) { setActive((a) => (a + 1) % SOLUTIONS.length); setRound((n) => n + 1); } };
  const show = (i: number) => { setActive(i); setHeld(true); };
  const release = () => { setHeld(false); setRound((n) => n + 1); };
  const t = RANGE.possible, s = SOLUTIONS[active];
  const [l1, ...rest] = t.title.split('. ');
  const open = (href: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(href); };
  const auto = live && !held && !reduced;
  return (
    <section ref={root} id={id} className={`pos ${auto ? 'is-running' : ''}`} data-theme="dark" aria-labelledby={`${id}-title`}>
      <div className="pos__stage" aria-hidden="true">
        {webgl && near && <Suspense fallback={null}><PossibleField form={active} live={live} reduced={reduced} sheet={sheet} onAnchor={onAnchor} /></Suspense>}
      </div>
      <svg className="pos__lines" aria-hidden="true">
        <path ref={lead} />
        <circle ref={ring} className="pos__ring" r="0" />
        <circle ref={dot} className="pos__dot" r="0" />
      </svg>
      <div className="pos__head">
        <h2 id={`${id}-title`} className="pos__title"><span>{l1}.</span><span>{rest.join('. ')}</span></h2>
        <p className="pos__lead">{t.lead}</p>
      </div>
      <div ref={callout} className="pos__callout" id={`${id}-panel`} role="tabpanel" aria-live="polite">
        <div key={s.id} className="pos__callin">
          <p className="pos__cnum">{pad(active + 1)} / {pad(SOLUTIONS.length)}</p>
          <p className="pos__cname">{s.name}</p>
          <p className="pos__cline">{s.line}</p>
          <a className="pos__cta" href={s.href} onClick={open(s.href)}>Explore {s.name.toLowerCase()} <span aria-hidden="true">→</span></a>
        </div>
      </div>
      <div className="pos__tabs" role="tablist" aria-label={t.kicker} onMouseLeave={() => held && release()}>
        {SOLUTIONS.map((x, i) => (
          <button key={x.id} type="button" role="tab" aria-selected={i === active} aria-controls={`${id}-panel`} className={`pos__tab ${i === active ? 'is-on' : ''}`}
            onMouseEnter={() => show(i)} onFocus={() => show(i)} onBlur={release} onClick={() => show(i)}>
            <i className="pos__bar"><b key={i === active ? `${round}` : 'off'} style={{ animationDuration: `${SHOW_MS}ms` }} onAnimationEnd={i === active ? next : undefined} /></i>
            <span className="pos__num">{pad(i + 1)}</span>
            <span className="pos__name">{x.name}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
