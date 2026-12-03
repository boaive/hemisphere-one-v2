import { Fragment, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, createPortal, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, MeshReflectorMaterial, Sparkles, useGLTF, useTexture } from '@react-three/drei';
import { EffectComposer, N8AO, Bloom, ToneMapping, Vignette, Noise } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { SERVICES } from '../content';
import { navigate } from '../sitemap';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { machine, formwork, rtarium, premix, admix } from '../three/models';
import ShowcaseDetail, { type From } from './ShowcaseDetail';
import { CHEM_LIFT, PREMIX_LIFT, stationProps } from './stationProps';

/**
 * The live product showcase (docs/SHOWCASE_3D.md): the five baked product stations (tools/stage/gallery.py ->
 * public/home/showcase/showcase.glb) are shown in one dark, round room, two places facing each other across it. The
 * camera stands in the middle: scrolling eases it in towards the station in front, then it turns on the spot, a full
 * 180 degrees, to the station behind, as in Cartier's Watches & Wonders room. The place behind the camera is always
 * set with the next station while it can't be seen, so the turns go on round all five and the last one comes back to
 * H1: the journey loops. Smoothed to a ~1 s glide. The products are live
 * models standing at their stations, turning on their own axis as you pass; the pointer steers the camera; the curved
 * screens play each product's film (public/home/screens/<id>.mp4). Workers (our own rigged figures from the films,
 * public/models/humans) do each station's job on a loop, like the artisans at their benches in the reference.
 */
const ORDER = ['h1', 'formwork', 'rtarium', 'premix', 'admix'] as const;
type Id = (typeof ORDER)[number];
// ------------------------------------------------------------------ the round room
// The journey J runs 0..5: each station has one unit, its hold (a slow push in) then the turn to the next; the turn
// after the last station comes round to H1 again. Two places face each other across the room; station k stands in
// place k % 2, and only the station in front and the one behind it are set at any time.
const J_END = ORDER.length;
// (2026-12-03) the last turn no longer comes round to H1: it comes to the finale, all five products framed side by
// side on the far wall, and the journey ends there after a short push in
const FINALE = ORDER.length;                                   // the finale's visit
const J_LAST = FINALE + 0.34;
const HOLD = 0.62;                                             // of each station's unit; the rest is the turn
const PX_PER_STATION = 3000;                                   // of scroll
// as authored for the straight gallery (tools/stage/gallery.py): the camera holds 10.9 m in front of a station's
// marker, 2.2 m up, looking at a point 1.8 m behind it (12.7 m away), a hair down
const R0 = 10.9, RP = 12.7, CAM_Y = 2.2, LOOK_Y = 1.89;
const PUSH = 0.6;
const SCREEN_TOP = 3.75;                                       // m: the top of every screen, clear of the title band                                              // the hold eases in this far either side of the middle
const YFOV = 0.6939551846210171, ASPECT0 = 16 / 9;            // the authored lens
const dirOf = (a: number, v = new THREE.Vector3()) => v.set(Math.sin(a), 0, Math.cos(a));
/** a station's frame: its content, laid out as in the straight gallery (station i at x = -13 i), is moved to one of
 *  the two places and turned to face the middle */
function ringOf(i: number) {
  const outer = new THREE.Group();
  const inner = new THREE.Group(); inner.position.x = 13 * i; outer.add(inner);
  const room = new THREE.Group(); room.scale.x = -1; inner.add(room);       // the baked sets were mirrored with the room
  const live = new THREE.Group(); inner.add(live);
  const r = { outer, inner, room, live, place: -1 };
  setPlace(r, i % 2);
  return r;
}
type Ring = ReturnType<typeof ringOf>;
function setPlace(r: Ring, place: number) {
  if (r.place === place) return;
  r.place = place; dirOf(place * Math.PI, r.outer.position).multiplyScalar(R0); r.outer.rotation.y = place * Math.PI;
  r.outer.updateMatrixWorld(true);
}
const smoother = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (t * (t * 6 - 15) + 10); };
/** where the camera stands and looks at journey J; `turn` is 0 in a hold, rising to 1 mid-turn. The camera never
 *  moves sideways: it eases in on the station in front, then turns on the spot. */
function poseAt(J: number, pos: THREE.Vector3, look: THREE.Vector3) {
  const i = Math.floor(J), f = J - i;
  const ahead = dirOf(i * Math.PI);
  let a = i * Math.PI, turn = 0;
  if (f <= HOLD) pos.copy(ahead).multiplyScalar(-PUSH + 2 * PUSH * (f / HOLD));
  else {
    // the end of this hold is the start of the next one (PUSH towards this station = -PUSH from the one behind)
    const w = (f - HOLD) / (1 - HOLD);
    a += Math.PI * smoother(w); turn = Math.sin(Math.PI * w);
    pos.copy(ahead).multiplyScalar(PUSH);
  }
  pos.y = CAM_Y;
  look.copy(pos).add(dirOf(a).multiplyScalar(RP)); look.y = LOOK_Y;
  return turn;
}
const SHOW = ORDER.map((id) => SERVICES.find((s) => s.id === id)!);
/** the product as it stands at its station (the detail view builds the same, so the cut between them matches) */
const MAKE: Record<Id, () => Promise<THREE.Object3D>> = {
  h1: async () => machine(), formwork: async () => formwork(), premix: async () => premix(), admix: async () => admix(),
  rtarium: async () => { const o = await rtarium(); o.children[0].rotation.set(-Math.PI / 2, 0, 0); return o; },   // the mesh stands up
};
// products a worker works on stand still (no turn on their own axis, no pointer turn), so the work lands on them:
// the world yaw they keep
const STILL: Partial<Record<Id, number>> = { h1: Math.PI + THREE.MathUtils.degToRad(32) };
// staged heights overridden: the RTARIUM mesh is the station's centre piece, large on its plinth
const HEIGHT: Partial<Record<Id, number>> = { rtarium: 1.9 };
// bags and cans stand each on their own stand (x offsets from the station's marker, as built in tools/stage/stage.py)
const STANDS = { premix: [0.75, -0.75], admix: [0.66, -0.66] };
// the accessory sets (SET_<id>: tables, tools, samples) are pushed this far further out from their product, so the
// product stands clear on its own
/**
 * (2026-12-03) Each station's own room: the floor's sheen, the wall low down and the haze take its product's colour
 * (H1 amber, JET green, RTARIUM bronze, Premix stone, Chemicals gold), cross-fading through each turn.
 */
