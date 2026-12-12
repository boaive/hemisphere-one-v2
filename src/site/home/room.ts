import * as THREE from 'three';

/**
 * The showroom's fixed pieces (2026-12-12, second pass after the owner's review: clearer, more colour, real screens,
 * and light enough for a laptop). Each product stands in an alcove: a low round plinth with a warm light line in the
 * shadow gap under its edge, wrapped by a curved LED wall in a black bezel on a dark base, under a soffit of downlights.
 * There is no post-processing: glows are drawn (additive halos), so the scene renders in one pass with true MSAA.
 * Station-local metres: the plinth's centre is the origin, y is up, +z faces the room's middle (the camera).
 */

/** colours above 1 stay bright through tone mapping where a material opts out of it: the light lines and downlights */
const hot = (hex: string, k: number) => new THREE.Color(hex).multiplyScalar(k);

// ------------------------------------------------------------------ drawn glows
const FLAT_V = `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** a soft band of light round a circle of radius uR (gaussian of width uW), added to what is under it */
const RING_F = `uniform vec3 uColor; uniform float uR; uniform float uW; uniform float uK; varying vec2 vP;
void main() { float d = length(vP) - uR; float f = exp(-d * d / (uW * uW)) * step(-0.02, d); gl_FragColor = vec4(uColor * f * uK, 1.0); }`;
/** a round soft glow, brightest in the middle */
const DISC_F = `uniform vec3 uColor; uniform float uR; uniform float uK; varying vec2 vP;
void main() { float r = length(vP) / uR; float f = pow(max(0.0, 1.0 - r), 2.2); gl_FragColor = vec4(uColor * f * uK, 1.0); }`;
/** a soft round shadow, darkest in the middle */
const SHADOW_F = `uniform float uR; uniform float uK; varying vec2 vP;
void main() { float r = length(vP) / uR; float a = pow(max(0.0, 1.0 - r), 1.6) * uK; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }`;
const additive = (frag: string, uniforms: Record<string, { value: unknown }>) => new THREE.ShaderMaterial({
  vertexShader: FLAT_V, fragmentShader: frag, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
});

// ------------------------------------------------------------------ the plinth
let finish: { top: THREE.CanvasTexture; brushed: THREE.CanvasTexture } | null = null;
/** made once, shared by the five: a polished concrete top (a cloudy charcoal ground, exposed aggregate cut flat by the
 *  grinding, fine sand) and a brushed-metal grain running round the band */
function finishes() {
  if (finish) return finish;
  let sd = 20261212; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const S = 1536, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d')!;
  x.fillStyle = '#2b2926'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 120; i++) {                                    // the cloudy ground
    const px = r() * S, py = r() * S, rad = 60 + r() * 260, a = 0.05 + r() * 0.08;
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, r() > 0.5 ? `rgba(118,111,101,${a})` : `rgba(9,8,7,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(px - rad, py - rad, 2 * rad, 2 * rad);
  }
  for (let i = 0; i < 6500; i++) {                                   // aggregate, 4-25 mm, cut flat
    const px = r() * S, py = r() * S, rad = 1.4 + Math.pow(r(), 3) * 8, t = r();
    const k = t < 0.6 ? 50 + r() * 26 : t < 0.93 ? 78 + r() * 30 : 16;
    x.fillStyle = `rgba(${k | 0},${(k * 0.95) | 0},${(k * 0.88) | 0},${0.35 + r() * 0.4})`;
    x.beginPath(); const n = 6 + ((r() * 4) | 0);
    for (let q = 0; q < n; q++) { const an = (q / n) * Math.PI * 2, rr = rad * (0.6 + r() * 0.5); x.lineTo(px + Math.cos(an) * rr, py + Math.sin(an) * rr); }
    x.closePath(); x.fill();
  }
  for (let i = 0; i < 30000; i++) { x.fillStyle = r() > 0.5 ? 'rgba(150,143,132,0.16)' : 'rgba(6,6,5,0.3)'; x.fillRect(r() * S, r() * S, r() > 0.85 ? 2 : 1, 1); }
  const top = new THREE.CanvasTexture(c); top.colorSpace = THREE.SRGBColorSpace; top.anisotropy = 8;
  const bc = document.createElement('canvas'); bc.width = 512; bc.height = 256; const y = bc.getContext('2d')!;
  y.fillStyle = '#8c8c8c'; y.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 1500; i++) { y.fillStyle = r() > 0.5 ? `rgba(255,255,255,${0.05 + r() * 0.13})` : `rgba(0,0,0,${0.05 + r() * 0.15})`; y.fillRect(r() * 512 - 200, r() * 256, 120 + r() * 520, r() > 0.8 ? 2 : 1); }
  const brushed = new THREE.CanvasTexture(bc); brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping; brushed.repeat.set(7, 1);
  finish = { top, brushed };
  return finish;
}
/** polished steel: the plinth's edge and the mesh's foot */
export const steel = () => new THREE.MeshStandardMaterial({ color: '#d6d3cd', metalness: 1, roughness: 0.2, roughnessMap: finishes().brushed, envMapIntensity: 1.3 });

