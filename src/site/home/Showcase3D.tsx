import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, MeshReflectorMaterial, Sparkles, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SERVICES } from '../content';
import { navigate } from '../sitemap';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { machine, formwork, rtarium, premix, admix } from '../three/models';

/**
 * The live product showcase (docs/SHOWCASE_3D.md): one baked gallery room (tools/stage/gallery.py ->
 * public/home/showcase/showcase.glb) with the five product stations side by side. Scrolling scrubs the room camera's
 * authored journey (orbit each station, slide sideways to the next), smoothed to a ~1 s glide. The products are live
 * models standing at their stations, turning on their own axis as you pass; the pointer steers the camera; the curved
 * screens play each product's film (public/home/screens/<id>.mp4). Workers (our own rigged figures from the films,
 * public/models/humans) do each station's job on a loop, like the artisans at their benches in the reference.
 */
const ORDER = ['h1', 'formwork', 'rtarium', 'premix', 'admix'] as const;
type Id = (typeof ORDER)[number];
const FPS = 30;
const DURATION = 661 / FPS;                                    // the journey, from tools/stage/gallery.py
const START = 0.8;                                             // begin once the camera is inside the room
const HOLDS: [number, number][] = [[31, 121], [166, 256], [301, 391], [436, 526], [571, 661]];
const SCROLL_PER_SECOND = 720;                                 // ≈ 3,000 px of scroll per station, as measured
const SHOW = ORDER.map((id) => SERVICES.find((s) => s.id === id)!);
const MAKE: Record<Id, () => THREE.Object3D | Promise<THREE.Object3D>> = { h1: machine, formwork, rtarium, premix, admix };
// bags and cans stand each on their own stand (x offsets from the station's marker, as built in tools/stage/stage.py)
const STANDS = { premix: [0.75, -0.75], admix: [0.66, -0.66] };
// the accessory sets (SET_<id>: tables, tools, samples) are pushed this far further out from their product, so the
// product stands clear on its own
const SET_SPREAD = 1.1;
const TURN: Record<Id, number> = { h1: -32, formwork: -24, rtarium: -24, premix: -18, admix: -20 };   // as staged in Blender

/** where we are on the journey: the station, its local progress through the hold (0..1, beyond during travel) */
function stationAt(t: number) {
  const f = t * FPS;
  let i = 0;
  for (let k = 0; k < HOLDS.length; k++) if (f >= HOLDS[k][0] - 22) i = k;
  const [a, b] = HOLDS[i];
  return { i, u: (f - a) / (b - a) };
}

