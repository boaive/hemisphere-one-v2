import { useEffect, useRef, useState } from 'react';
import { SERVICES, type Service } from '../content';
import { navigate } from '../sitemap';

/**
 * The product showcase after the intro: one pinned, full-screen chapter per product. Scrolling scrubs a camera move
 * rendered in Blender (tools/stage/stage.py --frames): from the whole stage and its screen in to the product, while the
 * product's name and line arrive over the picture and an Explore link closes the chapter. Frames live in
 * public/home/seq/<id>/0001.webp …; until a product's frames exist its stage still stands in. With reduced motion each
 * chapter is one screen with the still.
 * Interactive: the picture drifts with the pointer (or the phone's tilt), and dragging sideways turns the product
 * through the frames, on top of the scroll position.
 */
const FRAMES = 90;
const ORDER = ['h1', 'formwork', 'rtarium', 'premix', 'admix'];
const SHOW = ORDER.map((id) => SERVICES.find((s) => s.id === id)!).filter(Boolean);
const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const pad = (n: number) => String(n).padStart(4, '0');

export default function Showcase({ id }: { id: string }) {
  const [reduced] = useState(prefersReduced);
  return (
    <div id={id} className="show" tabIndex={-1}>
      {SHOW.map((s, i) => <Chapter key={s.id} s={s} index={i} reduced={reduced} />)}
    </div>
  );
}

