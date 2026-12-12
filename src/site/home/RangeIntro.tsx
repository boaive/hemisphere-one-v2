import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { RANGE } from '../content';
import { scrollToY } from './smooth';

// the motion graphic loads once the films are on screen (it brings the 3D library with it)
const RangeField = lazy(() => import('./RangeField'));
const webgl = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();

/**
 * The range, in words (2026-12-12, after the owner's reference and review): one screen after the films that says
 * plainly what Hemisphere One does, before the solutions and the showroom. A dark ground; what we do, then the headline
 * large and bold, one paragraph, one line; behind them a motion graphic in 3D (RangeField: five streams of points, one
 * per product group, pinching together, the pointer pushing them aside); the cue to scroll on. Where there is no WebGL
 * the reference's fine ribbons stand in.
 */
export function RangeIntro({ id, next }: { id: string; next: string }) {
  const root = useRef<HTMLElement>(null);
  const [live, setLive] = useState(false);
  const [near, setNear] = useState(false);
  const [reduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const el = root.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => setLive(e.isIntersecting), { threshold: 0 });
    const io2 = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true); }, { rootMargin: '150% 0px' });
    io.observe(el); io2.observe(el);
    return () => { io.disconnect(); io2.disconnect(); };
  }, []);
  const go = (e: React.MouseEvent) => {
    e.preventDefault();
    const n = document.getElementById(next); if (!n) return;
    scrollToY(n.getBoundingClientRect().top + window.scrollY, 1100);
  };
  const t = RANGE.intro;
  return (
    <section ref={root} id={id} className="rgi" data-theme="dark" aria-labelledby={`${id}-title`}>
      {webgl && near ? (
        <div className="rgi__stage" aria-hidden="true"><Suspense fallback={null}><RangeField live={live} reduced={reduced} /></Suspense></div>
      ) : (
        <svg className="rgi__lines" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="rgi-edge" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0.05" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.55" /><stop offset="1" stopColor="#fff" stopOpacity="0.05" /></linearGradient>
            <linearGradient id="rgi-gold" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#fcd301" stopOpacity="0.25" /><stop offset="0.5" stopColor="#fcd301" stopOpacity="1" /><stop offset="1" stopColor="#fcd301" stopOpacity="0.25" /></linearGradient>
          </defs>
          <path d="M0,300 C420,500 560,545 800,545 C1040,545 1180,500 1600,300" fill="none" stroke="url(#rgi-edge)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
          <path d="M0,640 C380,602 560,590 800,590 C1040,590 1220,602 1600,640" fill="none" stroke="url(#rgi-edge)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
          <path d="M0,900 C380,700 560,606 800,604 C1040,606 1220,700 1600,900" fill="none" stroke="url(#rgi-edge)" strokeWidth="1" vectorEffect="non-scaling-stroke" opacity="0.5" />
          <path d="M0,760 C360,650 560,578 800,576 C1040,578 1240,650 1600,760" fill="none" stroke="url(#rgi-gold)" strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <div className="rgi__copy">
        <p className="rgi__kicker">{t.kicker}</p>
        <h2 id={`${id}-title`} className="rgi__title">{t.title.map((l) => <span key={l}>{l}</span>)}</h2>
        <p className="rgi__body">{t.body}</p>
        <p className="rgi__lead">{t.lead}</p>
      </div>
      <a className="rgi__cue" href={`#${next}`} onClick={go}>
        <span>{t.cue}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v15M6 13l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </a>
    </section>
  );
}
