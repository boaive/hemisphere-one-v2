import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildH1 } from '../../world/Machine';
import { rbox, merge, place } from '../../world/geo';
import { concrete } from '../../world/textures';

/**
 * Product models for the live 3D stage. Every builder returns a group normalised to ~2.4 units across,
 * standing on y = 0 and centred on the origin, so the stage can frame them identically.
 */
export function normalise(g: THREE.Object3D, size = 2.4) {
  const box = new THREE.Box3().setFromObject(g);
  const s = size / Math.max(box.max.x - box.min.x, box.max.z - box.min.z, (box.max.y - box.min.y) * 1.15);
  g.scale.multiplyScalar(s);
  const b2 = new THREE.Box3().setFromObject(g), c = b2.getCenter(new THREE.Vector3());
  g.position.x -= c.x; g.position.z -= c.z; g.position.y -= b2.min.y;
  const wrap = new THREE.Group(); wrap.add(g);
  wrap.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return wrap;
}

/**
 * One draw per material: a model built from many small parts (every panel, rib grid and pin of the formwork, every part
 * of the machine) is merged into one mesh per material, in the root's own frame. The look is unchanged; the GPU is asked
 * to draw a handful of meshes instead of hundreds (twice over, with the floor's reflection).
 */
export function bake(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material)) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const list = groups.get(m.material as THREE.Material) ?? [];
    list.push(g); groups.set(m.material as THREE.Material, list);
  });
  const out = new THREE.Group();
  groups.forEach((list, mat) => {
    // the same attributes on every part (texture coordinates only where all of them have them)
    const uv = list.every((g) => g.getAttribute('uv'));
    const parts = list.map((g) => { const k = new THREE.BufferGeometry(); k.setAttribute('position', g.getAttribute('position')); k.setAttribute('normal', g.getAttribute('normal') ?? g.computeVertexNormals() ?? g.getAttribute('normal')); if (uv) k.setAttribute('uv', g.getAttribute('uv')); return k; });
    const merged = mergeGeometries(parts, false);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, mat); mesh.castShadow = true; mesh.receiveShadow = true; out.add(mesh);
  });
  return out;
}

export function machine() {
  const { group } = buildH1([]);
  group.rotation.y = -0.5;
  return bake(normalise(group, 2.6));
}

export function panelGeo(w: number, h: number, depth = 0.06) {
  const parts = [place(rbox(w, h, 0.014, 0.004, 1), 0, h / 2, 0.007)];
  parts.push(place(rbox(w, 0.016, depth, 0.004, 1), 0, 0.008, depth / 2), place(rbox(w, 0.016, depth, 0.004, 1), 0, h - 0.008, depth / 2));
  parts.push(place(rbox(0.016, h, depth, 0.004, 1), -w / 2 + 0.008, h / 2, depth / 2), place(rbox(0.016, h, depth, 0.004, 1), w / 2 - 0.008, h / 2, depth / 2));
  for (let y = 0.15; y < h - 0.05; y += 0.15) parts.push(place(rbox(w - 0.024, 0.009, depth * 0.72, 0.002, 1), 0, y, depth * 0.36));
  for (let x = -w / 2 + 0.15; x < w / 2 - 0.05; x += 0.15) parts.push(place(rbox(0.009, h - 0.024, depth * 0.72, 0.002, 1), x, h / 2, depth * 0.36));
  return merge(parts);
}
/**
 * JET plastic formwork as the client's own panel chart and site photos show it (researched 2026-12-12): portrait
 * 600 x 1200 mm panels and 300 mm fillers, 60 mm deep; a flat, matte casting face in a paler green; on the back an even
 * 50 mm square rib grid inside a perimeter frame drilled with a row of round holes; panels joined by light-grey
 * round-head pins through their frames; oxide-red steel walers on the back. Staged as in the owner's reference: an inside
 * corner two panels high with both casting faces to the camera, a return whose ribbed back faces the camera, and one
 * panel leaning on it. Real metres, standing on y = 0, the camera along +z (2.4 m tall: the showroom scales by height).
 */
