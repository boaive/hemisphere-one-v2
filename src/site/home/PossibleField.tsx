import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * The possibilities' form (2026-12-12): about nine thousand points that reshape, point by point with a little scatter,
 * between five forms drawn in lines and surfaces: a house (Modular), a long wall of panels (Walling), precast panels
 * standing on their feet (Precast), a floor slab with its grid (Flooring), an arch bridge (Infrastructure). The form
 * turns slowly and leans to the pointer, which pushes the points aside, as on the What we do screen. One draw call,
 * drawn only while in view; still with reduced motion.
 */
const N = 9000;
type V = [number, number, number];
const rnd = (() => { let s = 11; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const lerp3 = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];

/** a form is built as lines (crisp edges) and faces (a lighter fill), then sampled to exactly N points */
class Form {
  lines: [V, V, number][] = [];         // a, b, weight
  faces: [V, V, V, number][] = [];      // origin, u, v, weight
  arcs: [(t: number) => V, number][] = [];
  line(a: V, b: V, w = 1) { this.lines.push([a, b, w]); return this; }
  face(o: V, u: V, v: V, w = 1) { this.faces.push([o, u, v, w]); return this; }
  curve(f: (t: number) => V, w = 1) { this.arcs.push([f, w]); return this; }
  box(c: V, s: V, wl = 1, wf = 0.35) {
    const [x, y, z] = c, [a, b, d] = s.map((k) => k / 2) as V;
    const P = (i: number, j: number, k: number): V => [x + i * a, y + j * b, z + k * d];
    for (const j of [-1, 1]) for (const k of [-1, 1]) this.line(P(-1, j, k), P(1, j, k), wl);
    for (const i of [-1, 1]) for (const k of [-1, 1]) this.line(P(i, -1, k), P(i, 1, k), wl);
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.line(P(i, j, -1), P(i, j, 1), wl);
    this.face(P(-1, -1, 1), [2 * a, 0, 0], [0, 2 * b, 0], wf); this.face(P(-1, -1, -1), [2 * a, 0, 0], [0, 2 * b, 0], wf);
    this.face(P(-1, 1, -1), [2 * a, 0, 0], [0, 0, 2 * d], wf);
    this.face(P(-1, -1, -1), [0, 2 * b, 0], [0, 0, 2 * d], wf * 0.6); this.face(P(1, -1, -1), [0, 2 * b, 0], [0, 0, 2 * d], wf * 0.6);
    return this;
  }
  sample(): Float32Array {
    const out = new Float32Array(N * 3);
    const len = (l: [V, V, number]) => Math.hypot(l[1][0] - l[0][0], l[1][1] - l[0][1], l[1][2] - l[0][2]) * l[2];
    const area = (f: [V, V, V, number]) => { const [u, v] = [f[1], f[2]]; const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; return Math.hypot(c[0], c[1], c[2]) * f[3]; };
    const arcLen = (a: [(t: number) => V, number]) => { let L = 0, p = a[0](0); for (let i = 1; i <= 24; i++) { const q = a[0](i / 24); L += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); p = q; } return L * a[1]; };
    const items: { w: number; pick: () => V }[] = [
      ...this.lines.map((l) => ({ w: len(l) * 26, pick: () => lerp3(l[0], l[1], rnd()) })),
      ...this.arcs.map((a) => ({ w: arcLen(a) * 26, pick: () => a[0](rnd()) })),
      ...this.faces.map((f) => ({ w: area(f) * 9, pick: () => add(add(f[0], mul(f[1], rnd())), mul(f[2], rnd())) })),
    ];
    const total = items.reduce((s, i) => s + i.w, 0);
    for (let k = 0; k < N; k++) {
      let r = rnd() * total, it = items[0];
      for (const i of items) { r -= i.w; if (r <= 0) { it = i; break; } }
      const p = it.pick(), j = 0.012;
      out[k * 3] = p[0] + (rnd() - 0.5) * j; out[k * 3 + 1] = p[1] + (rnd() - 0.5) * j; out[k * 3 + 2] = p[2] + (rnd() - 0.5) * j;
    }
    return out;
  }
}

