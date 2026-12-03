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
  panel(2.05, 0.35, -0.35, false);
  panel(2.75, 0.55, -0.42, true);
  // the facade unit, on the screen's right: a thin concrete skin over a glazed band, in its mounting frame
  const f = new THREE.Group(); f.position.set(cx - 2.6, 0, 0.6); f.rotation.y = 0.38; g.add(f);
  f.add(mesh(new THREE.BoxGeometry(1.3, 0.06, 0.24), dark, 0, 0.03, 0));
  for (const x of [-0.62, 0.62]) f.add(mesh(new THREE.BoxGeometry(0.05, 2.2, 0.08), dark, x, 1.13, 0));
  f.add(mesh(new THREE.BoxGeometry(1.29, 0.05, 0.08), dark, 0, 2.23, 0));
  f.add(mesh(new THREE.BoxGeometry(1.2, 1.25, 0.03), concrete, 0, 1.58, -0.02));
  f.add(mesh(new THREE.BoxGeometry(1.2, 0.86, 0.02), glass, 0, 0.5, -0.01));
  f.add(mesh(new THREE.BoxGeometry(1.2, 0.02, 0.04), basalt, 0, 0.94, -0.02));
  // the advanced floor, front right: a hollow-core slab section with a 20 mm overlay
  const fl = new THREE.Group(); fl.position.set(cx - 1.75, 0, -1.15); fl.rotation.y = 0.25; g.add(fl);
  fl.add(mesh(new THREE.BoxGeometry(1.1, 0.2, 0.6), std('#a8a49b', 0.9), 0, 0.1, 0));
  for (const x of [-0.36, -0.12, 0.12, 0.36]) {                        // the slab's hollow cores, open at the cut ends
    const c = mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.602, 20), dark, x, 0.1, 0); c.rotation.x = Math.PI / 2; fl.add(c);
  }
  fl.add(mesh(new THREE.BoxGeometry(1.1, 0.02, 0.6), concrete, 0, 0.21, 0));
  fl.add(mesh(new THREE.BoxGeometry(1.102, 0.004, 0.602), basalt, 0, 0.21, 0));
  return g;
}

/**
 * Chemicals: a larger, quieter stage. The two cans stand on one polished graphite plinth with a thin H1-yellow inlay,
 * a soft ring of light on the floor marks the stage, and to the side a single vitrine on a column shows a concrete
 * core: the finish the admixtures are for. Kept to three pieces, so the cans stay the subject.
 */
export const CHEM_LIFT = 0.3;                                  // the cans stand this high, on the plinth
function chemicals() {
  const g = new THREE.Group();
  const graphite = new THREE.MeshPhysicalMaterial({ color: '#1c2126', roughness: 0.22, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
  const inlay = new THREE.MeshStandardMaterial({ color: '#fcd301', emissive: '#fcd301', emissiveIntensity: 0.6, roughness: 0.35, metalness: 0.6 });
  // the plinth under both cans
  const W = 2.7, D = 1.15, H = CHEM_LIFT;
  g.add(mesh(new THREE.BoxGeometry(W, H, D), graphite, X(4, 0), H / 2, 0));
  for (const z of [-D / 2, D / 2]) g.add(mesh(new THREE.BoxGeometry(W + 0.004, 0.012, 0.012), inlay, X(4, 0), H - 0.02, z));
  for (const x of [-W / 2, W / 2]) g.add(mesh(new THREE.BoxGeometry(0.012, 0.012, D + 0.004), inlay, X(4, x), H - 0.02, 0));
  // a ring of light on the floor round the stage
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.014, 8, 160), new THREE.MeshBasicMaterial({ color: '#fcd301', transparent: true, opacity: 0.55 }));
  ring.rotation.x = Math.PI / 2; ring.position.set(X(4, 0), 0.006, 0.1); g.add(ring);
  // the vitrine: a column, a glass case, a concrete core inside on a yellow foot
  const v = new THREE.Group(); v.position.set(X(4, 2.15), 0, 1.35); g.add(v);
  v.add(mesh(new THREE.BoxGeometry(0.46, 1.05, 0.46), graphite, 0, 0.525, 0));
  v.add(mesh(new THREE.BoxGeometry(0.5, 0.02, 0.5), inlay, 0, 1.06, 0));
  const glass = new THREE.MeshPhysicalMaterial({ color: '#dfe9ef', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, clearcoat: 1, depthWrite: false });
  v.add(mesh(new THREE.BoxGeometry(0.48, 0.52, 0.48), glass, 0, 1.33, 0));
  v.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.34, 40), std('#b8b4ab', 0.55), 0, 1.24, 0));
  return g;
}

/** every station's props, and where the workers stand (ANCHOR_ objects inside them) */
export function stationProps() {
  const g = new THREE.Group();
  g.add(h1(), jet(), rtarium(), chemicals());
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}