const JET = { face: '#7ab858', back: '#6db443', P: 0.05, D: 0.06, H: 1.2 };
const jetGeos = new Map<number, { back: THREE.BufferGeometry; face: THREE.BufferGeometry; holes: THREE.BufferGeometry }>();
function jetPanelGeo(w: number) {
  const hit = jetGeos.get(w); if (hit) return hit;
  const { P, D, H } = JET, skin = 0.004, wall = 0.005, rib = 0.0025, rd = D - 0.004;
  // the casting face at z = 0 (looking along -z); frame and ribs behind it, out to z = D
  const back: THREE.BufferGeometry[] = [
    place(new THREE.BoxGeometry(w, wall, D), 0, wall / 2, D / 2), place(new THREE.BoxGeometry(w, wall, D), 0, H - wall / 2, D / 2),
    place(new THREE.BoxGeometry(wall, H, D), -w / 2 + wall / 2, H / 2, D / 2), place(new THREE.BoxGeometry(wall, H, D), w / 2 - wall / 2, H / 2, D / 2),
  ];
  for (let x = -w / 2 + P; x < w / 2 - 0.01; x += P) back.push(place(new THREE.BoxGeometry(rib, H - 2 * wall, rd - skin), x, H / 2, skin + (rd - skin) / 2));
  for (let y = P; y < H - 0.01; y += P) back.push(place(new THREE.BoxGeometry(w - 2 * wall, rib, rd - skin), 0, y, skin + (rd - skin) / 2));
  const face = new THREE.BoxGeometry(w - 0.001, H - 0.001, skin); face.translate(0, H / 2, skin / 2);
  // the frame's row of holes, every 50 mm at mid-depth, on all four edges
  const holes: THREE.BufferGeometry[] = [];
  for (let y = P / 2; y < H; y += P) for (const sx of [-1, 1]) holes.push(place(new THREE.CylinderGeometry(0.006, 0.006, 0.002, 10), sx * (w / 2 + 0.0002), y, D / 2, 0, 0, Math.PI / 2));
  for (let x = -w / 2 + P / 2; x < w / 2; x += P) for (const y of [-0.0002, H + 0.0002]) holes.push(place(new THREE.CylinderGeometry(0.006, 0.006, 0.002, 10), x, y, D / 2));
  const g = { back: merge(back), face, holes: merge(holes) };
  jetGeos.set(w, g);
  return g;
}
export function formwork() {
  const g = new THREE.Group();
  const M = {
    back: new THREE.MeshStandardMaterial({ color: JET.back, roughness: 0.48 }),
    face: new THREE.MeshStandardMaterial({ color: JET.face, roughness: 0.64 }),
    hole: new THREE.MeshStandardMaterial({ color: '#1d2a16', roughness: 0.9 }),
    pin: new THREE.MeshStandardMaterial({ color: '#e2e2de', roughness: 0.35, metalness: 0.1 }),
    steel: new THREE.MeshStandardMaterial({ color: '#86382f', roughness: 0.55, metalness: 0.45 }),
  };
  const { D, H } = JET;
  const pinGeo = merge([place(new THREE.CylinderGeometry(0.005, 0.005, 0.034, 10), 0, 0, 0, 0, 0, Math.PI / 2), place(new THREE.CylinderGeometry(0.015, 0.015, 0.007, 16), -0.02, 0, 0, 0, 0, Math.PI / 2)]);
  /** one panel at (x, y) in a wall's own frame (the wall runs along +x, its face at z = 0 looking along -z) */
  const panel = (wallG: THREE.Group, w: number, x: number, y: number) => {
    const p = jetPanelGeo(w), at = (m: THREE.Mesh) => { m.position.set(x + w / 2, y, 0); wallG.add(m); };
    at(new THREE.Mesh(p.back, M.back)); at(new THREE.Mesh(p.face, M.face)); at(new THREE.Mesh(p.holes, M.hole));
  };
  /** a wall of panels from `start` along the floor direction `dir`, its casting face looking along `face`; two rows */
  const wall = (start: THREE.Vector3, dir: THREE.Vector3, face: THREE.Vector3, widths: number[], walers: boolean) => {
    const L = widths.reduce((a, b) => a + b + 0.001, 0);
    let s = start.clone(), d = dir.clone();
    // the face must look along `face`: if the panels' own face (-z) would look the other way, build from the far end
    if (new THREE.Vector3(-Math.sin(Math.atan2(-d.z, d.x)), 0, -Math.cos(Math.atan2(-d.z, d.x))).dot(face) < 0) { s = s.addScaledVector(d, L); d = d.negate(); widths = [...widths].reverse(); }
    const w = new THREE.Group(); w.position.copy(s); w.rotation.y = Math.atan2(-d.z, d.x); g.add(w);
    for (let row = 0; row < 2; row++) { let x = 0; for (const pw of widths) { panel(w, pw, x, row * (H + 0.001)); x += pw + 0.001; } }
    // pins through the frames: along every vertical seam and the horizontal one, every 150 mm, on the back
    let x = 0;
    for (let k = 0; k < widths.length - 1; k++) { x += widths[k] + 0.001; for (let y = 0.075; y < 2 * H; y += 0.15) { const p = new THREE.Mesh(pinGeo, M.pin); p.position.set(x, y, D * 0.55); w.add(p); } }
    for (let px = 0.075; px < L; px += 0.15) { const p = new THREE.Mesh(pinGeo, M.pin); p.rotation.z = Math.PI / 2; p.position.set(px, H, D * 0.55); w.add(p); }
    // paired steel walers across the back (where the stiffening goes on site)
    if (walers) for (const y of [0.42, 0.5, 1.9, 1.98]) { const b = new THREE.Mesh(new THREE.BoxGeometry(L - 0.04, 0.05, 0.05), M.steel); b.position.set(L / 2, y, D + 0.03); w.add(b); }
    return w;
  };
  const C = new THREE.Vector3(-0.5, 0, 0.42);
  const dA = new THREE.Vector3(-0.821, 0, 0.571), dB = new THREE.Vector3(0.571, 0, 0.821);
  wall(C, dA, new THREE.Vector3(0.571, 0, 0.821), [0.6, 0.6, 0.3], true);                      // left leg, face to camera-right
  wall(C, dB, new THREE.Vector3(-0.821, 0, 0.571), [0.6, 0.6, 0.3], true);                     // right leg, face to camera-left
  const eB = C.clone().addScaledVector(dB, 1.503);
  const dR = new THREE.Vector3(0.821, 0, -0.571);
  wall(eB, dR, new THREE.Vector3(-0.571, 0, -0.821), [0.6, 0.3], false);                       // the return: ribbed back to the camera
  // one panel leaning on the return's free end, ribs to the camera
  const lean = new THREE.Group(); lean.position.set(1.2, 0, 1.53); lean.rotation.order = 'YXZ'; lean.rotation.set(-0.367, Math.atan2(0.25, 0.968), 0); g.add(lean);
  panel(lean, 0.6, 0, 0);
  return bake(g);
}

