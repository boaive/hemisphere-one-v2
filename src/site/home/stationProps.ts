import * as THREE from 'three';
import { bagGeo, jetHouse, panelGeo } from '../three/models';

/**
 * The stations' own context, built live in place of the baked sets (which were one mesh each, so nothing in them could
 * be moved clear of the product). World coordinates of the showcase's unmirrored `live` group: station i stands at
 * x = -13 i, the camera looks along +z, and the screen's right is -x.
 */
const X = (station: number, dx: number) => -13 * station + dx;
const std = (color: string, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };

/** H1: a pallet of premix bags clear of the machine on the screen's right, the delivery hose coiled on the left */
function h1() {
  const g = new THREE.Group();
  const timber = std('#8a6a45', 0.85), white = std('#f1efe9', 0.78), band = std('#f4c20d', 0.6);
  const pallet = new THREE.Group(); pallet.position.set(X(0, -3.0), 0, -0.15); pallet.rotation.y = 0.18; g.add(pallet);
  for (const z of [-0.36, 0, 0.36]) pallet.add(mesh(new THREE.BoxGeometry(1.0, 0.09, 0.1), timber, 0, 0.045, z));
  for (const x of [-0.44, 0, 0.44]) pallet.add(mesh(new THREE.BoxGeometry(0.1, 0.035, 0.84), timber, x, 0.107, 0));
  const bag = bagGeo(0.44, 0.7, 0.13);
  for (let layer = 0; layer < 4; layer++) for (const x of [-0.24, 0.24]) {
    const b = new THREE.Group(); b.position.set(x, 0.125 + 0.075 + layer * 0.15, 0); b.rotation.set(-Math.PI / 2, 0, (layer % 2 ? 0.03 : -0.03));
    b.add(new THREE.Mesh(bag, white)); b.add(mesh(new THREE.BoxGeometry(0.47, 0.07, 0.16), band, 0, -0.2, 0));
    pallet.add(b);
  }
  // the hose, coiled on the floor
  const hose = std('#1d1f21', 0.7);
  for (let k = 0; k < 5; k++) {
    const t = mesh(new THREE.TorusGeometry(0.4 - (k % 2) * 0.02, 0.036, 10, 48), hose, X(0, 2.2), 0.036 + k * 0.068, -1.25);
    t.rotation.x = Math.PI / 2; g.add(t);
  }
  return g;
}

/** JET: the site, to the side of the formwork on show: the room being shuttered, its worker fitting the last panel */
function jet() {
  const g = new THREE.Group();
  const h = jetHouse(); h.position.set(X(1, 3.4), 0, 1.3); h.rotation.y = -0.4; g.add(h);
  // the screen's right: what comes off the job. A struck wall, smooth concrete with the panel grid printed in its face,
  // and beside it the next delivery of panels, stacked flat on a pallet
  const concrete = std('#b9b6ae', 0.9), joint = std('#9a978f', 0.9), timber = std('#8a6a45', 0.85);
  const plastic = new THREE.MeshPhysicalMaterial({ color: '#3fb535', roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.45 });
  const wall = new THREE.Group(); wall.position.set(X(1, -3.9), 0, 1.0); wall.rotation.y = 0.5; g.add(wall);
  const W = 1.8, H = 1.8, T = 0.2;
  wall.add(mesh(new THREE.BoxGeometry(W, H, T), concrete, 0, H / 2, 0));
  for (let y = 0.6; y < H; y += 0.6) wall.add(mesh(new THREE.BoxGeometry(W + 0.002, 0.008, T + 0.002), joint, 0, y, 0));   // panel joints
  for (let x = -W / 2 + 0.6; x < W / 2; x += 0.6) wall.add(mesh(new THREE.BoxGeometry(0.008, H + 0.002, T + 0.002), joint, x, H / 2, 0));
  wall.add(mesh(new THREE.BoxGeometry(W + 0.3, 0.12, T + 0.3), joint, 0, 0.06, 0));                                      // its footing
  const pallet = new THREE.Group(); pallet.position.set(X(1, -2.3), 0, -0.4); pallet.rotation.y = -0.25; g.add(pallet);
  for (const z of [-0.5, 0, 0.5]) pallet.add(mesh(new THREE.BoxGeometry(1.3, 0.09, 0.1), timber, 0, 0.045, z));
  for (const x of [-0.58, 0, 0.58]) pallet.add(mesh(new THREE.BoxGeometry(0.1, 0.035, 1.1), timber, x, 0.107, 0));
  const pg = panelGeo(1.2, 0.9);
  for (let k = 0; k < 9; k++) {
    const p = new THREE.Mesh(pg, plastic); p.rotation.x = -Math.PI / 2; p.position.set((k % 2) * 0.012, 0.125 + k * 0.062, 0.45); p.rotation.z = (k % 3 - 1) * 0.012;
    pallet.add(p);
  }
  return g;
}

