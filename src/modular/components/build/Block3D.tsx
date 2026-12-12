/**
 * The block in 3D, as a cutaway (no roof), after the client's reference: walls in each room's finish and colour on its
 * own side, door openings, windows with sills and glass, timber / tile / concrete floors and the plan's furniture.
 * Walls are drawn and changed here too: the grid lies on the floor, and the tool in hand works on its lines as in 2D.
 * Drag the empty floor to orbit, scroll to zoom.
 */
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import {
  colourHex, fitBox, furnStyle, furnishPlan, gridOf, roomsOf, runsOf, segEnds, segSides, cellRooms, solidOf,
  type BlockLayout, type Item, type PlanId, type Run,
} from '../../build/block';
import { FINISH_M, drawFinish } from './finishes';
import { FLOOR_M, drawFloor } from './floors';
import { Walker, type Blocker, type WalkInput, type WalkStart } from './walk';

const DOOR_H = 2.1, SILL = 0.9, HEAD = 2.1;
const T_OUT = 0.2, T_IN = 0.1;
const EXTERIOR = { finish: 'plaster', hex: '#e9e7e1' };
const CAP = '#2b3136';

// ---------------------------------------------------------------- floor textures (drawn once, shared with the plan)
const TEX_M = FLOOR_M;   // metres one texture covers
const floorTex = new Map<string, THREE.Texture>();
function floorTexture(id: string) {
  let t = floorTex.get(id);
  if (!t) {
    const c = document.createElement('canvas'); c.width = c.height = 1024; drawFloor(c.getContext('2d')!, 1024, id);
    t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; floorTex.set(id, t);
  }
  return t;
}

/**
 * Textures are shared, one per finish: each piece's texture coordinates are its own position in metres, so the finish runs on
 * unbroken from piece to piece (a copy of the texture per piece cost the graphics card hundreds of uploads and showed as stripes).
 */
function metricBox(s: [number, number, number], p: [number, number, number], m: number) {
  const g = new THREE.BoxGeometry(...s); const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const X = pos.getX(i) + p[0], Y = pos.getY(i) + p[1], Z = pos.getZ(i) + p[2];
    const [u, v] = Math.abs(nor.getY(i)) > 0.5 ? [X, Z] : Math.abs(nor.getX(i)) > 0.5 ? [Z, Y] : [X, Y];
    uv.setXY(i, u / m, v / m);
  }
  return g;
}
/** one floor cell, laid flat, its texture coordinates in metres */
const cellGeo = new Map<string, THREE.PlaneGeometry>();
function floorCell(step: number, cx: number, cz: number) {
  const k = `${step}|${cx}|${cz}`; let g = cellGeo.get(k);
  if (!g) {
    g = new THREE.PlaneGeometry(step, step); const pos = g.attributes.position, uv = g.attributes.uv;
    // the plane lies turned flat: its x is the plan's x, its y the plan's -z
    for (let i = 0; i < pos.count; i++) uv.setXY(i, ((cx + 0.5) * step + pos.getX(i)) / TEX_M, (pos.getY(i) - (cz + 0.5) * step) / TEX_M);
    cellGeo.set(k, g);
  }
  return g;
}
export function FloorCell({ step, cx, cz, floor, L, D }: { step: number; cx: number; cz: number; floor: string; L: number; D: number }) {
  return (
    <mesh position={[(cx + 0.5) * step - L / 2, 0.005, (cz + 0.5) * step - D / 2]} rotation-x={-Math.PI / 2} receiveShadow geometry={floorCell(step, cx, cz)}>
      <meshStandardMaterial map={floorTexture(floor)} roughness={0.75} />
    </mesh>
  );
}

