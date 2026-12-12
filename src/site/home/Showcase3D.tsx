import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, MeshReflectorMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { RANGE, SERVICES } from '../content';
import { navigate } from '../sitemap';
import { machine, formwork, rtarium, premix, admix } from '../three/models';
import ShowcaseDetail, { type From } from './ShowcaseDetail';
import { alcove, contactShadow, foot, plinth, type Screen } from './room';

/**
 * The showroom (2026-12-12, after the owner's reference images and reviews).
 *
 * One dark round room with the five products on a ring, each in an alcove: a low round plinth with a warm light line in
 * the shadow gap under its edge, a curved LED wall wrapping round close behind it, running down behind the plinth, its
 * film shaded down so the product leads (the crew on one side, the result on the other). The section scrolls in on
 * the first product: the camera comes in from further back (no fade, all in the scroll), then holds, its name over it,
 * the product turning slowly and singled out by its light; then the camera turns to the next. The scroll is continuous:
 * the room stops where the hand stops, nothing snaps. The pointer steers the camera and tilts the product a hair.
 * Explore opens the product's own view. After the last product the page goes on to the five as cards.
 *
 * Light enough for a laptop: one pass (no post-processing, glows drawn, true MSAA), drawn only as fast as anything
 * changes (the scroll, the pointer, a film's frames; the slow turn at 30 a second), one film playing, two lights moving.
 */
export const ORDER = ['h1', 'formwork', 'rtarium', 'premix', 'admix'] as const;
type Id = (typeof ORDER)[number];
const N = ORDER.length, STEP = (Math.PI * 2) / N;
const SHOW = ORDER.map((id) => SERVICES.find((s) => s.id === id)!);
const pad = (n: number) => String(n).padStart(2, '0');

// ------------------------------------------------------------------ the room (metres; station i at angle i * STEP, facing the middle)
const R0 = 9.6;                                        // the stations' ring
const PL = { r: 2.25, h: 0.22 };                       // the plinth
const ALC = { r: 4.3, y0: 0.02, h: 3.2, arc: (196 * Math.PI) / 180, ceil: 4.5 };    // the wall: close behind the plinth, so it reads big and runs down behind it
const dirOf = (a: number, v = new THREE.Vector3()) => v.set(Math.sin(a), 0, Math.cos(a));
/** each product as it stands: height, its lift off the plinth's top (the basalt mesh's steel foot), its turn to the camera, and
 *  the reach of its contact shadow */
const STAGE: Record<Id, { height: number; lift: number; turn: number; shadow: number }> = {
  h1: { height: 2.15, lift: 0, turn: -0.62, shadow: 1.55 },
  formwork: { height: 2.2, lift: 0, turn: Math.PI - 0.2, shadow: 1.75 },     // the outside of the corner to the camera: ribbed backs, walers, pins
  rtarium: { height: 1.95, lift: 0.045, turn: 0.22, shadow: 1.0 },
  premix: { height: 1.62, lift: 0, turn: -0.28, shadow: 1.2 },
  admix: { height: 1.52, lift: 0, turn: -0.34, shadow: 1.1 },
};
const STANDS: Partial<Record<Id, number[]>> = { premix: [0.8, -0.8], admix: [0.7, -0.7] };
const MAKE: Record<Id, () => Promise<THREE.Object3D>> = {
  h1: async () => machine(), formwork: async () => formwork(), premix: async () => premix(), admix: async () => admix(),
  rtarium: async () => { const o = await rtarium(); o.children[0].rotation.set(-Math.PI / 2, 0, 0); return o; },   // the mesh stands up
};

// ------------------------------------------------------------------ the journey
// J: -1 as the section pins, the camera further back from the first product; it comes in by 0. Then one unit per
// product: its hold, then the turn to the next; the last product ends on its hold.
const HOLD = 0.64;
const PX_PER_STATION = 1250;
const J_LAST = N - 1 + HOLD;
const LEAD = 0.8;                                      // screens of scroll for the way in
const NEAR = 1.4;                                      // in a hold the camera stands this far in from the ring's middle: the product closer
const EYE = 1.22;                                      // level, a little below the products' middle: they read tall
const VFOV = (30 * Math.PI) / 180;                     // a long lens: products true, not distorted
const HFOV_MIN = (34 * Math.PI) / 180;                 // narrow screens open the lens so the plinth still fits across
const SHIFT = 0.06;                                    // the horizon a little below the middle (the frustum shifted, not tilted)
const SPIN = 0.1;                                      // the products' own slow turn (rad/s: about a minute a turn)
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoother = (x: number) => { const t = clamp01(x); return t * t * t * (t * (t * 6 - 15) + 10); };
/** the lens for a station's hold at this aspect */
const holdFov = (aspect: number) => Math.min((75 * Math.PI) / 180, Math.max(VFOV, 2 * Math.atan(Math.tan(HFOV_MIN / 2) / aspect)));