function house() {
  const f = new Form(), y0 = -1.3, y1 = 0.35, yr = 1.25, X = 1.6, Z = 1.05;
  f.box([0, (y0 + y1) / 2, 0], [2 * X, y1 - y0, 2 * Z]);
  for (const x of [-X, X]) { f.line([x, y1, -Z], [x, yr, 0]); f.line([x, y1, Z], [x, yr, 0]); }
  f.line([-X, yr, 0], [X, yr, 0], 1.3);
  f.face([-X, y1, Z], [2 * X, 0, 0], [0, yr - y1, -Z], 0.5); f.face([-X, y1, -Z], [2 * X, 0, 0], [0, yr - y1, Z], 0.5);
  // a door and two windows on the front
  const fz = Z + 0.001;
  const rect = (x0: number, x1: number, a: number, b: number) => { f.line([x0, a, fz], [x1, a, fz]); f.line([x0, b, fz], [x1, b, fz]); f.line([x0, a, fz], [x0, b, fz]); f.line([x1, a, fz], [x1, b, fz]); };
  rect(-0.25, 0.25, y0, -0.2); rect(-1.25, -0.6, -0.65, -0.05); rect(0.6, 1.25, -0.65, -0.05);
  return f.sample();
}
function wall() {
  const f = new Form(), X = 2.3, y0 = -1.3, y1 = 1.05, T = 0.11;
  f.box([0, (y0 + y1) / 2, 0], [2 * X, y1 - y0, 2 * T], 1, 0.3);
  for (let x = -X + 0.575; x < X - 0.1; x += 0.575) f.line([x, y0, T + 0.002], [x, y1, T + 0.002], 0.9);
  for (let y = y0 + 0.59; y < y1 - 0.1; y += 0.59) f.line([-X, y, T + 0.002], [X, y, T + 0.002], 0.9);
  f.box([0, y0 + 0.06, 0], [2 * X + 0.4, 0.12, 2 * T + 0.5], 0.8, 0.2);       // its footing
  return f.sample();
}
function precast() {
  const f = new Form();
  [[-1.45, 0.35, 0.18], [0, -0.15, 0], [1.45, 0.35, -0.18]].forEach(([x, z, ry]) => {
    const c = Math.cos(ry), s = Math.sin(ry), R = (p: V): V => [x + p[0] * c + p[2] * s, p[1], z - p[0] * s + p[2] * c];
    const w = 0.55, t = 0.07, y0 = -0.95, y1 = 1.2;
    const P = (i: number, j: number, k: number): V => R([i * w, j === -1 ? y0 : y1, k * t]);
    for (const j of [-1, 1]) for (const k of [-1, 1]) f.line(P(-1, j, k), P(1, j, k));
    for (const i of [-1, 1]) for (const k of [-1, 1]) f.line(P(i, -1, k), P(i, 1, k));
    f.face(P(-1, -1, 1), mul([c, 0, -s], 2 * w), [0, y1 - y0, 0], 0.5);
    // its two feet
    for (const fx of [-0.42, 0.42]) { const a = R([fx - 0.16, -1.3, -0.28]), b = R([fx + 0.16, -1.3, 0.28]); f.line(a, R([fx + 0.16, -1.3, -0.28])); f.line(a, R([fx - 0.16, -1.3, 0.28])); f.line(b, R([fx + 0.16, -1.3, -0.28])); f.line(b, R([fx - 0.16, -1.3, 0.28])); f.line(R([fx, -1.3, 0]), R([fx, y0, 0]), 0.8); }
  });
  return f.sample();
}
function floor() {
  const f = new Form(), X = 2.4, Z = 1.65, y = -0.9, T = 0.16;
  f.box([0, y - T / 2, 0], [2 * X, T, 2 * Z], 1, 0.15);
  for (let x = -X + 0.4; x < X - 0.05; x += 0.4) f.line([x, y + 0.002, -Z], [x, y + 0.002, Z], 0.7);
  for (let z = -Z + 0.4; z < Z - 0.05; z += 0.4) f.line([-X, y + 0.002, z], [X, y + 0.002, z], 0.7);
  f.face([-X, y + 0.001, -Z], [2 * X, 0, 0], [0, 0, 2 * Z], 0.6);
  return f.sample();
}
function bridge() {
  const f = new Form(), X = 2.45, D = 0.42, yd = 0.3, A = 2.0, B = 1.55, yb = -1.3;
  f.box([0, yd, 0], [2 * X, 0.14, 2 * D], 1, 0.35);
  for (const z of [-D, D]) {
    f.curve((t) => { const a = Math.PI * t; return [-A * Math.cos(a), yb + B * Math.sin(a), z]; }, 1.4);
    for (let x = -1.8; x <= 1.81; x += 0.36) { const yy = yb + B * Math.sqrt(Math.max(0, 1 - (x / A) ** 2)); f.line([x, yy, z], [x, yd - 0.07, z], 0.7); }
    f.line([-X, yb, z], [-X, yd, z]); f.line([X, yb, z], [X, yd, z]);
  }
  return f.sample();
}

