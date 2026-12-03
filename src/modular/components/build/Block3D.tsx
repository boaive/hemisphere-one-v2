/**
 * The block in 3D, as a cutaway (no roof), after the client's reference: walls 2.7 m high painted in each room's
 * colour on its own side, door openings with lintels, windows with sills and glass, timber / tile / concrete floors
 * and the same furniture as the plan (build/block.ts furnish). Drag to orbit, scroll to zoom.
 */
import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { ShellType } from '../../data/build';
import {
  cellRooms, colourHex, furnish, gridOf, isOuter, roomsOf, segEnds, segSides, allSegments, type BlockLayout, type Item, type WinType,
} from '../../build/block';

// walls cut at 1.5 m, like a dollhouse, so the rooms show from above (doors and window heads sit above the cut)
const H = 1.5, DOOR_H = 2.1, SILL = 0.9, HEAD = 2.1;
const T_OUT = 0.2, T_IN = 0.14;
const SHELL = '#e9e7e1';
const WIN_W: Record<WinType, number> = { T1: 0.42, T2: 0.6, T3: 0.78, T4: 0.96 };

// ---------------------------------------------------------------- floor textures (drawn once)
function canvasTex(draw: (x: CanvasRenderingContext2D, s: number) => void) {
  const s = 512; const c = document.createElement('canvas'); c.width = c.height = s;
  draw(c.getContext('2d')!, s);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const TEX_M = 1.8;   // metres one texture covers
function floorTextures() {
  return {
    wood: canvasTex((x, s) => {
      const rows = 9, rh = s / rows;
      for (let r = 0; r < rows; r++) {
        x.fillStyle = r % 2 ? '#c4935a' : '#cd9e64'; x.fillRect(0, r * rh, s, rh);
        x.strokeStyle = '#a77a45'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, r * rh); x.lineTo(s, r * rh); x.stroke();
        const off = (r * 173) % s; x.beginPath(); x.moveTo(off, r * rh); x.lineTo(off, (r + 1) * rh); x.stroke();
        x.strokeStyle = 'rgba(120,80,40,0.18)'; x.lineWidth = 1;
        for (let k = 0; k < 4; k++) { x.beginPath(); x.moveTo(0, r * rh + 8 + k * 11); x.bezierCurveTo(s * 0.3, r * rh + 4 + k * 11, s * 0.7, r * rh + 14 + k * 11, s, r * rh + 7 + k * 11); x.stroke(); }
      }
    }),
    tile: canvasTex((x, s) => {
      x.fillStyle = '#f3f1ec'; x.fillRect(0, 0, s, s);
      const n = 6, g = s / n; x.strokeStyle = '#c9c3b8'; x.lineWidth = 3;
      for (let k = 0; k <= n; k++) { x.beginPath(); x.moveTo(k * g, 0); x.lineTo(k * g, s); x.stroke(); x.beginPath(); x.moveTo(0, k * g); x.lineTo(s, k * g); x.stroke(); }
    }),
    concrete: canvasTex((x, s) => {
      x.fillStyle = '#bcb8b0'; x.fillRect(0, 0, s, s);
      for (let k = 0; k < 900; k++) { x.fillStyle = `rgba(90,85,78,${Math.random() * 0.18})`; x.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
    }),
  } as Record<string, THREE.Texture>;
}

type Box = { p: [number, number, number]; s: [number, number, number]; c: string; glass?: boolean };

/** walls: one piece per grid segment, split in two halves so each room paints its own side */
function wallPieces(t: ShellType, b: BlockLayout): Box[] {
  const { step, L, D } = gridOf(t, b.step);
  const rooms = roomsOf(t, b); const byCell = cellRooms(rooms);
  const walls = new Set(b.walls), doors = new Set(b.doors);
  const out: Box[] = [];
  const colourOf = (cell: string | null) => (cell ? colourHex(byCell.get(cell)!.meta.colour) : SHELL);
  for (const k of allSegments(t, b.step)) {
    const outer = isOuter(k, t, b.step);
    if (!outer && !walls.has(k)) continue;
    const th = outer ? T_OUT : T_IN;
    const [x1, z1, x2, z2] = segEnds(k, step);
    const horiz = z1 === z2; const [sa, sb] = segSides(k, t, b.step);
    const ca = colourOf(sa), cb = colourOf(sb);
    // a run along the segment from u0 to u1 (metres from its start), between heights y0 and y1, both halves
    const run = (u0: number, u1: number, y0: number, y1: number) => {
      const len = u1 - u0; if (len <= 0.001) return;
      const um = (u0 + u1) / 2;
      for (const [sgn, c] of [[-1, ca], [1, cb]] as const) {
        const off = (sgn * th) / 4;
        const cx = horiz ? x1 + um : x1 + off, cz = horiz ? z1 + off : z1 + um;
        let ax = cx - (horiz ? len / 2 : th / 4), bx = cx + (horiz ? len / 2 : th / 4);
        let az = cz - (horiz ? th / 4 : len / 2), bz = cz + (horiz ? th / 4 : len / 2);
        // a room's half stays inside the shell, so its colour never shows on the outside at a corner
        if (c !== SHELL || !outer) { ax = Math.max(ax, 0); bx = Math.min(bx, L); az = Math.max(az, 0); bz = Math.min(bz, D); }
        if (bx - ax <= 0.001 || bz - az <= 0.001 || y1 <= y0) continue;
        out.push({ p: [(ax + bx) / 2 - L / 2, (y0 + y1) / 2, (az + bz) / 2 - D / 2], s: [bx - ax, y1 - y0, bz - az], c });
      }
    };
    const ext = th / 2;   // overlap at the joints
    if (doors.has(k)) {
      const gw = Math.min(0.9, step * 0.8), a = (step - gw) / 2;
      run(-ext, a, 0, H); run(a + gw, step + ext, 0, H); if (DOOR_H < H) run(a, a + gw, DOOR_H, H);
    } else if (outer && b.windows[k]) {
      const ww = step * WIN_W[b.windows[k]], a = (step - ww) / 2;
      run(-ext, a, 0, H); run(a + ww, step + ext, 0, H); run(a, a + ww, 0, SILL); if (HEAD < H) run(a, a + ww, HEAD, H);
      const cx = horiz ? x1 + step / 2 : x1, cz = horiz ? z1 : z1 + step / 2;
      out.push({ p: [cx - L / 2, (SILL + Math.min(HEAD, H)) / 2, cz - D / 2], s: horiz ? [ww, Math.min(HEAD, H) - SILL, 0.03] : [0.03, Math.min(HEAD, H) - SILL, ww], c: '#a9d3ef', glass: true });
    } else run(-ext, step + ext, 0, H);
  }
  return out;
}

/** furniture as simple solids, after the plan's pieces */
function Furniture({ it, L, D }: { it: Item; L: number; D: number }) {
  const { w, d } = it; const B = (p: [number, number, number], s: [number, number, number], c: string, rough = 0.7) => (
    <mesh position={p} castShadow receiveShadow><boxGeometry args={s} /><meshStandardMaterial color={c} roughness={rough} /></mesh>
  );
  const C = (p: [number, number, number], r: number, h: number, c: string, r2?: number) => (
    <mesh position={p} castShadow><cylinderGeometry args={[r2 ?? r, r, h, 24]} /><meshStandardMaterial color={c} roughness={0.5} /></mesh>
  );
  let body: React.ReactNode = null;
  const hd = d / 2;
  switch (it.k) {
    case 'bed': body = <>{B([0, 0.18, 0], [w, 0.36, d], '#6f4f31')}{B([0, 0.42, 0.06], [w - 0.06, 0.14, d - 0.12], '#f4f2ed')}{B([0, 0.5, 0.28], [w - 0.04, 0.06, d - 0.6], '#8cc63f')}
      {B([0, 0.6, -hd + 0.04], [w, 0.95, 0.08], '#5c4129')}{w > 1.2 ? <>{B([-w / 4, 0.54, -hd + 0.3], [w / 2 - 0.12, 0.12, 0.32], '#ffffff')}{B([w / 4, 0.54, -hd + 0.3], [w / 2 - 0.12, 0.12, 0.32], '#ffffff')}</> : B([0, 0.54, -hd + 0.3], [w - 0.2, 0.12, 0.32], '#ffffff')}</>; break;
    case 'sidetable': body = <>{B([0, 0.25, 0], [w, 0.5, d], '#7d5a39')}{C([0, 0.62, 0], 0.06, 0.24, '#e9dfc4', 0.12)}</>; break;
    case 'wardrobe': body = B([0, 1.0, 0], [w, 2.0, d], '#8a6340'); break;
    case 'sofa': body = <>{B([0, 0.22, 0.05], [w, 0.44, d - 0.1], '#8a5a2b')}{B([0, 0.55, -hd + 0.1], [w, 0.5, 0.2], '#7a4e24')}{B([-w / 2 + 0.1, 0.42, 0], [0.2, 0.3, d], '#7a4e24')}{B([w / 2 - 0.1, 0.42, 0], [0.2, 0.3, d], '#7a4e24')}</>; break;
    case 'sofaL': body = <>{B([-w / 2 + 0.42, 0.22, -0.4], [0.85, 0.44, d - 0.85], '#8a5a2b')}{B([0, 0.22, hd - 0.42], [w, 0.44, 0.85], '#8a5a2b')}
      {B([-w / 2 + 0.1, 0.55, -0.1], [0.2, 0.5, d - 0.2], '#7a4e24')}{B([0.1, 0.55, hd - 0.1], [w - 0.2, 0.5, 0.2], '#7a4e24')}</>; break;
    case 'rug': body = <mesh position={[0, 0.012, 0]} scale={[w / 2, 1, d / 2]} receiveShadow><cylinderGeometry args={[1, 1, 0.012, 48]} /><meshStandardMaterial color="#7cb342" roughness={0.95} /></mesh>; break;
    case 'coffee': body = B([0, 0.2, 0], [w, 0.4, d], '#6b4a2e', 0.5); break;
    case 'tv': body = <>{B([0, 0.25, 0], [w, 0.5, d], '#5d4331')}{B([0, 0.95, 0], [0.05, 0.7, d - 0.2], '#151515', 0.3)}</>; break;
    case 'table': body = <>{B([0, 0.74, 0], [w, 0.04, d], '#e7e6e2', 0.4)}{[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, c], i) => <group key={i}>{B([a * (w / 2 - 0.08), 0.36, c * (hd - 0.08)], [0.05, 0.72, 0.05], '#9a9a96')}</group>)}</>; break;
    case 'chair': body = <>{B([0, 0.45, 0.02], [w, 0.05, d - 0.04], '#b9bcbf')}{B([0, 0.75, -hd + 0.03], [w, 0.55, 0.05], '#8f9396')}{B([0, 0.22, 0], [0.04, 0.44, 0.04], '#777')}</>; break;
    case 'counter': body = <>{B([0, 0.43, 0], [w, 0.86, d], '#f2f1ee')}{B([0, 0.88, 0], [w + 0.02, 0.04, d + 0.02], '#5f6366', 0.35)}</>; break;
    case 'sink': body = B([0, 0.9, 0], [w, 0.01, d], '#c4c8cc', 0.2); break;
    case 'hob': body = B([0, 0.905, 0], [w, 0.01, d], '#1e1e1e', 0.3); break;
    case 'fridge': body = B([0, 0.9, 0], [w, 1.8, d], '#e3e5e7', 0.35); break;
    case 'wc': body = <>{B([0, 0.4, -hd + 0.09], [w, 0.4, 0.18], '#ffffff', 0.25)}{C([0, 0.2, 0.06], 0.17, 0.4, '#ffffff', 0.2)}</>; break;
    case 'basin': body = <>{C([0, 0.42, 0], 0.08, 0.84, '#ffffff')}{B([0, 0.86, 0], [w, 0.08, d], '#ffffff', 0.25)}</>; break;
    case 'shower': body = <>{B([0, 0.03, 0], [w, 0.06, d], '#ffffff', 0.3)}
      <mesh position={[-w / 2 + 0.01, 1.0, 0]}><boxGeometry args={[0.02, 2.0, d]} /><meshStandardMaterial color="#cfe6f3" transparent opacity={0.35} /></mesh>
      <mesh position={[0, 1.0, d / 2 - 0.01]}><boxGeometry args={[w, 2.0, 0.02]} /><meshStandardMaterial color="#cfe6f3" transparent opacity={0.35} /></mesh></>; break;
    case 'shelf': body = <>{[0.4, 0.8, 1.2, 1.6].map((y) => <group key={y}>{B([0, y, 0], [w, 0.03, d], '#c8a57a')}</group>)}{B([0, 0.9, -hd + 0.01], [w, 1.8, 0.02], '#b8946a')}</>; break;
    case 'desk': body = B([0, 0.74, 0], [w, 0.04, d], '#6b4a2e'); break;
    case 'plant': body = <>{C([0, 0.18, 0], 0.14, 0.36, '#9a6b47', 0.18)}<mesh position={[0, 0.62, 0]} castShadow><sphereGeometry args={[0.28, 16, 12]} /><meshStandardMaterial color="#5f9a2a" roughness={0.9} /></mesh></>; break;
  }
  return <group position={[it.x - L / 2, 0, it.z - D / 2]} rotation-y={-THREE.MathUtils.degToRad(it.r)}>{body}</group>;
}