/** furniture as simple solids, after the plan's pieces */
export function Furniture({ it, L, D }: { it: Item; L: number; D: number }) {
  const { w, d } = it; const B = (p: [number, number, number], s: [number, number, number], c: string, rough = 0.7) => (
    <mesh position={p} castShadow receiveShadow><boxGeometry args={s} /><meshStandardMaterial color={c} roughness={rough} /></mesh>
  );
  const C = (p: [number, number, number], r: number, h: number, c: string, r2?: number) => (
    <mesh position={p} castShadow><cylinderGeometry args={[r2 ?? r, r, h, 24]} /><meshStandardMaterial color={c} roughness={0.5} /></mesh>
  );
  const P = furnStyle(it.s);
  let body: React.ReactNode = null;
  const hd = d / 2;
  switch (it.k) {
    case 'bed': body = <>{B([0, 0.18, 0], [w, 0.36, d], P.wood)}{B([0, 0.42, 0.06], [w - 0.06, 0.14, d - 0.12], '#f4f2ed')}{B([0, 0.5, 0.28], [w - 0.04, 0.06, d - 0.6], P.accent)}
      {B([0, 0.6, -hd + 0.04], [w, 0.95, 0.08], P.woodDark)}{w > 1.2 ? <>{B([-w / 4, 0.54, -hd + 0.3], [w / 2 - 0.12, 0.12, 0.32], '#ffffff')}{B([w / 4, 0.54, -hd + 0.3], [w / 2 - 0.12, 0.12, 0.32], '#ffffff')}</> : B([0, 0.54, -hd + 0.3], [w - 0.2, 0.12, 0.32], '#ffffff')}</>; break;
    case 'sidetable': body = <>{B([0, 0.25, 0], [w, 0.5, d], P.wood)}{C([0, 0.62, 0], 0.06, 0.24, '#e9dfc4', 0.12)}</>; break;
    case 'wardrobe': body = B([0, 1.0, 0], [w, 2.0, d], P.wood); break;
    case 'sofa': body = <>{B([0, 0.22, 0.05], [w, 0.44, d - 0.1], P.fabric)}{B([0, 0.55, -hd + 0.1], [w, 0.5, 0.2], P.fabricDark)}{B([-w / 2 + 0.1, 0.42, 0], [0.2, 0.3, d], P.fabricDark)}{B([w / 2 - 0.1, 0.42, 0], [0.2, 0.3, d], P.fabricDark)}</>; break;
    case 'sofaL': body = <>{B([-w / 2 + 0.42, 0.22, -0.4], [0.85, 0.44, d - 0.85], P.fabric)}{B([0, 0.22, hd - 0.42], [w, 0.44, 0.85], P.fabric)}
      {B([-w / 2 + 0.1, 0.55, -0.1], [0.2, 0.5, d - 0.2], P.fabricDark)}{B([0.1, 0.55, hd - 0.1], [w - 0.2, 0.5, 0.2], P.fabricDark)}</>; break;
    case 'rug': body = <mesh position={[0, 0.012, 0]} scale={[w / 2, 1, d / 2]} receiveShadow><cylinderGeometry args={[1, 1, 0.012, 48]} /><meshStandardMaterial color={P.rug} roughness={0.95} /></mesh>; break;
    case 'coffee': body = B([0, 0.2, 0], [w, 0.4, d], P.woodDark, 0.5); break;
    case 'tv': body = <>{B([0, 0.25, 0], [w, 0.5, d], P.woodDark)}{B([0, 0.95, 0], [0.05, 0.7, d - 0.2], '#151515', 0.3)}</>; break;
    case 'table': body = <>{B([0, 0.74, 0], [w, 0.04, d], P.top, 0.4)}{[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, c], i) => <group key={i}>{B([a * (w / 2 - 0.08), 0.36, c * (hd - 0.08)], [0.05, 0.72, 0.05], P.metal)}</group>)}</>; break;
    case 'chair': body = <>{B([0, 0.45, 0.02], [w, 0.05, d - 0.04], P.fabric)}{B([0, 0.75, -hd + 0.03], [w, 0.55, 0.05], P.fabricDark)}{B([0, 0.22, 0], [0.04, 0.44, 0.04], '#777')}</>; break;
    case 'counter': body = <>{B([0, 0.43, 0], [w, 0.86, d], '#f2f1ee')}{B([0, 0.88, 0], [w + 0.02, 0.04, d + 0.02], '#5f6366', 0.35)}</>; break;
    case 'sink': body = B([0, 0.9, 0], [w, 0.01, d], '#c4c8cc', 0.2); break;
    case 'hob': body = B([0, 0.905, 0], [w, 0.01, d], '#1e1e1e', 0.3); break;
    case 'fridge': body = B([0, 0.9, 0], [w, 1.8, d], '#e3e5e7', 0.35); break;
    case 'wc': body = <>{B([0, 0.4, -hd + 0.09], [w, 0.4, 0.18], '#ffffff', 0.25)}{C([0, 0.2, 0.06], 0.17, 0.4, '#ffffff', 0.2)}</>; break;
    case 'basin': body = <>{C([0, 0.42, 0], 0.08, 0.84, '#ffffff')}{B([0, 0.86, 0], [w, 0.08, d], '#ffffff', 0.25)}</>; break;
    case 'shower': body = <>{B([0, 0.03, 0], [w, 0.06, d], '#ffffff', 0.3)}
      <mesh position={[-w / 2 + 0.01, 1.0, 0]}><boxGeometry args={[0.02, 2.0, d]} /><meshStandardMaterial color="#cfe6f3" transparent opacity={0.35} /></mesh>
      <mesh position={[0, 1.0, -d / 2 + 0.01]}><boxGeometry args={[w, 2.0, 0.02]} /><meshStandardMaterial color="#cfe6f3" transparent opacity={0.35} /></mesh>
      {/* the screen on its open side faces the room; the walls close the other two */}
      {B([w / 2 - 0.06, 1.95, 0], [0.12, 0.03, 0.03], P.metal)}{C([w / 2 - 0.12, 1.9, 0], 0.09, 0.02, P.metal)}</>; break;
    case 'shelf': body = <>{[0.4, 0.8, 1.2, 1.6].map((y) => <group key={y}>{B([0, y, 0], [w, 0.03, d], P.wood)}</group>)}{B([0, 0.9, -hd + 0.01], [w, 1.8, 0.02], P.woodDark)}</>; break;
    case 'desk': body = B([0, 0.74, 0], [w, 0.04, d], P.woodDark); break;
    case 'plant': body = <>{C([0, 0.18, 0], 0.14, 0.36, '#9a6b47', 0.18)}<mesh position={[0, 0.62, 0]} castShadow><sphereGeometry args={[0.28, 16, 12]} /><meshStandardMaterial color="#5f9a2a" roughness={0.9} /></mesh></>; break;
  }
  return <group position={[it.x - L / 2, 0, it.z - D / 2]} rotation-y={-THREE.MathUtils.degToRad(it.r)}>{body}</group>;
}