const VERT = /* glsl */ `
attribute vec3 aP0; attribute vec3 aP1; attribute vec3 aP2; attribute vec3 aP3; attribute vec3 aP4;
attribute float aSeed; attribute vec3 aJit; attribute vec3 aCol;
uniform vec4 uFromA; uniform float uFromB; uniform vec4 uToA; uniform float uToB;
uniform float uT; uniform float uTime; uniform vec2 uMouse; uniform float uPress; uniform float uPx;
varying vec3 vCol; varying float vA;
void main() {
  vec3 a = aP0 * uFromA.x + aP1 * uFromA.y + aP2 * uFromA.z + aP3 * uFromA.w + aP4 * uFromB;
  vec3 b = aP0 * uToA.x + aP1 * uToA.y + aP2 * uToA.z + aP3 * uToA.w + aP4 * uToB;
  float t = smoothstep(aSeed * 0.35, aSeed * 0.35 + 0.65, uT);
  vec3 p = mix(a, b, t) + (aJit - 0.5) * 0.9 * sin(3.14159 * t);
  p += vec3(sin(uTime * 0.7 + aSeed * 40.0), cos(uTime * 0.6 + aSeed * 30.0), sin(uTime * 0.5 + aSeed * 20.0)) * 0.012;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec4 clip = projectionMatrix * mv;
  vec2 d = clip.xy / clip.w - uMouse; d.x *= 1.6;
  float near = exp(-dot(d, d) / 0.02) * uPress;
  mv.xyz += vec3(normalize(d + 1e-4) * 0.32 * near, 0.5 * near);
  gl_Position = projectionMatrix * mv;
  vCol = mix(aCol, vec3(1.0, 0.92, 0.55), near * 0.6);
  vA = (0.5 + 0.35 * aSeed + 0.8 * near);
  gl_PointSize = (1.6 + 1.0 * aSeed + 4.0 * near) * uPx * (8.0 / -mv.z);
}`;
const FRAG = /* glsl */ `
varying vec3 vCol; varying float vA;
void main() { float a = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5)) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vCol, a); }`;

/** the point on each form a callout points at (the ridge's end, the wall's top corner, the last panel's head, the slab's
 *  corner, the deck's end), in the form's own units */
const ANCHORS: V[] = [[1.6, 1.25, 0], [2.3, 1.05, 0.11], [1.98, 1.2, 0.2], [2.4, -0.9, 1.65], [2.45, 0.37, 0.42]];
const oneHot = (i: number): number[] => [0, 1, 2, 3, 4].map((k) => (k === i ? 1 : 0));