type Pose = { pos: THREE.Vector3; look: THREE.Vector3; fov: number; shift: number; turn: number };
/** in front of station i: stood in from the ring's middle, level (it never zooms in: the product is singled out by light) */
function hold(i: number, aspect: number, p: Pose) {
  const a = i * STEP;
  dirOf(a, p.pos).multiplyScalar(NEAR); p.pos.y = EYE;
  dirOf(a, p.look).multiplyScalar(R0 + 4); p.look.y = EYE;
  p.fov = holdFov(aspect); p.shift = SHIFT; p.turn = 0;
}
const PA: Pose = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 0, shift: 0, turn: 0 };
const PB: Pose = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 0, shift: 0, turn: 0 };
const DIR = new THREE.Vector3();
/** where the camera stands and looks at journey J */
function poseAt(J: number, aspect: number, p: Pose) {
  if (J < 0) {
    // the way in: from further back and a little higher, coming level as it arrives (all in the scroll)
    const e = smoother(J + 1);
    hold(0, aspect, p);
    p.pos.addScaledVector(dirOf(0, DIR), -5.2 * (1 - e)); p.pos.y += 0.9 * (1 - e);
    p.look.y += 0.35 * (1 - e);
    p.fov *= 1 + 0.18 * (1 - e);
    return;
  }
  const i = Math.min(N - 1, Math.floor(J)), f = J - i;
  if (i >= N - 1 || f <= HOLD) { hold(i, aspect, p); return; }
  // the turn: back towards the middle and round, the lens opening a little
  const v = (f - HOLD) / (1 - HOLD), w = smoother(v);
  hold(i, aspect, PA); hold(i + 1, aspect, PB);
  p.pos.copy(PA.pos).lerp(PB.pos, w);
  p.look.copy(p.pos).add(dirOf((i + w) * STEP, DIR).multiplyScalar(R0 + 4)); p.look.y = EYE;
  p.turn = Math.sin(Math.PI * v);
  p.fov = PA.fov * (1 + 0.2 * p.turn); p.shift = SHIFT;
}
/** the product in front, and where it is in its hold (0..1; beyond while turning away, below 0 while coming in) */
function stationAt(J: number) {
  if (J < 0) return { i: 0, u: J / HOLD };
  const k = Math.min(N - 1, Math.floor(J + (1 - HOLD) / 2));
  return { i: k, u: (J - k) / HOLD };
}

