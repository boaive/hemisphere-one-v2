import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import type { Service } from '../content';
import { normalise } from '../three/models';

/**
 * Explore, as the reference opens a piece: the room has faded to paper behind the camera's push-in, and the product
 * stands alone, large and centred, turning slowly; drag turns it freely. Scrolling lifts it away and brings in its
 * story, with a thin progress line on the left. X, Esc or back return to the same point in the journey.
 */
export default function ShowcaseDetail({ service: s, index, total, make, onClose, onOpenPage }: {
  service: Service; index: number; total: number; make: () => THREE.Object3D | Promise<THREE.Object3D>;
  onClose: () => void; onOpenPage: (href: string) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const drag = useRef({ on: false, x: 0, y: 0, vx: 0, ry: -0.6, rx: 0, idle: 0 });     // opens at three-quarters
  const scrolled = useRef(0);

  const leave = () => { if (leaving) return; setLeaving(true); window.setTimeout(onClose, 380); };
  useEffect(() => {
    const was = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const prev = document.activeElement as HTMLElement | null;
    const t = requestAnimationFrame(() => { setShown(true); closeBtn.current?.focus({ preventScroll: true }); });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') leave(); };
    addEventListener('keydown', key);
    return () => { cancelAnimationFrame(t); removeEventListener('keydown', key); document.documentElement.style.overflow = was; prev?.focus?.({ preventScroll: true }); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // scrolling lifts the product away as the story comes in
  const onScroll = () => {
    const el = layer.current; if (!el) return;
    scrolled.current = Math.min(1, el.scrollTop / Math.max(1, el.clientHeight));
    el.style.setProperty('--p', String(scrolled.current));
    const max = el.scrollHeight - el.clientHeight;
    el.style.setProperty('--read', String(max > 0 ? el.scrollTop / max : 0));
  };

  const down = (e: React.PointerEvent) => { drag.current.on = true; drag.current.x = e.clientX; drag.current.y = e.clientY; (e.target as Element).setPointerCapture?.(e.pointerId); };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d.on) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
    d.ry += dx * 0.009; d.vx = dx * 0.009; d.rx = THREE.MathUtils.clamp(d.rx + dy * 0.004, -0.35, 0.45); d.idle = 0;
  };
  const up = () => { drag.current.on = false; };

  const external = !!s.external;
  return (
    <div ref={layer} className={`dtl ${shown && !leaving ? 'is-on' : ''}`} role="dialog" aria-modal="true" aria-labelledby="dtl-title" onScroll={onScroll}>
      <button ref={closeBtn} className="dtl__close" type="button" onClick={leave} aria-label="Close and return to the showcase">
        <span aria-hidden="true" />
      </button>
      <div className="dtl__stage">
        <div className="dtl__canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <Canvas dpr={[1, 1.8]} camera={{ fov: 28, position: [0, 1.9, 8.8] }} gl={{ antialias: true }}
            onCreated={({ gl, camera }) => { gl.toneMapping = THREE.AgXToneMapping; camera.lookAt(0, 0.45, 0); }}>
            <Suspense fallback={null}>
              <Piece make={make} drag={drag} scrolled={scrolled} />
            </Suspense>
            <ContactShadows position={[0, 0.001, 0]} opacity={0.42} scale={9} blur={2.6} far={3} color="#2a2620" />
            <ambientLight intensity={0.35} />
            <directionalLight position={[-4, 7, 5]} intensity={2.2} color="#fff8ee" />
            <directionalLight position={[5, 3, -4]} intensity={0.8} color="#dfe8f0" />
            <Environment resolution={128} frames={1}>
              <color attach="background" args={['#d9d5cc']} />
              <Lightformer form="rect" intensity={2.2} color="#ffffff" scale={[10, 3, 1]} position={[0, 6, 4]} rotation-x={-Math.PI / 3} />
              <Lightformer form="rect" intensity={1.2} color="#ffffff" scale={[3, 7, 1]} position={[-7, 2, 0]} rotation-y={Math.PI / 2} />
              <Lightformer form="rect" intensity={1.0} color="#f2efe8" scale={[3, 7, 1]} position={[7, 2, 0]} rotation-y={-Math.PI / 2} />
              <Lightformer form="rect" intensity={0.6} color="#fcd301" scale={[10, 0.4, 1]} position={[0, 0.5, -6]} />
            </Environment>
          </Canvas>
        </div>
        <header className="dtl__head">
          <p className="dtl__kicker"><span>{String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</span>{s.family}</p>
          <h2 className="dtl__title" id="dtl-title">{s.name}</h2>
          <p className="dtl__line">{s.line}</p>
        </header>
        <p className="dtl__hint" aria-hidden="true">Drag to turn · Scroll for more</p>
      </div>

      <article className="dtl__story">
        <div className="dtl__progress" aria-hidden="true"><i /></div>
        <p className="dtl__about">{s.about}</p>
        <ul className="dtl__points">
          {s.points.map((p, i) => <li key={p}><span>{String(i + 1).padStart(2, '0')}</span>{p}</li>)}
        </ul>
        {s.links && (
          <nav className="dtl__links" aria-label={`${s.name} range`}>
            {s.links.map((l) => <a key={l.href} href={l.href} onClick={(e) => { e.preventDefault(); onOpenPage(l.href); }}>{l.label}</a>)}
          </nav>
        )}
        <div className="dtl__actions">
          {external ? (
            <a className="dtl__btn" href={s.href} target="_blank" rel="noopener noreferrer">{s.cta} <span aria-hidden="true">↗</span></a>
          ) : (
            <a className="dtl__btn" href={s.href} onClick={(e) => { e.preventDefault(); onOpenPage(s.href); }}>{s.cta} <span aria-hidden="true">→</span></a>
          )}
          <button className="dtl__back" type="button" onClick={leave}>Back to the showcase</button>
        </div>
      </article>
    </div>
  );
}

function Piece({ make, drag, scrolled }: { make: () => THREE.Object3D | Promise<THREE.Object3D>; drag: React.MutableRefObject<{ on: boolean; vx: number; ry: number; rx: number; idle: number }>; scrolled: React.MutableRefObject<number> }) {
  const [obj, setObj] = useState<THREE.Object3D | null>(null);
  const spin = useRef<THREE.Group>(null);
  const born = useRef(0);
  useEffect(() => {
    let alive = true;
    Promise.resolve(make()).then((o) => {
      if (!alive) return;
      // every piece the same size on the paper: about 2.7 m across, standing on the floor
      const g = new THREE.Group(); g.add(o); setObj(normalise(g, 2.7));
    });
    return () => { alive = false; };
  }, [make]);
  const lift = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const g = spin.current; if (!g) return;
    const d = drag.current;
    born.current = Math.min(1, born.current + dt / 0.9);
    if (!d.on) { d.idle += dt; d.vx *= Math.exp(-dt * 3); d.ry += d.vx + (d.idle > 1.2 ? dt * 0.22 : 0); d.rx *= Math.exp(-dt * 1.5); }
    g.rotation.y += (d.ry - g.rotation.y) * (1 - Math.exp(-dt * 8));
    g.rotation.x += (d.rx - g.rotation.x) * (1 - Math.exp(-dt * 8));
    // arrives from the push-in: a little larger, settling
    const b = 1 - Math.pow(1 - born.current, 3);
    g.scale.setScalar(1.12 - 0.12 * b);
    // scrolled: the piece lifts up and away (the layer sets --p)
    lift.set(0, scrolled.current * 1.4, 0); g.position.lerp(lift, 1 - Math.exp(-dt * 10));
  });
  return obj ? <group ref={spin}><primitive object={obj} /></group> : null;
}