const THEME: Record<Id, { floor: string; wall: string; fog: string }> = {
  h1: { floor: '#f2d98a', wall: '#4a3c14', fog: '#15120a' },
  formwork: { floor: '#b9e6a8', wall: '#1d4a26', fog: '#0a140c' },
  rtarium: { floor: '#e6cdb4', wall: '#4a3626', fog: '#130e0a' },
  premix: { floor: '#ece6da', wall: '#3e3a33', fog: '#11100e' },
  admix: { floor: '#f0dca6', wall: '#463818', fog: '#14110a' },
};
const SET_SPREAD = 1.7;
/** the large screen every station has (room metres) and its canvas width in pixels */
const BIG = { w: 8.4, h: 2.8, y0: 0.7, z: 5.3, px: 1600 };   // 3:1, the films' own shape: they fill it edge to edge
/** each screen's frame, in its product's material: H1 black steel, JET green, RTARIUM bronze, Premix stone, Chemicals gold */
const FRAME: Record<Id, { color: string; metal: number; rough: number; edge: string }> = {
  h1: { color: '#1b1f22', metal: 0.7, rough: 0.4, edge: '#fcd301' },
  formwork: { color: '#3fb535', metal: 0, rough: 0.45, edge: '#d9f5cf' },
  rtarium: { color: '#8a6e52', metal: 0.9, rough: 0.35, edge: '#e8b878' },
  premix: { color: '#d4cec2', metal: 0, rough: 0.6, edge: '#fcd301' },
  admix: { color: '#d2ad62', metal: 1, rough: 0.28, edge: '#fff1c4' },
};
function bigScreen(id: Id, i: number, mat: THREE.Material) {
  const g = new THREE.Group(); g.position.set(13 * i, 0, BIG.z); g.name = `BIG_${id}`;
  const f = FRAME[id], frame = new THREE.MeshStandardMaterial({ color: f.color, metalness: f.metal, roughness: f.rough });
  const edge = new THREE.MeshBasicMaterial({ color: f.edge, toneMapped: false });
  const yc = BIG.y0 + BIG.h / 2, b = 0.1;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(BIG.w, BIG.h), mat); scr.position.set(0, yc, 0); scr.rotation.y = Math.PI; g.add(scr);
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); };
  box(BIG.w + 2 * b, b, 0.14, 0, BIG.y0 + BIG.h + b / 2, 0.03, frame); box(BIG.w + 2 * b, b, 0.14, 0, BIG.y0 - b / 2, 0.03, frame);
  box(b, BIG.h, 0.14, -BIG.w / 2 - b / 2, yc, 0.03, frame); box(b, BIG.h, 0.14, BIG.w / 2 + b / 2, yc, 0.03, frame);
  box(BIG.w + 2 * b, BIG.h + 2 * b, 0.06, 0, yc, 0.12, new THREE.MeshStandardMaterial({ color: '#0c0f11', roughness: 0.8 }));
  box(BIG.w * 0.6, 0.014, 0.02, 0, BIG.y0 - b - 0.012, -0.05, edge);                       // a fine line of light under it
  for (const x of [-BIG.w * 0.32, BIG.w * 0.32]) box(0.12, BIG.y0 - b, 0.12, x, (BIG.y0 - b) / 2, 0.05, frame);   // its two legs
  g.traverse((o) => { (o as THREE.Mesh).castShadow = false; });
  return g;
}
/** one frame of a station's film onto its screen: a soft blow-up behind, the film itself in the middle */
function drawWall(w: { v: HTMLVideoElement; ctx: CanvasRenderingContext2D; cv: HTMLCanvasElement; small: HTMLCanvasElement; sctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture }) {
  const { v, ctx, cv, small, sctx } = w, vw = v.videoWidth, vh = v.videoHeight; if (!vw || !vh) return;
  const W = cv.width, H = cv.height, a = W / H, va = vw / vh;
  // (2026-12-03) the films are the screen's own 3:1 now: drawn straight, no blurred fill (the canvas blur was costly)
  if (Math.abs(va - a) < 0.03) { ctx.drawImage(v, 0, 0, W, H); w.tex.needsUpdate = true; return; }
  // cover, into the small canvas (its upscale is the blur)
  let sw = vw, sh = vh, sx = 0, sy = 0;
  if (va > a) { sw = vh * a; sx = (vw - sw) / 2; } else { sh = vw / a; sy = (vh - sh) / 2; }
  sctx.drawImage(v, sx, sy, sw, sh, 0, 0, small.width, small.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = 'blur(36px) saturate(1.1)';                   // a real soft blur, overscanned so its edges don't darken
  ctx.drawImage(small, -80, -80, W + 160, H + 160);
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(6, 8, 10, 0.6)'; ctx.fillRect(0, 0, W, H);
  // contain, sharp, in the middle
  const k = Math.min(W / vw, H / vh), dw = vw * k, dh = vh * k;
  ctx.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh);
  w.tex.needsUpdate = true;
}                                        // (2026-12-03) wider: the room has space either side
const TURN: Record<Id, number> = { h1: -32, formwork: -24, rtarium: -24, premix: -18, admix: -20 };   // as staged in Blender

/** where we are on the journey: the station, its local progress through the hold (0..1; beyond it while turning) */
function stationAt(J: number) {
  const k = Math.floor(J + (1 - HOLD) / 2);                     // the visit (5 is the finale, after the last turn)
  return { i: Math.min(k, FINALE), u: (J - k) / HOLD };
}

export default function Showcase3D({ id }: { id: string }) {
  const wrap = useRef<HTMLElement>(null);
  const time = useRef({ target: 0, now: 0 });
  const glow = useRef<HTMLDivElement>(null);
  const [inRange, setNear] = useState(false);
  // (2026-12-03) the room is built only once the visitor heads for it (has scrolled a quarter of a screen) or the intro
  // has finished or been skipped: building it (models, shaders) blocks the page for seconds and froze the intro film
  const [armed, setArmed] = useState(false);
  const near = inRange && armed;
  // (2026-12-03) the room renders only while it is on screen: mounted early (near) so it is ready, but idle while the
  // intro film plays above it, so the film never stutters
  const [live, setLive] = useState(false);
  const [at, setAt] = useState({ i: 0, u: 0 });
  const total = J_LAST * PX_PER_STATION;

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '60% 0px' });
    if (wrap.current) io.observe(wrap.current);
    const io2 = new IntersectionObserver(([e]) => setLive(e.isIntersecting), { rootMargin: '0px' });
    if (wrap.current) io2.observe(wrap.current);
    const onScroll = () => {
      const el = wrap.current; if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.top < innerHeight * 0.75) setArmed(true);
      const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
      time.current.target = p * J_LAST;
    };
    const arm = () => setArmed(true);
    addEventListener('h1:intro-done', arm);
    onScroll(); addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);
    return () => { io.disconnect(); io2.disconnect(); removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); removeEventListener('h1:intro-done', arm); };
  }, []);

  // Explore, as a match cut: the product's own view opens over the room with the product drawn exactly where, as large
  // as and turned as it stands in the room; the room dissolves to paper around it and the product glides to the
  // middle. Closing plays it back. Deep link #/explore/<id>; back, Esc or X return to the same point in the journey.
  const measure = useRef<(() => From | null) | null>(null);
  const burst = useRef<((id: Id) => boolean) | null>(null);
  const [detail, setDetail] = useState<{ id: Id; from: From | null } | null>(null);
  const opening = useRef(false);
  // Explore first breaks the product up into a swirl of light particles, then the product's view opens over the
  // room as they gather back (the detail view forms the product where they were)
  const open = (id: Id) => {
    if (opening.current) return;
    // (2026-12-03) a plain fade to the product's view: no particle burst, no match cut
    setDetail({ id, from: null }); history.pushState({ explore: id }, '', `#/explore/${id}`);
  };
  const close = (pop = false) => {
    setDetail(null);
    if (!pop && location.hash.startsWith('#/explore/')) history.back();
  };
  useEffect(() => {
    const fromHash = () => {
      const m = /^#\/explore\/(\w+)/.exec(location.hash);
      const id = m && (ORDER as readonly string[]).includes(m[1]) ? (m[1] as Id) : null;
      setDetail((d) => (id ? (d?.id === id ? d : { id, from: null }) : null));
    };
    fromHash();
    addEventListener('popstate', fromHash);
    return () => removeEventListener('popstate', fromHash);
  }, []);

  const fin = at.i >= FINALE;
  const s = SHOW[Math.min(at.i, SHOW.length - 1)];
  const vis = (fin ? at.u > -0.12 : at.u > -0.12 && at.u < 1.1) && !detail;   // the station's words show through its hold
  const go = (e: React.MouseEvent) => { e.preventDefault(); open(ORDER[at.i]); };
  return (
    <section ref={wrap} id={id} className="show3d" data-theme="dark" style={{ height: `calc(${Math.round(total)}px + 100svh)` }} aria-label="Product showcase">
      <div className="show3d__sticky">
        {near && (
          <Canvas className="show3d__canvas" frameloop={live ? 'always' : 'never'} dpr={[1, 1.6]} gl={{ antialias: true, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => { gl.toneMapping = THREE.AgXToneMapping; gl.outputColorSpace = THREE.SRGBColorSpace; }}>
            <color attach="background" args={['#070b0e']} />
            <fog attach="fog" args={['#0b1217', 13, 38]} />
            <Suspense fallback={null}>
              <Room time={time} measure={measure} onStation={setAt} glow={glow} burst={burst} exploring={detail?.id ?? null} onPick={open} live={live} />
            </Suspense>
            {/* (2026-12-03) the grade: contact shadows (AO) ground the models, a soft bloom on the screens and light lines,
                AgX, then a vignette and a fine grain */}
            <EffectComposer multisampling={0} enableNormalPass={false} frameBufferType={THREE.HalfFloatType}>
              <N8AO halfRes aoRadius={1.2} distanceFalloff={0.6} intensity={2.6} quality="performance" color="#050607" />
              <Bloom mipmapBlur luminanceThreshold={1.15} luminanceSmoothing={0.25} intensity={0.35} radius={0.6} />
              <ToneMapping mode={ToneMappingMode.AGX} />
              <Vignette offset={0.28} darkness={0.62} />
              <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.22} />
            </EffectComposer>
          </Canvas>
        )}
        <div className="show__scrim" aria-hidden="true" />
        <div ref={glow} className="show3d__turn" aria-hidden="true" />
        <div className={`show3d__copy ${vis ? 'is-on' : ''}`} aria-live="polite">
          {fin ? (
            <>
              <div className="show__head">
                <p className="show__kicker">Products and services</p>
                <h2 className="show__title">Under one roof</h2>
              </div>
              <div className="show__foot"><p className="show__line">All five, side by side. Choose a frame to explore it.</p></div>
            </>
          ) : (
            <>
              <div className="show__head">
                <p className="show__kicker"><span>{String(at.i + 1).padStart(2, '0')} / {String(SHOW.length).padStart(2, '0')}</span>{s.family}</p>
                <h2 className="show__title">{s.name}</h2>
              </div>
              <div className="show__foot">
                <p className="show__line">{s.line}</p>
                <a className="show__cta" href={`#/explore/${ORDER[at.i]}`} onClick={go}>
                  Explore <span aria-hidden="true">→</span>
                </a>
              </div>
            </>
          )}
        </div>
      </div>
      {detail && <ShowcaseDetail key={detail.id} service={SHOW[ORDER.indexOf(detail.id)]} index={ORDER.indexOf(detail.id)} total={ORDER.length} make={MAKE[detail.id]} from={detail.from} onClose={() => close()} onOpenPage={(href) => { close(true); history.replaceState(null, '', location.pathname); navigate(href); }} />}
    </section>
  );
}