/**
 * RTARIUM: the mesh stands in the middle on its plinth; around it, what it reinforces (rtarium.com): wall panels
 * (30 mm solid, 100 mm SIP as 15 + 70 + 15), a unitized thin-concrete facade unit, and an advanced floor (a 20 mm
 * overlay on a hollow-core slab). The basalt mesh shows as a bronze line in every cut section.
 */
function rtarium() {
  const g = new THREE.Group();
  const cx = X(2, 0);
  const concrete = std('#c9c4b9', 0.85), dark = std('#22272b', 0.5, 0.4), eps = std('#f4f3ef', 0.95), basalt = std('#8a6e52', 0.45, 0.35);
  const yellow = std('#fcd301', 0.5), glass = new THREE.MeshPhysicalMaterial({ color: '#7d93a3', roughness: 0.08, metalness: 0.1, transmission: 0, clearcoat: 1 });
  // the plinth the mesh stands on (the marker sits 0.34 m up)
  g.add(mesh(new THREE.BoxGeometry(1.5, 0.34, 0.62), dark, cx, 0.17, 0));
  g.add(mesh(new THREE.BoxGeometry(1.51, 0.012, 0.63), yellow, cx, 0.336, 0));
  // wall panels, on the screen's left: solid 30 mm and SIP 100 mm, standing on timber blocks, turned to the mesh
  const timber = std('#8a6a45', 0.85);
  const panel = (dx: number, z: number, ry: number, sip: boolean) => {
    const p = new THREE.Group(); p.position.set(cx + dx, 0, z); p.rotation.y = ry; g.add(p);
    const H = 2.3, W = 0.6;
    p.add(mesh(new THREE.BoxGeometry(0.7, 0.08, 0.2), timber, 0, 0.04, 0));
    if (!sip) { p.add(mesh(new THREE.BoxGeometry(W, H, 0.03), concrete, 0, 0.08 + H / 2, 0)); p.add(mesh(new THREE.BoxGeometry(W + 0.002, 0.004, 0.006), basalt, 0, 0.08 + H + 0.001, 0)); return; }
    for (const z0 of [-0.0425, 0.0425]) {
      p.add(mesh(new THREE.BoxGeometry(W, H, 0.015), concrete, 0, 0.08 + H / 2, z0));
      p.add(mesh(new THREE.BoxGeometry(W + 0.002, 0.004, 0.005), basalt, 0, 0.08 + H + 0.001, z0));
    }
    p.add(mesh(new THREE.BoxGeometry(W, H, 0.07), eps, 0, 0.08 + H / 2, 0));
  };
  panel(3.75, 0.2, -0.5, false);                                       // spread out to the room's empty sides (2026-12-03)
  panel(4.55, 0.5, -0.6, true);
  // the facade unit, on the screen's right: a thin concrete skin over a glazed band, in its mounting frame
  const f = new THREE.Group(); f.position.set(cx - 4.2, 0, 0.5); f.rotation.y = 0.5; g.add(f);
  f.add(mesh(new THREE.BoxGeometry(1.3, 0.06, 0.24), dark, 0, 0.03, 0));
  for (const x of [-0.62, 0.62]) f.add(mesh(new THREE.BoxGeometry(0.05, 2.2, 0.08), dark, x, 1.13, 0));
  f.add(mesh(new THREE.BoxGeometry(1.29, 0.05, 0.08), dark, 0, 2.23, 0));
  f.add(mesh(new THREE.BoxGeometry(1.2, 1.25, 0.03), concrete, 0, 1.58, -0.02));
  f.add(mesh(new THREE.BoxGeometry(1.2, 0.86, 0.02), glass, 0, 0.5, -0.01));
  f.add(mesh(new THREE.BoxGeometry(1.2, 0.02, 0.04), basalt, 0, 0.94, -0.02));
  // the advanced floor, front right: a hollow-core slab section with a 20 mm overlay
  const fl = new THREE.Group(); fl.position.set(cx - 2.7, 0, -1.4); fl.rotation.y = 0.3; g.add(fl);
  fl.add(mesh(new THREE.BoxGeometry(1.1, 0.2, 0.6), std('#a8a49b', 0.9), 0, 0.1, 0));
  for (const x of [-0.36, -0.12, 0.12, 0.36]) {                        // the slab's hollow cores, open at the cut ends
    const c = mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.602, 20), dark, x, 0.1, 0); c.rotation.x = Math.PI / 2; fl.add(c);
  }
  fl.add(mesh(new THREE.BoxGeometry(1.1, 0.02, 0.6), concrete, 0, 0.21, 0));
  fl.add(mesh(new THREE.BoxGeometry(1.102, 0.004, 0.602), basalt, 0, 0.21, 0));
  return g;
}

