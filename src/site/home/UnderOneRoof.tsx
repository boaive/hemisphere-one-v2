import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, MeshReflectorMaterial } from '@react-three/drei';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as THREE from 'three';
import { RANGE, SERVICES } from '../content';

/**
 * The five under one roof (2026-12-12, third pass; the owner: "too old for 2027 and not premium at all"). Five slabs of
 * black glass stand on a gentle arc round the viewer in a dark room with a polished floor. Each product (rendered from
 * the showroom on a clear ground: public/home/cards) floats a hand's breadth in front of its slab, which takes the
 * product's soft shadow, a warm light behind it and a fine light ledge under it; the slab's polished edge and its glass
 * catch the studio's lights. The cards light up one after the other as the section arrives. Under the pointer a card
 * comes forward and turns towards it, its product lifts and brightens, and a sheen follows the pointer over the glass.
 * Numbers, kinds and names are set on the cards in the page's own type: HTML laid over each card, which is the card's
 * link (so the cards take the keyboard and read out properly). The pointer turns the view a little. Drawn only when
 * something changes; on a phone the view follows along the row while the section is held.
 */
const ORDER = ['h1', 'formwork', 'rtarium', 'premix', 'admix'];
/** card: width, height, slab depth, corner radius, centre height, how far the product floats in front, its ledge
 *  (from the card's bottom); the arc: radius round the viewer and the turn between cards */
const C = { w: 1.86, h: 2.6, t: 0.06, r: 0.1, y: 1.62, float: 0.24, ledge: 0.64, R: 12, step: 0.18 };
const EYE = C.y + 0.35;
const pad = (n: number) => String(n).padStart(2, '0');
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (u: number) => 1 - Math.pow(1 - clamp01(u), 3);
/** how far card k has lit up, at the section's scroll progress p (0: the section's top at the bottom of the screen) */
const litAt = (k: number, p: number) => easeOut((p - 0.08 - k * 0.06) / 0.28);
const cardAt = (k: number, v = new THREE.Vector3()) => { const th = (k - (ORDER.length - 1) / 2) * C.step; return v.set(C.R * Math.sin(th), C.y, -C.R * Math.cos(th)); };

const FLAT_V = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SD = `float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }`;
/** the light on a slab's face, added to it: the polished edge, a warm light behind the product, the ledge, the sheen */
const LIGHT_F = `${SD}
uniform vec2 uSize; uniform float uR; uniform float uOn; uniform float uHover; uniform float uLedge; uniform vec2 uSheen; varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * uSize; float d = sdRound(p, uSize * 0.5, uR); if (d > 0.0) discard;
  vec3 c = vec3(0.0);
  float rim = exp(-pow((d + 0.007) / 0.0035, 2.0)), lit = 0.5 + 0.5 * smoothstep(-0.6, 0.6, p.y / uSize.y * 1.4 - p.x / uSize.x * 0.6);
  c += vec3(1.0, 0.96, 0.9) * rim * lit * (0.18 + 0.5 * uOn + 0.3 * uHover);
  vec2 q = (p - vec2(0.0, uLedge + 0.66)) / vec2(0.95, 1.05);
  c += vec3(1.0, 0.88, 0.74) * exp(-dot(q, q) * 1.5) * (0.07 + 0.05 * uHover) * uOn;
  float ly = p.y - uLedge, lx = abs(p.x) / (uSize.x * 0.5);
  float ledge = exp(-ly * ly / 0.000012) * (1.0 - smoothstep(0.55, 0.78, lx));
  float up = exp(-max(ly, 0.0) / 0.16) * step(0.0, ly) * (1.0 - smoothstep(0.3, 0.85, lx));
  c += vec3(1.0, 0.92, 0.8) * (ledge * 0.9 + up * 0.05) * uOn * (0.85 + 0.4 * uHover);
  // the glass: a soft fall of reflected light from the top, and a broad diagonal glint over its upper half
  float gy = p.y / uSize.y + 0.5, gb = (p.x / uSize.x) * 0.9 + gy - 1.05;
  c += vec3(0.86, 0.89, 0.93) * (smoothstep(0.4, 1.0, gy) * 0.026 + exp(-gb * gb / 0.012) * 0.045) * (0.45 + 0.55 * uOn);
  float s = (p.x - uSheen.x) * 0.9 + (p.y - uSheen.y) * 0.45;
  c += vec3(1.0) * exp(-s * s / 0.06) * 0.06 * uHover;
  gl_FragColor = vec4(c, 1.0);
}`;
/** the product's soft shadow on its slab: its picture's alpha, blurred and dropped down and to the right */
const SHADOW_F = `${SD}
uniform vec2 uSize; uniform float uR; uniform float uOn; uniform sampler2D uMap; uniform vec4 uRect; uniform vec2 uDrop; varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * uSize; if (sdRound(p, uSize * 0.5, uR) > 0.0) discard;
  vec2 uv = (vUv - uRect.xy) / uRect.zw - uDrop;
  float a = 0.0;
  for (int i = 0; i < 12; i++) { float an = float(i) * 2.39996; float rr = 0.012 + 0.045 * sqrt(float(i) / 12.0); a += texture2D(uMap, uv + vec2(cos(an), sin(an)) * rr).a; }
  a /= 12.0; a *= step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  gl_FragColor = vec4(0.0, 0.0, 0.0, a * 0.62 * uOn);
}`;