/** a texture drawn on a mirrored mesh, flipped back so its picture reads the right way round */
function unmirror(t: THREE.Texture) { t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; t.offset.x = 1; t.needsUpdate = true; return t; }

type Ease = React.MutableRefObject<{ target: number; now: number }>;
function Room({ time, measure, onStation, glow, burst, exploring, onPick, live: onScreen }: { live: boolean; onPick: (id: Id) => void; time: Ease; measure: React.MutableRefObject<(() => From | null) | null>; onStation: (s: { i: number; u: number }) => void; glow: React.RefObject<HTMLDivElement>; burst: React.MutableRefObject<((id: Id) => boolean) | null>; exploring: Id | null }) {
  // where the workers stand to work on a product (named ANCHOR_<key> in the product, or made here)
  const anchors = useMemo(() => new Map<string, THREE.Object3D>(), []);
  const { scene } = useGLTF('/home/showcase/showcase.glb', '/draco/');
  const { camera, size } = useThree();
  // the five stations, each on its place round the ring
  const rings = useMemo(() => ORDER.map((_, i) => ringOf(i)), []);
  const ptr = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const last = useRef('');
  const heroes = useRef<Partial<Record<Id, THREE.Object3D[]>>>({});
  // the live products stand outside the mirrored room, so their labels read the right way round
  const live = useMemo(() => new THREE.Group(), []);
  const walls = useRef<{ i: number; v: HTMLVideoElement; ctx: CanvasRenderingContext2D; cv: HTMLCanvasElement; small: HTMLCanvasElement; sctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture }[]>([]);
  // the round room's floor: polished, pale where the stations stand on the ring, dark in the middle and at the walls
  const floorGeo = useMemo(() => {
    const g = new THREE.CircleGeometry(30, 160, 0, Math.PI * 2);
    const P = g.attributes.position, col = new Float32Array(P.count * 3);
    const lit = new THREE.Color('#4f5256'), dark = new THREE.Color('#08090a'), c = new THREE.Color();
    for (let i = 0; i < P.count; i++) {
      const r = Math.hypot(P.getX(i), P.getY(i));
      const u = Math.pow(THREE.MathUtils.smoothstep(r, 3, 13), 1.6) * (1 - THREE.MathUtils.smoothstep(r, 17, 27));
      c.copy(dark).lerp(lit, u).toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }, []);
  // its wall and ceiling: a dark drum, a little lighter low down, so the stations glow out of it
  const drum = useMemo(() => {
    const g = new THREE.CylinderGeometry(26, 26, 11, 128, 8, true); g.translate(0, 5.5, 0);
    const P = g.attributes.position, col = new Float32Array(P.count * 3);
    // tinted by the station's wall colour: dark at the floor line (where the floor's dark rim meets it), a glow band
    // a metre or two up, then falling away to black overhead, like a lit cyclorama
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i), v = THREE.MathUtils.smoothstep(y, 0, 1.6) * 0.75 + 0.25 - THREE.MathUtils.smoothstep(y, 1.8, 8) * 0.93;
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = Math.max(0.03, v);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }, []);

  // the baked look: each set shows its lightmap unlit; screens play their films
  useEffect(() => {
    const videos: HTMLVideoElement[] = [];
    const films: Record<string, { mat: THREE.MeshBasicMaterial }> = {};
    // (2026-12-03) every station's film plays on one large landscape screen of the same size (BIG): the film sharp in
    // the middle at its own shape, the rest of the screen filled with a soft, darkened blow-up of the same film, so a
    // portrait or square film still reads as a big screen, not a door. Drawn each frame for the stations on show.
    const film = (id: string) => {
      if (films[id]) return films[id].mat;
      const v = document.createElement('video');
      Object.assign(v, { src: `/home/screens/${id}.mp4`, muted: true, loop: true, playsInline: true, preload: 'metadata', crossOrigin: 'anonymous' });
      const cv = document.createElement('canvas'); cv.width = BIG.px; cv.height = Math.round(BIG.px * BIG.h / BIG.w);
      const ctx = cv.getContext('2d')!; ctx.fillStyle = THEME[id as Id].fog; ctx.fillRect(0, 0, cv.width, cv.height);
      const small = document.createElement('canvas'); small.width = 64; small.height = Math.round(96 * BIG.h / BIG.w);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; unmirror(tex);
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(0.78, 0.78, 0.78), side: THREE.DoubleSide, fog: false });
      // (2026-12-03) not played here: a film plays only while its station is on show (useFrame), so the screens never
      // decode in the background while the intro film plays above
      videos.push(v); films[id] = { mat };
      walls.current.push({ i: ORDER.indexOf(id as Id), v, ctx, cv, small, sctx: small.getContext('2d')!, tex });
      return mat;
    };
    scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      // the loaded scene is cached: always rebuild from the file's own material, so a remount (or coming back to
      // the home page) doesn't treat the replaced materials as unknown and turn the room black
      if (!m.userData.orig) m.userData.orig = m.material;
      const src = m.userData.orig as THREE.MeshStandardMaterial;
      if (o.name.startsWith('SCREEN_')) {
        film(o.name.split('_')[1]);                                                 // SCREEN_<station>_<k>: one film per station
      } else if (o.name === 'FLOOR') {
        m.visible = false;                                                         // drawn below as a polished floor
      } else if (o.name === 'SHELL' && src.emissiveMap) {
        // the room's walls: the bake is deepened to a cool graphite (the site's ink), so the stations glow out of a
        // dark, glossy room
        m.material = new THREE.MeshBasicMaterial({ map: src.emissiveMap, toneMapped: false, side: THREE.DoubleSide, color: new THREE.Color('#6b757d') });
      } else if (src.emissiveMap) {
        m.material = new THREE.MeshBasicMaterial({ map: src.emissiveMap, toneMapped: false, side: THREE.DoubleSide });
      } else {
        m.material = new THREE.MeshBasicMaterial({ color: '#0b0a09', side: THREE.DoubleSide });
      }
    });
    // the accessory sets step away from their product
    scene.traverse((o) => {
      if (!o.name.startsWith('SET_')) return;
      const hero = scene.getObjectByName(`HERO_${o.name.slice(4)}`); if (!hero) return;
      if (o.userData.x0 === undefined) o.userData.x0 = o.position.x;
      const d = o.userData.x0 - hero.position.x;
      o.position.x = o.userData.x0 + Math.sign(d || 1) * SET_SPREAD;
    });
    // stations whose staged set is replaced by live props (stationProps.ts): the JET cast wall and slab, the H1 hose and
    // pallet (one mesh, so the pallet couldn't move clear of the machine), RTARIUM's panels and boulders
    for (const n of ['SET_formwork', 'SET_h1', 'SET_rtarium']) { const o = scene.getObjectByName(n); if (o) o.visible = false; }
    // each station's own pieces (marker, set, screens and their bezels) go to its place on the ring; the straight
    // gallery's shell and floor stay behind (the round room has its own). Clones, so the cached file is never changed.
    ORDER.forEach((id, i) => {
      for (const o of scene.children) {
        if (/^(HERO|SET|SCREEN|BEZEL)_/.test(o.name) && o.name.split('_')[1] === id) rings[i].room.add(o.clone());
      }
      // the staged screens give way to the large screen, framed in the station's own colour (bigScreen)
      for (const o of rings[i].room.children) if (/^(SCREEN|BEZEL)_/.test(o.name)) o.visible = false;
      const mat = films[id]?.mat; if (mat) rings[i].room.add(bigScreen(id, i, mat));
    });
    return () => {
      walls.current = [];
      videos.forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); });
      rings.forEach((r) => r.room.clear());
    };
  }, [scene, rings]);

  // the live products, standing at their markers (scaled to the staged height); bags and cans each on their own stand
  useEffect(() => {
    let alive = true;
    // the stations' live props, each piece moved to its station's place on the ring
    const props = stationProps(); props.updateMatrixWorld(true);
    for (const part of [...props.children]) {
      const c = new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3());
      rings[THREE.MathUtils.clamp(Math.round(-c.x / 13), 0, ORDER.length - 1)].live.add(part);
    }
    rings.forEach((r) => r.outer.updateMatrixWorld(true));
    rings.forEach((r) => r.live.traverse((o) => { if (o.name.startsWith('ANCHOR_')) anchors.set(o.name.slice(7), o); }));
    ORDER.forEach(async (id, si) => {
      const mark = scene.getObjectByName(`HERO_${id}`); if (!mark) return;
      const home = rings[si].live;
      const obj = await MAKE[id]();
      if (!alive) return;
      const xs = STANDS[id as keyof typeof STANDS];
      if (xs) {
        const items = [...obj.children[0].children];
        const pivots = items.map((item, i) => {
          item.removeFromParent(); item.position.set(0, item.position.y, 0); item.rotation.set(0, 0, 0); item.updateMatrixWorld(true);
          const b = new THREE.Box3().setFromObject(item); const hgt = b.getSize(new THREE.Vector3()).y;
          const pv = new THREE.Group(); pv.add(item); item.position.y -= b.min.y;
          pv.scale.setScalar(((mark.userData.height as number) || 1.4) / Math.max(0.001, hgt));
          pv.position.set(-(mark.position.x + xs[i]), mark.position.y + (id === 'admix' ? CHEM_LIFT : id === 'premix' ? PREMIX_LIFT : 0), mark.position.z); home.add(pv);
          return pv;
        });
        heroes.current[id] = pivots; return;
      }
      const pivot = new THREE.Group(); pivot.add(obj);
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj); const sz = box.getSize(new THREE.Vector3()); const c = box.getCenter(new THREE.Vector3());
      const k = (HEIGHT[id] ?? ((mark.userData.height as number) || 1.6)) / Math.max(0.001, sz.y);
      obj.position.set(-c.x, -box.min.y, -c.z); pivot.scale.setScalar(k);
      const holder = new THREE.Group(); holder.add(pivot); holder.position.set(-mark.position.x, mark.position.y, mark.position.z);
      holder.userData.height = sz.y * k;
      if (STILL[id] !== undefined) pivot.rotation.y = STILL[id]!;
      home.add(holder); heroes.current[id] = [pivot];
      holder.updateMatrixWorld(true);
      obj.traverse((o) => { if (o.name.startsWith('ANCHOR_')) anchors.set(o.name.slice(7), o); });
      if (id === 'h1') hopperStep(obj, home, anchors);
    });
    return () => { alive = false; live.clear(); rings.forEach((r) => r.live.clear()); heroes.current = {}; anchors.clear(); };
  }, [scene, live, anchors, rings]);

  useEffect(() => {
    const move = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; ptr.current.tx = (e.clientX / innerWidth) * 2 - 1; ptr.current.ty = (e.clientY / innerHeight) * 2 - 1; };
    addEventListener('pointermove', move);
    return () => removeEventListener('pointermove', move);
  }, []);

  // Explore's particles: the product's surface sampled into points that swirl out and gather back
  const dust = useRef<{ pts: THREE.Points; mat: THREE.ShaderMaterial; t: number; hide: THREE.Object3D[] } | null>(null);
  const { scene: root3 } = useThree();
  useEffect(() => {
    burst.current = (id) => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      const hs = heroes.current[id]; if (!hs) return false;
      const meshes: THREE.Mesh[] = [];
      hs.forEach((h) => { h.updateMatrixWorld(true); h.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.visible && (m.geometry as THREE.BufferGeometry).attributes.position) meshes.push(m); }); });
      if (!meshes.length) return false;
      const N = 3200, pos = new Float32Array(N * 3), dir = new Float32Array(N * 3), seed = new Float32Array(N), col = new Float32Array(N * 3);
      const area = meshes.map((m) => { const b = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()); return Math.max(1e-4, b.x * b.y + b.y * b.z + b.x * b.z); });
      const sum = area.reduce((a, b) => a + b, 0);
      const p = new THREE.Vector3(), c = new THREE.Color(), center = new THREE.Vector3();
      let n = 0;
      meshes.forEach((m, mi) => {
        const take = mi === meshes.length - 1 ? N - n : Math.round((area[mi] / sum) * N);
        const sampler = new MeshSurfaceSampler(m).build();
        const mc = (m.material as THREE.MeshStandardMaterial).color; c.copy(mc ?? new THREE.Color('#ffffff'));
        for (let k = 0; k < take && n < N; k++, n++) {
          sampler.sample(p); p.applyMatrix4(m.matrixWorld); p.toArray(pos, n * 3); center.add(p);
          new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 - 0.2, Math.random() - 0.5).normalize().toArray(dir, n * 3);
          seed[n] = Math.random(); c.toArray(col, n * 3);
        }
      });
      center.divideScalar(Math.max(1, n));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
      g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.ShaderMaterial({ vertexShader: DUST_V, fragmentShader: DUST_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uT: { value: 0 }, uC: { value: center }, uSize: { value: 34 * Math.min(2, window.devicePixelRatio || 1) } } });
      const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 10;
      if (dust.current) { root3.remove(dust.current.pts); dust.current.pts.geometry.dispose(); dust.current.mat.dispose(); }
      root3.add(pts); dust.current = { pts, mat, t: 0, hide: hs };
      return true;
    };
    return () => { burst.current = null; };
  }, [burst, root3]);
  // the product comes back when its view closes
  useEffect(() => { if (!exploring) Object.values(heroes.current).forEach((hs) => hs?.forEach((h) => { h.visible = true; })); }, [exploring]);
  useFrame((_, dt) => {
    const d = dust.current; if (!d) return;
    d.t += dt / 1.25; d.mat.uniforms.uT.value = d.t;
    if (d.t > 0.08) d.hide.forEach((h) => { h.visible = false; });           // the particles have taken the product's place
    if (d.t >= 1) { root3.remove(d.pts); d.pts.geometry.dispose(); d.mat.dispose(); dust.current = null; }
  });

  const q = useMemo(() => new THREE.Quaternion(), []);
  const e = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), []);
  // for Explore's match cut: where the current product stands on screen (px), how tall, and how it is turned to the camera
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
  const cam3 = useMemo(() => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), m: new THREE.Matrix4(), up: new THREE.Vector3(0, 1, 0) }), []);
  const drumMat = useRef<THREE.MeshBasicMaterial>(null);
  const floorMat = useRef<THREE.MeshStandardMaterial & { color: THREE.Color }>(null) as React.MutableRefObject<any>;
  const themes = useMemo(() => ORDER.map((id) => ({ floor: new THREE.Color(THEME[id].floor), wall: new THREE.Color(THEME[id].wall), fog: new THREE.Color(THEME[id].fog) })), []);
  const finTheme = useMemo(() => ({ floor: new THREE.Color('#e9e2d2'), wall: new THREE.Color('#3a352c'), fog: new THREE.Color('#100f0c') }), []);
  const finale = useRef<THREE.Group>(null);
  // off screen the frame loop stops; the screen films stop with it
  useEffect(() => { if (!onScreen) walls.current.forEach((w) => w.v.pause()); }, [onScreen]);
  const tc = useMemo(() => new THREE.Color(), []);
  const rim = useRef<THREE.DirectionalLight>(null);
  useFrame((_, dt) => {
    const T = time.current;
    T.now += (T.target - T.now) * (1 - Math.exp(-dt * 5.5));          // the ~1 s glide after scrolling stops
    // the camera: in the middle of the room, orbiting the station in front, turning round to the next
    const J = Math.min(J_LAST, Math.max(0, T.now));
    const turn = poseAt(J, cam3.pos, cam3.look);
    // set the room: the station in front (visit c) and the next one behind; the rest are put away
    const c = Math.floor(J), n = ORDER.length;
    rings.forEach((r, k) => {
      const v = k === c % n ? c : k === (c + 1) % n ? c + 1 : -1;
      r.outer.visible = v >= 0 && v < FINALE; if (r.outer.visible) setPlace(r, v % 2);
    });
    if (finale.current) finale.current.visible = c + 1 >= FINALE;
    for (const w of walls.current) {
      const on = rings[w.i].outer.visible;
      if (on && w.v.paused) w.v.play().catch(() => {}); else if (!on && !w.v.paused) w.v.pause();
      if (on && w.v.readyState >= 2) drawWall(w);
    }
    // the room takes the colours of the station in front, cross-fading through the turn to the next
    {
      const th = (v: number) => (v >= FINALE ? finTheme : themes[v % n]);
      const a = th(c), b = th(c + 1), f = THREE.MathUtils.smoothstep(J - c, 0.31, 0.69);
      if (floorMat.current) floorMat.current.color.copy(a.floor).lerp(b.floor, f);
      if (drumMat.current) drumMat.current.color.copy(a.wall).lerp(b.wall, f);
      if (rim.current) rim.current.color.copy(a.floor).lerp(b.floor, f);
      // the rim always comes from behind the station in front (the camera turns round the room)
      if (rim.current) {
        const L = rim.current; L.target.position.copy(cam3.look);
        L.position.copy(cam3.look).sub(cam3.pos).setY(0).normalize().multiplyScalar(9).add(cam3.look).setY(6);
        L.target.updateMatrixWorld();
      }
      const fog = camera.parent && (camera.parent as THREE.Scene).fog;
      if (fog) (fog as THREE.Fog).color.copy(tc.copy(a.fog).lerp(b.fog, f));
    }
    const P = ptr.current; P.x += (P.tx - P.x) * (1 - Math.exp(-dt * 3)); P.y += (P.ty - P.y) * (1 - Math.exp(-dt * 3));
    camera.position.copy(cam3.pos);
    cam3.m.lookAt(cam3.pos, cam3.look, cam3.up); camera.quaternion.setFromRotationMatrix(cam3.m);
    // the pointer adds only a hint of parallax
    e.set(-P.y * 0.015, -P.x * 0.025, 0); camera.quaternion.multiply(q.setFromEuler(e));
    const cam = camera as THREE.PerspectiveCamera;
    const hfov = 2 * Math.atan(Math.tan(YFOV / 2) * ASPECT0) * (1 + 0.14 * turn), aspect = size.width / size.height;   // the lens opens a little through the turn
    const vfov = Math.min(1.25, 2 * Math.atan(Math.tan(hfov / 2) / aspect));
    if (Math.abs(cam.fov - THREE.MathUtils.radToDeg(vfov)) > 0.01) { cam.fov = THREE.MathUtils.radToDeg(vfov); cam.updateProjectionMatrix(); }
    if (glow.current) glow.current.style.opacity = (turn * turn).toFixed(3);
    // each product turns on its own axis as you pass its station (about half a turn across the hold)
    const st = stationAt(T.now);
    ORDER.forEach((id, i) => {
      const hs = heroes.current[id]; if (!hs) return;
      const visit = i + ORDER.length * Math.round((T.now - i - 0.3) / ORDER.length);   // H1 is visited again at the end
      const local = (T.now - visit) / HOLD;
      const spin = THREE.MathUtils.clamp(local, -0.4, 1.4) - 0.5;
      if (STILL[id] !== undefined) return;
      // the mesh: a gentle turn either way across the hold, its face always towards the camera, never edge-on
      if (id === 'rtarium') { hs[0].rotation.y = spin * 0.9 + (i === st.i ? P.x * 0.15 : 0); hs[0].rotation.x = i === st.i ? P.y * 0.04 : 0; return; }
      for (const h of hs) {
        // mirrored with the room: the staged turn and the spin run the other way
        h.rotation.y = Math.PI - (STANDS[id as keyof typeof STANDS] ? 0 : THREE.MathUtils.degToRad(TURN[id])) - spin * Math.PI + (i === st.i ? P.x * 0.12 : 0);
        h.rotation.x = i === st.i ? P.y * 0.04 : 0;
      }
    });
    const key = `${st.i}|${Math.round(st.u * 40)}`;
    if (key !== last.current) { last.current = key; onStation(st); }
  });

  return (
    <>
      {rings.map((r, i) => <primitive key={i} object={r.outer} />)}
      <primitive object={live} />
      <mesh geometry={drum}><meshBasicMaterial ref={drumMat} vertexColors side={THREE.BackSide} /></mesh>
      <mesh position-y={11} rotation-x={Math.PI / 2}><circleGeometry args={[26, 96]} /><meshBasicMaterial color="#060809" side={THREE.DoubleSide} /></mesh>
      {(
        <mesh geometry={floorGeo} position-y={0.001} rotation-x={-Math.PI / 2}>
          {/* polished gradient floor: the products and screens mirror in it */}
          <MeshReflectorMaterial ref={floorMat} vertexColors color="#ffffff" roughness={0.14} metalness={0.35} envMapIntensity={0.06} blur={[0, 0]} resolution={1024}
            mixBlur={0} mixStrength={2.6} mixContrast={1.1} depthScale={0} minDepthThreshold={0.4} maxDepthThreshold={1.3} mirror={1} />
        </mesh>
      )}
      <Workers anchors={anchors} rings={rings} />
      <Finale g={finale} onPick={onPick} />
      <Cinema rings={rings} />      {/* light for the live products only (the room is baked) */}
      <hemisphereLight args={['#ffffff', '#2b3238', 0.9]} />
      <directionalLight position={[-6, 9, -6]} intensity={2.4} color="#fff6e8" />
      <directionalLight position={[6, 4, 6]} intensity={0.9} color="#dbe6f0" />
      {/* a rim from behind in the station's colour, so every model has an edge that belongs to its room */}
      <directionalLight ref={rim} position={[0, 5, 12]} intensity={2.2} color="#ffffff" />
      {/* a studio all round: glossy surfaces always have something to reflect, so no face turns black */}
      <Environment resolution={128} frames={1}>
        <color attach="background" args={['#3a4248']} />
        <Lightformer form="rect" intensity={1.8} color="#ffffff" scale={[10, 3, 1]} position={[0, 6, -5]} rotation-x={Math.PI / 3} />
        <Lightformer form="rect" intensity={1.0} color="#e8eef2" scale={[3, 7, 1]} position={[-8, 2, 0]} rotation-y={Math.PI / 2} />
        <Lightformer form="rect" intensity={1.0} color="#e8eef2" scale={[3, 7, 1]} position={[8, 2, 0]} rotation-y={-Math.PI / 2} />
        <Lightformer form="rect" intensity={0.8} color="#ffffff" scale={[10, 4, 1]} position={[0, 3, 8]} rotation-y={Math.PI} />
      </Environment>
    </>
  );
}