export default function Showcase3D({ id }: { id: string }) {
  const wrap = useRef<HTMLElement>(null);
  const time = useRef({ target: -1, now: -1 });
  const [inRange, setNear] = useState(false);
  // the room is built only once the visitor heads for it (building it blocks the page a moment: never on the films)
  const [armed, setArmed] = useState(false);
  const near = inRange && armed;
  const [live, setLive] = useState(false);              // it renders only while on screen
  const [at, setAt] = useState({ i: 0, u: -1 / HOLD });
  const [vh, setVh] = useState(() => window.innerHeight);
  const lead = Math.round(vh * LEAD);
  const total = lead + J_LAST * PX_PER_STATION;
  const kick = useRef<() => void>(() => {});           // asks the scene for a frame (it draws only on demand)

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '80% 0px' });
    const io2 = new IntersectionObserver(([e]) => setLive(e.isIntersecting), { rootMargin: '0px' });
    if (wrap.current) { io.observe(wrap.current); io2.observe(wrap.current); }
    const onScroll = () => {
      const el = wrap.current; if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.top < innerHeight * 1.5) setArmed(true);
      const D = Math.round(innerHeight * LEAD), s = Math.min(D + J_LAST * PX_PER_STATION, Math.max(0, -r.top));
      time.current.target = s < D ? -1 + s / D : (s - D) / PX_PER_STATION;
      kick.current();
    };
    const onResize = () => { setVh(window.innerHeight); onScroll(); };
    const arm = () => setArmed(true);
    addEventListener('h1:intro-done', arm);
    // the hero's last film reached: the visitor is about to come down, so build now, once its move is done
    let late = 0;
    const soon = () => { clearTimeout(late); late = window.setTimeout(arm, 1400); };
    addEventListener('h1:hero-last', soon);
    onScroll(); time.current.now = time.current.target;
    addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onResize);
    return () => {
      io.disconnect(); io2.disconnect(); clearTimeout(late);
      removeEventListener('scroll', onScroll); removeEventListener('resize', onResize); removeEventListener('h1:intro-done', arm); removeEventListener('h1:hero-last', soon);
    };
  }, []);

  // Explore: the product's own view opens over the room. Deep link #/explore/<id>; back, Esc or X close it. The cards
  // after the room open it the same way (a #/explore/ link)
  const measure = useRef<(() => From | null) | null>(null);
  const [detail, setDetail] = useState<{ id: Id; from: From | null } | null>(null);
  const open = (pid: Id) => { setDetail({ id: pid, from: measure.current?.() ?? null }); history.pushState({ explore: pid }, '', `#/explore/${pid}`); };
  const close = (pop = false) => { setDetail(null); if (!pop && location.hash.startsWith('#/explore/')) history.back(); };
  useEffect(() => {
    const fromHash = () => {
      const m = /^#\/explore\/(\w+)/.exec(location.hash);
      const pid = m && (ORDER as readonly string[]).includes(m[1]) ? (m[1] as Id) : null;
      setDetail((d) => (pid ? (d?.id === pid ? d : { id: pid, from: null }) : null));
    };
    fromHash();
    addEventListener('popstate', fromHash); addEventListener('hashchange', fromHash);
    return () => { removeEventListener('popstate', fromHash); removeEventListener('hashchange', fromHash); };
  }, []);

  const s = SHOW[at.i], words = RANGE.room[ORDER[at.i]];
  const vis = at.u > -0.2 && at.u < 1.12 && !detail;     // the product's words show through its hold
  const go = (e: React.MouseEvent) => { e.preventDefault(); open(ORDER[at.i]); };
  return (
    <section ref={wrap} id={id} className="show3d" data-theme="dark" style={{ height: `calc(${Math.round(total)}px + 100svh)` }} aria-label="The product showroom">
      <div className="show3d__sticky">
        {near && (
          <Canvas className="show3d__canvas" frameloop={live ? 'demand' : 'never'} dpr={[1, 1.25]} gl={{ antialias: true, powerPreference: 'high-performance' }}
            onCreated={(state) => {
              state.gl.toneMapping = THREE.NeutralToneMapping; state.gl.toneMappingExposure = 1.0; state.gl.outputColorSpace = THREE.SRGBColorSpace;
              if (import.meta.env.DEV) (window as unknown as { __showroom: unknown }).__showroom = state;   // for checks in development
            }}>
            <color attach="background" args={['#060606']} />
            <Suspense fallback={null}>
              <Room time={time} measure={measure} onStation={setAt} exploring={detail?.id ?? null} live={live} kick={kick} />
            </Suspense>
          </Canvas>
        )}
        <div className="show__scrim" aria-hidden="true" />

        {/* the product in front: what it is, its name; Explore; where it stands in the five; what it does */}
        <div className={`room ${vis ? 'is-on' : ''}`} aria-live="polite">
          <div className="room__head" key={at.i}>
            <p className="room__kicker">{words.kicker}</p>
            <h2 className="room__title">{s.name}</h2>
          </div>
          <div className="room__foot" key={`f${at.i}`}>
            <a className="room__go" href={`#/explore/${ORDER[at.i]}`} onClick={go} tabIndex={vis ? 0 : -1}>
              Explore {s.name} <span aria-hidden="true">→</span>
            </a>
          </div>
          <p className="room__line" key={`l${at.i}`}>{words.line}</p>
          <p className="room__count" aria-label={`Product ${at.i + 1} of ${N}`}><b>{pad(at.i + 1)}</b> / {pad(N)}</p>
        </div>
      </div>
      {detail && <ShowcaseDetail key={detail.id} service={SHOW[ORDER.indexOf(detail.id)]} index={ORDER.indexOf(detail.id)} total={ORDER.length} make={MAKE[detail.id]} from={detail.from} onClose={() => close()} onOpenPage={(href) => { close(true); history.replaceState(null, '', location.pathname); navigate(href); }} />}
    </section>
  );
}