/**
 * Chemicals: a larger, premium stage, kept to a few pieces so the cans stay the subject. The cans stand on a pale
 * honed-stone plinth with a gold inlay; a double ring of light on the floor marks the stage; to one side a lit glass
 * case on a stone column shows a concrete core (the finish the admixtures are for); behind, brushed-gold columns of
 * different heights flank the round screen.
 */
export const CHEM_LIFT = 0.42;                                 // the cans stand this high, on the plinth
function chemicals() {
  const g = new THREE.Group();
  const stone = new THREE.MeshPhysicalMaterial({ color: '#d9d2c4', roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const gold = new THREE.MeshStandardMaterial({ color: '#d2ad62', metalness: 1, roughness: 0.28, emissive: '#3a2a08', emissiveIntensity: 0.4 });
  const glow = new THREE.MeshBasicMaterial({ color: '#fcd301', transparent: true, opacity: 0.9 });
  // the plinth under both cans, a gold line round its top
  const W = 2.8, D = 1.2, H = CHEM_LIFT;
  g.add(mesh(new THREE.BoxGeometry(W, H, D), stone, X(4, 0), H / 2, 0));
  for (const z of [-D / 2, D / 2]) g.add(mesh(new THREE.BoxGeometry(W + 0.006, 0.025, 0.012), gold, X(4, 0), H - 0.035, z));
  for (const x of [-W / 2, W / 2]) g.add(mesh(new THREE.BoxGeometry(0.012, 0.025, D + 0.006), gold, X(4, x), H - 0.035, 0));
  // a double ring of light on the floor
  for (const [r, t, o] of [[2.3, 0.03, 0.95], [2.55, 0.012, 0.5]] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 180), new THREE.MeshBasicMaterial({ color: '#fcd301', transparent: true, opacity: o }));
    ring.rotation.x = Math.PI / 2; ring.position.set(X(4, 0), 0.01, 0.1); g.add(ring);
  }
  // the glass case on its column, lit from its foot, a concrete core inside
  const v = new THREE.Group(); v.position.set(X(4, 2.25), 0, 1.2); g.add(v);
  v.add(mesh(new THREE.BoxGeometry(0.5, 1.15, 0.5), stone, 0, 0.575, 0));
  v.add(mesh(new THREE.BoxGeometry(0.54, 0.03, 0.54), gold, 0, 1.165, 0));
  v.add(mesh(new THREE.BoxGeometry(0.4, 0.012, 0.4), glow, 0, 1.186, 0));
  const glass = new THREE.MeshPhysicalMaterial({ color: '#eaf2f6', roughness: 0.03, transparent: true, opacity: 0.2, clearcoat: 1, depthWrite: false });
  v.add(mesh(new THREE.BoxGeometry(0.52, 0.62, 0.52), glass, 0, 1.49, 0));
  v.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.38, 48), std('#c4bfb5', 0.5), 0, 1.38, 0));
  const lamp = new THREE.PointLight('#ffe3a0', 6, 2.2, 1.6); lamp.position.set(0, 1.3, 0); v.add(lamp);
  // brushed-gold columns either side of the round screen
  const cols: [number, number, number, number][] = [[3.2, 3.4, 0.32, 3.6], [2.6, 2.3, 0.24, 4.2], [-3.2, 3.0, 0.3, 3.7], [-2.6, 1.9, 0.22, 4.3]];
  for (const [x, h, r, z] of cols) g.add(mesh(new THREE.CylinderGeometry(r, r, h, 64), gold, X(4, x), h / 2, z));
  return g;
}