function Chapter({ s, index, reduced }: { s: Service; index: number; reduced: boolean }) {
  const wrap = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frames = useRef<(HTMLImageElement | null)[]>([]);
  const ok = useRef<boolean[]>([]);
  const poster = useRef<HTMLImageElement | null>(null);
  const drawn = useRef('');
  const [near, setNear] = useState(false);
  // pointer depth (eased offset, -1..1) and drag-to-turn (frames added to the scroll position)
  const ptr = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const drag = useRef({ on: false, x0: 0, f0: 0, frames: 0, moved: false });
  const [dragged, setDragged] = useState(false);

  // start loading when the chapter is within a screen and a half
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true); }, { rootMargin: '150% 0px' });
    if (wrap.current) io.observe(wrap.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    const redraw = () => { drawn.current = ''; };
    const p = new Image(); p.src = s.stage ?? ''; p.onload = redraw; poster.current = p;
    if (reduced) return;
    frames.current = Array.from({ length: FRAMES }, (_, k) => {
      const im = new Image(); im.decoding = 'async';
      im.onload = () => { ok.current[k] = true; redraw(); };
      im.src = `/home/seq/${s.id}/${pad(k + 1)}.webp`;
      return im;
    });
  }, [near, reduced, s]);

  // one loop per chapter while it is near: scroll progress -> frame, and --p for the type
  useEffect(() => {
    if (!near) return;
    let raf = 0;
    const tick = () => {
      const el = wrap.current, cv = canvas.current;
      if (el && cv) {
        const r = el.getBoundingClientRect(), H = window.innerHeight;
        const p = reduced ? 1 : Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - H)));
        el.style.setProperty('--p', p.toFixed(4));
        if (r.bottom > -H * 0.5 && r.top < H * 1.5) {
          const P_ = ptr.current;
          P_.x += (P_.tx - P_.x) * 0.08; P_.y += (P_.ty - P_.y) * 0.08;
          const want = Math.min(FRAMES - 1, Math.max(0, Math.round(p * (FRAMES - 1) + drag.current.frames)));
          // nearest loaded frame (frames arrive out of order), else the stage still
          let f = -1;
          for (let d = 0; d < FRAMES && f < 0; d++) { if (ok.current[want - d]) f = want - d; else if (ok.current[want + d]) f = want + d; }
          const img = f >= 0 ? frames.current[f] : poster.current;
          const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
          if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); drawn.current = ''; }
          const key = `${f}|${P_.x.toFixed(3)}|${P_.y.toFixed(3)}`;
          if (img && img.complete && img.naturalWidth && key !== drawn.current) {
            const x = cv.getContext('2d')!;
            const iw = img.naturalWidth, ih = img.naturalHeight;
            // landscape: cover; portrait phones: a wide letterbox, so the whole stage still reads
            const depth = reduced ? 1 : 1.05;    // a little overscan, so the pointer drift never shows an edge
            const sc = (w / h < 0.9 ? (w * 1.5) / iw : Math.max(w / iw, h / ih)) * depth;
            const dw = iw * sc, dh = ih * sc, px = P_.x * w * 0.018, py = P_.y * h * 0.014;
            x.setTransform(dpr, 0, 0, dpr, 0, 0);
            x.fillStyle = '#120e0c'; x.fillRect(0, 0, w, h);
            x.drawImage(img, (w - dw) / 2 - px, (h - dh) / 2 + (w / h < 0.9 ? h * 0.02 : 0) - py, dw, dh);
            drawn.current = key;
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [near, reduced]);

  // pointer depth: follow the mouse (and the phone's tilt where the browser offers it without asking)
  useEffect(() => {
    if (reduced || !near) return;
    const tilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      ptr.current.tx = Math.max(-1, Math.min(1, e.gamma / 25)); ptr.current.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 25));
    };
    window.addEventListener('deviceorientation', tilt);
    return () => window.removeEventListener('deviceorientation', tilt);
  }, [reduced, near]);
  const onMove = (e: React.PointerEvent) => {
    if (reduced) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (e.pointerType === 'mouse') { ptr.current.tx = ((e.clientX - r.left) / r.width) * 2 - 1; ptr.current.ty = ((e.clientY - r.top) / r.height) * 2 - 1; }
    const d = drag.current; if (!d.on) return;
    const dx = e.clientX - d.x0;
    if (!d.moved && Math.abs(dx) > 6) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId); setDragged(true); }
    // a full drag across the screen turns through about two thirds of the move
    if (d.moved) d.frames = d.f0 - (dx / r.width) * FRAMES * 0.65;
  };
  const onDown = (e: React.PointerEvent) => {
    if (reduced || e.button !== 0 || (e.target as HTMLElement).closest('a,button')) return;
    drag.current = { ...drag.current, on: true, x0: e.clientX, f0: drag.current.frames, moved: false };
  };
  const onUp = () => { drag.current.on = false; };
  const onLeave = () => { ptr.current.tx = 0; ptr.current.ty = 0; onUp(); };

  const go = (e: React.MouseEvent) => { if (!s.external) { e.preventDefault(); navigate(s.href); } };
  return (
    <section ref={wrap} id={`show-${s.id}`} className={`show__chapter ${reduced ? 'is-static' : ''}`} data-theme="dark" aria-label={s.name}>
      <div className="show__sticky" onPointerMove={onMove} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={onLeave}>
        <canvas ref={canvas} className="show__canvas" role="img" aria-label={`${s.name} on its stage, with the tools and materials it works with`} />
        <div className="show__scrim" aria-hidden="true" />
        <div className="show__head">
          <p className="show__kicker"><span>{String(index + 1).padStart(2, '0')} / {String(SHOW.length).padStart(2, '0')}</span>{s.family}</p>
          <h2 className="show__title">{s.name}</h2>
        </div>
        <div className="show__foot">
          <p className="show__line">{s.line}</p>
          <a className="show__cta" href={s.href} onClick={go} {...(s.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            {s.external ? 'Visit rtarium.com' : 'Explore'} <span aria-hidden="true">{s.external ? '↗' : '→'}</span>
          </a>
        </div>
        {!reduced && <p className={`show__hint ${dragged ? 'is-gone' : ''}`} aria-hidden="true"><span>←</span> Drag to turn <span>→</span></p>}
        <span className="show__bar" aria-hidden="true"><i /></span>
      </div>
    </section>
  );
}
