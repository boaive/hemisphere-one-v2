import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { View } from '@react-three/drei';
import * as THREE from 'three';
import { SERVICES, type Service } from '../content';
import { ProductScene } from '../three/ProductObject';
import { navigate } from '../sitemap';
import { Words, useReveal } from './Sections';
import { openInquiry } from './Sidebar';

/**
 * Products and services on a conveyor: the belt runs in a semicircle (a U), and the item at the bottom of the U is
 * the current one, largest and in focus; the neighbours ride up the arms. The belt advances one item at a time and
 * rests on each. Drag or swipe the belt, use the arrow keys or the buttons; any item opens a small preview with what
 * it is and a link to its page (RTARIUM opens rtarium.com). Products are live 3D (one shared canvas, a View each).
 */
const N = SERVICES.length;
const DWELL = 3.4;      // seconds the belt rests on each item
const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wrap = (d: number) => { d = ((d % N) + N) % N; return d > N / 2 ? d - N : d; };
const mod = (i: number) => ((Math.round(i) % N) + N) % N;

/**
 * Belt geometry for a stage size: a shallow U (half an ellipse, bottom at the centre of the stage). Items are placed
 * by distance along the belt (an arc-length table), so spacing is even and the belt ticks travel exactly with them.
 */
const SPAN = 96;   // the belt runs from -SPAN° to +SPAN° around the bottom of the ellipse
function geom(w: number, h: number) {
  const phone = w < 700;
  const box = phone ? Math.min(210, w * 0.54) : Math.min(290, Math.max(210, w * 0.18));
  const rx = phone ? w * 0.86 : Math.min(w * 0.47, 760);
  const ry = Math.min(h - box * 0.55 - (phone ? 40 : 52), rx * 0.62);
  const cx = w / 2, cy = h - (phone ? 30 : 40) - ry;
  const at = (deg: number) => { const a = (deg * Math.PI) / 180; return [cx + rx * Math.sin(a), cy + ry * Math.cos(a)] as const; };
  const len: number[] = [0];   // cumulative length per degree, from -SPAN
  for (let d = -SPAN + 1; d <= SPAN; d++) { const [x0, y0] = at(d - 1), [x1, y1] = at(d); len.push(len[len.length - 1] + Math.hypot(x1 - x0, y1 - y0)); }
  const total = len[len.length - 1], mid = total / 2;
  /** point at a signed distance from the bottom of the U (null beyond the ends) */
  const pointAt = (dist: number) => {
    const s = mid + dist; if (s < 0 || s > total) return null;
    let i = 1; while (i < len.length - 1 && len[i] < s) i++;
    const f = (s - len[i - 1]) / (len[i] - len[i - 1] || 1);
    return at(-SPAN + i - 1 + f);
  };
  const [lx, ly] = at(-SPAN), [rx2, ry2] = at(SPAN);
  const path = `M${lx.toFixed(1)} ${ly.toFixed(1)} A${rx.toFixed(1)} ${ry.toFixed(1)} 0 1 0 ${rx2.toFixed(1)} ${ry2.toFixed(1)}`;
  return { box, gap: box * (phone ? 1.12 : 1.22), total, mid, pointAt, path };
}