// ------------------------------------------------------------------ Explore's particles
// each point starts on the product's surface, swirls out and up round the product's centre with a warm glow, then
// gathers back to its place as the product's own view opens
const DUST_V = `attribute vec3 aDir; attribute float aSeed; attribute vec3 aCol;
uniform float uT; uniform vec3 uC; uniform float uSize; varying vec3 vCol; varying float vA;
void main() {
  float t = clamp(uT, 0.0, 1.0), b = sin(3.14159 * t);
  float out_ = b * (0.5 + 1.6 * aSeed);
  vec3 p = position + aDir * out_ + vec3(0.0, b * (0.3 + 0.9 * aSeed), 0.0);
  float ang = b * (1.6 + 2.0 * aSeed);
  vec2 r = p.xz - uC.xz; float c = cos(ang), s = sin(ang); p.xz = uC.xz + vec2(c * r.x - s * r.y, s * r.x + c * r.y);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.5 + aSeed) * (1.0 + b) / -mv.z;
  vCol = mix(aCol, vec3(1.0, 0.93, 0.72), 0.35 + 0.5 * b);
  vA = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.82, 1.0, t));
}`;
const DUST_F = `varying vec3 vCol; varying float vA;
void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vCol, vA * pow(1.0 - d * 2.0, 1.5)); }`;