/*
 * (2026-12-03) A frame for each large screen, in its product's own materials, the way Chemicals has its gold columns:
 * a pair of pylons just outside the screen's edges, a strip of light up each inner face, and an inlay on the floor in
 * front. Few pieces, so the product stays the subject. Screen half-widths and depth as they stand after SCREEN_TOP's
 * scaling (Showcase3D): H1 4.9 (curved, its edges come forward to z 3.7), JET 3.4, RTARIUM 3.4, Premix 1.1; all at z 5.4.
 */
const light = (color: string, opacity = 0.95) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, toneMapped: false });
/** a floor inlay: a thin plate (flush with the floor) with a lit outline */
function inlay(g: THREE.Group, cx: number, z: number, w: number, d: number, plate: THREE.Material, line: THREE.Material) {
  g.add(mesh(new THREE.BoxGeometry(w, 0.006, d), plate, cx, 0.003, z));
  const t = 0.035;
  for (const dz of [-d / 2, d / 2]) g.add(mesh(new THREE.BoxGeometry(w + t, 0.008, t), line, cx, 0.006, z + dz));
  for (const dx of [-w / 2, w / 2]) g.add(mesh(new THREE.BoxGeometry(t, 0.008, d + t), line, cx + dx, 0.006, z));
}

/** H1: black steel I-beam pylons at the curved screen's ends, a yellow light strip in each, a steel deck plate under the machine */
function h1Frame() {
  const g = new THREE.Group();
  const steel = std('#1b1f22', 0.42, 0.75), yellow = light('#fcd301'), plate = std('#2a2f33', 0.55, 0.6);
  for (const side of [-1, 1]) {
    const p = new THREE.Group(); p.position.set(X(0, side * 5.45), 0, 3.55); p.rotation.y = side * 0.32; g.add(p);
    const H = 3.9;
    p.add(mesh(new THREE.BoxGeometry(0.46, H, 0.05), steel, 0, H / 2, -0.2));            // flanges
    p.add(mesh(new THREE.BoxGeometry(0.46, H, 0.05), steel, 0, H / 2, 0.2));
    p.add(mesh(new THREE.BoxGeometry(0.05, H, 0.4), steel, 0, H / 2, 0));                // web
    p.add(mesh(new THREE.BoxGeometry(0.62, 0.1, 0.6), steel, 0, 0.05, 0));               // base plate
    p.add(mesh(new THREE.BoxGeometry(0.03, H - 0.5, 0.03), yellow, -side * 0.21, H / 2 + 0.1, -0.23)); // the light strip, on the face to the room
    for (let y = 0.6; y < H; y += 0.9) for (const z of [-0.2, 0.2]) {                     // bolt rows on the flanges
      const b = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 10), steel, 0.14, y, z + Math.sign(z) * 0.03); b.rotation.x = Math.PI / 2; p.add(b);
      const b2 = b.clone(); b2.position.x = -0.14; p.add(b2);
    }
  }
  inlay(g, X(0, 0), 0.6, 6.6, 3.2, plate, yellow);
  return g;
}