/** a low round plinth, its top at y = h (2026-12-12, the owner: "more premium, with some shine"): a slab of polished,
 *  sealed concrete (the house material) under a clear coat that catches the studio's lights, edged in polished steel and
 *  floating on a fine shadow gap over a brushed gunmetal band; a near-black recessed foot holds a warm light line whose
 *  glow spreads a little across the floor */
export function plinth(r: number, h: number) {
  const g = new THREE.Group(); g.name = 'plinth';
  const F = finishes(), foot = 0.05, slab = 0.036, gap = 0.022;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(r - gap, r - gap, h - foot - slab, 160, 1, true),
    new THREE.MeshStandardMaterial({ color: '#2c2a27', metalness: 0.92, roughness: 0.62, roughnessMap: F.brushed, envMapIntensity: 1.1 }));
  band.position.y = foot + (h - foot - slab) / 2; g.add(band);
  const top = new THREE.MeshPhysicalMaterial({ map: F.top, roughness: 0.4, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.05 });
  const under = new THREE.MeshBasicMaterial({ color: '#050505' });
  const s = new THREE.Mesh(new THREE.CylinderGeometry(r, r, slab, 200, 1), [steel(), top, under]);
  s.position.y = h - slab / 2; g.add(s);
  const recess = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.07, r - 0.07, foot, 128, 1, true), new THREE.MeshBasicMaterial({ color: '#070706' }));
  recess.position.y = foot / 2; g.add(recess);
  const led = new THREE.Mesh(new THREE.TorusGeometry(r - 0.075, 0.009, 8, 240), new THREE.MeshBasicMaterial({ color: hot('#ffd7a3', 2.2), toneMapped: false }));
  led.rotation.x = Math.PI / 2; led.position.y = foot * 0.45; g.add(led);
  const halo = new THREE.Mesh(new THREE.RingGeometry(r - 0.1, r + 0.9, 200, 1), additive(RING_F, { uColor: { value: new THREE.Color('#ffc98e') }, uR: { value: r - 0.04 }, uW: { value: 0.34 }, uK: { value: 0.5 } }));
  halo.rotation.x = -Math.PI / 2; halo.position.y = 0.003; halo.renderOrder = 2; g.add(halo);
  return g;
}

/** a soft shadow on the plinth's top where a product stands on it (the grounding a shadow pass would give) */
export function contactShadow(radius: number, y: number, k = 0.62) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), new THREE.ShaderMaterial({
    vertexShader: FLAT_V, fragmentShader: SHADOW_F, transparent: true, depthWrite: false, uniforms: { uR: { value: radius }, uK: { value: k } },
  }));
  m.rotation.x = -Math.PI / 2; m.position.y = y + 0.002; m.renderOrder = 3;
  return m;
}

/** a slim polished-steel foot that holds a panel (the basalt mesh) upright on the plinth */
export function foot(w: number, h: number, d: number, y: number) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steel());
  m.position.y = y + h / 2;
  return m;
}

// ------------------------------------------------------------------ the curved LED wall
const SCREEN_V = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/**
 * A video wall, drawn as one: the film bright and in full colour (a video wall emits light; it is not lit by the room),
 * a touch of contrast, the faint pixel pitch of an LED panel up close, and a hair of darkening where the picture meets
 * its bezel. A video arrives sRGB-encoded in its texture (three decodes it only inside its own materials): decoded here.
 * Seen from inside the cylinder, u runs right to left: flipped.
 */
const SCREEN_F = `uniform sampler2D map; uniform float uDecode; uniform float uBright; uniform float uSat; uniform float uOn; uniform vec2 uPitch; varying vec2 vUv;
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void main() {
  vec2 uv = vec2(1.0 - vUv.x, vUv.y);
  vec3 c = texture2D(map, uv).rgb;
  if (uDecode > 0.5) c = toLinear(c);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  // the two scenes meet behind the product, through a soft shadow; the picture falls off a little to top and foot
  c *= 1.0 - 0.55 * exp(-pow((vUv.x - 0.5) / 0.07, 2.0));
  c *= mix(0.72, 1.0, smoothstep(0.0, 0.22, vUv.y)) * mix(0.8, 1.0, smoothstep(1.0, 0.8, vUv.y));
  vec2 px = fract(vUv * uPitch);
  c *= 0.92 + 0.08 * smoothstep(0.0, 0.22, px.x) * smoothstep(0.0, 0.22, px.y) * smoothstep(1.0, 0.78, px.x) * smoothstep(1.0, 0.78, px.y);
  c *= smoothstep(0.0, 0.008, vUv.x) * smoothstep(1.0, 0.992, vUv.x) * smoothstep(0.0, 0.012, vUv.y) * smoothstep(1.0, 0.988, vUv.y);
  gl_FragColor = vec4(max(c, 0.0) * uBright * uOn, 1.0);
  #include <colorspace_fragment>
}`;