// ------------------------------------------------------------------ cinematic light, one set per station
// a beam falling from the ceiling onto each product (a real spot for the product, a soft cone for the visible shaft,
// dust drifting in it) and a low H1-yellow rim from behind that edges the product against the dark room
const BEAM_V = `varying float vH; varying vec3 vN; varying vec3 vV;
void main() { vH = uv.y; vec4 w = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-w.xyz); gl_Position = projectionMatrix * w; }`;
const BEAM_F = `uniform vec3 uColor; uniform float uOpacity; varying float vH; varying vec3 vN; varying vec3 vV;
void main() { float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float fall = smoothstep(0.0, 0.85, vH) * (0.35 + 0.65 * vH);
  gl_FragColor = vec4(uColor, uOpacity * edge * fall); }`;

function Beam({ from, to, radius, color, opacity }: { from: THREE.Vector3; to: THREE.Vector3; radius: number; color: string; opacity: number }) {
  const { geo, pos, quat } = useMemo(() => {
    const len = from.distanceTo(to);
    const g = new THREE.CylinderGeometry(0.06, radius, len, 48, 1, true);       // narrow at the light, wide on the floor
    const dir = new THREE.Vector3().subVectors(from, to).normalize();
    return { geo: g, pos: new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5), quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir) };
  }, [from, to, radius]);
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: BEAM_V, fragmentShader: BEAM_F, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } } }), [color, opacity]);
  return <mesh geometry={geo} material={mat} position={pos} quaternion={quat} renderOrder={5} />;
}

