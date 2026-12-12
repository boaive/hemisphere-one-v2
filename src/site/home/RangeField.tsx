import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * The range screen's motion graphic (2026-12-12, the owner: "pixels moving with the cursor, in 3D, not 2D"): five
 * streams of points, one for each product group, each a ribbon twisting in depth, sweeping in from the edges and
 * pinching together in the middle (the shape of the owner's reference), one of them in the brand yellow. The points
 * drift along their ribbons; near the pointer they swell, brighten and push aside in depth. One draw call of about
 * twelve thousand points, drawn only while the screen is in view; still with reduced motion.
 */
const RIBBONS = [
  { amp: 1.9, width: 0.2, twist: 1.6, color: '#f3eee6' },
  { amp: 1.05, width: 0.16, twist: -1.3, color: '#f3eee6' },
  { amp: 0.42, width: 0.18, twist: 1.1, color: '#fcd301' },
  { amp: -0.75, width: 0.15, twist: -1.7, color: '#f3eee6' },
  { amp: -1.55, width: 0.19, twist: 1.4, color: '#f3eee6' },
];
const ALONG = 460, ACROSS = 5;

const VERT = /* glsl */ `
attribute vec3 aRib;      // amp, width, twist
attribute vec2 aUV;       // along -1..1, across -1..1
attribute vec3 aColor;
attribute float aSeed;
uniform float uTime;
uniform vec2 uMouse;      // pointer in clip space
uniform float uPress;     // how much the pointer counts (eases in and out)
uniform float uPx;        // device pixels per css pixel
varying vec3 vColor;
varying float vAlpha;
void main() {
  // drift along the ribbon, wrapping round
  float u = fract((aUV.x * 0.5 + 0.5) + uTime * 0.018 * (0.6 + 0.4 * aSeed)) * 2.0 - 1.0;
  float x = u * 7.4;
  // the centre line sweeps in from the edges and pinches in the middle
  float pinch = 0.06 + 0.94 * u * u;
  float y = aRib.x * pinch + sin(u * 3.1 + uTime * 0.35 + aRib.z) * 0.05 * (1.0 - 0.6 * pinch);
  // the band twists in depth along its length
  float th = aRib.z * u + uTime * 0.12 * sign(aRib.z);
  vec3 p = vec3(x, y, 0.0) + aUV.y * aRib.y * vec3(0.0, sin(th), cos(th));
  p.z += sin(u * 2.0 + aRib.z) * 0.35;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec4 clip = projectionMatrix * mv;
  // the pointer: points near it swell, brighten and move aside in depth
  vec2 ndc = clip.xy / clip.w;
  vec2 d = ndc - uMouse; d.x *= 1.6;
  float near = exp(-dot(d, d) / 0.018) * uPress;
  mv.xyz += vec3(normalize(d + 1e-4) * 0.35 * near, 0.6 * near);
  gl_Position = projectionMatrix * mv;
  float edge = smoothstep(1.0, 0.72, abs(u));          // the streams fade out at the screen's edges
  vAlpha = (0.28 + 0.55 * (1.0 - abs(aUV.y)) + 0.9 * near) * edge * (aColor.b < 0.5 ? 1.35 : 1.0);
  vColor = mix(aColor, vec3(1.0, 0.92, 0.55), near * 0.6);
  gl_PointSize = (1.15 + 0.7 * aSeed + 4.0 * near) * uPx * (6.5 / -mv.z);
}`;
const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.18, length(c)) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
}`;

function Field({ reduced }: { reduced: boolean }) {
  const { gl, size } = useThree();
  const mouse = useRef({ x: 0, y: -2, tx: 0, ty: -2, press: 0, on: false, px: 0, py: 0 });
  const group = useRef<THREE.Group>(null);
  const { geo, mat } = useMemo(() => {
    const n = RIBBONS.length * ALONG * ACROSS;
    const rib = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3), seed = new Float32Array(n), pos = new Float32Array(n * 3);
    const c = new THREE.Color();
    let k = 0, s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    RIBBONS.forEach((r) => {
      c.set(r.color);
      for (let i = 0; i < ALONG; i++) for (let j = 0; j < ACROSS; j++) {
        rib.set([r.amp, r.width, r.twist], k * 3);
        uv.set([(i / (ALONG - 1)) * 2 - 1 + (rnd() - 0.5) * 0.004, (j / (ACROSS - 1)) * 2 - 1], k * 2);
        col.set([c.r, c.g, c.b], k * 3); seed[k] = rnd(); k++;
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));           // (placed in the shader)
    g.setAttribute('aRib', new THREE.BufferAttribute(rib, 3)); g.setAttribute('aUV', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12);
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uMouse: { value: new THREE.Vector2(0, -2) }, uPress: { value: 0 }, uPx: { value: 1 } },
    });
    return { geo: g, mat: m };
  }, []);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useEffect(() => {
    const el = gl.domElement.parentElement?.parentElement ?? gl.domElement;   // the section, so the words above still pass the pointer through
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = gl.domElement.getBoundingClientRect(), M = mouse.current;
      M.tx = ((e.clientX - r.left) / r.width) * 2 - 1; M.ty = 1 - ((e.clientY - r.top) / r.height) * 2; M.on = true;
      M.px = M.tx; M.py = M.ty;
    };
    const leave = () => { mouse.current.on = false; };
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  }, [gl]);
  useFrame(({ clock }, dtRaw) => {
    const dt = Math.min(0.05, dtRaw), M = mouse.current;
    M.x += (M.tx - M.x) * (1 - Math.exp(-dt * 10)); M.y += (M.ty - M.y) * (1 - Math.exp(-dt * 10));
    M.press += ((M.on && !reduced ? 1 : 0) - M.press) * (1 - Math.exp(-dt * 4));
    mat.uniforms.uTime.value = reduced ? 8 : clock.elapsedTime;
    mat.uniforms.uMouse.value.set(M.x, M.y); mat.uniforms.uPress.value = M.press;
    mat.uniforms.uPx.value = gl.getPixelRatio() * Math.min(1.4, Math.max(0.7, size.height / 820));
    // the whole field leans a little with the pointer: depth you can feel
    if (group.current && !reduced) { group.current.rotation.y += (M.px * 0.1 - group.current.rotation.y) * (1 - Math.exp(-dt * 3)); group.current.rotation.x += (-M.py * 0.05 - group.current.rotation.x) * (1 - Math.exp(-dt * 3)); }
  });
  return <group ref={group} position={[0, -1.45, 0]}><points geometry={geo} material={mat} frustumCulled={false} /></group>;
}

export default function RangeField({ live, reduced }: { live: boolean; reduced: boolean }) {
  return (
    <Canvas className="rgi__field" frameloop={live && !reduced ? 'always' : 'demand'} dpr={[1, 1.5]} camera={{ position: [0, 0.15, 6.5], fov: 42 }}
      gl={{ antialias: false, alpha: true, powerPreference: 'high-performance' }}>
      <Field reduced={reduced} />
    </Canvas>
  );
}