export type Screen = { group: THREE.Group; mat: THREE.ShaderMaterial };
/**
 * The curved wall behind a product, as in the owner's reference: one LED wall wrapping round the back of the plinth
 * (an arc of radius r about the plinth's centre, opening towards the camera, +z), straight up off the floor to h, its
 * film shaded down so the product leads. A thin black bezel along its top and ends; a soffit of downlights hangs over
 * the alcove at `ceil`. Everything faces inwards and is drawn one-sided, so from behind (the range, seen from above)
 * an alcove opens up like a cut-away model.
 */
export function alcove(r: number, y0: number, h: number, arc: number, ceil: number, tex: THREE.Texture): Screen {
  const g = new THREE.Group(); g.name = 'alcove';
  const a0 = Math.PI - arc / 2;
  const seg = Math.max(64, Math.round(arc * 60));
  const mat = new THREE.ShaderMaterial({
    vertexShader: SCREEN_V, fragmentShader: SCREEN_F, side: THREE.BackSide, toneMapped: false,
    uniforms: { map: { value: tex }, uDecode: { value: 0 }, uBright: { value: 0.42 }, uSat: { value: 0.8 }, uOn: { value: 1 }, uPitch: { value: new THREE.Vector2((r * arc) / 0.012, h / 0.012) } },
  });
  const scr = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg, 1, true, a0, arc), mat);
  scr.position.y = y0 + h / 2; scr.name = 'screen'; g.add(scr);
  const black = new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.32, metalness: 0.35, side: THREE.BackSide });
  const bz = 0.05, deg = bz / r;
  // the bezel: a band along the top, a hairline at the floor, and the two ends
  for (const [y, hh] of [[y0 + h + bz / 2, bz], [y0 / 2, y0]] as const) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.01, r - 0.01, hh, seg, 1, true, a0 - deg, arc + 2 * deg), black); b.position.y = y; g.add(b);
  }
  const endMat = new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.32, metalness: 0.35 });
  for (const s of [-1, 1]) {
    const t = Math.PI + s * (arc / 2 + deg / 2);
    const e = new THREE.Mesh(new THREE.BoxGeometry(bz, h + bz + y0, 0.08), endMat);
    e.position.set(Math.sin(t) * (r - 0.03), (h + bz + y0) / 2, Math.cos(t) * (r - 0.03)); e.rotation.y = t; g.add(e);
  }
  // the soffit over the alcove, and its downlights on an arc above the plinth's back, each with a soft glow below it
  // (a circle's sector angle runs the other way to the cylinder's: theta = pi/2 - angle)
  const lid = new THREE.Mesh(new THREE.CircleGeometry(r + 0.4, 96, Math.PI / 2 - a0 - arc - 0.3, arc + 0.6), new THREE.MeshBasicMaterial({ color: '#0b0a09' }));
  lid.rotation.x = Math.PI / 2; lid.position.y = ceil; g.add(lid);
  const n = 9, lr = r * 0.66;
  const cans = new THREE.InstancedMesh(new THREE.CircleGeometry(0.06, 24), new THREE.MeshBasicMaterial({ color: hot('#ffe6c4', 2.6), toneMapped: false }), n);
  const glows = new THREE.InstancedMesh(new THREE.CircleGeometry(0.42, 32), additive(DISC_F, { uColor: { value: new THREE.Color('#ffd9ad') }, uR: { value: 0.42 }, uK: { value: 0.32 } }), n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  for (let k = 0; k < n; k++) {
    const t = Math.PI + (k / (n - 1) - 0.5) * arc * 0.72;
    const p = new THREE.Vector3(Math.sin(t) * lr, ceil - 0.01, Math.cos(t) * lr);
    m4.compose(p, q, new THREE.Vector3(1, 1, 1)); cans.setMatrixAt(k, m4);
    m4.compose(p.setY(ceil - 0.02), q, new THREE.Vector3(1, 1, 1)); glows.setMatrixAt(k, m4);
  }
  glows.renderOrder = 2; g.add(cans, glows);
  return { group: g, mat };
}