function Spot({ at, from, color, intensity, angle, reach = 16 }: { at: THREE.Vector3; from: THREE.Vector3; color: string; intensity: number; angle: number; reach?: number }) {
  // reach: the rims fade out just past the product, so they never streak across the glossy floor
  const light = useMemo(() => { const l = new THREE.SpotLight(color, intensity, reach, angle, 0.75, 1.6); l.position.copy(from); l.target.position.copy(at); return l; }, [at, from, color, intensity, angle, reach]);
  return <><primitive object={light} /><primitive object={light.target} /></>;
}

function Cinema({ rings }: { rings: Ring[] }) {
  const rigs = useMemo(() => ORDER.map((_, i) => {
    const x = -i * 13;                                                            // station centre, in the mirrored room
    return { x, at: new THREE.Vector3(x, 0.8, 0), high: new THREE.Vector3(x, 1.4, -0.6), top: new THREE.Vector3(x - 0.9, 7.0, 1.4), floor: new THREE.Vector3(x, 0, 0.1),
      rim: new THREE.Vector3(x + 1.6, 2.6, 3.2), kick: new THREE.Vector3(x - 2.4, 1.2, 2.6) };
  }), []);
  return (
    <>
      {rigs.map((r, i) => (
        <Fragment key={i}>{createPortal(<group>
          <Spot at={r.at} from={r.top} color="#fff3dd" intensity={70} angle={0.42} />
          <Spot at={r.high} from={r.rim} color="#fcd301" intensity={20} angle={0.3} reach={4.8} />
          <Spot at={r.high} from={r.kick} color="#bcd4ff" intensity={10} angle={0.32} reach={4.4} />
          <Beam from={r.top} to={r.floor} radius={2.1} color="#fff1d6" opacity={0.42} />
          <Sparkles position={[r.x - 0.45, 3.2, 0.7]} scale={[2.6, 5.5, 2.4]} count={44} size={4} speed={0.25} opacity={0.8} color="#fff4dc" noise={0.6} />
        </group>, rings[i].live)}</Fragment>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ the workers, one job per station
type Fig = 'builder' | 'worker_mason' | 'worker_plaster' | 'worker_shutter';
// station x = index * 13 m; the camera stands on the -z side, so +z is towards the screen. yaw: 0 faces the screen,
// Math.PI faces the camera, +PI/2 faces +x
// anchor: stands where a product says (ANCHOR_<key>, or made by the room), facing what they work on;
// wall: works on a block wall of its own, built in front of them where the clip's trowel strokes land
type Hand = { fig: Fig; clip: string; station: number; x: number; z: number; yaw: number; anchor?: string; wall?: boolean; watch?: string };
const CREW: Hand[] = [
  { fig: 'builder', clip: 'read_tablet', station: 0, x: -2.3, z: -0.6, yaw: Math.PI * 0.86, watch: 'h1_pour' },  // H1: tablet in hand, watching over the man pouring at the hopper
  { fig: 'worker_plaster', clip: 'pour_bag', station: 0, x: 0, z: 0, yaw: 0, anchor: 'h1_pour' },         // H1: on the step, a premix bag through the hopper grate
  { fig: 'worker_shutter', clip: 'place_panel', station: 1, x: 0, z: 0, yaw: 0, anchor: 'jet' },          // JET: fitting the last panel of the wall
  { fig: 'builder', clip: 'read_tablet', station: 1, x: 1.5, z: -2.1, yaw: -Math.PI * 0.62, watch: 'jet' },   // JET: the site engineer, watching the panel go in
  { fig: 'builder', clip: 'read_tablet', station: 2, x: 5.1, z: -0.7, yaw: -Math.PI * 0.75 },           // RTARIUM: checking the spec, beside the facade unit
  { fig: 'worker_plaster', clip: 'apply_plaster', station: 3, x: 3.1, z: 1.0, yaw: -Math.PI * 0.08, wall: true },  // Premix: rendering the wall
  { fig: 'worker_mason', clip: 'mix_mortar', station: 3, x: -2.6, z: 0.4, yaw: -Math.PI * 0.45 },        // Premix: mixing mortar in a tub
  { fig: 'builder', clip: 'pour_can', station: 4, x: -4.4, z: -0.7, yaw: Math.PI / 2 },                    // Chemicals: dosing admixture into a bucket
];
// which props belong to which clip (the rest are hidden): the exporter drops constant show/hide keys, so it's done here
const PROPS_BY_CLIP: Record<string, string[]> = {
  idle_inspect: ['tablet'], step_back_tablet: ['tablet'], read_tablet: ['tablet'],
  pour_can: ['admix_can', 'admix_stream', 'CTX_bucket'],
  apply_plaster: ['hawk', 'plaster_trowel', 'plaster_on_hawk', 'plaster_on_trowel'],
  pour_bag: ['premix_bag', 'premix_powder'],
  lay_brick: ['trowel', 'brick_in_hand', 'brick_placed', 'mortar_on_trowel', 'CTX_brick_0', 'CTX_brick_1', 'CTX_brick_2', 'CTX_mortar_pan', 'CTX_mortar_in_pan'],
  mix_mortar: ['hoe', 'CTX_tub', 'CTX_tub_mortar'],
  place_panel: ['plywood_panel'],
};
const ALL_PROPS = new Set(Object.values(PROPS_BY_CLIP).flat());
// pours show their stream only while the can or bag is tipped (seconds into the clip)
const POURS: Record<string, [string, number, number]> = { pour_can: ['admix_stream', 1.75, 2.8], pour_bag: ['premix_powder', 1.85, 2.85] };

const RECOLOUR: Record<string, string> = {
  plywood_panel: '#47c13c',                                                                               // JET green, not plywood
  brick_in_hand: '#9a958d', brick_placed: '#9a958d', ctx_brick_0: '#9a958d', ctx_brick_1: '#a19c94', ctx_brick_2: '#938e86',   // concrete blocks, not clay
};

/** a block wall in a worker's own space, its face where apply_plaster's float runs (0.46 m in front), half rendered */
let blockTex: THREE.CanvasTexture | null = null;
function plasterWall() {
  if (!blockTex) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!;
    x.fillStyle = '#7d7a74'; x.fillRect(0, 0, 256, 256);                       // mortar
    for (let r = 0; r < 4; r++) for (let k = -1; k < 3; k++) {                 // 400 x 200 blocks, half-bond
      const px = k * 128 + (r % 2 ? 64 : 0), py = r * 64;
      x.fillStyle = `hsl(36, 5%, ${58 + ((r * 7 + k * 13) % 9)}%)`; x.fillRect(px + 2, py + 2, 124, 60);
    }
    blockTex = new THREE.CanvasTexture(c); blockTex.colorSpace = THREE.SRGBColorSpace; blockTex.wrapS = blockTex.wrapT = THREE.RepeatWrapping;
  }
  const W = 1.6, H = 2.3, T = 0.14, FACE = 0.46;
  const g = new THREE.Group();
  const tex = blockTex.clone(); tex.repeat.set(W / 0.8, H / 0.8); tex.needsUpdate = true;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(W, H, T), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 }));
  wall.position.set(0.05, H / 2, FACE + T / 2); g.add(wall);
  // the fresh render coat: the float works its right-hand edge
  const coat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.5, 0.012), new THREE.MeshStandardMaterial({ color: '#d9d4c9', roughness: 0.7 }));
  coat.position.set(-0.32, 1.02, FACE - 0.004); g.add(coat);
  return g;
}

