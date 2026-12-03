import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { film } from '../film/clock';
import { SUN } from './Atmosphere';

/**
 * A cumulus layer over the sky dome, for Film 03's closing shot (the skyline under a clear modern sky). Procedural:
 * a cloud deck projected on a plane above the camera, fbm-shaped, lit from the sun with a silver lining and fading
 * into the haze at the horizon. Deterministic in film time (a slow drift), so any frame renders the same.
 */
const VS = /* glsl */ `
varying vec3 vDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = normalize(wp.xyz - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_Position.z = gl_Position.w;
}`;
const FS = /* glsl */ `
uniform vec3 uSun; uniform float uTime; uniform float uCover; uniform float uBright; uniform float uOn; uniform float uLevel;
uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uHaze; uniform vec3 uZenith; uniform vec3 uMid;
varying vec3 vDir;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  if (d.y <= 0.0 || uOn < 0.5) discard;
  // the deck: a plane 1.6 km up, seen from the camera; uv in kilometres
  vec2 uv = d.xz / (d.y + 0.035) * 1.6;
  vec2 p = uv * 0.22 + vec2(uTime * 0.012, uTime * 0.004);
  float shape = fbm(p) * 0.75 + fbm(p * 2.7 + 3.1) * 0.25;
  float region = noise(uv * 0.11 + 7.0);                                   // clear patches between the banks
  float th = mix(0.62, 0.42, uCover) + (0.5 - region) * 0.16;
  float m = smoothstep(th, th + 0.1, shape);
  // light: the sun side of each cloud brightens, the base shades, the thin edges catch a silver lining
  float sn = fbm(p + normalize(uSun.xz) * 0.06);
  float lit = clamp(0.55 + (shape - sn) * 6.0, 0.0, 1.0);
  float thick = smoothstep(th, th + 0.45, shape);
  vec3 c = mix(uLit, uShade, thick * 0.7) * mix(0.82, 1.08, lit);
  float s = max(dot(d, normalize(uSun)), 0.0);
  c += uLit * (1.0 - thick) * pow(s, 6.0) * 0.6;
  // distance: low clouds sink into the haze and thin out
  float far = 1.0 - smoothstep(0.02, 0.32, d.y);
  c = mix(c, uHaze, far * 0.75);
  float a = m * smoothstep(0.0, 0.05, d.y) * mix(0.98, 0.6, far);
  // the clear sky between the clouds (it replaces the hazy sky above the horizon): a deeper blue overhead, paling
  // into the haze at the horizon. uLevel brings these display colours up to the physical sky's radiance.
  float sa = smoothstep(0.0, 0.1, d.y);
  vec3 sky = mix(uHaze, mix(uMid, uZenith, smoothstep(0.06, 0.45, d.y)), sa);
  vec3 col = mix(sky, c * uBright, a);
  gl_FragColor = vec4(col * uLevel, max(sa, a));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** from this story time (Film 03's closing shot) the clouds are in the sky */
const FROM = 53.99;

export function Clouds() {
  const { scene, camera } = useThree();
  const dome = useMemo(() => {
    const m = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
      uniforms: {
        uSun: { value: new THREE.Vector3(0, 1, 0) }, uTime: { value: 0 }, uCover: { value: 0.92 }, uBright: { value: 1.15 }, uOn: { value: 0 }, uLevel: { value: 3 },
        uLit: { value: new THREE.Color('#ffffff') }, uShade: { value: new THREE.Color('#b4c2d1') }, uHaze: { value: new THREE.Color('#dfe7ee') },
        uZenith: { value: new THREE.Color('#2f6db5') }, uMid: { value: new THREE.Color('#8db7e0') },
      },
    });
    const o = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), m);
    o.scale.setScalar(3800); o.frustumCulled = false; o.renderOrder = -0.5;
    return o;
  }, []);
  useEffect(() => { scene.add(dome); return () => { scene.remove(dome); }; }, [scene, dome]);
  useFrame(() => {
    const u = (dome.material as THREE.ShaderMaterial).uniforms;
    const on = film.scene === 3 && film.story >= FROM;
    dome.visible = on; u.uOn.value = on ? 1 : 0;
    u.uSun.value.copy(SUN); u.uTime.value = film.t;
    dome.position.copy(camera.position);
  });
  return null;
}