export default function Showcase3D({ id }: { id: string }) {
  const wrap = useRef<HTMLElement>(null);
  const time = useRef({ target: START, now: START });
  const [near, setNear] = useState(false);
  const [at, setAt] = useState({ i: 0, u: 0 });
  const total = DURATION * SCROLL_PER_SECOND;

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '60% 0px' });
    if (wrap.current) io.observe(wrap.current);
    const onScroll = () => {
      const el = wrap.current; if (!el) return;
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
      time.current.target = START + p * (DURATION - START);
    };
    onScroll(); addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);
    return () => { io.disconnect(); removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); };
  }, []);

  const s = SHOW[at.i];
  const vis = at.u > -0.25 && at.u < 1.08;                       // the station's words show through its hold
  const go = (e: React.MouseEvent) => { if (!s.external) { e.preventDefault(); navigate(s.href); } };
  return (
    <section ref={wrap} id={id} className="show3d" data-theme="dark" style={{ height: `calc(${Math.round(total)}px + 100svh)` }} aria-label="Product showcase">
      <div className="show3d__sticky">
        {near && (
          <Canvas className="show3d__canvas" dpr={[1, 1.6]} gl={{ antialias: true, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => { gl.toneMapping = THREE.AgXToneMapping; gl.outputColorSpace = THREE.SRGBColorSpace; }}>
            <color attach="background" args={['#070b0e']} />
            <fog attach="fog" args={['#0b1217', 16, 46]} />
            <Suspense fallback={null}>
              <Room time={time} onStation={setAt} />
            </Suspense>
          </Canvas>
        )}
        <div className="show__scrim" aria-hidden="true" />
        <div className={`show3d__copy ${vis ? 'is-on' : ''}`} aria-live="polite">
          <div className="show__head">
            <p className="show__kicker"><span>{String(at.i + 1).padStart(2, '0')} / {String(SHOW.length).padStart(2, '0')}</span>{s.family}</p>
            <h2 className="show__title">{s.name}</h2>
          </div>
          <div className="show__foot">
            <p className="show__line">{s.line}</p>
            <a className="show__cta" href={s.href} onClick={go} {...(s.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
              {s.external ? 'Visit rtarium.com' : 'Explore'} <span aria-hidden="true">{s.external ? '↗' : '→'}</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

/** a texture drawn on a mirrored mesh, flipped back so its picture reads the right way round */
function unmirror(t: THREE.Texture) { t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; t.offset.x = 1; t.needsUpdate = true; return t; }

function Room({ time, onStation }: { time: React.MutableRefObject<{ target: number; now: number }>; onStation: (s: { i: number; u: number }) => void }) {
  const { scene, animations } = useGLTF('/home/showcase/showcase.glb', '/draco/');
  const { camera, size } = useThree();
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const camNode = useMemo(() => scene.getObjectByName('CAM')!, [scene]);
  const ptr = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const last = useRef('');
  const heroes = useRef<Partial<Record<Id, THREE.Object3D[]>>>({});
  // the live products stand outside the mirrored room, so their labels read the right way round
  const live = useMemo(() => new THREE.Group(), []);
  // the floor, mirrored with the room in its geometry (a negative scale would flip the reflector's mirror plane)
  const floorGeo = useMemo(() => {
    const src = (scene.getObjectByName('FLOOR') as THREE.Mesh | undefined)?.geometry; if (!src) return undefined;
    const g = src.clone(); g.scale(-1, 1, 1);
    g.rotateX(Math.PI / 2);                     // lay it in local XY, facing +Z: the reflector takes its mirror plane from that
    const ix = g.index;
    if (ix) { for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, a); } ix.needsUpdate = true; }
    return g;
  }, [scene]);
  const [floorMap, setFloorMap] = useState<THREE.Texture | null>(null);

  // the baked look: each set shows its lightmap unlit; screens play their films
  useEffect(() => {
    const videos: HTMLVideoElement[] = [];
    const films: Record<string, { mat: THREE.MeshBasicMaterial }> = {};
    const film = (id: string, still: THREE.Texture | null) => {
      if (films[id]) return films[id].mat;
      const v = document.createElement('video');
      Object.assign(v, { src: `/home/screens/${id}.mp4`, muted: true, loop: true, playsInline: true, preload: 'auto', crossOrigin: 'anonymous' });
      const tex = new THREE.VideoTexture(v); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; unmirror(tex);
      const pic = still ? unmirror(still.clone()) : null;
      const mat = new THREE.MeshBasicMaterial({ map: pic, toneMapped: false, color: new THREE.Color(0.8, 0.8, 0.8), side: THREE.DoubleSide, fog: false });
      v.addEventListener('canplay', () => { mat.map = tex; mat.needsUpdate = true; }, { once: true });
      v.play().catch(() => {});
      videos.push(v); films[id] = { mat }; return mat;
    };
    scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      // the loaded scene is cached: always rebuild from the file's own material, so a remount (or coming back to
      // the home page) doesn't treat the replaced materials as unknown and turn the room black
      if (!m.userData.orig) m.userData.orig = m.material;
      const src = m.userData.orig as THREE.MeshStandardMaterial;
      if (o.name.startsWith('SCREEN_')) {
        m.material = film(o.name.split('_')[1], src.emissiveMap ?? null);          // SCREEN_<station>_<k>: one film per station
      } else if (o.name === 'FLOOR') {
        m.visible = false; if (src.emissiveMap) setFloorMap(src.emissiveMap);       // drawn below as a reflective floor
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
    // the room is mirrored left to right, so the journey travels to the right as you scroll
    scene.scale.x = -1;
    if (animations[0]) mixer.clipAction(animations[0]).play();
    return () => { videos.forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); };
  }, [scene, animations, mixer]);

  // the live products, standing at their markers (scaled to the staged height); bags and cans each on their own stand
  useEffect(() => {
    let alive = true;
    ORDER.forEach(async (id) => {
      const mark = scene.getObjectByName(`HERO_${id}`); if (!mark) return;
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
          pv.position.set(-(mark.position.x + xs[i]), mark.position.y, mark.position.z); live.add(pv);
          return pv;
        });
        heroes.current[id] = pivots; return;
      }
      if (id === 'rtarium') { const g = obj.children[0]; g.rotation.set(-Math.PI / 2, 0, 0); }   // the mesh stands up, as on its stage
      const pivot = new THREE.Group(); pivot.add(obj);
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj); const sz = box.getSize(new THREE.Vector3()); const c = box.getCenter(new THREE.Vector3());
      const k = ((mark.userData.height as number) || 1.6) / Math.max(0.001, sz.y);
      obj.position.set(-c.x, -box.min.y, -c.z); pivot.scale.setScalar(k);
      const holder = new THREE.Group(); holder.add(pivot); holder.position.set(-mark.position.x, mark.position.y, mark.position.z);
      live.add(holder); heroes.current[id] = [pivot];
    });
    return () => { alive = false; live.clear(); heroes.current = {}; };
  }, [scene, live]);

  useEffect(() => {
    const move = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; ptr.current.tx = (e.clientX / innerWidth) * 2 - 1; ptr.current.ty = (e.clientY / innerHeight) * 2 - 1; };
    addEventListener('pointermove', move);
    return () => removeEventListener('pointermove', move);
  }, []);

  const q = useMemo(() => new THREE.Quaternion(), []);
  const e = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), []);
  useFrame((_, dt) => {
    const T = time.current;
    T.now += (T.target - T.now) * (1 - Math.exp(-dt * 5.5));          // the ~1 s glide after scrolling stops
    mixer.setTime(Math.min(DURATION - 1e-3, T.now));
    // the room camera follows the authored journey; the pointer steers it a little (eased)
    const P = ptr.current; P.x += (P.tx - P.x) * (1 - Math.exp(-dt * 3)); P.y += (P.ty - P.y) * (1 - Math.exp(-dt * 3));
    // the camera node sits at the room's root: mirror its place and turn by hand (a mirrored camera would flip the view)
    camera.position.set(-camNode.position.x, camNode.position.y, camNode.position.z);
    q.set(camNode.quaternion.x, -camNode.quaternion.y, -camNode.quaternion.z, camNode.quaternion.w);
    e.set(-P.y * 0.05, -P.x * 0.09, 0); camera.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(e));
    const cam = camera as THREE.PerspectiveCamera;
    const yf = THREE.MathUtils.degToRad((camNode as THREE.PerspectiveCamera).fov ?? 39.8), af = (camNode as THREE.PerspectiveCamera).aspect || 1.7778;
    const hfov = 2 * Math.atan(Math.tan(yf / 2) * af), aspect = size.width / size.height;
    const vfov = Math.min(1.25, 2 * Math.atan(Math.tan(hfov / 2) / aspect));
    if (Math.abs(cam.fov - THREE.MathUtils.radToDeg(vfov)) > 0.01) { cam.fov = THREE.MathUtils.radToDeg(vfov); cam.updateProjectionMatrix(); }
    // each product turns on its own axis as you pass its station (about half a turn across the hold)
    const st = stationAt(T.now);
    ORDER.forEach((id, i) => {
      const hs = heroes.current[id]; if (!hs) return;
      const local = (T.now * FPS - HOLDS[i][0]) / (HOLDS[i][1] - HOLDS[i][0]);
      const spin = THREE.MathUtils.clamp(local, -0.4, 1.4) - 0.5;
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
      <primitive object={scene} />
      <primitive object={live} />
      {floorGeo && (
        <mesh geometry={floorGeo} position-y={0.001} rotation-x={-Math.PI / 2}>
          {/* glossy black floor: the products and screens mirror in it */}
          <MeshReflectorMaterial map={floorMap ?? undefined} color="#ffffff" roughness={0.2} metalness={0.4} envMapIntensity={0.06} blur={[0, 0]} resolution={1024}
            mixBlur={0} mixStrength={2.6} mixContrast={1.1} depthScale={0} minDepthThreshold={0.4} maxDepthThreshold={1.3} mirror={1} />
        </mesh>
      )}
      <Workers />
      <Cinema />
      {/* light for the live products only (the room is baked) */}
      <hemisphereLight args={['#ffffff', '#2b3238', 0.9]} />
      <directionalLight position={[-6, 9, -6]} intensity={2.4} color="#fff6e8" />
      <directionalLight position={[6, 4, 6]} intensity={0.9} color="#dbe6f0" />
      {/* a studio all round: glossy surfaces always have something to reflect, so no face turns black */}
      <Environment resolution={128} frames={1}>
        <color attach="background" args={['#3a4248']} />
        <Lightformer form="rect" intensity={1.8} color="#ffffff" scale={[10, 3, 1]} position={[0, 6, -5]} rotation-x={Math.PI / 3} />
        <Lightformer form="rect" intensity={1.0} color="#e8eef2" scale={[3, 7, 1]} position={[-8, 2, 0]} rotation-y={Math.PI / 2} />
        <Lightformer form="rect" intensity={1.0} color="#e8eef2" scale={[3, 7, 1]} position={[8, 2, 0]} rotation-y={-Math.PI / 2} />
        <Lightformer form="rect" intensity={0.8} color="#ffffff" scale={[10, 4, 1]} position={[0, 3, 8]} rotation-y={Math.PI} />
        <Lightformer form="rect" intensity={0.5} color="#fcd301" scale={[10, 0.4, 1]} position={[0, 0.6, -6]} />
      </Environment>
    </>
  );
}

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

function Cinema() {
  const rigs = useMemo(() => ORDER.map((_, i) => {
    const x = -i * 13;                                                            // station centre, in the mirrored room
    return { x, at: new THREE.Vector3(x, 0.8, 0), high: new THREE.Vector3(x, 1.4, -0.6), top: new THREE.Vector3(x - 0.9, 7.0, 1.4), floor: new THREE.Vector3(x, 0, 0.1),
      rim: new THREE.Vector3(x + 1.6, 2.6, 3.2), kick: new THREE.Vector3(x - 2.4, 1.2, 2.6) };
  }), []);
  return (
    <>
      {rigs.map((r, i) => (
        <group key={i}>
          <Spot at={r.at} from={r.top} color="#fff3dd" intensity={70} angle={0.42} />
          <Spot at={r.high} from={r.rim} color="#fcd301" intensity={20} angle={0.3} reach={4.8} />
          <Spot at={r.high} from={r.kick} color="#bcd4ff" intensity={10} angle={0.32} reach={4.4} />
          <Beam from={r.top} to={r.floor} radius={2.1} color="#fff1d6" opacity={0.42} />
          <Sparkles position={[r.x - 0.45, 3.2, 0.7]} scale={[2.6, 5.5, 2.4]} count={44} size={4} speed={0.25} opacity={0.8} color="#fff4dc" noise={0.6} />
        </group>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ the workers, one job per station
type Fig = 'builder' | 'worker_mason' | 'worker_plaster' | 'worker_shutter';
// station x = index * 13 m; the camera stands on the -z side, so +z is towards the screen. yaw: 0 faces the screen,
// Math.PI faces the camera, +PI/2 faces +x
const CREW: { fig: Fig; clip: string; station: number; x: number; z: number; yaw: number }[] = [
  { fig: 'builder', clip: 'step_back_tablet', station: 0, x: -2.3, z: -0.4, yaw: Math.PI * 0.62 },       // H1: at the controls
  { fig: 'worker_plaster', clip: 'pour_bag', station: 0, x: 2.0, z: -0.3, yaw: -Math.PI / 2 },           // H1: emptying a premix bag into the mixer
  { fig: 'worker_shutter', clip: 'place_panel', station: 1, x: 1.9, z: 0.4, yaw: -Math.PI * 0.35 },       // JET: placing a panel
  { fig: 'worker_plaster', clip: 'apply_plaster', station: 2, x: -2.0, z: 0.7, yaw: Math.PI * 0.1 },     // RTARIUM: trowelling a panel
  { fig: 'builder', clip: 'idle_inspect', station: 2, x: 2.1, z: 0.0, yaw: -Math.PI * 0.6 },             // RTARIUM: inspecting the mesh
  { fig: 'worker_plaster', clip: 'apply_plaster', station: 3, x: 2.0, z: 1.0, yaw: -Math.PI * 0.08 },    // Premix: finishing the wall
  { fig: 'worker_mason', clip: 'mix_mortar', station: 3, x: -1.6, z: 0.9, yaw: -Math.PI * 0.45 },        // Premix: mixing mortar in a tub
  { fig: 'builder', clip: 'pour_can', station: 4, x: -3.3, z: -0.7, yaw: Math.PI / 2 },                    // Chemicals: dosing admixture into a bucket
];
// which props belong to which clip (the rest are hidden): the exporter drops constant show/hide keys, so it's done here
const PROPS_BY_CLIP: Record<string, string[]> = {
  idle_inspect: ['tablet'], step_back_tablet: ['tablet'],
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

function Workers() {
  const files = { builder: useGLTF('/models/humans/builder.glb', '/draco/'), worker_mason: useGLTF('/models/humans/worker_mason.glb', '/draco/'),
    worker_plaster: useGLTF('/models/humans/worker_plaster.glb', '/draco/'), worker_shutter: useGLTF('/models/humans/worker_shutter.glb', '/draco/') };
  const crew = useMemo(() => CREW.map((c, k) => {
    const src = files[c.fig];
    const root = cloneSkinned(src.scene);
    root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      m.frustumCulled = false;                                   // skinned bounds don't follow the animation
      const mat = m.material as THREE.MeshStandardMaterial;
      const tint = mat && RECOLOUR[mat.name];
      if (tint) { const n = mat.clone(); n.map = null; n.color = new THREE.Color(tint); m.material = n; }
      // the dosing bucket: H1 yellow plastic, not a black hole on the floor
      let up: THREE.Object3D | null = o; while (up && up.name !== 'CTX_bucket') up = up.parent;
      if (up) m.material = new THREE.MeshStandardMaterial({ color: '#fcd301', roughness: 0.45 });
    });
    // only this clip's props show
    const mine = new Set(PROPS_BY_CLIP[c.clip] ?? []);
    root.traverse((o) => { if (ALL_PROPS.has(o.name)) { o.visible = mine.has(o.name); if (o.visible && o.scale.x < 0.01) o.scale.setScalar(1); } });
    // mirrored with the room, and a step further from the product than staged
    const x = c.x + Math.sign(c.x) * 0.5;
    root.position.set(-(c.station * 13 + x), 0, c.z); root.rotation.y = -c.yaw;
    const mixer = new THREE.AnimationMixer(root);
    const clip = src.animations.find((a) => a.name === c.clip) ?? src.animations[0];
    let action: THREE.AnimationAction | null = null;
    if (clip) { action = mixer.clipAction(clip); action.play(); action.time = (k * 0.73) % clip.duration; }
    const pour = POURS[c.clip]; const flow = pour ? root.getObjectByName(pour[0]) ?? null : null;
    return { root, mixer, action, pour, flow };
  }), [files.builder, files.worker_mason, files.worker_plaster, files.worker_shutter]);   // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((_, dt) => {
    for (const c of crew) {
      c.mixer.update(Math.min(dt, 0.05));
      if (c.flow && c.pour && c.action) { const t = c.action.time; c.flow.visible = t > c.pour[1] && t < c.pour[2]; }
    }
  });
  return <>{crew.map((c, i) => <primitive key={i} object={c.root} />)}</>;
}

useGLTF.preload('/home/showcase/showcase.glb', '/draco/');