export function UnderOneRoof({ id }: { id: string }) {
  const wrap = useRef<HTMLElement>(null);
  const prog = useRef({ target: 0, now: 0 });
  const [near, setNear] = useState(false);
  const [live, setLive] = useState(false);
  const [hover, setHover] = useState(-1);
  const cards = useRef<(HTMLAnchorElement | null)[]>([]);
  const tilt = useRef({ x: 0, y: 0 });
  const kick = useRef<() => void>(() => {});
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '100% 0px' });
    const io2 = new IntersectionObserver(([e]) => setLive(e.isIntersecting), { rootMargin: '0px' });
    io.observe(el); io2.observe(el);
    const onScroll = () => { const r = el.getBoundingClientRect(); prog.current.target = clamp01((innerHeight - r.top) / r.height); kick.current(); };
    onScroll(); prog.current.now = prog.current.target;
    addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);
    return () => { io.disconnect(); io2.disconnect(); removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); };
  }, []);
  const t = RANGE.cards;
  return (
    <section ref={wrap} id={id} className="uor" data-theme="dark" aria-labelledby={`${id}-title`}>
      <div className="uor__stage">
        {near && (
          <Canvas className="uor__canvas" frameloop={live ? 'demand' : 'never'} dpr={[1, 1.5]} gl={{ antialias: true, powerPreference: 'high-performance' }}
            camera={{ position: [0, EYE, 0], fov: 32, near: 0.1, far: 80 }}
            onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; gl.outputColorSpace = THREE.SRGBColorSpace; }}>
            <color attach="background" args={['#080808']} />
            <fog attach="fog" args={['#080808', 15, 28]} />
            <Suspense fallback={null}><Cards prog={prog} hover={hover} cards={cards} tilt={tilt} kick={kick} /></Suspense>
          </Canvas>
        )}
        <div className="uor__head">
          <p className="uor__kicker">{t.kicker}</p>
          <h2 id={`${id}-title`} className="uor__title">{t.title}</h2>
        </div>
        <ul className="uor__cards">
          {ORDER.map((pid, i) => {
            const s = SERVICES.find((x) => x.id === pid)!;
            const point = (e: React.PointerEvent<HTMLAnchorElement>) => {
              if (e.pointerType !== 'mouse') return;
              const r = e.currentTarget.getBoundingClientRect();
              tilt.current.x = ((e.clientX - r.left) / r.width) * 2 - 1; tilt.current.y = ((e.clientY - r.top) / r.height) * 2 - 1; kick.current();
            };
            return (
              <li key={pid}>
                <a ref={(n) => { cards.current[i] = n; }} className={`uor__card ${hover === i ? 'is-on' : ''}`} href={`#/explore/${pid}`}
                  onPointerEnter={(e) => { point(e); setHover(i); }} onPointerMove={point} onPointerLeave={() => { tilt.current.x = 0; tilt.current.y = 0; setHover((h) => (h === i ? -1 : h)); }}
                  onFocus={() => setHover(i)} onBlur={() => setHover((h) => (h === i ? -1 : h))}>
                  <span className="uor__meta"><b>{pad(i + 1)}</b><span>{RANGE.room[pid].kicker}</span></span>
                  <span className="uor__name">{s.name}</span>
                  <span className="uor__go" aria-hidden="true">→</span>
                </a>
              </li>
            );
          })}
        </ul>
        <p className="uor__foot">{t.lead}</p>
      </div>
    </section>
  );
}

type Card = { g: THREE.Group; slab: THREE.MeshPhysicalMaterial; light: THREE.ShaderMaterial; shadow: THREE.ShaderMaterial; pic: THREE.Mesh; picMat: THREE.MeshBasicMaterial; tex: THREE.Texture; s: { on: number; hov: number; tx: number; ty: number } };

