/**
 * Walk through the whole assembled house: every placed shell built with its type's design from the planner,
 * the shells joined by doorways, one floor at a time (floor buttons take you up or down; the stairs are outside).
 * Same controls as the planner's walk (walk.tsx).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useBlocks, gridOf, roomsOf } from '../../build/block';
import { CELL, STOREY, baseOf, cells, doorFaces, doorSpot, floorName, placeOf, type WallFace } from '../../build/model';
import { shellLayout } from '../../build/houseLayout';
import { FRONT } from '../../build/model';
import type { BuildState } from '../../build/store';
import { BlockBody, blockersOf } from './Block3D';
import { Joystick, type WalkInput } from './stick';
import { Walker, type Blocker, type WalkStart } from './walk';

const SLAB = 0.2;

/** after a few drawn frames the house is on screen: the loading note can go */
function Drawn({ onDrawn }: { onDrawn: () => void }) {
  const n = useRef(0);
  useFrame(() => { if (++n.current === 3) onDrawn(); });
  return null;
}

export default function HouseWalk({ state, onClose }: { state: BuildState; onClose: () => void }) {
  const blocks = useBlocks((s) => s);
  const units = state.units;
  const base = baseOf(state.foundation);
  const floors = units.length ? Math.max(...units.map((u) => u.y)) + 1 : 1;
  const [floor, setFloor] = useState(0);
  const [drawn, setDrawn] = useState(false);
  const input = useRef<WalkInput>({ x: 0, y: 0 });
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); onClose(); } };
    addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true);
  }, [onClose]);

  const doors = useMemo(() => doorFaces(units), [units]);
  const shells = useMemo(() => units.map((u) => {
    const b = shellLayout(u, units, doors, blocks);
    const [cx, by, cz, ry] = placeOf(u, base);
    return { u, b, cx, by, cz, ry };
  }), [units, doors, blocks, base]);

  // what stops you on this floor: the walls of its shells, turned into place; upstairs, the floor's edge too
  const blockers = useMemo(() => {
    const out: Blocker[] = [];
    for (const s of shells) {
      if (s.u.y !== floor) continue;
      const cos = Math.cos(s.ry), sin = Math.sin(s.ry);
      const w = (x: number, z: number) => [s.cx + x * cos + z * sin, s.cz - x * sin + z * cos];
      for (const [x1, z1, x2, z2, h] of blockersOf(s.u.t, s.b)) out.push([...w(x1, z1), ...w(x2, z2), h] as Blocker);
    }
    if (floor > 0) {
      const here = new Set(units.filter((u) => u.y === floor).flatMap((u) => cells(u).map(([x, z]) => `${x},${z}`)));
      for (const k of here) {
        const [x, z] = k.split(',').map(Number);
        if (!here.has(`${x},${z - 1}`)) out.push([x * CELL, z * CELL, (x + 1) * CELL, z * CELL, 0.1]);
        if (!here.has(`${x},${z + 1}`)) out.push([x * CELL, (z + 1) * CELL, (x + 1) * CELL, (z + 1) * CELL, 0.1]);
        if (!here.has(`${x - 1},${z}`)) out.push([x * CELL, z * CELL, x * CELL, (z + 1) * CELL, 0.1]);
        if (!here.has(`${x + 1},${z}`)) out.push([(x + 1) * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL, 0.1]);
      }
    }
    return out;
  }, [shells, floor, units]);

  // the ground floor starts outside the main door, looking at it; an upper floor in its first shell's biggest room
  const start = useMemo((): WalkStart => {
    const floorY = base + floor * STOREY;
    const mine = shells.filter((s) => s.u.y === floor);
    if (floor === 0) {
      for (const s of mine) {
        const f = doors.get(s.u.id); if (!f || f === 'none') continue;
        const d = doorSpot(s.u, f as WallFace, base); const [ox, oz] = FRONT[d.side];
        return { x: d.x + ox * 2.2, z: d.z + oz * 2.2, yaw: Math.atan2(ox, oz), y: floorY };
      }
    }
    const s = mine[0]; if (!s) return { x: 0, z: 0, yaw: 0, y: floorY };
    const { L, D } = gridOf(s.u.t, s.b); const r = roomsOf(s.u.t, s.b).sort((p, q) => q.area - p.area)[0];
    const lx = (r ? r.centre[0] : L / 2) - L / 2, lz = (r ? r.centre[1] : D / 2) - D / 2;
    const cos = Math.cos(s.ry), sin = Math.sin(s.ry);
    return { x: s.cx + lx * cos + lz * sin, z: s.cz - lx * sin + lz * cos, yaw: s.ry, y: floorY };
  }, [shells, floor, doors, base]);

  const W = state.plot.x * CELL, Dp = state.plot.z * CELL;
  const bounds: [number, number, number, number] = [-5, -5, W + 5, Dp + 5];

  return (
    <div className="hwalk" role="dialog" aria-label="Walk through your house">
      <Canvas shadows dpr={[1, 2]} camera={{ position: [W / 2, 2, Dp + 6], fov: 68, near: 0.05 }} gl={{ antialias: true }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.AgXToneMapping; }}>
        <color attach="background" args={['#dfe7ea']} />
        <hemisphereLight args={['#fffaf0', '#cfc6b6', 1.15]} />
        <directionalLight position={[W * 0.3 + 8, 14, Dp * 0.6 + 10]} intensity={2.1} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}
          shadow-camera-left={-30} shadow-camera-right={30} shadow-camera-top={30} shadow-camera-bottom={-30} />
        <mesh position={[W / 2, 0, Dp / 2]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[W + 30, Dp + 30]} /><meshStandardMaterial color="#b9b39f" roughness={1} />
        </mesh>
        {shells.map((s) => {
          const [sx, sz] = s.u.t === 'A' ? [6, 3] : [3, 3];
          // the slab under each shell is its floor, and the ceiling of the shell below
          return (
            <group key={s.u.id} position={[s.cx, s.by, s.cz]} rotation-y={s.ry}>
              <mesh position={[0, -SLAB / 2, 0]} receiveShadow castShadow><boxGeometry args={[sx + 0.2, SLAB, sz + 0.2]} /><meshStandardMaterial color="#d9d5cc" /></mesh>
              {s.u.y === 0 && <mesh position={[0, -(s.by + SLAB) / 2, 0]}><boxGeometry args={[sx + 0.1, Math.max(0.01, s.by - SLAB), sz + 0.1]} /><meshStandardMaterial color="#9a958a" /></mesh>}
              <BlockBody t={s.u.t} b={s.b} H={2.7} />
            </group>
          );
        })}
        <Walker blockers={blockers} start={start} bounds={bounds} input={input} floorY={base + floor * STOREY} />
        <Drawn onDrawn={() => setDrawn(true)} />
      </Canvas>
      {!drawn && <div className="hwalk__wait"><p className="blk__loading3d" role="status"><span className="blk__spin" aria-hidden="true" />Building your house in 3D. This can take a few seconds…</p></div>}
      <div className="hwalk__bar">
        <strong>Walk through your house</strong>
        {floors > 1 && (
          <div className="hwalk__floors" role="tablist" aria-label="Floor">
            {Array.from({ length: floors }, (_, i) => (
              <button key={i} role="tab" aria-selected={floor === i} className={floor === i ? 'is-on' : ''} onClick={() => setFloor(i)}>{floorName(i)}</button>
            ))}
          </div>
        )}
        <button className="hwalk__close" onClick={onClose}>Close</button>
      </div>
      <p className="hwalk__hint"><span className="walk__keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows to walk · drag to look · <kbd>Shift</kbd> to hurry · <kbd>Esc</kbd> to close</span><span className="walk__touch">Use the stick to walk · drag to look</span></p>
      <Joystick input={input} />
    </div>
  );
}