export default function Services({ id }: { id: string }) {
  const root = useReveal<HTMLElement>(0.12);
  const stage = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLElement | null)[]>([]);
  const belt = useRef<SVGPathElement>(null);
  const ticks = useRef<SVGPathElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const st = useRef({ pos: 0, target: 0, dwell: 0, last: 0, hold: 0, drag: null as null | { x: number; from: number; moved: boolean } });
  const [reduced] = useState(prefersReduced);
  const [active, setActive] = useState(0);
  const [near, setNear] = useState(false);
  const [open, setOpen] = useState<Service | null>(null);
  const [size, setSize] = useState({ w: 1200, h: 560 });
  const hover = useRef(false), focusIn = useRef(false);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '25% 0px' });
    if (root.current) io.observe(root.current);
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    if (stage.current) ro.observe(stage.current);
    return () => { io.disconnect(); ro.disconnect(); };
  }, [root]);

  // the belt: one rAF loop places the items on the U and runs the belt ticks with them
  useEffect(() => {
    if (!near) return;
    const g = geom(size.w, size.h);
    belt.current?.setAttribute('d', g.path); ticks.current?.setAttribute('d', g.path);
    let raf = 0;
    const tick = (now: number) => {
      const s = st.current;
      const dt = s.last ? Math.min(0.05, (now - s.last) / 1000) : 0; s.last = now;
      const held = !!s.drag || hover.current || focusIn.current || !!dialog.current?.open || reduced || document.hidden;
      if (!held && Math.abs(s.target - s.pos) < 0.01) { s.dwell += dt; if (s.dwell > DWELL) { s.dwell = 0; s.target += 1; } }
      else if (held) s.dwell = 0;
      if (!s.drag) s.pos = reduced ? s.target : s.pos + (s.target - s.pos) * (1 - Math.exp(-dt * 4.2));
      items.current.forEach((el, i) => {
        if (!el) return;
        const off = wrap(i - s.pos), p = g.pointAt(off * g.gap);
        const k = Math.min(1, Math.abs(off * g.gap) / g.mid);
        const sc = 1 - 0.4 * k, o = !p ? 0 : 1 - Math.max(0, (k - 0.82) / 0.16);
        const [x, y] = p ?? [0, -9999];
        el.style.transform = `translate3d(${(x - g.box / 2).toFixed(1)}px, ${(y - g.box - 12).toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
        el.style.opacity = Math.max(0, o).toFixed(3);
        el.style.zIndex = String(100 - Math.round(Math.abs(off) * 10));
        el.style.visibility = o < 0.01 ? 'hidden' : 'visible';
        el.classList.toggle('is-current', Math.abs(off) < 0.5);
      });
      // ticks every 40px of belt, offset by the same distance the items have travelled
      ticks.current?.setAttribute('stroke-dashoffset', ((s.pos * g.gap) % 40).toFixed(2));
      const a = mod(s.pos);
      setActive((p) => (p === a ? p : a));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); st.current.last = 0; };
  }, [near, size, reduced]);

  const step = useCallback((n: number) => { const s = st.current; s.target = Math.round(s.target) + n; s.dwell = 0; }, []);
  const goTo = useCallback((i: number) => { const s = st.current; s.target = Math.round(s.target) + wrap(i - s.target); s.dwell = 0; }, []);
  const preview = (i: number) => { goTo(i); setOpen(SERVICES[i]); };
  useEffect(() => { if (open && !dialog.current?.open) dialog.current?.showModal(); }, [open]);
  const close = () => dialog.current?.close();

  // drag / swipe along the belt: one item per arc step
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    st.current.drag = { x: e.clientX, from: st.current.pos, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const s = st.current, dr = s.drag; if (!dr) return;
    const dx = e.clientX - dr.x;
    if (!dr.moved && Math.abs(dx) > 6) { dr.moved = true; stage.current?.setPointerCapture(e.pointerId); }
    if (!dr.moved) return;
    s.pos = s.target = dr.from - dx / geom(size.w, size.h).gap;
  };
  const onUp = () => {
    const s = st.current, dr = s.drag; if (!dr) return;
    s.drag = null;
    if (dr.moved) { s.target = Math.round(s.pos); s.hold = performance.now(); }
  };
  const onItemClick = (i: number) => { if (performance.now() - st.current.hold < 250) return; preview(i); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  };

  const cur = SERVICES[active];
  return (
    <section ref={root} id={id} className="svc" data-theme="light" aria-label="Products and services" tabIndex={-1}>
      <div className="wrap svc__head">
        <div>
          <p className="kicker">Products and services</p>
          <h2 className="svc__title"><Words text="The entire workflow, under one roof." /></h2>
        </div>
        <div className="svc__aside">
          <p className="svc__lead">Machinery, formwork, reinforcement and concrete chemistry, designed to work together on the same site. Pick anything off the belt to see what it does.</p>
          <button className="btn btn--dark btn--sm" onClick={openInquiry}>Send an inquiry</button>
        </div>
      </div>

      <div
        className="svc__stage" ref={stage} role="group" aria-roledescription="carousel" aria-label="Products and services conveyor"
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey}
        onPointerEnter={() => (hover.current = true)} onPointerLeave={() => { hover.current = false; onUp(); }}
        onFocus={() => (focusIn.current = true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) focusIn.current = false; }}
      >
        <svg className="svc__belt" width={size.w} height={size.h} aria-hidden="true">
          <path ref={belt} className="svc__belt-band" />
          <path ref={ticks} className="svc__belt-ticks" strokeDasharray="4 36" />
        </svg>
        {SERVICES.map((s, i) => (
          <button
            key={s.id} ref={(n) => { items.current[i] = n; }} className="svc__item" style={{ width: geom(size.w, size.h).box, height: geom(size.w, size.h).box }}
            onClick={() => onItemClick(i)} onFocus={() => goTo(i)} aria-label={`${s.name}, ${s.family}. Open preview`} aria-current={i === active ? 'true' : undefined}
          >
            <span className="svc__card">
              {s.visual.kind === '3d'
                ? (near ? <View className="svc__view" visible={Math.abs(wrap(i - active)) <= 2}><ProductScene id={s.visual.id} phase={i * 1.3} reduced={reduced} /></View> : <span className="svc__view" />)
                : <img className="svc__img" src={s.visual.src} alt="" loading="lazy" width={720} height={720} draggable={false} />}
              <span className="svc__tag">{s.family}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="wrap svc__foot">
        <button className="svc__arrow" onClick={() => step(-1)} aria-label="Previous"><span aria-hidden="true">←</span></button>
        <div className="svc__caption" aria-live="polite">
          <p className="svc__count">{String(active + 1).padStart(2, '0')} <i>/ {String(N).padStart(2, '0')}</i></p>
          <h3 className="svc__name">{cur.name}</h3>
          <p className="svc__line">{cur.line}</p>
          <button className="svc__more" onClick={() => preview(active)}>Preview <span aria-hidden="true">+</span></button>
        </div>
        <button className="svc__arrow" onClick={() => step(1)} aria-label="Next"><span aria-hidden="true">→</span></button>
      </div>

      <dialog ref={dialog} className="svc__dialog" aria-labelledby="svc-dialog-title" onClose={() => setOpen(null)}
        onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        {open && (
          <div className={`svc__panel ${open.stage ? 'svc__panel--stage' : ''}`}>
            <button className="svc__close" onClick={close} aria-label="Close preview" autoFocus>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.7" /></svg>
            </button>
            {open.stage ? (
              <img className="svc__shot" src={open.stage} alt={`${open.name} on its stage, with the tools and materials it works with`} width={1600} height={900} />
            ) : (
            <div className="svc__pv">
              {open.visual.kind === '3d'
                ? <Canvas dpr={[1, 1.75]} gl={{ antialias: true, alpha: true }} onCreated={({ gl }) => { gl.toneMapping = THREE.AgXToneMapping; gl.setClearColor(0x000000, 0); }}><ProductScene id={open.visual.id} reduced={reduced} /></Canvas>
                : <img src={open.visual.src} alt="" width={720} height={720} />}
            </div>
            )}
            <div className="svc__body">
              <p className="svc__fam">{open.family}</p>
              <h3 id="svc-dialog-title" className="svc__dtitle">{open.name}</h3>
              <p className="svc__about">{open.about}</p>
              <ul className="svc__points">{open.points.map((p) => <li key={p}>{p}</li>)}</ul>
              {open.links && (
                <div className="svc__links">
                  {open.links.map((l) => <a key={l.href} href={l.href} onClick={(e) => { e.preventDefault(); close(); navigate(l.href); }}>{l.label}</a>)}
                </div>
              )}
              {open.external
                ? <a className="btn btn--accent svc__cta" href={open.href} target="_blank" rel="noopener noreferrer">{open.cta} <span aria-hidden="true">↗</span></a>
                : <a className="btn btn--accent svc__cta" href={open.href} onClick={(e) => { e.preventDefault(); close(); navigate(open.href); }}>{open.cta} <span aria-hidden="true">→</span></a>}
            </div>
          </div>
        )}
      </dialog>

      {near && (
        <Canvas className="svc__canvas" eventSource={root as React.MutableRefObject<HTMLElement>} dpr={[1, 1.75]} gl={{ antialias: true, alpha: true }}
          onCreated={({ gl }) => { gl.toneMapping = THREE.AgXToneMapping; gl.setClearColor(0x000000, 0); }}>
          <View.Port />
        </Canvas>
      )}
    </section>
  );
}