// ---------------------------------------------------------------- wall finishes as textures (one per finish and colour)
const wallTex = new Map<string, THREE.Texture>();
function finishTexture(finish: string, hex: string) {
  const k = `${finish}|${hex}`; let t = wallTex.get(k);
  if (!t) {
    const c = document.createElement('canvas'); c.width = c.height = 512; drawFinish(c.getContext('2d')!, 512, finish, hex);
    t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    wallTex.set(k, t);
  }
  return t;
}

type Piece = { p: [number, number, number]; s: [number, number, number]; finish?: string; hex: string; glass?: boolean; u?: number; len?: number; rot?: number; o?: string };   // o: the door or window this piece belongs to
const LEAF = '#d9cfbf', FRAME = '#f3f1ec';

/** walls as boxes: each run cut round its openings, split along its segments so each room finishes its own side */
export function wallPieces(t: PlanId, b: BlockLayout, H: number): Piece[] {
  const { step, L, D } = gridOf(t, b);
  const byCell = cellRooms(roomsOf(t, b));
  const sideOf = (cell: string | null) => {
    const r = cell ? byCell.get(cell) : null;
    return r ? { finish: r.meta.finish, hex: colourHex(r.meta.colour) } : EXTERIOR;
  };
  const out: Piece[] = [];
  const at = (r: Run, u: number, off: number): [number, number] => (r.horiz ? [u, r.at + off] : [r.at + off, u]);
  for (const r of runsOf(t, b)) {
    const th = r.outer ? T_OUT : T_IN; const ext = r.outer ? th / 2 : 0;
    // a stretch [a, c] of the run between heights y0 and y1, both halves, cut at the segment joints
    const put = (a: number, c: number, y0: number, y1: number) => {
      if (c - a < 0.002 || y1 - y0 < 0.002) return;
      const cuts = [a]; for (let u = Math.ceil(a / step + 1e-6) * step; u < c - 1e-6; u += step) cuts.push(u); cuts.push(c);
      for (let n = 0; n < cuts.length - 1; n++) {
        const u0 = cuts[n], u1 = cuts[n + 1]; const um = (u0 + u1) / 2;
        const segIdx = Math.min(r.segs.length - 1, Math.max(0, Math.floor((um - r.u0) / step)));
        const [sa, sb] = segSides(r.segs[segIdx], t, b);
        for (const [sgn, side] of [[-1, sideOf(sa)], [1, sideOf(sb)]] as const) {
          let [ax, az] = at(r, u0, (sgn * th) / 2), [bx, bz] = at(r, u1, 0);
          if (ax > bx) [ax, bx] = [bx, ax]; if (az > bz) [az, bz] = [bz, az];
          // a room's half stays inside the plan, so its finish never shows outside at a corner
          if (side !== EXTERIOR) { ax = Math.max(ax, 0); bx = Math.min(bx, L); az = Math.max(az, 0); bz = Math.min(bz, D); }
          if (bx - ax < 0.002 || bz - az < 0.002) continue;
          out.push({ p: [(ax + bx) / 2 - L / 2, (y0 + y1) / 2, (az + bz) / 2 - D / 2], s: [bx - ax, y1 - y0, bz - az], finish: side.finish, hex: side.hex, u: u0, len: u1 - u0 });
        }
      }
    };
    const cap = (a: number, c: number) => {
      const [ax, az] = at(r, a, -th / 2), [bx, bz] = at(r, c, th / 2);
      out.push({ p: [(ax + bx) / 2 - L / 2, H + 0.004, (az + bz) / 2 - D / 2], s: [Math.abs(bx - ax), 0.008, Math.abs(bz - az)], hex: CAP });
    };
    for (const [a0, c0] of solidOf(r)) {
      const a = a0 <= r.u0 + 1e-6 ? a0 - ext : a0, c = c0 >= r.u1 - 1e-6 ? c0 + ext : c0;
      put(a, c, 0, H); cap(a, c);
    }
    for (const o of r.openings) {
      const n0 = out.length;
      // the opening's own parts (leaf, glass, frame, sill; not the wall above or below) carry its key
      const mine = () => { for (let n = n0; n < out.length; n++) if (!out[n].finish && out[n].hex !== CAP) out[n].o = o.key; };
      if (o.kind === 'door') {
        if (DOOR_H < H) { put(o.u0, o.u1, DOOR_H, H); cap(o.u0, o.u1); }
        const d = o.door!; const lh = Math.min(DOOR_H, H) - 0.02; const w = o.u1 - o.u0; const mid = (o.u0 + o.u1) / 2;
        // a leaf hinged at h, closing towards e, standing open at 70 degrees into the side it swings to (or shut in the wall)
        const leaf = (h: number, e: number) => {
          const lw = Math.abs(e - h); const th0 = d.open ? (70 * Math.PI) / 180 : 0; const along = Math.sign(e - h);
          const du = Math.cos(th0) * along, dv = Math.sin(th0) * d.side;
          const [hx, hz] = at(r, h, 0); const [dx, dz] = r.horiz ? [du, dv] : [dv, du];
          out.push({ p: [hx + (dx * lw) / 2 - L / 2, lh / 2 + 0.01, hz + (dz * lw) / 2 - D / 2], s: [lw, lh, 0.04], hex: LEAF, rot: Math.atan2(-dz, dx) });
        };
        // a sliding panel, parallel to the wall, between a and c at an offset across it
        const panel = (a: number, c: number, off: number) => {
          const [ax, az] = at(r, a, off - 0.02), [bx, bz] = at(r, c, off + 0.02);
          out.push({ p: [(ax + bx) / 2 - L / 2, lh / 2 + 0.01, (az + bz) / 2 - D / 2], s: [Math.abs(bx - ax), lh, Math.abs(bz - az)], hex: LEAF });
        };
        if (d.type === 'single') d.hinge === 0 ? leaf(o.u0, o.u1) : leaf(o.u1, o.u0);
        else if (d.type === 'double') { leaf(o.u0, mid); leaf(o.u1, mid); }
        else if (d.type === 'sliding') d.open ? panel(o.u0 - w * 0.45, o.u0 + w * 0.55, d.side * (th / 2 + 0.04)) : panel(o.u0 - 0.03, o.u1 + 0.03, d.side * (th / 2 + 0.04));
        else d.open ? panel(o.u0 - w * 0.7, o.u0 + w * 0.3, 0) : panel(o.u0, o.u1, 0);   // pocket: mostly slid into the wall, or drawn across
        mine(); continue;
      }
      const top = Math.min(HEAD, H);
      put(o.u0, o.u1, 0, SILL); if (HEAD < H) { put(o.u0, o.u1, HEAD, H); cap(o.u0, o.u1); }
      const [ax, az] = at(r, o.u0, -0.015), [bx, bz] = at(r, o.u1, 0.015);
      out.push({ p: [(ax + bx) / 2 - L / 2, (SILL + top) / 2, (az + bz) / 2 - D / 2], s: [Math.abs(bx - ax), top - SILL, Math.abs(bz - az)], hex: '#bcdcef', glass: true });
      // the frame and, by style, mullions, a second sash or louvre blades
      const bar = (u0: number, u1: number, y0: number, y1: number, depth = 0.06, off = 0) => {
        const [px, pz] = at(r, u0, off - depth / 2), [qx, qz] = at(r, u1, off + depth / 2);
        out.push({ p: [(px + qx) / 2 - L / 2, (y0 + y1) / 2, (pz + qz) / 2 - D / 2], s: [Math.abs(qx - px), y1 - y0, Math.abs(qz - pz)], hex: FRAME });
      };
      const f = 0.04, mid = (o.u0 + o.u1) / 2;
      bar(o.u0, o.u0 + f, SILL, top); bar(o.u1 - f, o.u1, SILL, top); bar(o.u0, o.u1, top - f, top); bar(o.u0, o.u1, SILL, SILL + f);
      if (o.style === 'casement' || !o.style) bar(mid - f / 2, mid + f / 2, SILL, top);
      if (o.style === 'sliding') { bar(mid - 0.06, mid - 0.02, SILL, top, 0.06, -0.03); bar(mid + 0.02, mid + 0.06, SILL, top, 0.06, 0.03); }
      if (o.style === 'louvre') for (let y = SILL + 0.12; y < top - 0.06; y += 0.12) bar(o.u0 + f, o.u1 - f, y, y + 0.025, 0.09);
      const [sx, sz] = at(r, o.u0 - 0.03, -th / 2 - 0.03), [ex, ez] = at(r, o.u1 + 0.03, th / 2 + 0.03);
      out.push({ p: [(sx + ex) / 2 - L / 2, SILL + 0.015, (sz + ez) / 2 - D / 2], s: [Math.abs(ex - sx), 0.03, Math.abs(ez - sz)], hex: '#f1efea' });
      mine();
    }
  }
  return out;
}

