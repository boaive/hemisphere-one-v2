import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import type { Service } from '../content';
import { normalise } from '../three/models';

/** where the product stood in the room when Explore was pressed: screen centre and height (px), and its turn to the camera */
export type From = { cx: number; cy: number; h: number; yaw: number };

const CUT = 1.15;            // seconds: the glide from the room's framing to the middle of the paper
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Explore, as a match cut. The product's own view opens over the room with the product drawn exactly where, as large
 * as and turned as it stood there; the room dissolves to paper around it, then it glides to the middle and the words
 * come in. Drag turns it; scrolling lifts it away and brings in its story, with a thin progress line on the left.
 * X, Esc or back play the cut in reverse, to the same point in the journey.
 */
export default function ShowcaseDetail({ service: s, index, total, make, from, onClose, onOpenPage }: {
  service: Service; index: number; total: number; make: () => Promise<THREE.Object3D>; from: From | null;
  onClose: () => void; onOpenPage: (href: string) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const drag = useRef({ on: false, x: 0, y: 0, vx: 0, ry: from ? from.yaw : -0.6, rx: 0, idle: 0 });
  const scrolled = useRef(0);
  const cut = useRef({ t: 0, dir: 1 });                 // 0: as in the room, 1: at rest on the paper

  const leave = () => {
    if (leaving) return;
    setLeaving(true); cut.current.dir = -1;
    // turn back to the angle it stands at in the room (the nearest way round)
    const d = drag.current; d.on = false; d.vx = 0; d.rx = 0;
    if (from) d.ry = from.yaw + Math.round((d.ry - from.yaw) / (2 * Math.PI)) * 2 * Math.PI;
    layer.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(onClose, CUT * 1000 + 150);
  };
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

  const state = leaving ? 'is-leaving' : shown ? 'is-on' : '';
  return (
    <div ref={layer} className={`dtl ${state} ${from ? 'is-cut' : ''}`} role="dialog" aria-modal="true" aria-labelledby="dtl-title" onScroll={onScroll}>
      <div className="dtl__paper" aria-hidden="true" />
      <button ref={closeBtn} className="dtl__close" type="button" onClick={leave} aria-label="Close and return to the showcase">
        <span aria-hidden="true" />
      </button>
      {/* (2026-12-03) one screen: the name across the top, the product on the left, its story on the right */}
      <div className="dtl__layout">
        <header className="dtl__head">
          <p className="dtl__kicker"><span>{String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</span>{s.family}</p>
          <h2 className="dtl__title" id="dtl-title">{s.name}</h2>
          <p className="dtl__line">{s.line}</p>
        </header>
        <div className="dtl__stage">
          <div className="dtl__canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <Canvas dpr={[1, 1.8]} camera={{ fov: 28, position: [0, 1.7, 7.2] }} gl={{ antialias: true, alpha: true }}
              onCreated={({ gl, camera }) => { gl.toneMapping = THREE.AgXToneMapping; gl.setClearColor(0x000000, 0); camera.lookAt(0, 0.45, 0); }}>
              <Suspense fallback={null}>
                <Piece make={make} drag={drag} scrolled={scrolled} from={from} cut={cut} />
              </Suspense>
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
          <p className="dtl__hint" aria-hidden="true">Drag to turn</p>
        </div>

        <article className="dtl__story">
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
            {s.external ? (
              <a className="dtl__btn" href={s.href} target="_blank" rel="noopener noreferrer">{s.cta} <span aria-hidden="true">↗</span></a>
            ) : (
              <a className="dtl__btn" href={s.href} onClick={(e) => { e.preventDefault(); onOpenPage(s.href); }}>{s.cta} <span aria-hidden="true">→</span></a>
            )}
            <button className="dtl__back" type="button" onClick={leave}>Back to the showcase</button>
          </div>
        </article>
      </div>
    </div>
  );
}

type Drag = React.MutableRefObject<{ on: boolean; vx: number; ry: number; rx: number; idle: number }>;
function Piece({ make, drag, scrolled, from, cut }: {
  make: () => Promise<THREE.Object3D>; drag: Drag; scrolled: React.MutableRefObject<number>; from: From | null;
  cut: React.MutableRefObject<{ t: number; dir: number }>;
}) {
  const { camera, size } = useThree();
  const [obj, setObj] = useState<THREE.Object3D | null>(null);
  const moveG = useRef<THREE.Group>(null);
  const spinG = useRef<THREE.Group>(null);
  const shadowG = useRef<THREE.Group>(null);
  // the start of the cut: the offset and scale that put the resting piece where it stood in the room
  const start = useRef<{ T: THREE.Vector3; s: number } | null>(null);
  useEffect(() => {
    let alive = true;
    make().then((o) => {
      if (!alive) return;
      // every piece the same size on the paper: about 2.7 m across, standing on the floor
      const g = new THREE.Group(); g.add(o); setObj(normalise(g, 2.7));
    });
    return () => { alive = false; };
  }, [make]);

  // once the piece is in: measure it at rest (turned as in the room) and solve for the room's framing
  useEffect(() => {
    const sp = spinG.current; if (!obj || !sp) return;
    sp.rotation.set(0, drag.current.ry, 0); sp.updateMatrixWorld(true);
    if (!from) { cut.current.t = 1; return; }
    camera.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const C0 = box.getCenter(new THREE.Vector3());
    let y0 = Infinity, y1 = -Infinity; const v = new THREE.Vector3();
    for (let k = 0; k < 8; k++) {
      v.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(camera);
      const py = (1 - v.y) / 2 * size.height; y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    const s = from.h / Math.max(1, y1 - y0);
    // the room's centre, unprojected to the depth of the resting centre
    const z = C0.clone().project(camera).z;
    const X = new THREE.Vector3((from.cx / size.width) * 2 - 1, 1 - (from.cy / size.height) * 2, z).unproject(camera);
    start.current = { T: X.sub(C0.multiplyScalar(s)), s };
    cut.current.t = -0.25;
  }, [obj, from, camera, size, drag, cut]);

  const lift = useMemo(() => new THREE.Vector3(), []);
  const pos = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const mg = moveG.current, sg = spinG.current; if (!mg || !sg) return;
    const d = drag.current, c = cut.current;
    // hold the room's framing a beat while the room dissolves, then glide
    c.t = THREE.MathUtils.clamp(c.t + (c.dir * dt) / CUT, -0.25, 1);
    const e = ease(Math.max(0, c.t));
    const st = start.current;
    if (st) { pos.copy(st.T).multiplyScalar(1 - e); mg.scale.setScalar(st.s + (1 - st.s) * e); } else { pos.set(0, 0, 0); mg.scale.setScalar(1); }
    lift.set(0, scrolled.current * 1.4 * e, 0);
    mg.position.copy(pos).add(lift);
    if (shadowG.current) shadowG.current.visible = c.t >= 1 && c.dir > 0 && scrolled.current < 0.05;
    // turning: free once settled (drag, then a slow idle turn); during the cut it keeps the room's angle
    if (!d.on) { d.idle += dt; d.vx *= Math.exp(-dt * 3); d.ry += d.vx + (d.idle > 1.6 && c.t >= 1 && c.dir > 0 ? dt * 0.22 : 0); d.rx *= Math.exp(-dt * 1.5); }
    sg.rotation.y += (d.ry - sg.rotation.y) * (1 - Math.exp(-dt * 8));
    sg.rotation.x += (d.rx - sg.rotation.x) * (1 - Math.exp(-dt * 8));
  });
  return (
    <>
      <group ref={moveG}>
        <group ref={spinG}>{obj && <primitive object={obj} />}</group>
      </group>
      {/* the shadow on the paper, once the piece has landed (it can't follow the glide) */}
      <group ref={shadowG} visible={false}>
        <ContactShadows position={[0, 0.001, 0]} opacity={0.4} scale={9} blur={2.6} far={3} color="#2a2620" />
      </group>
    </>
  );
}