function Cards({ prog, hover, cards, tilt, kick }: {
  prog: React.MutableRefObject<{ target: number; now: number }>; hover: number; cards: React.MutableRefObject<(HTMLAnchorElement | null)[]>;
  tilt: React.MutableRefObject<{ x: number; y: number }>; kick: React.MutableRefObject<() => void>;
}) {
  const { camera, size, invalidate } = useThree();
  useEffect(() => { kick.current = () => invalidate(); return () => { kick.current = () => {}; }; }, [invalidate, kick]);
  const ptr = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const [reduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const move = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; ptr.current.tx = (e.clientX / innerWidth) * 2 - 1; ptr.current.ty = (e.clientY / innerHeight) * 2 - 1; invalidate(); };
    addEventListener('pointermove', move);
    return () => removeEventListener('pointermove', move);
  }, [invalidate]);
  useEffect(() => { invalidate(); }, [hover, invalidate]);

  const built = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const body = new RoundedBoxGeometry(C.w, C.h, C.t, 5, C.r);
    const face = new THREE.PlaneGeometry(C.w, C.h);
    const pw = C.w * 0.9, picGeo = new THREE.PlaneGeometry(pw, pw);
    // the picture's square, in the card's own uv: its base (97% down the picture) on the ledge
    const px0 = 0.5 - pw / 2 / C.w, py0 = (C.ledge - pw * 0.03) / C.h;
    const list: Card[] = ORDER.map((pid, k) => {
      const tex = loader.load(`/home/cards/${pid}.webp`, () => invalidate()); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      const g = new THREE.Group(); g.name = `CARD_${pid}`;
      const slab = new THREE.MeshPhysicalMaterial({ color: '#0b0b0c', roughness: 0.32, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 0.25 });
      g.add(new THREE.Mesh(body, slab));
      const common = { uSize: { value: new THREE.Vector2(C.w, C.h) }, uR: { value: C.r }, uOn: { value: 0 } };
      const shadow = new THREE.ShaderMaterial({ vertexShader: FLAT_V, fragmentShader: SHADOW_F, transparent: true, depthWrite: false,
        uniforms: { ...common, uMap: { value: tex }, uRect: { value: new THREE.Vector4(px0, py0, pw / C.w, pw / C.h) }, uDrop: { value: new THREE.Vector2(-0.035, 0.05) } } });
      const sh = new THREE.Mesh(face, shadow); sh.position.z = C.t / 2 + 0.001; sh.renderOrder = 1; g.add(sh);
      const light = new THREE.ShaderMaterial({ vertexShader: FLAT_V, fragmentShader: LIGHT_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { ...common, uOn: { value: 0 }, uHover: { value: 0 }, uLedge: { value: C.ledge - C.h / 2 }, uSheen: { value: new THREE.Vector2(-3, 0) } } });
      const li = new THREE.Mesh(face, light); li.position.z = C.t / 2 + 0.002; li.renderOrder = 2; g.add(li);
      const picMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, color: new THREE.Color(0, 0, 0) });
      const pic = new THREE.Mesh(picGeo, picMat); pic.renderOrder = 3; g.add(pic);
      return { g, slab, light, shadow, pic, picMat, tex, s: { on: 0, hov: 0, tx: 0, ty: 0 } };
    });
    return { list, picBase: new THREE.Vector3(0, -C.h / 2 + C.ledge - pw * 0.03 + pw / 2, C.t / 2 + C.float) };
  }, [invalidate]);
  useEffect(() => () => built.list.forEach((c) => { c.tex.dispose(); c.slab.dispose(); c.light.dispose(); c.shadow.dispose(); c.picMat.dispose(); }), [built]);

  const tmp = useMemo(() => ({ v: new THREE.Vector3(), e: new THREE.Euler(0, 0, 0, 'YXZ'), at: new THREE.Vector3(), q: new THREE.Quaternion(), corners: [-1, 1].flatMap((sx) => [-1, 1].map((sy) => new THREE.Vector3(sx * C.w / 2, sy * C.h / 2, C.t / 2))) }), []);
  useFrame((_, dtRaw) => {
    const dt = Math.min(0.05, dtRaw), P = prog.current, Q = ptr.current, T = tilt.current;
    const ease = (k: number) => 1 - Math.exp(-dt * k);
    P.now += (P.target - P.now) * ease(6); if (Math.abs(P.target - P.now) < 1e-4) P.now = P.target;
    Q.x += (Q.tx - Q.x) * ease(4); Q.y += (Q.ty - Q.y) * ease(4);
    const aspect = size.width / size.height, narrow = clamp01((1.15 - aspect) / 0.5);
    // the lens fits the row across a wide screen (about 55 degrees across); on a narrow one it follows the row
    const cam = camera as THREE.PerspectiveCamera;
    const fov = THREE.MathUtils.lerp(2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(27.5)) / Math.max(1, aspect))), 30, narrow);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    const follow = THREE.MathUtils.lerp(2, -2, clamp01((P.now - 0.6) / 0.36)) * C.step * narrow;   // + turns the view left: H1 first
    const still = reduced ? 0 : 1;
    tmp.e.set(-Q.y * 0.018 * still, follow - Q.x * 0.03 * still, 0); camera.quaternion.setFromEuler(tmp.e);
    camera.position.set(0, EYE, 0); camera.updateMatrixWorld();
    let busy = Math.abs(P.target - P.now) > 1e-4 || Math.abs(Q.tx - Q.x) > 1e-4 || Math.abs(Q.ty - Q.y) > 1e-4;
    built.list.forEach((c, k) => {
      const S = c.s, on = reduced ? 1 : litAt(k, P.now), want = hover === k ? 1 : 0;
      const nh = S.hov + (want - S.hov) * ease(9), ntx = S.tx + ((want ? T.x : 0) * still - S.tx) * ease(8), nty = S.ty + ((want ? T.y : 0) * still - S.ty) * ease(8);
      if (Math.abs(want - nh) > 1e-3 || Math.abs(ntx - S.tx) > 1e-4 || Math.abs(nty - S.ty) > 1e-4) busy = true;
      S.on = on; S.hov = nh; S.tx = ntx; S.ty = nty;
      // place: on the arc facing the viewer, risen into place as it lights, forward and turned to the pointer when hovered
      cardAt(k, c.g.position); c.g.position.y -= (1 - on) * 0.5 * still;
      c.g.lookAt(0, c.g.position.y, 0);
      tmp.at.set(0, 0, 1).applyQuaternion(c.g.quaternion); c.g.position.addScaledVector(tmp.at, nh * 0.22);
      c.g.rotateY(ntx * 0.16); c.g.rotateX(nty * 0.1);
      c.pic.position.copy(built.picBase); c.pic.position.z += nh * 0.08; c.pic.position.y += nh * 0.035;
      c.picMat.color.setScalar(on * (0.9 + 0.1 * nh));
      c.slab.envMapIntensity = 0.12 + 0.5 * on + 0.25 * nh;
      c.light.uniforms.uOn.value = on; c.light.uniforms.uHover.value = nh; c.shadow.uniforms.uOn.value = on;
      (c.light.uniforms.uSheen.value as THREE.Vector2).set(ntx * C.w * 0.6, -nty * C.h * 0.45);
    });
    camera.updateMatrixWorld();
    // the cards' HTML over their slabs: each link takes its card's bounds on screen, and its type scales with it
    built.list.forEach((c, k) => {
      const a = cards.current[k]; if (!a) return;
      c.g.updateMatrixWorld();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, behind = false;
      for (const p of tmp.corners) {
        tmp.v.copy(p).applyMatrix4(c.g.matrixWorld).project(camera);
        if (tmp.v.z > 1) behind = true;
        const x = (tmp.v.x + 1) / 2 * size.width, y = (1 - tmp.v.y) / 2 * size.height;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      const show = !behind && x1 > -40 && x0 < size.width + 40 && c.s.on > 0.02;
      a.style.visibility = show ? 'visible' : 'hidden';
      if (!show) return;
      a.style.transform = `translate3d(${x0.toFixed(1)}px, ${y0.toFixed(1)}px, 0)`;
      a.style.width = `${(x1 - x0).toFixed(1)}px`; a.style.height = `${(y1 - y0).toFixed(1)}px`;
      a.style.setProperty('--u', `${((y1 - y0) / 100).toFixed(3)}px`);
      a.style.opacity = clamp01((c.s.on - 0.35) / 0.65).toFixed(3);
    });
    if (busy) invalidate();
  });

  return (
    <>
      {built.list.map((c) => <primitive key={c.g.name} object={c.g} />)}
      <mesh rotation-x={-Math.PI / 2} position-y={0}>
        <circleGeometry args={[30, 96]} />
        <MeshReflectorMaterial color="#0d0c0b" roughness={0.85} metalness={0.35} blur={[320, 70]} resolution={512} mixBlur={0.8} mixStrength={5}
          mixContrast={1.1} depthScale={0.4} minDepthThreshold={0.4} maxDepthThreshold={1.4} mirror={0} />
      </mesh>
      <hemisphereLight args={['#fff6ea', '#141210', 0.5]} />
      {/* a small studio behind and above the viewer: the black glass shows soft lights in it */}
      <Environment resolution={64} frames={1}>
        <color attach="background" args={['#0b0a09']} />
        <Lightformer form="rect" intensity={1.6} color="#fff6ec" scale={[12, 2.2, 1]} position={[0, 7, 5]} rotation-x={Math.PI / 2.6} />
        <Lightformer form="rect" intensity={0.8} color="#f3ede6" scale={[2, 6, 1]} position={[-9, 3, 4]} rotation-y={Math.PI / 2.4} />
        <Lightformer form="rect" intensity={0.5} color="#f3ede6" scale={[2, 6, 1]} position={[9, 3, 4]} rotation-y={-Math.PI / 2.4} />
      </Environment>
    </>
  );
}