// ------------------------------------------------------------------ the room
type Ease = React.MutableRefObject<{ target: number; now: number }>;
type Film = { i: number; screen: Screen; poster: THREE.Texture; video: HTMLVideoElement | null; vtex: THREE.VideoTexture | null; on: boolean };
function Room({ time, measure, onStation, exploring, live: onScreen, kick }: {
  time: Ease; measure: React.MutableRefObject<(() => From | null) | null>; onStation: (s: { i: number; u: number }) => void;
  exploring: Id | null; live: boolean; kick: React.MutableRefObject<() => void>;
}) {
  const { camera, size, invalidate, gl, scene } = useThree();
  const heroes = useRef<Partial<Record<Id, THREE.Object3D[]>>>({});
  const ptr = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const last = useRef('');
  useEffect(() => { kick.current = () => invalidate(); return () => { kick.current = () => {}; }; }, [invalidate, kick]);

  // the five alcoves on the ring, each facing the middle (its local +z points inwards): plinth, wall, soffit, product
  const built = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const films: Film[] = [];
    const stations = ORDER.map((pid, i) => {
      const g = new THREE.Group(); g.name = `STATION_${pid}`;
      dirOf(i * STEP, g.position).multiplyScalar(R0); g.rotation.y = i * STEP + Math.PI;
      const st = STAGE[pid];
      g.add(plinth(PL.r, PL.h));
      if (pid === 'rtarium') g.add(foot(1.24, st.lift, 0.2, PL.h));     // the mesh stands in a slim steel foot; the rest stand on the plinth itself
      g.add(contactShadow(st.shadow, PL.h + st.lift));
      const poster = loader.load(`/home/wall/${pid}.webp`, () => invalidate()); poster.colorSpace = THREE.SRGBColorSpace;
      const screen = alcove(ALC.r, ALC.y0, ALC.h, ALC.arc, ALC.ceil, poster);
      g.add(screen.group);
      films.push({ i, screen, poster, video: null, vtex: null, on: false });
      return g;
    });
    return { stations, films };
  }, [invalidate]);
  useEffect(() => () => {
    built.films.forEach((f) => { if (f.video) { f.video.pause(); f.video.removeAttribute('src'); f.video.load(); } f.vtex?.dispose(); f.poster.dispose(); });
  }, [built]);

  // the products, each on its plinth (scaled to its staged height); bags and cans side by side
  useEffect(() => {
    let alive = true;
    const added: THREE.Object3D[] = [];
    ORDER.forEach(async (pid, i) => {
      const home = built.stations[i], s = STAGE[pid], top = PL.h + s.lift;
      const obj = await MAKE[pid]();
      if (!alive) return;
      const xs = STANDS[pid];
      if (xs) {
        const items = [...obj.children[0].children];
        heroes.current[pid] = items.map((item, k) => {
          item.removeFromParent(); item.position.set(0, item.position.y, 0); item.rotation.set(0, 0, 0); item.updateMatrixWorld(true);
          const b = new THREE.Box3().setFromObject(item), hgt = b.getSize(new THREE.Vector3()).y;
          const pv = new THREE.Group(); pv.add(item); item.position.y -= b.min.y;
          pv.scale.setScalar(s.height / Math.max(0.001, hgt)); pv.position.set(xs[k], top, 0); pv.rotation.y = s.turn;
          pv.userData.turn = s.turn;
          home.add(pv); added.push(pv);
          return pv;
        });
      } else {
        const pivot = new THREE.Group(); pivot.add(obj); obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(obj), sz = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
        obj.position.set(-c.x, -box.min.y, -c.z); pivot.scale.setScalar(s.height / Math.max(0.001, sz.y)); pivot.position.y = top; pivot.rotation.y = s.turn;
        pivot.userData.turn = s.turn;
        home.add(pivot); added.push(pivot); heroes.current[pid] = [pivot];
      }
      invalidate();
    });
    return () => { alive = false; added.forEach((o) => o.removeFromParent()); heroes.current = {}; };
  }, [built, invalidate]);

  useEffect(() => {
    const move = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; ptr.current.tx = (e.clientX / innerWidth) * 2 - 1; ptr.current.ty = (e.clientY / innerHeight) * 2 - 1; invalidate(); };
    addEventListener('pointermove', move);
    return () => removeEventListener('pointermove', move);
  }, [invalidate]);
  useEffect(() => { if (!exploring) Object.values(heroes.current).forEach((hs) => hs?.forEach((h) => { h.visible = true; })); invalidate(); }, [exploring, invalidate]);
  // off screen nothing is drawn; the films stop with it
  useEffect(() => { if (!onScreen) built.films.forEach((f) => film(f, false)); else invalidate(); }, [onScreen, built]);   // eslint-disable-line react-hooks/exhaustive-deps

  // where the product in front stands on screen (px), how tall, and how it is turned to the camera (Explore's match cut)
  useEffect(() => {
    measure.current = () => {
      const hs = heroes.current[ORDER[stationAt(time.current.now).i]]; if (!hs) return null;
      const box = new THREE.Box3(); hs.forEach((h) => box.expandByObject(h));
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const v = new THREE.Vector3();
      for (let k = 0; k < 8; k++) {
        v.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(camera);
        const px = (v.x + 1) / 2 * size.width, py = (1 - v.y) / 2 * size.height;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      const qh = hs[0].getWorldQuaternion(new THREE.Quaternion());
      const d = camera.getWorldDirection(new THREE.Vector3());
      return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, h: y1 - y0, yaw: new THREE.Euler().setFromQuaternion(qh, 'YXZ').y - Math.atan2(-d.x, -d.z) };
    };
    return () => { measure.current = null; };
  }, [camera, size, measure, time]);

  /** a station's film plays while its station is in front; its still shows until the film's first frame is up. Every
   *  new frame of the film asks the scene for one frame, so the room draws at the film's pace, not the screen's */
  const film = (f: Film, on: boolean) => {
    if (on === f.on) return;
    f.on = on;
    const u = f.screen.mat.uniforms;
    if (!on) { f.video?.pause(); u.map.value = f.poster; u.uDecode.value = 0; return; }
    if (!f.video) {
      const v = document.createElement('video');
      Object.assign(v, { src: `/home/wall/${ORDER[f.i]}.mp4`, muted: true, loop: true, playsInline: true, preload: 'auto', crossOrigin: 'anonymous' });
      v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
      const tex = new THREE.VideoTexture(v); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      v.addEventListener('playing', () => { if (f.on) { u.map.value = tex; u.uDecode.value = 1; invalidate(); } });
      const rv = v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
      const tick = () => { if (f.on) invalidate(); rv.requestVideoFrameCallback?.(tick); };
      if (rv.requestVideoFrameCallback) rv.requestVideoFrameCallback(tick);
      else v.addEventListener('timeupdate', () => { if (f.on) invalidate(); });
      f.video = v; f.vtex = tex;
    }
    f.video.currentTime = 0;
    f.video.play().catch(() => {});
  };

  const pose = useMemo<Pose>(() => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: VFOV, shift: 0, turn: 0 }), []);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), up: new THREE.Vector3(0, 1, 0), f: new THREE.Vector3(), r: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler(0, 0, 0, 'YXZ'), v: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3() }), []);
  const fill = useRef<THREE.DirectionalLight>(null);
  // the product's own light: a warm key above, in front of and to the left of it; a rim from behind and above that
  // draws its edges off the wall behind; both glide to the next product through a turn
  const key = useMemo(() => { const l = new THREE.SpotLight('#fff1df', 230, 15, 0.42, 0.75, 2); l.target.position.set(0, 1, R0); return l; }, []);
  const rim = useMemo(() => { const l = new THREE.SpotLight('#fff3e3', 140, 9, 0.5, 0.85, 2); l.target.position.set(0, 1, R0); return l; }, []);
  const keyAt = (i: number, pos: THREE.Vector3, tgt: THREE.Vector3) => {
    const a = i * STEP, st = STAGE[ORDER[i]];
    dirOf(a, pos).multiplyScalar(R0 - 3.1); pos.addScaledVector(dirOf(a + Math.PI / 2, tmp.v), -1.7); pos.y = 6.2;
    dirOf(a, tgt).multiplyScalar(R0); tgt.y = PL.h + st.lift + st.height * 0.5;
  };
  const rimAt = (i: number, pos: THREE.Vector3, tgt: THREE.Vector3) => {
    const a = i * STEP, st = STAGE[ORDER[i]];
    dirOf(a, pos).multiplyScalar(R0 + 2.6); pos.addScaledVector(dirOf(a + Math.PI / 2, tmp.v), 1.2); pos.y = 4.4;
    dirOf(a, tgt).multiplyScalar(R0); tgt.y = PL.h + st.lift + st.height * 0.62;
  };

  // (development) the cards' pictures: each product on its plinth under its own light, its wall away, saved through the
  // dev server's frame sink (renders/<dir>/f_0000i.png), then encoded into public/home/cards
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __heroes: typeof heroes.current }).__heroes = heroes.current;
    // dev: each product alone on a transparent ground, framed tight, for the cards under one roof (public/home/cards)
    (window as unknown as { __cutouts: (dir?: string) => Promise<void> }).__cutouts = async (dir = 'cutouts') => {
      const W = 1600, H = 2000, prev = { size: gl.getSize(new THREE.Vector2()), dpr: gl.getPixelRatio(), bg: scene.background };
      const TURN: Record<string, number> = { h1: -0.42, formwork: Math.PI + 0.32, rtarium: 0.5, premix: -0.12, admix: -0.16 };
      const cam = new THREE.PerspectiveCamera(22, W / H, 0.1, 80), vfov = THREE.MathUtils.degToRad(11), hfov = Math.atan(Math.tan(vfov) * (W / H));
      gl.setPixelRatio(1); gl.setSize(W, H, false); scene.background = null; gl.setClearColor(0x000000, 0);
      if (floorRef.current) floorRef.current.visible = false;
      for (let i = 0; i < N; i++) {
        const pid = ORDER[i], hs = heroes.current[pid] ?? [], st = built.stations[i];
        built.stations.forEach((g, k) => { g.visible = k === i; });
        const was = st.children.map((o) => o.visible); st.children.forEach((o) => { o.visible = hs.includes(o as THREE.Group); });
        hs.forEach((h) => { h.rotation.set(0, (TURN[pid] ?? 0), 0); h.updateMatrixWorld(true); });
        const box = new THREE.Box3(); hs.forEach((h) => box.expandByObject(h));
        const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
        const toMid = dirOf(i * STEP).negate(), across = Math.max(sz.x, sz.z) * 0.92;
        const dist = Math.max((sz.y / 2) / Math.tan(vfov) / 0.84, (across / 2) / Math.tan(hfov) / 0.86) + across / 2;
        cam.position.copy(c).addScaledVector(toMid, dist); cam.position.y += dist * Math.tan(THREE.MathUtils.degToRad(9));
        cam.lookAt(c); cam.updateProjectionMatrix();
        keyAt(i, key.position, key.target.position); key.target.updateMatrixWorld(); key.intensity = 250;
        rimAt(i, rim.position, rim.target.position); rim.target.updateMatrixWorld(); rim.intensity = 170;
        if (floorRef.current) floorRef.current.visible = false;          // (the floor's reflector shows it again every frame)
        gl.render(scene, cam);
        const url = gl.domElement.toDataURL('image/png');
        st.children.forEach((o, k) => { o.visible = was[k]; });
        await fetch(`/__frame?dir=${dir}&i=${i}`, { method: 'POST', body: await (await fetch(url)).blob() });
      }
      if (floorRef.current) floorRef.current.visible = true;
      gl.setPixelRatio(prev.dpr); gl.setSize(prev.size.x, prev.size.y, false); scene.background = prev.bg;
      invalidate();
    };
    (window as unknown as { __cardShots: (dir?: string) => Promise<void> }).__cardShots = async (dir = 'cards') => {
      const W = 900, H = 1100, prev = { size: gl.getSize(new THREE.Vector2()), dpr: gl.getPixelRatio(), bg: scene.background };
      const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 80);
      gl.setPixelRatio(1); gl.setSize(W, H, false); scene.background = new THREE.Color('#0d0c0b');
      for (let i = 0; i < N; i++) {
        built.stations.forEach((g, k) => { g.visible = k === i; });
        const alc = built.films[i].screen.group; alc.visible = false;
        const a = i * STEP, st = STAGE[ORDER[i]], c = dirOf(a).multiplyScalar(R0);
        (heroes.current[ORDER[i]] ?? []).forEach((h) => { h.rotation.set(0, (h.userData.turn as number) + 0.35, 0); });
        cam.position.copy(dirOf(a).multiplyScalar(R0 - 11.2)); cam.position.y = 2.1;
        cam.lookAt(c.x, PL.h + st.lift + st.height * 0.36, c.z); cam.updateProjectionMatrix();
        keyAt(i, key.position, key.target.position); key.target.updateMatrixWorld(); key.intensity = 240;
        rimAt(i, rim.position, rim.target.position); rim.target.updateMatrixWorld(); rim.intensity = 160;
        gl.render(scene, cam);
        const url = gl.domElement.toDataURL('image/png');
        await fetch(`/__frame?dir=${dir}&i=${i}`, { method: 'POST', body: await (await fetch(url)).blob() });
        alc.visible = true;
      }
      gl.setPixelRatio(prev.dpr); gl.setSize(prev.size.x, prev.size.y, false); scene.background = prev.bg;
      invalidate();
    };
  }, [gl, scene, built, invalidate]);   // eslint-disable-line react-hooks/exhaustive-deps

  const idle = useRef(0);
  const floorRef = useRef<THREE.Mesh>(null);
  const since = useRef<number[]>([]);                       // when each station last came into view (its slow turn starts there)
  useFrame(({ clock }, dtRaw) => {
    const dt = Math.min(0.05, dtRaw);
    const T = time.current;
    T.now += (T.target - T.now) * (1 - Math.exp(-dt * 7));            // a short glide on top of the page's own
    if (Math.abs(T.target - T.now) < 1e-4) T.now = T.target;
    const J = Math.max(-1, Math.min(J_LAST, T.now)), aspect = size.width / size.height;
    poseAt(J, aspect, pose);
    // which stations are drawn: the one in front and the one turned to (on the way in, only the first)
    const c = Math.max(0, Math.floor(J)), nx = Math.min(N - 1, c + 1), fr = J - c;
    built.stations.forEach((g, k) => {
      const v = J < 0 ? k === 0 : k === c || (k === nx && fr > HOLD - 0.06) || (k === c - 1 && fr < 0.06);
      // a product comes into view at its best angle (JET: its ribbed panels to the front) and turns slowly from there
      if (v && !g.visible) since.current[k] = clock.elapsedTime;
      g.visible = v;
    });
    // films: the product in front plays its film; mid-turn the next one starts
    const midTurn = J >= 0 && fr > HOLD + (1 - HOLD) * 0.45;
    let playing = false;
    built.films.forEach((f) => {
      film(f, onScreen && (f.i === c ? !(midTurn && nx !== c) : f.i === nx && midTurn));
      playing ||= f.on;
      f.screen.mat.uniforms.uOn.value = 1 - 0.45 * pose.turn;          // the walls dim a little more as the camera turns
    });
    // the product's light glides from this product to the next through the turn; it dims as the camera turns away and
    // comes up full as the next product arrives (on the way in, as the camera comes up to the first)
    const w = J >= 0 && fr > HOLD && c < N - 1 ? smoother((fr - HOLD) / (1 - HOLD)) : 0;
    keyAt(c, key.position, key.target.position); rimAt(c, rim.position, rim.target.position);
    if (w > 0) {
      keyAt(nx, tmp.a, tmp.b); key.position.lerp(tmp.a, w); key.target.position.lerp(tmp.b, w);
      rimAt(nx, tmp.a, tmp.b); rim.position.lerp(tmp.a, w); rim.target.position.lerp(tmp.b, w);
    }
    key.target.updateMatrixWorld(); rim.target.updateMatrixWorld();
    const lit = (J < 0 ? 0.55 + 0.45 * smoother(J + 1) : 1) * (1 - 0.55 * pose.turn);
    key.intensity = 240 * lit; rim.intensity = 150 * lit;
    // a cool fill follows the view from the right
    tmp.f.copy(pose.look).sub(pose.pos).setY(0).normalize(); tmp.r.crossVectors(tmp.f, tmp.up).normalize();
    const atv = tmp.v.copy(pose.pos).addScaledVector(tmp.f, R0);
    if (fill.current) { fill.current.position.copy(atv).addScaledVector(tmp.f, -8).addScaledVector(tmp.r, 6).setY(4); fill.current.target.position.copy(atv); fill.current.target.updateMatrixWorld(); }
    // the camera, with a hint of parallax from the pointer
    const P = ptr.current; P.x += (P.tx - P.x) * (1 - Math.exp(-dt * 4)); P.y += (P.ty - P.y) * (1 - Math.exp(-dt * 4));
    camera.position.copy(pose.pos);
    tmp.m.lookAt(pose.pos, pose.look, tmp.up); camera.quaternion.setFromRotationMatrix(tmp.m);
    tmp.e.set(-P.y * 0.012, -P.x * 0.02, 0); camera.quaternion.multiply(tmp.q.setFromEuler(tmp.e));
    const pc = camera as THREE.PerspectiveCamera, k = 1 + 2 * pose.shift;
    const fovFull = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(pose.fov / 2) * k));
    if (Math.abs(pc.fov - fovFull) > 1e-3 || Math.abs(pc.aspect - aspect / k) > 1e-4) {
      pc.fov = fovFull; pc.aspect = aspect / k;
      if (pose.shift > 1e-4) pc.setViewOffset(size.width, size.height * k, 0, 0, size.width, size.height); else pc.clearViewOffset();
      pc.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    // the products turn slowly on their own (about a minute a turn); the one in front leans a hair towards the pointer
    const st = stationAt(J);
    ORDER.forEach((pid, i) => {
      const hs = heroes.current[pid]; if (!hs) return;
      const front = i === st.i, spin = (clock.elapsedTime - (since.current[i] ?? 0)) * SPIN;
      for (const h of hs) { h.rotation.y = (h.userData.turn as number) + spin + (front ? P.x * 0.1 : 0); h.rotation.x = front ? P.y * 0.02 : 0; }
    });
    const k2 = `${st.i}|${Math.round(st.u * 40)}`;
    if (k2 !== last.current) { last.current = k2; onStation({ i: st.i, u: st.u }); }
    // the next frame: at once while the scroll or the pointer still moves; otherwise the slow turn needs no more than
    // 30 a second, and while a film plays its own frames ask for them (so the room never draws faster than it changes)
    if (T.now !== T.target || Math.abs(P.tx - P.x) > 1e-4 || Math.abs(P.ty - P.y) > 1e-4) invalidate();
    else if (!playing && onScreen) { clearTimeout(idle.current); idle.current = window.setTimeout(() => invalidate(), 33); }
  });
  useEffect(() => () => clearTimeout(idle.current), []);

  return (
    <>
      {built.stations.map((g) => <primitive key={g.name} object={g} />)}
      {/* a flat, dark polished floor: only a soft, even glow of what stands on it (no streaks, no grain) */}
      <mesh ref={floorRef} position-y={0.001} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[R0 + ALC.r + 1.2, 160]} />
        <MeshReflectorMaterial color="#1c1a18" roughness={0.78} metalness={0} envMapIntensity={0.15} blur={[420, 420]} resolution={384}
          mixBlur={1} mixStrength={1.05} mixContrast={1} depthScale={0} mirror={0} />
      </mesh>
      <primitive object={key} /><primitive object={key.target} />
      <primitive object={rim} /><primitive object={rim.target} />
      <hemisphereLight args={['#fff7ec', '#1d1a17', 0.32]} />
      <directionalLight ref={fill} intensity={0.5} color="#e3ebf1" />
      {/* a studio all round: glossy surfaces always have something to reflect */}
      <Environment resolution={128} frames={1}>
        <color attach="background" args={['#24211e']} />
        <Lightformer form="rect" intensity={1.6} color="#ffffff" scale={[10, 3, 1]} position={[0, 6, -5]} rotation-x={Math.PI / 3} />
        <Lightformer form="rect" intensity={0.9} color="#f2ede6" scale={[3, 7, 1]} position={[-8, 2, 0]} rotation-y={Math.PI / 2} />
        <Lightformer form="rect" intensity={0.9} color="#f2ede6" scale={[3, 7, 1]} position={[8, 2, 0]} rotation-y={-Math.PI / 2} />
        <Lightformer form="rect" intensity={0.7} color="#ffffff" scale={[10, 4, 1]} position={[0, 3, 8]} rotation-y={Math.PI} />
        <Lightformer form="ring" intensity={2} color="#fff3e4" scale={13} position={[0, 2.4, 0]} rotation-x={Math.PI / 2} />
      </Environment>
    </>
  );
}