export default function Block3D({ t, b }: { t: ShellType; b: BlockLayout }) {
  const { L, D, step } = gridOf(t, b.step);
  const tex = useMemo(floorTextures, []);
  const rooms = useMemo(() => roomsOf(t, b), [t, b]);
  const pieces = useMemo(() => wallPieces(t, b), [t, b]);
  const items = useMemo(() => rooms.flatMap(furnish), [rooms]);
  return (
    <Canvas className="blk__3d" shadows dpr={[1, 2]} camera={{ position: [L * 0.08 + 0.4, 8.6, D / 2 + 2.8], fov: 34 }}
      gl={{ antialias: true }} onCreated={({ gl }) => { gl.toneMapping = THREE.AgXToneMapping; }}>
      <color attach="background" args={['#efece4']} />
      <hemisphereLight args={['#fffaf0', '#cfc6b6', 1.1]} />
      <directionalLight position={[4, 9, 6]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}
        shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} />
      {/* floors, cell by cell in each room's finish */}
      {rooms.flatMap((r) => r.cells.map(([cx, cz]) => {
        const map = tex[r.meta.floor] ?? tex.wood;
        const m = map.clone(); m.needsUpdate = true; m.repeat.set(step / TEX_M, step / TEX_M); m.offset.set((cx * step) / TEX_M, (cz * step) / TEX_M);
        return (
          <mesh key={`${r.key}-${cx},${cz}`} position={[(cx + 0.5) * step - L / 2, 0.005, (cz + 0.5) * step - D / 2]} rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[step, step]} /><meshStandardMaterial map={m} roughness={0.75} />
          </mesh>
        );
      }))}
      {/* the shell's slab under it all */}
      <mesh position={[0, -0.08, 0]} receiveShadow><boxGeometry args={[L + 0.4, 0.15, D + 0.4]} /><meshStandardMaterial color="#d9d5cc" /></mesh>
      {pieces.map((p, i) => (
        <mesh key={i} position={p.p} castShadow={!p.glass} receiveShadow>
          <boxGeometry args={p.s} />
          {p.glass ? <meshPhysicalMaterial color={p.c} transparent opacity={0.35} roughness={0.05} /> : <meshStandardMaterial color={p.c} roughness={0.85} />}
        </mesh>
      ))}
      {items.map((it, i) => <Furniture key={i} it={it} L={L} D={D} />)}
      <ContactShadows position={[0, -0.16, 0]} scale={L + 6} blur={2.4} opacity={0.35} far={4} />
      <OrbitControls makeDefault target={[0, 0.6, 0]} enablePan={false} minDistance={3} maxDistance={16} maxPolarAngle={1.35} />
    </Canvas>
  );
}