function Points({ form, reduced, sheet, onAnchor }: { form: number; reduced: boolean; sheet: boolean; onAnchor?: (x: number, y: number) => void }) {
  const { gl, size, camera } = useThree();
  const anchor = useMemo(() => new THREE.Vector3(), []);
  const group = useRef<THREE.Group>(null);
  const M = useRef({ x: 0, y: -2, tx: 0, ty: -2, on: false, px: 0, py: 0, press: 0 });
  const morph = useRef({ from: oneHot(form), to: oneHot(form), t: 1 });
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const forms = [house(), wall(), precast(), floor(), bridge()];
    g.setAttribute('position', new THREE.BufferAttribute(forms[0], 3));
    forms.forEach((f, i) => g.setAttribute(`aP${i}`, new THREE.BufferAttribute(f, 3)));
    const seed = new Float32Array(N), jit = new Float32Array(N * 3), col = new Float32Array(N * 3);
    const white = new THREE.Color('#efe9df'), gold = new THREE.Color('#fcd301');
    for (let k = 0; k < N; k++) {
      seed[k] = rnd(); jit[k * 3] = rnd(); jit[k * 3 + 1] = rnd(); jit[k * 3 + 2] = rnd();
      const c = rnd() > 0.88 ? gold : white; col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1)); g.setAttribute('aJit', new THREE.BufferAttribute(jit, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 6);
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uFromA: { value: new THREE.Vector4(1, 0, 0, 0) }, uFromB: { value: 0 }, uToA: { value: new THREE.Vector4(1, 0, 0, 0) }, uToB: { value: 0 },
        uT: { value: 1 }, uTime: { value: 0 }, uMouse: { value: new THREE.Vector2(0, -2) }, uPress: { value: 0 }, uPx: { value: 1 } },
    });
    return { geo: g, mat: m };
  }, []);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  // a new form: from what is on show now (mid-change, roughly) to the form chosen
  useEffect(() => {
    const m = morph.current, k = THREE.MathUtils.smoothstep(m.t, 0, 1);
    m.from = m.from.map((w, i) => w * (1 - k) + m.to[i] * k); m.to = oneHot(form); m.t = reduced ? 1 : 0;
  }, [form, reduced]);
  useEffect(() => {
    const el = gl.domElement.parentElement?.parentElement ?? gl.domElement;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = gl.domElement.getBoundingClientRect(), Q = M.current;
      Q.tx = ((e.clientX - r.left) / r.width) * 2 - 1; Q.ty = 1 - ((e.clientY - r.top) / r.height) * 2; Q.on = true; Q.px = Q.tx; Q.py = Q.ty;
    };
    const leave = () => { M.current.on = false; };
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  }, [gl]);
  useFrame(({ clock }, dtRaw) => {
    const dt = Math.min(0.05, dtRaw), Q = M.current, m = morph.current, u = mat.uniforms;
    m.t = Math.min(1, m.t + dt / 1.7);
    u.uFromA.value.set(m.from[0], m.from[1], m.from[2], m.from[3]); u.uFromB.value = m.from[4];
    u.uToA.value.set(m.to[0], m.to[1], m.to[2], m.to[3]); u.uToB.value = m.to[4];
    u.uT.value = m.t; u.uTime.value = reduced ? 0 : clock.elapsedTime;
    Q.x += (Q.tx - Q.x) * (1 - Math.exp(-dt * 10)); Q.y += (Q.ty - Q.y) * (1 - Math.exp(-dt * 10));
    Q.press += ((Q.on && !reduced ? 1 : 0) - Q.press) * (1 - Math.exp(-dt * 4));
    u.uMouse.value.set(Q.x, Q.y); u.uPress.value = Q.press;
    u.uPx.value = gl.getPixelRatio() * Math.min(1.4, Math.max(0.7, size.height / 820));
    const g = group.current; if (!g) return;
    // on a wide screen the form stands to the right of the words; on a narrow one above them
    // a wide screen: the form a little left of the middle and low, clear of the headline and of the callout on the right;
    // a narrow one: the form fills its own box between the words
    const aspect = size.width / size.height, k = Math.min(1, Math.max(0, (aspect - 1.33) / 0.45));
    if (sheet) { g.position.set(THREE.MathUtils.lerp(-0.85, -0.35, k), 0.05, 0); g.scale.setScalar(THREE.MathUtils.lerp(0.8, 0.9, k)); }
    else { g.position.set(0, -0.05, 0); g.scale.setScalar(Math.min(1.05, (2.98 * aspect * 0.86) / 2.45)); }
    const ry = (reduced ? 0.35 : Math.sin(clock.elapsedTime * 0.14) * 0.42 + 0.3) + Q.px * 0.22;
    g.rotation.y += (ry - g.rotation.y) * (1 - Math.exp(-dt * 3)); g.rotation.x += (0.16 - Q.py * 0.08 - g.rotation.x) * (1 - Math.exp(-dt * 3));
    // where the callout points: the anchor of the form on show (between two while they change), on screen
    if (onAnchor) {
      const kk = THREE.MathUtils.smoothstep(m.t, 0, 1);
      anchor.set(0, 0, 0);
      for (let i = 0; i < 5; i++) { const w = m.from[i] * (1 - kk) + m.to[i] * kk; anchor.x += ANCHORS[i][0] * w; anchor.y += ANCHORS[i][1] * w; anchor.z += ANCHORS[i][2] * w; }
      g.updateMatrixWorld(); anchor.applyMatrix4(g.matrixWorld).project(camera);
      onAnchor((anchor.x + 1) / 2 * size.width, (1 - anchor.y) / 2 * size.height);   // (on a wide screen the canvas covers the section)
    }
  });
  return <group ref={group}><points geometry={geo} material={mat} frustumCulled={false} /></group>;
}

export default function PossibleField({ form, live, reduced, sheet, onAnchor }: { form: number; live: boolean; reduced: boolean; sheet: boolean; onAnchor?: (x: number, y: number) => void }) {
  return (
    <Canvas className="pos__field" frameloop={live && !reduced ? 'always' : 'demand'} dpr={[1, 1.5]} camera={{ position: [0, 0.5, 8.2], fov: 40 }}
      gl={{ antialias: false, alpha: true, powerPreference: 'high-performance' }}>
      <Points form={form} reduced={reduced} sheet={sheet} onAnchor={onAnchor} />
    </Canvas>
  );
}