/** what stops a walker: every wall's solid stretches, and its windows (you can't step through those) */
export function blockersOf(t: PlanId, b: BlockLayout, ox = 0, oz = 0): Blocker[] {
  const { L, D } = gridOf(t, b); const out: Blocker[] = [];
  for (const r of runsOf(t, b)) {
    const h = (r.outer ? T_OUT : T_IN) / 2; const ext = r.outer ? h : 0;
    // windows and shut doors stop you; an open door you walk through
    const spans = [...solidOf(r), ...r.openings.filter((o) => o.kind !== 'door' || !o.door!.open).map((o) => [o.u0, o.u1] as [number, number])];
    for (const [a0, c0] of spans) {
      const a = a0 <= r.u0 + 1e-6 ? a0 - ext : a0, c = c0 >= r.u1 - 1e-6 ? c0 + ext : c0;
      const [x1, z1] = r.horiz ? [a, r.at] : [r.at, a], [x2, z2] = r.horiz ? [c, r.at] : [r.at, c];
      out.push([x1 - L / 2 + ox, z1 - D / 2 + oz, x2 - L / 2 + ox, z2 - D / 2 + oz, h]);
    }
  }
  return out;
}
/** where a walk begins: outside the entrance, facing it; with no entrance, in the middle of the biggest room */
export function walkStartOf(t: PlanId, b: BlockLayout, ox = 0, oz = 0): WalkStart {
  const { L, D } = gridOf(t, b);
  for (const r of runsOf(t, b)) {
    if (!r.outer) continue; const o = r.openings.find((x) => x.kind === 'door'); if (!o) continue;
    const m = (o.u0 + o.u1) / 2; const inward = r.at < 1e-6 ? 1 : -1; const back = 1.8;
    // yaw 0 looks towards -z; face the way that leads in
    if (r.horiz) return { x: m - L / 2 + ox, z: r.at - inward * back - D / 2 + oz, yaw: inward > 0 ? Math.PI : 0 };
    return { x: r.at - inward * back - L / 2 + ox, z: m - D / 2 + oz, yaw: inward > 0 ? -Math.PI / 2 : Math.PI / 2 };
  }
  const big = roomsOf(t, b).sort((p, q) => q.area - p.area)[0];
  return big ? { x: big.centre[0] - L / 2 + ox, z: big.centre[1] - D / 2 + oz, yaw: 0 } : { x: ox, z: oz, yaw: 0 };
}