/** H1: a steel step beside the machine, so a worker can tip a premix bag through the hopper grate (the clip's bag mouth
 *  is 1.12 m up and 0.73 m in front of the feet); the anchor `h1_pour` is where they stand */
function hopperStep(obj: THREE.Object3D, home: THREE.Group, anchors: Map<string, THREE.Object3D>) {
  const live = new THREE.Group();
  const hop = obj.getObjectByName('H1_hopper'); if (!hop) return;
  const box = new THREE.Box3().setFromObject(hop); const c = box.getCenter(new THREE.Vector3());
  const ax = new THREE.Vector3().setFromMatrixColumn(hop.matrixWorld, 2).setY(0).normalize();     // across the machine
  // stand on the far side of the machine (the room's +z), facing the camera over the hopper, so the machine stays in view
  const n = ax.z >= 0 ? ax : ax.clone().negate();
  const deck = box.min.y + 0.1 - 1.12;
  const yaw = Math.atan2(-n.x, -n.z);                                    // facing the hopper (a figure faces its +z)
  const spot = new THREE.Vector3(c.x, 0, c.z).addScaledVector(n, 0.74);
  const plate = new THREE.MeshStandardMaterial({ color: '#2b3035', roughness: 0.5, metalness: 0.6 });
  const rail = new THREE.MeshStandardMaterial({ color: '#fcd301', roughness: 0.45, metalness: 0.2 });
  const st = new THREE.Group(); st.position.copy(spot); st.rotation.y = yaw;
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); st.add(o); return o; };
  add(new THREE.BoxGeometry(0.9, deck, 0.54), plate, 0, deck / 2, -0.09);                       // the deck, clear of the machine's side
  add(new THREE.BoxGeometry(0.9, deck / 2, 0.3), plate, 0, deck / 4, -0.51);                    // a step up to it
  for (const sx of [-0.43, 0.43]) {
    for (const z of [-0.33, 0.15]) add(new THREE.CylinderGeometry(0.02, 0.02, 1.0, 10), rail, sx, deck + 0.5, z);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.52, 10).rotateX(Math.PI / 2), rail, sx, deck + 1.0, -0.09);
  }
  // built in world space, then handed to the station's own frame (which moves between the two places)
  live.add(st); home.attach(st);
  const a = new THREE.Object3D(); a.position.set(spot.x, deck, spot.z); a.rotation.y = yaw; live.add(a); home.attach(a);
  anchors.set('h1_pour', a);
}

function Workers({ anchors, rings }: { anchors: Map<string, THREE.Object3D>; rings: Ring[] }) {
  const files = { builder: useGLTF('/models/humans/builder.glb', '/draco/'), worker_mason: useGLTF('/models/humans/worker_mason.glb', '/draco/'),
    worker_plaster: useGLTF('/models/humans/worker_plaster.glb', '/draco/'), worker_shutter: useGLTF('/models/humans/worker_shutter.glb', '/draco/') };
  const crew = useMemo(() => CREW.map((c, k) => {
    const src = files[c.fig];
    const root = cloneSkinned(src.scene);
    root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      m.frustumCulled = false;                                   // skinned bounds don't follow the animation
      const mat = m.material as THREE.MeshStandardMaterial;
      // the films' crew (Mixamo Ch17, tools/humans/retarget_mixamo.py): the builder in the site lead's yellow hard hat
      if (c.fig === 'builder' && m.name === 'Ch17_Helmet') { const n = mat.clone(); n.color = new THREE.Color('#f2c230'); m.material = n; return; }
      // the hair card is alpha-blended in the export: blended, it sorts against the helmet and head and flickers. Cut it out instead.
      if (mat?.name === 'Ch17_hair') { const n = mat.clone(); n.transparent = false; n.alphaTest = 0.5; n.depthWrite = true; m.material = n; }
      const tint = mat && RECOLOUR[mat.name];
      if (tint) { const n = mat.clone(); n.map = null; n.color = new THREE.Color(tint); m.material = n; }
      // the tablet's screen lit, so from across the room it reads as a tablet held in both hands, not a dark slab
      if (mat?.name === 'tablet_screen') { const n = mat.clone(); n.emissiveIntensity = 2.6; m.material = n; }
      // the dosing bucket: H1 yellow plastic, not a black hole on the floor
      let up: THREE.Object3D | null = o; while (up && up.name !== 'CTX_bucket') up = up.parent;
      if (up) m.material = new THREE.MeshStandardMaterial({ color: '#fcd301', roughness: 0.45 });
    });
    // only this clip's props show
    const mine = new Set(PROPS_BY_CLIP[c.clip] ?? []);
    root.traverse((o) => { if (ALL_PROPS.has(o.name)) { o.visible = mine.has(o.name); if (o.visible && o.scale.x < 0.01) o.scale.setScalar(1); } });
    // mirrored with the room, and a step further from the product than staged
    const x = c.x + Math.sign(c.x) * 0.5;
    root.position.set(-(c.station * 13 + x), 0, c.z); root.rotation.y = -c.yaw;     // in its station's frame (added below)
    if (c.wall) root.add(plasterWall());
    if (c.anchor) root.visible = false;                         // until the product it works on has loaded
    const mixer = new THREE.AnimationMixer(root);
    let clip = src.animations.find((a) => a.name === c.clip) ?? src.animations[0];
    // read_tablet: the stretch of step_back_tablet where the tablet is up at the chest, screen tilted to the eyes, and
    // the eyes scan it (1.85 to 2.9 s), played back and forth: both hands hold it where it can be read
    const read = c.clip === 'read_tablet';
    if (read) { const sb = src.animations.find((a) => a.name === 'step_back_tablet'); if (sb) clip = THREE.AnimationUtils.subclip(sb, 'read_tablet', 56, 87, 30); }
    let action: THREE.AnimationAction | null = null;
    if (clip) {
      action = mixer.clipAction(clip); if (read) action.setLoop(THREE.LoopPingPong, Infinity);
      action.play(); action.time = (k * 0.73) % clip.duration;
    }
    // the tub goes where the hoe actually works: sample the blade through the clip and centre the tub under it (the
    // films' worker reaches differently from the figure the props were staged for)
    const blade = c.clip === 'mix_mortar' ? root.getObjectByName('hoe_blade') : null;
    const tub = root.getObjectByName('CTX_tub'), mortar = root.getObjectByName('CTX_tub_mortar');
    if (blade && tub && clip && action) {
      const sum = new THREE.Vector3(), w = new THREE.Vector3(); let n = 0;
      for (let i = 0; i < 24; i++) {
        mixer.setTime((i / 24) * clip.duration); root.updateMatrixWorld(true);
        blade.getWorldPosition(w); tub.parent!.worldToLocal(w); if (w.y < 0.6) { sum.add(w); n++; }   // only strokes down in the tub
      }
      if (n) { sum.divideScalar(n); for (const o of [tub, mortar]) if (o) { o.position.x = sum.x; o.position.z = sum.z; } }
      action.time = (k * 0.73) % clip.duration;
    }
    const pour = POURS[c.clip]; const flow = pour ? root.getObjectByName(pour[0]) ?? null : null;
    // a watcher turns to someone and lifts his head to them: find the head's own forward axis in the rest pose
    let look: { head: THREE.Object3D; neck: THREE.Object3D; fwd: THREE.Vector3; to: string } | null = null;
    const head = root.getObjectByName('mixamorig1Head'), neck = root.getObjectByName('mixamorig1Neck');
    if (c.watch && head && neck) {
      root.updateMatrixWorld(true);
      const face = new THREE.Vector3(0, 0, 1).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
      look = { head, neck, fwd: face.applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize(), to: c.watch };
    }
    return { root, mixer, action, pour, flow, anchor: c.anchor, look, station: c.station };
  }), [files.builder, files.worker_mason, files.worker_plaster, files.worker_shutter]);   // eslint-disable-line react-hooks/exhaustive-deps
  const wq = useMemo(() => ({ q: new THREE.Quaternion(), e: new THREE.Euler(0, 0, 0, 'YXZ'), t: new THREE.Vector3(), p: new THREE.Vector3(), d: new THREE.Vector3(), r: new THREE.Quaternion(), w: new THREE.Quaternion() }), []);
  useFrame((_, dt) => {
    for (const c of crew) {
      const a = c.anchor ? anchors.get(c.anchor) : undefined;
      if (a) {
        // stand where the product says, upright, turned to face the work
        a.getWorldPosition(c.root.position); a.getWorldQuaternion(wq.q); wq.e.setFromQuaternion(wq.q, 'YXZ');
        c.root.rotation.set(0, wq.e.y, 0);
        // shown only while its station is set in the room
        let o: THREE.Object3D | null = a, on = true; while (o) { if (!o.visible) { on = false; break; } o = o.parent; }
        c.root.visible = on;
      }
      const L = c.look, T = L ? anchors.get(L.to) : undefined;
      if (L && T) {
        // the body turns to face him
        T.getWorldPosition(wq.t); wq.t.y += 1.55;                           // his face, up on the deck
        const tl = c.root.parent ? c.root.parent.worldToLocal(wq.p.copy(wq.t)) : wq.p.copy(wq.t);
        c.root.rotation.y = Math.atan2(tl.x - c.root.position.x, tl.z - c.root.position.z);
        c.root.updateMatrixWorld(true);
      }
      c.mixer.update(Math.min(dt, 0.05));
      if (L && T) {
        // then the neck and head lift the clip's downward look onto him, split between the two bones
        c.root.updateMatrixWorld(true);
        for (const [bone, share] of [[L.neck, 0.45], [L.head, 1]] as const) {
          bone.getWorldPosition(wq.p); wq.d.copy(wq.t).sub(wq.p).normalize();
          bone === L.head ? bone.getWorldQuaternion(wq.w) : L.head.getWorldQuaternion(wq.w);
          const cur = L.fwd.clone().applyQuaternion(wq.w).normalize();
          wq.r.setFromUnitVectors(cur, wq.d); wq.r.slerp(new THREE.Quaternion(), 1 - share);
          bone.getWorldQuaternion(wq.w); wq.w.premultiply(wq.r);
          bone.parent!.getWorldQuaternion(wq.q); bone.quaternion.copy(wq.q.invert().multiply(wq.w));
          bone.updateMatrixWorld(true);
        }
      }
      if (c.flow && c.pour && c.action) { const t = c.action.time; c.flow.visible = t > c.pour[1] && t < c.pour[2]; }
    }
  });
  // workers with a place of their own stand in their station's frame; those at an anchor follow it in world space
  useEffect(() => {
    crew.forEach((c) => { if (!c.anchor) rings[c.station].live.add(c.root); });
    return () => crew.forEach((c) => { if (!c.anchor) c.root.removeFromParent(); });
  }, [crew, rings]);
  return <>{crew.filter((c) => c.anchor).map((c, i) => <primitive key={i} object={c.root} />)}</>;
}