/** JET: towers of the green panels themselves either side of the screen, capped in concrete, a concrete inlay with a green line */
function jetFrame() {
  const g = new THREE.Group();
  const plastic = new THREE.MeshPhysicalMaterial({ color: '#3fb535', roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const concrete = std('#cfccc4', 0.7), green = light('#5fe04f', 0.9), plate = std('#bdb9b0', 0.6);
  const pg = panelGeo(0.6, 0.6, 0.08);
  for (const [side, n] of [[-1, 6]] as const) {   // the screen's right only: its left is the room being shuttered
    const t = new THREE.Group(); t.position.set(X(1, side * 3.95), 0, 5.05); t.rotation.y = side * 0.12; g.add(t);
    t.add(mesh(new THREE.BoxGeometry(0.8, 0.14, 0.8), concrete, 0, 0.07, 0));
    for (let k = 0; k < n; k++) for (const [dx, dz, ry] of [[0, -0.3, 0], [0, 0.3, Math.PI], [-0.3, 0, -Math.PI / 2], [0.3, 0, Math.PI / 2]] as const) {
      const p = new THREE.Mesh(pg, plastic); p.position.set(dx, 0.14 + 0.3 + k * 0.6, dz); p.rotation.y = ry; t.add(p);
    }
    const top = 0.14 + n * 0.6;
    t.add(mesh(new THREE.BoxGeometry(0.8, 0.16, 0.8), concrete, 0, top + 0.08, 0));
    t.add(mesh(new THREE.BoxGeometry(0.66, 0.012, 0.66), green, 0, top + 0.166, 0));
  }
  inlay(g, X(1, 0), 0.4, 5.6, 2.8, plate, green);
  return g;
}

/** RTARIUM: dark basalt slabs with the bronze mesh inlaid in their faces either side of the screen, a bronze double line on the floor */
function rtariumFrame() {
  const g = new THREE.Group();
  const basalt = std('#23272a', 0.5, 0.2), bronze = new THREE.MeshStandardMaterial({ color: '#b08a5a', metalness: 1, roughness: 0.32, emissive: '#2a1a08', emissiveIntensity: 0.5 });
  const glow = light('#e8b878', 0.85), plate = std('#2b3034', 0.5, 0.3);
  for (const [side, H] of [[-1, 3.7], [1, 3.2]] as const) {
    const s = new THREE.Group(); s.position.set(X(2, side * 5.6), 0, 3.9); s.rotation.y = side * 0.4; g.add(s);
    const W = 0.9, T = 0.22;
    s.add(mesh(new THREE.BoxGeometry(W, H, T), basalt, 0, H / 2, 0));
    // the mesh: a bronze grid in the face to the room
    for (let y = 0.3; y < H - 0.1; y += 0.3) s.add(mesh(new THREE.BoxGeometry(W - 0.16, 0.012, 0.01), bronze, 0, y, -T / 2 - 0.004));
    for (let x = -W / 2 + 0.08; x <= W / 2 - 0.08 + 1e-6; x += (W - 0.16) / 4) s.add(mesh(new THREE.BoxGeometry(0.012, H - 0.3, 0.01), bronze, x, H / 2, -T / 2 - 0.004));
    s.add(mesh(new THREE.BoxGeometry(0.02, H - 0.2, 0.02), glow, -side * (W / 2 + 0.012), H / 2, -T / 2));
  }
  inlay(g, X(2, 0), 0.1, 10.2, 3.4, plate, bronze);
  return g;
}

/** Premix: cast-concrete columns either side of the narrow screen, a yellow band at the top of each (its set already has bags, a block wall and a mesh) */
function premixFrame() {
  const g = new THREE.Group();
  const concrete = new THREE.MeshPhysicalMaterial({ color: '#cbc6bc', roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.5 });
  const yellow = light('#fcd301'), plate = std('#d4cfc4', 0.5);
  for (const [side, H] of [[-1, 3.6], [1, 3.0]] as const) {
    const cx = X(3, side * 1.75);
    g.add(mesh(new THREE.CylinderGeometry(0.34, 0.38, H, 64), concrete, cx, H / 2, 5.0));
    g.add(mesh(new THREE.CylinderGeometry(0.345, 0.345, 0.06, 64), yellow, cx, H - 0.25, 5.0));
  }
  // a polished disc under the bag stands, a yellow ring round it
  g.add(mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.012, 96), plate, X(3, 0), 0.006, 0.4));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.02, 8, 160), yellow); ring.rotation.x = Math.PI / 2; ring.position.set(X(3, 0), 0.012, 0.4); g.add(ring);
  return g;
}

/** every station's props, and where the workers stand (ANCHOR_ objects inside them) */
export function stationProps() {
  const g = new THREE.Group();
  g.add(h1(), jet(), rtarium(), chemicals(), h1Frame(), jetFrame(), rtariumFrame(), premixFrame());
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}