/**
 * JET Formwork on site, as in the client's photos: a small room shuttered in green JET panels standing on timber
 * sleepers, black vertical walers, yellow horizontal walers, a door opening and a blue push-pull prop. Real metres,
 * origin at the middle of the footprint on the ground. One panel of the side wall (+x) is still open: the worker
 * fits it (the anchor `ANCHOR_jet` is where they stand, facing the gap; see Showcase3D).
 */
export const JET_GAP = { col: 2 };                                     // the open panel: middle row, front column
export function jetHouse() {
  const g = new THREE.Group();
  const plastic = new THREE.MeshPhysicalMaterial({ color: '#3fb535', roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.45 });
  const black = new THREE.MeshStandardMaterial({ color: '#16191b', roughness: 0.55, metalness: 0.3 });
  const yellow = new THREE.MeshStandardMaterial({ color: '#f2c200', roughness: 0.45, metalness: 0.2 });
  const timber = new THREE.MeshStandardMaterial({ color: '#8a6a45', roughness: 0.85 });
  const blue = new THREE.MeshStandardMaterial({ color: '#2f6fd0', roughness: 0.4, metalness: 0.4 });
  const W = 2.4, D = 1.8, BASE = 0.12;
  const rows: [number, number][] = [[BASE, 0.54], [0.54, 1.44], [1.44, 2.34]];
  const TOP = rows[rows.length - 1][1];
  const geos = new Map<string, THREE.BufferGeometry>();
  const pg = (w: number, h: number) => { const k = `${w}|${h}`; if (!geos.has(k)) geos.set(k, panelGeo(w, h)); return geos.get(k)!; };
  // a wall of panels, its casting face on the plane x' = 0 of a frame turned `ry`, ribs outwards
  const wall = (len: number, ox: number, oz: number, ry: number, skip: (c: number, r: number) => boolean) => {
    const n = Math.round(len / 0.6);
    for (let c = 0; c < n; c++) rows.forEach(([y0, y1], r) => {
      if (skip(c, r)) return;
      const m = new THREE.Mesh(pg(0.6, y1 - y0), plastic);
      const along = -len / 2 + 0.3 + c * 0.6;
      m.position.set(ox + Math.cos(ry) * along, y0, oz - Math.sin(ry) * along); m.rotation.y = ry; g.add(m);
    });
    // black vertical walers on the panel joints
    for (let c = 1; c < n; c++) {
      const along = -len / 2 + c * 0.6, b = new THREE.Mesh(rbox(0.05, TOP - BASE - 0.1, 0.07, 0.006, 1), black);
      b.position.set(ox + Math.cos(ry) * along + Math.sin(ry) * 0.095, (TOP + BASE) / 2, oz - Math.sin(ry) * along + Math.cos(ry) * 0.095); b.rotation.y = ry; g.add(b);
    }
  };
  // front (towards -z, with the door), back, and the two sides; the open panel is on the +x side, nearest the front
  wall(W, 0, -D / 2, Math.PI, (c, r) => c === 1 && r < 2);
  wall(W, 0, D / 2, 0, () => false);
  wall(D, W / 2, 0, Math.PI / 2, () => false);
  wall(D, -W / 2, 0, -Math.PI / 2, (c, r) => c === JET_GAP.col && r === 1);
  // door lintel over the opening
  const lint = new THREE.Mesh(rbox(0.66, 0.08, 0.1, 0.01, 1), black); lint.position.set(0.3, 1.44, -D / 2 - 0.05); g.add(lint);
  // yellow horizontal walers: above the door on the front, two rows on the far side
  for (const y of [1.66, 2.16]) { const a = new THREE.Mesh(rbox(W + 0.5, 0.09, 0.09, 0.01, 1), yellow); a.position.set(0, y, -D / 2 - 0.17); g.add(a); }
  for (const y of [0.85, 1.95]) { const b = new THREE.Mesh(rbox(0.09, 0.09, D + 0.5, 0.01, 1), yellow); b.position.set(W / 2 + 0.17, y, 0); g.add(b); }
  // timber sleepers under the walls
  for (const z of [-D / 2, 0, D / 2]) { const s = new THREE.Mesh(rbox(W + 0.7, BASE, 0.16, 0.01, 1), timber); s.position.set(0, BASE / 2, z); g.add(s); }
  for (const x of [-W / 2 - 0.25, W / 2 + 0.25]) for (const z of [-D / 2 - 0.25, D / 2 + 0.25]) {
    const s = new THREE.Mesh(rbox(0.16, BASE, 0.16, 0.01, 1), timber); s.position.set(x, BASE / 2, z); g.add(s);
  }
  // a push-pull prop bracing the far side wall
  const from = new THREE.Vector3(W / 2 + 1.25, 0.02, 0.2), to = new THREE.Vector3(W / 2 + 0.2, 1.75, 0.2);
  const prop = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, from.distanceTo(to), 12), blue);
  prop.position.addVectors(from, to).multiplyScalar(0.5); prop.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()); g.add(prop);
  // where the worker stands to fit the open panel: in front of the gap, facing the wall (a figure faces its +z)
  const gapZ = -D / 2 + 0.3 + 0.6 * JET_GAP.col;                       // the -x wall runs along +z
  const a = new THREE.Object3D(); a.name = 'ANCHOR_jet'; a.position.set(-W / 2 - 0.456, 0, gapZ); a.rotation.y = Math.PI / 2; g.add(a);
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}