useGLTF.preload('/home/showcase/showcase.glb', '/draco/');

/**
 * (2026-12-03) The finale: after the last station the camera turns once more, to the five products framed side by
 * side on the far wall (the place opposite Chemicals), each with its name under it; a frame opens its Explore view.
 * Sized to fit the authored lens's width with room either side, so the frames never crowd or overlap.
 */
// (2026-12-03) the frames hang on an arc round a point in front of the camera, so the row curves round the view like
// a panorama; low enough that the title above never touches them
const FIN = { w: 2.3, h: 1.75, gap: 0.45, y: 1.85, b: 0.08, pivot: 3.7, r: 9.5 };   // landscape: each set shows whole
function Finale({ g, onPick }: { g: React.RefObject<THREE.Group>; onPick: (id: Id) => void }) {
  const pics = useTexture(SHOW.map((s) => s.stage ?? '/home/stages/h1.webp'));
  useMemo(() => pics.forEach((t) => {
    // cover-crop the 16:9 stills into the frame, dropping the dark ceiling band at the top so the set fills it
    t.colorSpace = THREE.SRGBColorSpace; const ry = 0.86, rx = (FIN.w / FIN.h) * (ry * 9 / 16);
    t.repeat.set(rx, ry); t.offset.set((1 - rx) / 2, 0.02); t.anisotropy = 8; t.needsUpdate = true;
  }), [pics]);
  const labels = useMemo(() => SHOW.map((s, i) => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d')!;
    x.textAlign = 'center'; x.fillStyle = 'rgba(236, 230, 216, 0.62)'; x.font = '600 38px "Helvetica Neue", Arial, sans-serif';
    x.fillText(`${String(i + 1).padStart(2, '0')} · ${s.family.toUpperCase()}`.split('').join(String.fromCharCode(8202)), 512, 84);
    x.fillStyle = '#f2ede2'; x.font = '500 82px "Helvetica Neue", Arial, sans-serif'; x.fillText(s.name, 512, 190);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }), []);
  const [hover, setHover] = useState(-1);
  useEffect(() => { document.body.style.cursor = hover >= 0 ? 'pointer' : ''; return () => { document.body.style.cursor = ''; }; }, [hover]);
  const step = (FIN.w + FIN.gap) / FIN.r, mid = (SHOW.length - 1) / 2;
  return (
    // the place opposite the last station (place 1); in its frame the camera stands at z -R0 looking down +z
    <group ref={g} visible={false} position={[0, 0, -R0]} rotation-y={Math.PI}>
      <group position-z={-R0 + FIN.pivot}>
        {SHOW.map((s, i) => {
          const on = hover === i;
          return (
            // positive angles swing to the camera's left: H1 first, on the left
            <group key={s.id} rotation-y={(mid - i) * step}>
              <group position={[0, FIN.y + (on ? 0.06 : 0), FIN.r]} rotation-y={Math.PI}
                onPointerOver={(e) => { e.stopPropagation(); setHover(i); }} onPointerOut={() => setHover((h) => (h === i ? -1 : h))}
                onClick={(e) => { e.stopPropagation(); onPick(ORDER[i]); }}>
                {/* the frame: dark wood round the picture, wires up into the dark */}
                <mesh position-z={-0.05}><boxGeometry args={[FIN.w + FIN.b * 2, FIN.h + FIN.b * 2, 0.08]} /><meshStandardMaterial color="#1d1915" roughness={0.55} metalness={0.2} /></mesh>
                <mesh><planeGeometry args={[FIN.w, FIN.h]} /><meshBasicMaterial map={pics[i]} color={on ? '#ffffff' : '#d4d4d4'} toneMapped={false} fog={false} /></mesh>
                {[-0.75, 0.75].map((wx) => (
                  <mesh key={wx} position={[wx, FIN.h / 2 + 3, -0.05]}><cylinderGeometry args={[0.006, 0.006, 6, 6]} /><meshBasicMaterial color="#5a554c" /></mesh>
                ))}
                <mesh position={[0, -FIN.h / 2 - 0.36, 0]}><planeGeometry args={[2.3, 0.575]} /><meshBasicMaterial map={labels[i]} transparent toneMapped={false} depthWrite={false} fog={false} /></mesh>
              </group>
            </group>
          );
        })}
      </group>
    </group>
  );
}
