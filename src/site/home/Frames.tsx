import { useEffect, useRef, useState } from 'react';
import { SERVICES, type Service } from '../content';
import { Words, useReveal } from './Sections';
import { openInquiry } from './Sidebar';
import { PreviewDialog } from './PreviewDialog';

/**
 * Products and services as hanging frames, after the reference's opening room: tall frames on thin wires in a warm,
 * softly lit space. The section holds while scrolling glides the row sideways (the same horizontal feel as the
 * showcase); the frames sway a little and turn towards the pointer in 3D. Any frame opens its preview.
 */
const ORDER = ['h1', 'formwork', 'rtarium', 'premix', 'admix'];   // (2026-12-03) the five products only
const ITEMS = ORDER.map((id) => SERVICES.find((s) => s.id === id)!).filter(Boolean);
const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const picture = (s: Service) => s.stage ?? (s.visual.kind === 'img' ? s.visual.src : '');

export default function Frames({ id }: { id: string }) {
  const head = useReveal<HTMLDivElement>(0.2);
  const wrap = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const frames = useRef<(HTMLElement | null)[]>([]);
  const st = useRef({ x: 0, tx: 0, px: 0, py: 0, tpx: 0, tpy: 0, dist: 0 });
  const [reduced] = useState(prefersReduced);
  const [open, setOpen] = useState<Service | null>(null);

  // the scroll length follows the row: the section is as tall as the sideways distance (plus one screen)
  useEffect(() => {
    if (reduced) return;
    const size = () => {
      const t = track.current, w = wrap.current; if (!t || !w) return;
      st.current.dist = Math.max(0, t.scrollWidth - innerWidth);
      w.style.height = `${Math.round(st.current.dist * 1.25 + innerHeight)}px`;
    };
    size(); addEventListener('resize', size);
    return () => removeEventListener('resize', size);
  }, [reduced]);

  useEffect(() => {
    if (reduced) return;
    let raf = 0, last = 0;
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') { st.current.tpx = (e.clientX / innerWidth) * 2 - 1; st.current.tpy = (e.clientY / innerHeight) * 2 - 1; } };
    addEventListener('pointermove', move);
    const tick = (now: number) => {
      const s = st.current, w = wrap.current, t = track.current;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
      if (w && t) {
        const r = w.getBoundingClientRect();
        if (r.bottom > -100 && r.top < innerHeight + 100) {
          const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
          s.tx = -p * s.dist;
          const k = 1 - Math.exp(-dt * 6);                         // the ~1 s glide
          s.x += (s.tx - s.x) * k; s.px += (s.tpx - s.px) * k * 0.6; s.py += (s.tpy - s.py) * k * 0.6;
          t.style.transform = `translate3d(${s.x.toFixed(1)}px, 0, 0)`;
          const time = now / 1000;
          frames.current.forEach((f, i) => {
            if (!f) return;
            // each frame sways on its wires and turns towards the pointer; the nearer the centre, the more it turns
            const fr = f.getBoundingClientRect(); const c = (fr.left + fr.width / 2) / innerWidth * 2 - 1;
            const ry = s.px * 7 - c * 6, rx = -s.py * 3, rz = Math.sin(time * 0.7 + i * 1.3) * 0.6;
            f.style.transform = `rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg)`;
          });
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); removeEventListener('pointermove', move); };
  }, [reduced]);

  return (
    <section ref={wrap} id={id} className={`frm ${reduced ? 'is-static' : ''}`} data-theme="light" aria-label="Products and services" tabIndex={-1}>
      <div className="frm__sticky">
        <div ref={head} className="wrap frm__head">
          <div>
            <p className="kicker">Products and services</p>
            <h2 className="frm__title"><Words text="The entire workflow, under one roof." /></h2>
          </div>
          <div className="frm__aside">
            <p className="frm__lead">Machinery, formwork, reinforcement and concrete chemistry, designed to work together on the same site. Open any frame to see what it does.</p>
            <button className="btn btn--dark btn--sm" onClick={openInquiry}>Send an inquiry</button>
          </div>
        </div>
        <div className="frm__room">
          <div ref={track} className="frm__track">
            {ITEMS.map((s, i) => (
              <article key={s.id} ref={(n) => { frames.current[i] = n; }} className="frm__item">
                <span className="frm__wire frm__wire--l" aria-hidden="true" /><span className="frm__wire frm__wire--r" aria-hidden="true" />
                <button className="frm__frame" onClick={() => setOpen(s)} aria-label={`${s.name}, ${s.family}. Open preview`}>
                  <img src={picture(s)} alt="" loading="lazy" width={1600} height={900} draggable={false} />
                  <span className="frm__glass" aria-hidden="true" />
                </button>
                <p className="frm__cap"><span>{String(i + 1).padStart(2, '0')} · {s.family}</span><b>{s.name}</b></p>
              </article>
            ))}
          </div>
          <div className="frm__floor" aria-hidden="true" />
        </div>
        {!reduced && <p className="frm__hint" aria-hidden="true">Scroll <span>→</span></p>}
      </div>
      <PreviewDialog open={open} onClose={() => setOpen(null)} />
    </section>
  );
}
