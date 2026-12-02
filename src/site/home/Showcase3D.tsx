import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SERVICES } from '../content';
import { navigate } from '../sitemap';
import { machine, formwork, rtarium, premix, admix } from '../three/models';

/**
 * The live product showcase (docs/SHOWCASE_3D.md): one baked gallery room (tools/stage/gallery.py ->
 * public/home/showcase/showcase.glb) with the five product stations side by side. Scrolling scrubs the room camera's
 * authored journey (orbit each station, slide sideways to the next), smoothed to a ~1 s glide. The products are live
 * models standing at their stations, turning on their own axis as you pass; the pointer steers the camera; the curved
 * screens play each product's film (public/home/screens/<id>.mp4).
 */
const ORDER = ['h1', 'formwork', 'rtarium', 'premix', 'admix'] as const;
type Id = (typeof ORDER)[number];
const FPS = 30;
const DURATION = 661 / FPS;                                    // the journey, from tools/stage/gallery.py
const HOLDS: [number, number][] = [[31, 121], [166, 256], [301, 391], [436, 526], [571, 661]];
const SCROLL_PER_SECOND = 720;                                 // ≈ 3,000 px of scroll per station, as measured
const SHOW = ORDER.map((id) => SERVICES.find((s) => s.id === id)!);
const MAKE: Record<Id, () => THREE.Object3D | Promise<THREE.Object3D>> = { h1: machine, formwork, rtarium, premix, admix };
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
  const time = useRef({ target: 0, now: 0 });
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
      time.current.target = p * DURATION;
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
            <color attach="background" args={['#0d0a09']} />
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

function Room({ time, onStation }: { time: React.MutableRefObject<{ target: number; now: number }>; onStation: (s: { i: number; u: number }) => void }) {
  const { scene, animations } = useGLTF('/home/showcase/showcase.glb', '/draco/');
  const { camera, size } = useThree();
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const camNode = useMemo(() => scene.getObjectByName('CAM')!, [scene]);
  const ptr = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const last = useRef('');
  const heroes = useRef<Partial<Record<Id, THREE.Object3D>>>({});

  // the baked look: each set shows its lightmap unlit; screens play their films
  useEffect(() => {
    const videos: HTMLVideoElement[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial;
      if (o.name.startsWith('SCREEN_')) {
        const id = o.name.slice(7);
        const v = document.createElement('video');
        Object.assign(v, { src: `/home/screens/${id}.mp4`, muted: true, loop: true, playsInline: true, preload: 'auto', crossOrigin: 'anonymous' });
        const tex = new THREE.VideoTexture(v); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
        const still = src.emissiveMap;
        const mat = new THREE.MeshBasicMaterial({ map: still ?? null, toneMapped: false, color: new THREE.Color(0.72, 0.72, 0.72), side: THREE.DoubleSide });
        v.addEventListener('canplay', () => { mat.map = tex; mat.needsUpdate = true; }, { once: true });
        v.play().catch(() => {});
        videos.push(v); m.material = mat;
      } else if (src.emissiveMap) {
        m.material = new THREE.MeshBasicMaterial({ map: src.emissiveMap, toneMapped: false, side: THREE.DoubleSide });
      } else {
        m.material = new THREE.MeshBasicMaterial({ color: '#0b0a09', side: THREE.DoubleSide });
      }
    });
    if (animations[0]) mixer.clipAction(animations[0]).play();
    return () => { videos.forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); };
  }, [scene, animations, mixer]);

  // the live products, standing at their markers (scaled to the staged height)
  useEffect(() => {
    let alive = true;
    ORDER.forEach(async (id) => {
      const mark = scene.getObjectByName(`HERO_${id}`); if (!mark) return;
      const obj = await MAKE[id]();
      if (!alive) return;
      if (id === 'rtarium') { const g = obj.children[0]; g.rotation.set(-Math.PI / 2, 0, 0); }   // the mesh stands up, as on its stage
      const pivot = new THREE.Group(); pivot.add(obj);
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj); const sz = box.getSize(new THREE.Vector3()); const c = box.getCenter(new THREE.Vector3());
      const k = ((mark.userData.height as number) || 1.6) / Math.max(0.001, sz.y);
      obj.position.set(-c.x, -box.min.y, -c.z); pivot.scale.setScalar(k);
      const holder = new THREE.Group(); holder.add(pivot); holder.position.copy(mark.position);
      scene.add(holder); heroes.current[id] = pivot;
    });
    return () => { alive = false; };
  }, [scene]);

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
    camNode.updateWorldMatrix(true, false);
    camNode.getWorldPosition(camera.position); camNode.getWorldQuaternion(q);
    e.set(-P.y * 0.05, -P.x * 0.09, 0); camera.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(e));
    const cam = camera as THREE.PerspectiveCamera;
    const hfov = 2 * Math.atan(Math.tan(0.5632 / 2) * 1.7778), aspect = size.width / size.height;
    const vfov = Math.min(1.25, 2 * Math.atan(Math.tan(hfov / 2) / aspect));
    if (Math.abs(cam.fov - THREE.MathUtils.radToDeg(vfov)) > 0.01) { cam.fov = THREE.MathUtils.radToDeg(vfov); cam.updateProjectionMatrix(); }
    // each product turns on its own axis as you pass its station (about half a turn across the hold)
    const st = stationAt(T.now);
    ORDER.forEach((id, i) => {
      const h = heroes.current[id]; if (!h) return;
      const local = (T.now * FPS - HOLDS[i][0]) / (HOLDS[i][1] - HOLDS[i][0]);
      const spin = THREE.MathUtils.clamp(local, -0.4, 1.4) - 0.5;
      h.rotation.y = Math.PI + THREE.MathUtils.degToRad(TURN[id]) + spin * Math.PI + (i === st.i ? P.x * 0.12 : 0);
      h.rotation.x = i === st.i ? P.y * 0.04 : 0;
    });
    const key = `${st.i}|${Math.round(st.u * 40)}`;
    if (key !== last.current) { last.current = key; onStation(st); }
  });

  return (
    <>
      <primitive object={scene} />
      {/* light for the live products only (the room is baked) */}
      <hemisphereLight args={['#fff4e6', '#2a221c', 0.7]} />
      <directionalLight position={[6, 9, -6]} intensity={2.4} color="#ffe9d2" />
      <directionalLight position={[-6, 4, 6]} intensity={0.8} color="#cfe0ff" />
      <Environment resolution={64} frames={1}>
        <Lightformer form="rect" intensity={1.6} color="#ffffff" scale={[8, 3, 1]} position={[0, 6, -4]} rotation-x={Math.PI / 3} />
        <Lightformer form="rect" intensity={0.6} color="#9fb6c8" scale={[3, 6, 1]} position={[-8, 2, 0]} rotation-y={Math.PI / 2} />
      </Environment>
    </>
  );
}

useGLTF.preload('/home/showcase/showcase.glb', '/draco/');