export function WallMesh({ w }: { w: Piece }) {
  const geo = useMemo(() => (w.finish ? metricBox(w.s, w.p, FINISH_M) : new THREE.BoxGeometry(...w.s)), [w.finish, w.s, w.p]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh position={w.p} rotation-y={w.rot ?? 0} castShadow={!w.glass} receiveShadow geometry={geo}>
      {/* keyed by kind: a material built without a texture never picks one up later (that showed as plain stripes) */}
      {w.glass ? <meshPhysicalMaterial key="glass" color={w.hex} transparent opacity={0.32} roughness={0.05} />
        : w.finish ? <meshStandardMaterial key="finish" map={finishTexture(w.finish, w.hex)} roughness={w.finish === 'paint' ? 0.85 : 0.95} />
        : <meshStandardMaterial key="plain" color={w.hex} roughness={0.8} />}
    </mesh>
  );
}

export interface Block3DProps {
  t: PlanId; b: BlockLayout; cut: boolean; tool: string;
  usable: (k: string) => boolean; onSeg: (k: string, start: boolean) => void; onRoom: (key: string) => void;
  selWall: string[]; selRoom: string | null; dragging: () => boolean; furnished: boolean;
  /** walking through it at eye height, with the stick's input on touch screens */
  walk?: boolean; walkInput?: MutableRefObject<WalkInput>;
  /** the door or window the tool would put in at a segment: the plan as it would be, its key, and whether it would be refused */
  preview?: (k: string) => { layout: BlockLayout; key: string; bad: boolean } | null;
  /** called once the view has drawn a few frames, so the page can swap the 2D plan for it */
  onReady?: () => void;
}