let rtP: Promise<{ scene: THREE.Group }> | null = null;
/** RTARIUM: the client's production cell geometry, tiled into a patch (12 mm pitch) */
/**
 * RTARIUM's own yarn, ported from the RTARIUM site (D:/float you thrive/rtarium v2, src/three/mesh/yarnMaterial.ts):
 * basalt rovings as brushed metal with fine grooves along each yarn (its yarn texture, normal and roughness maps), the
 * warp strands twisted, the connecting fibres darker and duller, the occlusion between yarns baked into the cell (the
 * cell's _ao, _part and _yarn attributes); basalt bronze, as the site shows it.
 */
let yarnTex: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture } | null = null;
function yarnTextures() {
  if (yarnTex) return yarnTex;
  const L = new THREE.TextureLoader();
  const map = L.load('/textures/rtarium/yarn_basecolor.webp'), normalMap = L.load('/textures/rtarium/yarn_normal.webp'), roughnessMap = L.load('/textures/rtarium/yarn_roughness.webp');
  for (const t of [map, normalMap, roughnessMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  map.colorSpace = THREE.SRGBColorSpace;
  return (yarnTex = { map, normalMap, roughnessMap });
}
function yarnMaterial() {
  const t = yarnTextures();
  const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.85, 0.85), roughnessMap: t.roughnessMap, roughness: 1, metalness: 0.86, envMapIntensity: 1.3 });
  const uniforms = { uFaceColor: { value: new THREE.Color('#a07a55') }, uPileColor: { value: new THREE.Color('#4a3322') }, uAoStrength: { value: 0.9 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aAo;\nattribute float aPart;\nattribute float aYarn;\nvarying float vAo;\nvarying float vPart;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        float rtTwist = aYarn < 0.5 ? 0.0 : (aYarn < 1.5 ? 1.0 : 2.0);
        #ifdef USE_MAP
          vMapUv.x += vMapUv.y * rtTwist;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv.x += vNormalMapUv.y * rtTwist;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv.x += vRoughnessMapUv.y * rtTwist;
        #endif
        vAo = aAo; vPart = aPart;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uFaceColor;\nuniform vec3 uPileColor;\nuniform float uAoStrength;\nvarying float vAo;\nvarying float vPart;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat rtPile = step(1.5, vPart);\ndiffuseColor.rgb *= mix(uFaceColor, uPileColor, rtPile);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.62), rtPile);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= mix(1.0, 0.25, rtPile);')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float rtAo = mix(1.0, vAo, uAoStrength);
        reflectedLight.indirectDiffuse *= rtAo;
        reflectedLight.indirectSpecular *= rtAo * rtAo;
        reflectedLight.directDiffuse *= mix(1.0, rtAo, 0.5);
        reflectedLight.directSpecular *= mix(1.0, rtAo, 0.6);`);
  };
  m.customProgramCacheKey = () => 'h1-rtarium-yarn';
  return m;
}
export async function rtarium() {
  const gltf = await (rtP ??= new GLTFLoader().loadAsync('/models/rtarium-cell-t10.glb'));
  const src = (gltf.scene.getObjectByName('RTARIUM_cell_t10_hi') ?? gltf.scene.getObjectByName('RTARIUM_cell_t10_lo')) as THREE.Mesh;
  const geo = src.geometry;
  // the cell's own attributes arrive lower-cased: under the names the yarn shader reads
  if (!geo.getAttribute('aAo') && geo.getAttribute('_ao')) { geo.setAttribute('aAo', geo.getAttribute('_ao')); geo.setAttribute('aPart', geo.getAttribute('_part')); geo.setAttribute('aYarn', geo.getAttribute('_yarn')); }
  const mat = yarnMaterial();
  const nx = 18, nz = 13, pitch = 0.012;
  const im = new THREE.InstancedMesh(geo, mat, nx * nz);
  const m = new THREE.Matrix4(); let k = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { m.makeTranslation((i - nx / 2) * pitch, 0, (j - nz / 2) * pitch); im.setMatrixAt(k++, m); }
  const g = new THREE.Group(); g.add(im);
  g.rotation.set(0.38, -0.5, 0.08);
  return normalise(g, 2.6);
}

// ---------------------------------------------------------------------------------------------------------
// Packaging, redrawn from the client's product shots (hemisphere-one.com / V1): text, layout and colours only.
// ---------------------------------------------------------------------------------------------------------
const loadImg = (src: string) => { const im = new Image(); im.src = src; return im; };
const logoInk = loadImg('/brand/hemisphere-one-logo-ink.png');
const logoLight = loadImg('/brand/hemisphere-one-logo.png');
const FONT = "'Mona Sans Variable', 'Mona Sans', system-ui, sans-serif";

/** a canvas texture that redraws once the logo images and the brand font are ready; drawn in w x h units at 1.5 times
 *  that in pixels, so the print stays sharp when the camera comes close */
const PRINT = 1.5;
function labelTexture(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = Math.round(w * PRINT); c.height = Math.round(h * PRINT);
  const x = c.getContext('2d')!;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const paint = () => { x.setTransform(PRINT, 0, 0, PRINT, 0, 0); x.clearRect(0, 0, w, h); x.textAlign = 'left'; draw(x); t.needsUpdate = true; };
  paint();
  for (const im of [logoInk, logoLight]) if (!im.complete) im.addEventListener('load', paint, { once: true });
  document.fonts?.ready.then(paint);
  return t;
}
/** set a bold font size so the text fits the given width (never larger than max) */
function fit(x: CanvasRenderingContext2D, text: string, weight: number, max: number, width: number) {
  x.font = `${weight} ${max}px ${FONT}`;
  const w = x.measureText(text).width;
  if (w > width) x.font = `${weight} ${Math.floor(max * (width / w))}px ${FONT}`;
}
const img = (x: CanvasRenderingContext2D, im: HTMLImageElement, px: number, py: number, pw: number) => { if (im.complete && im.naturalWidth) x.drawImage(im, px, py, pw, pw * (im.naturalHeight / im.naturalWidth)); };
function round(x: CanvasRenderingContext2D, px: number, py: number, pw: number, ph: number, r: number) {
  x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + pw, py, px + pw, py + ph, r); x.arcTo(px + pw, py + ph, px, py + ph, r); x.arcTo(px, py + ph, px, py, r); x.arcTo(px, py, px + pw, py, r); x.closePath();
}

/** chemical can label, printed straight on the blue HDPE: logo, name, subtitle, swoosh, checklist, net weight */
export function canLabel(name: string, sub: string, checks: string[]) {
  return labelTexture(600, 820, (x) => {
    const g = x.createLinearGradient(0, 0, 0, 820); g.addColorStop(0, '#2a62c4'); g.addColorStop(1, '#1d4c9f');
    x.fillStyle = g; x.fillRect(0, 0, 600, 820);
    img(x, logoLight, 44, 40, 290);
    x.fillStyle = '#ffffff'; fit(x, name, 800, 118, 520); x.textBaseline = 'alphabetic';
    x.fillText(name, 40, 236);
    x.font = `600 28px ${FONT}`; x.globalAlpha = 0.92; x.fillText(sub, 44, 282); x.globalAlpha = 1;
    x.strokeStyle = '#fcd301'; x.lineWidth = 9; x.lineCap = 'round';
    x.beginPath(); x.moveTo(44, 322); x.bezierCurveTo(200, 300, 380, 346, 556, 310); x.stroke();
    round(x, 36, 360, 528, 330, 22); x.fillStyle = 'rgba(255,255,255,0.96)'; x.fill();
    checks.forEach((c, i) => {
      const y = 418 + i * 64;
      x.fillStyle = '#1d4c9f'; x.beginPath(); x.arc(78, y - 10, 15, 0, Math.PI * 2); x.fill();
      x.strokeStyle = '#ffffff'; x.lineWidth = 4; x.beginPath(); x.moveTo(70, y - 10); x.lineTo(76, y - 3); x.lineTo(87, y - 18); x.stroke();
      x.fillStyle = '#1b2633'; x.font = `600 28px ${FONT}`; x.fillText(c, 106, y);
    });
    x.fillStyle = '#ffffff'; x.font = `800 46px ${FONT}`; x.fillText('50 kg Net', 40, 770);
  });
}

/** premix bag face: logo, name, grade line, applications, net weight, coloured base band */
export function bagLabel(name: string, sub: string, apps: string[], band: string) {
  return labelTexture(560, 820, (x) => {
    x.fillStyle = '#f7f6f2'; x.fillRect(0, 0, 560, 820);
    img(x, logoInk, 52, 64, 300);
    x.fillStyle = '#1c2a46'; fit(x, name, 800, 110, 470); x.textBaseline = 'alphabetic';
    x.fillText(name, 46, 250);
    x.fillStyle = '#4b5563'; x.font = `600 28px ${FONT}`; x.fillText(sub, 50, 298);
    x.fillStyle = '#1c2a46'; x.font = `700 26px ${FONT}`; x.fillText('Applications', 50, 372);
    if (apps.length) apps.forEach((a, i) => {
      const y = 418 + i * 50;
      x.fillStyle = '#f4c20d'; round(x, 50, y - 30, 38, 38, 8); x.fill();
      x.fillStyle = '#334155'; x.font = `600 25px ${FONT}`; x.fillText(a, 104, y);
    });
    else for (let i = 0; i < 4; i++) { x.fillStyle = '#f4c20d'; round(x, 50 + i * 82, 396, 66, 66, 10); x.fill(); x.strokeStyle = '#ffffff'; x.lineWidth = 5; x.strokeRect(68 + i * 82, 414, 30, 30); }
    x.fillStyle = '#1c2a46'; x.font = `800 62px ${FONT}`; x.fillText('25 kg', 48, 672);
    x.fillStyle = band; x.fillRect(0, 720, 560, 100);
  });
}

/** small print, as it reads from a step away: grey lines of set lengths (no claims are made in it) */
function fine(x: CanvasRenderingContext2D, x0: number, y0: number, w: number, n: number, gap: number, ink: string) {
  x.fillStyle = ink;
  for (let i = 0; i < n; i++) { const k = i === n - 1 ? 0.55 : 0.78 + 0.22 * Math.abs(Math.sin(i * 2.7 + x0)); round(x, x0, y0 + i * gap, w * k, 7, 3.5); x.fill(); }
}
/** a barcode with its digits */
function barcode(x: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, ink: string, paper: string) {
  x.fillStyle = paper; round(x, x0 - 12, y0 - 10, w + 24, h + 42, 8); x.fill();
  x.fillStyle = ink; let px = x0, i = 0;
  while (px < x0 + w - 4) { const bw = 1.5 + ((i * 7) % 5) * 0.9; if (i % 2 === 0) x.fillRect(px, y0, bw, h); px += bw + 1.2; i++; }
  x.font = `600 15px ${FONT}`; x.fillText('8 904321 561045', x0 + 6, y0 + h + 22);
}
/** the back of a premix sack: logo, name and grade, directions in small print, care symbols, barcode, the same band */
export function bagBackLabel(name: string, sub: string, band: string) {
  return labelTexture(560, 820, (x) => {
    x.fillStyle = '#f7f6f2'; x.fillRect(0, 0, 560, 820);
    img(x, logoInk, 52, 56, 230);
    x.fillStyle = '#1c2a46'; fit(x, name, 800, 72, 460); x.textBaseline = 'alphabetic'; x.fillText(name, 48, 188);
    x.fillStyle = '#4b5563'; x.font = `600 22px ${FONT}`; x.fillText(sub, 50, 224);
    x.fillStyle = '#1c2a46'; x.font = `700 23px ${FONT}`; x.fillText('Directions for use', 50, 282);
    [0, 1, 2].forEach((i) => {
      const yy = 312 + i * 74;
      x.fillStyle = '#f4c20d'; x.beginPath(); x.arc(66, yy + 12, 15, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#1c2a46'; x.font = `800 17px ${FONT}`; x.textAlign = 'center'; x.fillText(String(i + 1), 66, yy + 18); x.textAlign = 'left';
      fine(x, 96, yy, 400, 3, 18, 'rgba(51,65,85,0.42)');
    });
    x.strokeStyle = '#1c2a46'; x.lineWidth = 3;
    for (let i = 0; i < 4; i++) { round(x, 50 + i * 66, 548, 50, 50, 9); x.stroke(); x.beginPath(); x.arc(75 + i * 66, 573, 11, 0, Math.PI * 2); x.stroke(); }
    fine(x, 330, 552, 180, 3, 17, 'rgba(51,65,85,0.38)');
    barcode(x, 50, 628, 190, 48, '#1c2a46', '#ffffff');
    x.fillStyle = '#1c2a46'; x.font = `800 40px ${FONT}`; x.textAlign = 'right'; x.fillText('25 kg', 512, 676); x.textAlign = 'left';
    x.fillStyle = band; x.fillRect(0, 720, 560, 100);
  });
}
/** the back of a chemical can: logo, name, directions and dosage in small print on a white panel, a safety line, barcode */
export function canBackLabel(name: string, sub: string) {
  return labelTexture(600, 820, (x) => {
    const g = x.createLinearGradient(0, 0, 0, 820); g.addColorStop(0, '#2a62c4'); g.addColorStop(1, '#1d4c9f');
    x.fillStyle = g; x.fillRect(0, 0, 600, 820);
    img(x, logoLight, 44, 40, 230);
    x.fillStyle = '#ffffff'; fit(x, name, 800, 76, 520); x.textBaseline = 'alphabetic'; x.fillText(name, 40, 178);
    x.font = `600 24px ${FONT}`; x.globalAlpha = 0.9; x.fillText(sub, 44, 216); x.globalAlpha = 1;
    round(x, 36, 250, 528, 356, 22); x.fillStyle = 'rgba(255,255,255,0.96)'; x.fill();
    x.fillStyle = '#1d4c9f'; x.font = `700 23px ${FONT}`; x.fillText('Directions', 64, 296); fine(x, 64, 314, 470, 4, 20, 'rgba(27,38,51,0.4)');
    x.fillStyle = '#1d4c9f'; x.font = `700 23px ${FONT}`; x.fillText('Dosage', 64, 440); fine(x, 64, 458, 470, 3, 20, 'rgba(27,38,51,0.4)');
    x.fillStyle = '#1b2633'; x.font = `600 18px ${FONT}`; x.fillText('Read the safety data sheet before use.', 64, 572);
    x.strokeStyle = '#fcd301'; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); x.moveTo(44, 640); x.bezierCurveTo(200, 622, 380, 660, 556, 632); x.stroke();
    barcode(x, 52, 686, 190, 46, '#1b2633', '#ffffff');
    x.fillStyle = '#ffffff'; x.font = `800 40px ${FONT}`; x.textAlign = 'right'; x.fillText('50 kg Net', 560, 736); x.textAlign = 'left';
  });
}

/** a filled sack: rounded volume, fuller in the middle, crimped seams top and bottom */
export function bagGeo(w: number, h: number, d: number) {
  const g = rbox(w, h, d, Math.min(w, d) * 0.3, 8);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = (1 - Math.pow((2 * v.x) / w, 2)) * (1 - Math.pow((2 * v.y) / h, 4));
    v.z *= 1 + 0.42 * Math.max(0, k);
    v.x *= 1 + 0.04 * (1 - Math.pow((2 * v.y) / h, 2));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
/** ENERMIX-25 and TERRAMIX: premix sacks standing, printed face forward */
export function premix() {
  const g = new THREE.Group();
  const W = 0.9, H = 1.36, D = 0.36;
  const geo = bagGeo(W, H, D);
  const specs = [
    { tex: bagLabel('Enermix-25', 'C25 Grade Concrete Dry Mix', [], '#f4c20d'), back: bagBackLabel('Enermix-25', 'C25 Grade Concrete Dry Mix', '#f4c20d'), body: '#f3f2ee', x: -0.52, z: 0.08, ry: 0.2 },
    { tex: bagLabel('Terramix', 'High Performance Concrete HPC', ['RTARIUM thin panels', 'Precast boundary wall'], '#b6babf'), back: bagBackLabel('Terramix', 'High Performance Concrete HPC', '#b6babf'), body: '#eceae5', x: 0.52, z: -0.1, ry: -0.2 },
  ];
  for (const sp of specs) {
    const bag = new THREE.Group();
    bag.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: sp.body, roughness: 0.78 })));
    // the print follows the front bulge: a gently curved plane
    const face = new THREE.PlaneGeometry(W * 0.86, H * 0.88, 24, 24);
    const fp = face.attributes.position;
    for (let i = 0; i < fp.count; i++) { const fx = fp.getX(i), fy = fp.getY(i); const k = (1 - Math.pow((2 * fx) / (W * 0.95), 2)) * (1 - Math.pow((2 * fy) / H, 4)); fp.setZ(i, (D / 2) * (1 + 0.42 * Math.max(0, k)) + 0.004); }
    face.computeVertexNormals();
    bag.add(new THREE.Mesh(face, new THREE.MeshStandardMaterial({ map: sp.tex, roughness: 0.72 })));
    // and printed on the back (the sack turns on the plinth)
    const rear = face.clone(); rear.rotateY(Math.PI);
    bag.add(new THREE.Mesh(rear, new THREE.MeshStandardMaterial({ map: sp.back, roughness: 0.72 })));
    for (const sy of [1, -1]) { const seam = new THREE.Mesh(rbox(W * 0.94, 0.05, 0.05, 0.02, 2), new THREE.MeshStandardMaterial({ color: sp.body, roughness: 0.85 })); seam.position.y = sy * (H / 2 - 0.02); bag.add(seam); }
    bag.position.set(sp.x, H / 2, sp.z); bag.rotation.y = sp.ry;
    g.add(bag);
  }
  return normalise(g, 2.35);
}

/** ACTIPOUR and ACTIMIX-PR: blue HDPE jerrycans with red caps; the label is printed on the can face */
export function jerrycanGeo() {
  // body: rounded block, slightly narrower at the shoulders
  const body = rbox(0.82, 1.12, 0.5, 0.1, 6);
  const p = body.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (v.y > 0.3) { const k = (v.y - 0.3) / 0.26; v.x *= 1 - 0.06 * k; v.z *= 1 - 0.08 * k; } p.setXYZ(i, v.x, v.y, v.z); }
  // keep the rounded box's own normals: the taper is slight, and recomputing them over the box's seams shaded
  // dark bands down the sides
  p.needsUpdate = true;
  return body;
}
/** the can's printed area: a plane bent onto the body (round corners at the sides, the shoulder's taper at the top) */
function canPrintGeo() {
  const g = new THREE.PlaneGeometry(0.72, 0.98, 24, 16), p = g.attributes.position, Z = 0.25, R = 0.1, flat = 0.41 - R;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) - 0.03, k = y > 0.3 ? (y - 0.3) / 0.26 : 0;
    const x0 = Math.abs(x) / (1 - 0.06 * k), dx = Math.min(R, Math.max(0, x0 - flat)), dy = Math.min(R, Math.max(0, -y - (0.56 - R)));
    const z0 = Z - (R - Math.sqrt(Math.max(0, R * R - dx * dx - dy * dy)));
    p.setZ(i, z0 * (1 - 0.08 * k) + 0.0015);
  }
  g.computeVertexNormals();
  return g;
}
export function admix() {
  const g = new THREE.Group();
  const hdpe = new THREE.MeshPhysicalMaterial({ color: '#2459b8', roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const red = new THREE.MeshStandardMaterial({ color: '#d42a22', roughness: 0.4 });
  const body = jerrycanGeo();
  const print = canPrintGeo(), printBack = print.clone().rotateY(Math.PI);
  const can = (tex: THREE.Texture, back: THREE.Texture, x: number, z: number, ry: number, s: number) => {
    const c = new THREE.Group();
    c.add(new THREE.Mesh(body, hdpe));
    // closed carry handle on the top rear, spout with ribbed red cap on the top front
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 12, 28, Math.PI), hdpe); handle.position.set(-0.1, 0.56, -0.08); c.add(handle);
    const bridge = new THREE.Mesh(rbox(0.42, 0.07, 0.12, 0.03, 2), hdpe); bridge.position.set(-0.1, 0.57, -0.08); c.add(bridge);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.08, 28), hdpe); neck.position.set(0.25, 0.6, 0.06); c.add(neck);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 32), red); cap.position.set(0.25, 0.69, 0.06); c.add(cap);
    const lab = new THREE.Mesh(print, new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.36, clearcoat: 0.35 }));
    lab.position.y = -0.03; c.add(lab);
    const labB = new THREE.Mesh(printBack, new THREE.MeshPhysicalMaterial({ map: back, roughness: 0.36, clearcoat: 0.35 }));
    labB.position.y = -0.03; c.add(labB);
    c.position.set(x, 0.56 * s, z); c.rotation.y = ry; c.scale.setScalar(s);
    g.add(c);
  };
  can(canLabel('Actipour', 'Special Multi-functional Admixture', ['Flow & strength enhancer', 'Cement compatible', 'Low dosage efficiency', 'ASTM / BS certified']), canBackLabel('Actipour', 'Special Multi-functional Admixture'), -0.5, 0.05, 0.22, 1);
  can(canLabel('Actimix-PR', 'Synthetic Protein Aerating Agent', ['Improves workability', 'Increased cohesion', 'Added strength', 'ASTM / BS certified']), canBackLabel('Actimix-PR', 'Synthetic Protein Aerating Agent'), 0.5, -0.1, -0.24, 0.96);
  return normalise(g, 2.3);
}

/** for the film: a pallet of ENERMIX-25 sacks laid flat, printed face up (two layers, 3 x 2 each) */
export function premixPalletFilm() {
  const g = new THREE.Group();
  const W = 0.46, H = 0.66, D = 0.15;
  const geo = bagGeo(W, H, D);
  const body = new THREE.MeshStandardMaterial({ color: '#f3f2ee', roughness: 0.8 });
  const face = new THREE.MeshStandardMaterial({ map: bagLabel('Enermix-25', 'C25 Grade Concrete Dry Mix', [], '#f4c20d'), roughness: 0.75 });
  const faceGeo = new THREE.PlaneGeometry(W * 0.86, H * 0.86);
  for (let lv = 0; lv < 2; lv++) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const b = new THREE.Group();
    b.add(new THREE.Mesh(geo, body));
    const f = new THREE.Mesh(faceGeo, face); f.position.z = (D / 2) * 1.42 + 0.003; b.add(f);
    b.rotation.set(-Math.PI / 2, 0, (lv + j) % 2 ? Math.PI : 0);
    b.position.set(-0.48 + i * 0.48, 0.2 + lv * 0.2, -0.36 + j * 0.72);
    g.add(b);
  }
  const pallet = new THREE.Mesh(rbox(1.5, 0.12, 1.5, 0.01), new THREE.MeshStandardMaterial({ color: '#c9a77e', roughness: 0.85 }));
  pallet.position.y = 0.06; g.add(pallet);
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}
/** for the film: ACTIPOUR and ACTIMIX-PR cans at real size (about 0.3 x 0.4 m, 50 kg net) */
export function chemCansFilm() {
  const g = admix();
  g.scale.setScalar(0.5);
  return g;
}