/** tells the page the 3D view is on screen: after a few drawn frames, when the shaders are compiled */
function Ready({ onReady }: { onReady?: () => void }) {
  const n = useRef(0);
  useFrame(() => { if (++n.current === 3) onReady?.(); });
  return null;
}

/** a room's name, area and size, drawn onto a transparent plane that lies on its floor, reading from the front */
function FloorText({ r, L, D, on }: { r: ReturnType<typeof roomsOf>[number]; L: number; D: number; on: boolean }) {
  const [x0, z0, x1, z1] = fitBox(r);
  const w = x1 - x0, d = z1 - z0; const rect = Math.abs(w * d - r.area) < 1e-6;
  const name = r.meta.type.toUpperCase();
  const sub = `${r.area.toFixed(1)} m²${rect ? `  ·  ${w.toFixed(2)} × ${d.toFixed(2)}` : ''}`;
  const tex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 300; const g = c.getContext('2d')!;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const font = '"Inter", "Segoe UI", system-ui, sans-serif';
    const ink = on ? '#7a5c00' : 'rgba(24, 30, 34, 0.86)', soft = on ? '#7a5c00' : 'rgba(24, 30, 34, 0.7)';
    g.lineJoin = 'round'; g.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    g.font = `800 124px ${font}`; g.lineWidth = 16; g.strokeText(name, 512, 100); g.fillStyle = ink; g.fillText(name, 512, 100);
    g.font = `600 78px ${font}`; g.lineWidth = 12; g.strokeText(sub, 512, 232); g.fillStyle = soft; g.fillText(sub, 512, 232);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }, [name, sub, on]);
  useEffect(() => () => tex.dispose(), [tex]);
  // as wide as the room allows (keeping clear of the walls), never wider than 3.6 m
  const pw = Math.min(w * 0.92, 3.6, d * 0.8 * (1024 / 300)), ph = pw * (300 / 1024);
  return (
    <mesh position={[r.centre[0] - L / 2, 0.025, r.centre[1] - D / 2]} rotation-x={-Math.PI / 2} renderOrder={2}>
      <planeGeometry args={[pw, ph]} /><meshBasicMaterial map={tex} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** a block's floors, walls (cut round their doors and windows) and furniture, centred on its middle: for a placed shell */
export function BlockBody({ t, b, H = 2.7, furnished = true }: { t: PlanId; b: BlockLayout; H?: number; furnished?: boolean }) {
  const { L, D, step } = gridOf(t, b);
  const rooms = useMemo(() => roomsOf(t, b), [t, b]);
  const pieces = useMemo(() => wallPieces(t, b, H), [t, b, H]);
  const items = useMemo(() => (furnished ? furnishPlan(t, b, rooms) : []), [furnished, t, b, rooms]);
  return (
    <>
      {rooms.map((r) => r.cells.map(([cx, cz]) => <FloorCell key={`${r.key}${cx},${cz}`} step={step} cx={cx} cz={cz} floor={r.meta.floor} L={L} D={D} />))}
      {pieces.map((w, i) => <WallMesh key={i} w={w} />)}
      {items.map((it, i) => <Furniture key={i} it={it} L={L} D={D} />)}
    </>
  );
}

export default function Block3D(props: Block3DProps) {
  const { t, b } = props;
  const { L, D } = gridOf(t, b);
  const span = Math.max(L, D);
  return (
    <Canvas key={t} className="blk__3d" shadows dpr={[1, 2]} camera={{ position: [L * 0.06, 4.2 + span * 0.78, D / 2 + 1.6 + span * 0.18], fov: 36 }}
      gl={{ antialias: true }} onCreated={({ gl }) => { gl.toneMapping = THREE.AgXToneMapping; }}>
      <Scene {...props} />
      <Ready onReady={props.onReady} />
    </Canvas>
  );
}

function Scene({ t, b, cut, tool, usable, onSeg, onRoom, selWall, selRoom, dragging, furnished, walk, walkInput, preview }: Block3DProps) {
  const { L, D, step, nx, nz } = gridOf(t, b);
  const H = cut && !walk ? 1.5 : 2.7;
  const span = Math.max(L, D);
  const rooms = useMemo(() => roomsOf(t, b), [t, b]);
  const pieces = useMemo(() => wallPieces(t, b, H), [t, b, H]);
  const items = useMemo(() => (furnished || walk ? furnishPlan(t, b, rooms) : []), [furnished, walk, t, b, rooms]);
  const blockers = useMemo(() => (walk ? blockersOf(t, b) : []), [walk, t, b]);
  const start = useMemo(() => walkStartOf(t, b), [t, b]);
  const still = useRef<WalkInput>({ x: 0, y: 0 });
  const segs = useMemo(() => {
    const o: string[] = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) o.push(`h,${i},${j}`);
    for (let i = 0; i <= nx; i++) for (let j = 0; j < nz; j++) o.push(`v,${i},${j}`);
    return o;
  }, [nx, nz]);
  const grid = useMemo(() => {
    const p: number[] = [];
    for (let i = 0; i <= nx; i++) p.push(i * step - L / 2, 0.012, -D / 2, i * step - L / 2, 0.012, D / 2);
    for (let j = 0; j <= nz; j++) p.push(-L / 2, 0.012, j * step - D / 2, L / 2, 0.012, j * step - D / 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g;
  }, [nx, nz, step, L, D]);
  const [hover, setHover] = useState<string | null>(null);
  const controls = useRef<OrbitImpl>(null);
  useEffect(() => {
    const up = () => { if (controls.current) controls.current.enabled = true; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    return () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  }, []);
  const selSet = useMemo(() => new Set(selWall), [selWall]);
  const drawing = tool === 'wall' || tool === 'door' || tool === 'window';
  const walls = useMemo(() => new Set(b.walls), [b.walls]);
  // the door or window under the pointer, shown in its real shape: the hole it makes and its leaf, glass and frame
  const ghost = useMemo(() => {
    if (!hover || walk || (tool !== 'door' && tool !== 'window') || !preview) return null;
    const p = preview(hover); if (!p) return null;
    const run = runsOf(t, p.layout).find((r) => r.openings.some((o) => o.key === p.key)); const o = run?.openings.find((x) => x.key === p.key);
    if (!run || !o) return null;
    const th = (run.outer ? T_OUT : T_IN) + 0.04; const y0 = o.kind === 'door' ? 0 : SILL, y1 = Math.min(o.kind === 'door' ? DOOR_H : HEAD, H);
    const [ax, az] = run.horiz ? [o.u0, run.at - th / 2] : [run.at - th / 2, o.u0], [bx, bz] = run.horiz ? [o.u1, run.at + th / 2] : [run.at + th / 2, o.u1];
    const hole: Piece = { p: [(ax + bx) / 2 - L / 2, (y0 + y1) / 2, (az + bz) / 2 - D / 2], s: [bx - ax, y1 - y0, bz - az], hex: '' };
    return { bad: p.bad, hole, parts: wallPieces(t, p.layout, H).filter((w) => w.o === p.key && !w.glass) };
  }, [hover, walk, tool, preview, t, H, L, D]);

  return (
    <>
      <color attach="background" args={['#efece4']} />
      <hemisphereLight args={['#fffaf0', '#cfc6b6', 1.1]} />
      <directionalLight position={[span * 0.4, 9, span * 0.6]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}
        shadow-camera-left={-span} shadow-camera-right={span} shadow-camera-top={span} shadow-camera-bottom={-span} />
      {/* floors, cell by cell in each room's finish; a click picks the room */}
      {rooms.map((r) => (
        <group key={r.key} onClick={(e) => { if ((tool === 'room' || tool === 'view') && !dragging()) { e.stopPropagation(); onRoom(r.key); } }}>
          {r.cells.map(([cx, cz]) => <FloorCell key={`${cx},${cz}`} step={step} cx={cx} cz={cz} floor={r.meta.floor} L={L} D={D} />)}
          {selRoom === r.key && r.cells.map(([cx, cz]) => (
            <mesh key={`s${cx},${cz}`} position={[(cx + 0.5) * step - L / 2, 0.02, (cz + 0.5) * step - D / 2]} rotation-x={-Math.PI / 2}>
              <planeGeometry args={[step, step]} /><meshBasicMaterial color="#fcd301" transparent opacity={0.22} depthWrite={false} />
            </mesh>
          ))}
        </group>
      ))}
      {!walk && <lineSegments geometry={grid}><lineBasicMaterial color="#1b2328" transparent opacity={drawing ? 0.22 : 0.08} /></lineSegments>}
      {/* the slab under it all */}
      <mesh position={[0, -0.08, 0]} receiveShadow><boxGeometry args={[L + 0.4, 0.15, D + 0.4]} /><meshStandardMaterial color="#d9d5cc" /></mesh>
      {pieces.map((w, i) => <WallMesh key={i} w={w} />)}
      {items.map((it, i) => <Furniture key={i} it={it} L={L} D={D} />)}
      {/* room names, areas and sizes, printed on each floor like the plan */}
      {!walk && rooms.map((r) => <FloorText key={`l${r.key}`} r={r} L={L} D={D} on={selRoom === r.key} />)}
      {/* the selected wall, marked along its top */}
      {selWall.map((k) => {
        const [x1, z1, x2, z2] = segEnds(k, step); const horiz = z1 === z2;
        return <mesh key={`sw${k}`} position={[(x1 + x2) / 2 - L / 2, H + 0.02, (z1 + z2) / 2 - D / 2]}><boxGeometry args={horiz ? [step, 0.03, 0.16] : [0.16, 0.03, step]} /><meshBasicMaterial color="#fcd301" /></mesh>;
      })}
      {/* hit targets for the tool in hand: one per grid line segment it can work on */}
      {!walk && segs.filter(usable).map((k) => {
        const [x1, z1, x2, z2] = segEnds(k, step); const horiz = z1 === z2;
        const on = hover === k; const isWall = walls.has(k) || selSet.has(k);
        return (
          <mesh key={`h${k}`} position={[(x1 + x2) / 2 - L / 2, (H + 0.06) / 2, (z1 + z2) / 2 - D / 2]}
            onPointerDown={(e) => { e.stopPropagation(); if (controls.current) controls.current.enabled = false; onSeg(k, true); }}
            onPointerOver={(e) => { e.stopPropagation(); setHover(k); if (dragging()) onSeg(k, false); }}
            onPointerOut={() => setHover((h) => (h === k ? null : h))}>
            <boxGeometry args={horiz ? [step * 0.96, H + 0.06, 0.3] : [0.3, H + 0.06, step * 0.96]} />
            <meshBasicMaterial color={tool === 'wall' && isWall ? '#b8320c' : '#fcd301'} transparent opacity={on && !ghost ? 0.45 : 0} depthWrite={false} />
          </mesh>
        );
      })}
      {ghost && (
        <group renderOrder={10}>
          <mesh position={ghost.hole.p}><boxGeometry args={ghost.hole.s} /><meshBasicMaterial color={ghost.bad ? '#c8280f' : '#fcd301'} transparent opacity={0.42} depthTest={false} depthWrite={false} /></mesh>
          {ghost.parts.map((w, i) => (
            <mesh key={i} position={w.p} rotation-y={w.rot ?? 0} renderOrder={11}><boxGeometry args={w.s} /><meshBasicMaterial color={ghost.bad ? '#8f1b08' : '#8a7000'} transparent opacity={0.85} depthTest={false} depthWrite={false} /></mesh>
          ))}
        </group>
      )}
      <ContactShadows position={[0, -0.16, 0]} scale={span + 6} blur={2.4} opacity={0.35} far={4} />
      {walk && <>
        {/* ground round the house, so stepping outside isn't stepping into nothing */}
        <mesh position={[0, -0.17, 0]} rotation-x={-Math.PI / 2} receiveShadow><planeGeometry args={[L + 14, D + 14]} /><meshStandardMaterial color="#c9c3b5" roughness={1} /></mesh>
        <Walker blockers={blockers} start={start} bounds={[-L / 2 - 4, -D / 2 - 4, L / 2 + 4, D / 2 + 4]} input={walkInput ?? still} />
      </>}
      {!walk && <OrbitControls ref={controls} makeDefault target={[0, 0.6, 0]} enablePan={false} minDistance={3} maxDistance={span * 3 + 6} maxPolarAngle={1.35} />}
    </>
  );
}
