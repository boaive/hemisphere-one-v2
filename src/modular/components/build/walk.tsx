/**
 * First-person walking, shared by the block planner and the house assembler.
 * Keys: W A S D or the arrows to move, Shift to hurry, Q / E to turn; drag to look. On a phone: the on-screen joystick, drag to look.
 * Walls stop you: each blocker is a line with a thickness, and the walker is a circle pushed back out of it.
 */
import { useEffect, useRef, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { WalkInput } from './stick';
export type { WalkInput } from './stick';

/** a wall stretch in scene coordinates: from (x1, z1) to (x2, z2), half as thick as the wall; y0/y1 the floor it stands on */
export type Blocker = [number, number, number, number, number];
export interface WalkStart { x: number; z: number; yaw: number; y?: number }

/** walkers open now, the newest last: only the newest takes the keys (the planner's walk can still be on further up the page) */
const walkers: object[] = [];
const EYE = 1.6, R = 0.22, WALK = 1.5, RUN = 3, TURN = 1.8;

/** pushes p out of every blocker it overlaps (a few passes, so corners settle) */
export function collide(p: THREE.Vector3, blockers: Blocker[]) {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const [x1, z1, x2, z2, h] of blockers) {
      const dx = x2 - x1, dz = z2 - z1; const l2 = dx * dx + dz * dz;
      const t = l2 ? Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.z - z1) * dz) / l2)) : 0;
      const cx = x1 + dx * t, cz = z1 + dz * t; const ex = p.x - cx, ez = p.z - cz; const d = Math.hypot(ex, ez); const need = R + h;
      if (d < need) {
        if (d > 1e-6) { p.x = cx + (ex / d) * need; p.z = cz + (ez / d) * need; }
        else { const nx = -dz, nz = dx; const nl = Math.hypot(nx, nz) || 1; p.x = cx + (nx / nl) * need; p.z = cz + (nz / nl) * need; }
        moved = true;
      }
    }
    if (!moved) break;
  }
}

export function Walker({ blockers, start, bounds, input, floorY = 0 }: {
  blockers: Blocker[]; start: WalkStart; bounds: [number, number, number, number]; input: MutableRefObject<WalkInput>; floorY?: number;
}) {
  const { camera, gl } = useThree();
  const pos = useRef(new THREE.Vector3(start.x, (start.y ?? floorY) + EYE, start.z));
  const look = useRef({ yaw: start.yaw, pitch: -0.04 });
  const keys = useRef(new Set<string>());

  // take over the camera; give it back as it was when we stop
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const was = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov };
    cam.fov = 68; cam.updateProjectionMatrix();
    return () => { cam.position.copy(was.p); cam.quaternion.copy(was.q); cam.fov = was.fov; cam.updateProjectionMatrix(); };
  }, [camera]);
  // a new start (another floor, another plan) moves you there
  useEffect(() => { pos.current.set(start.x, (start.y ?? floorY) + EYE, start.z); look.current.yaw = start.yaw; }, [start.x, start.z, start.yaw, start.y, floorY]);

  useEffect(() => {
    const me = {}; walkers.push(me);
    const MOVE = ['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'];
    const kd = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, select, textarea')) return;
      if (walkers[walkers.length - 1] !== me) return;
      const k = e.key.toLowerCase(); if (!MOVE.includes(k)) return;
      e.preventDefault(); e.stopImmediatePropagation(); keys.current.add(k);
    };
    const ku = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => keys.current.clear();
    // drag anywhere on the view to look around
    const el = gl.domElement; let drag: { x: number; y: number; id: number } | null = null;
    const pd = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; el.setPointerCapture?.(e.pointerId); };
    const pm = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const s = e.pointerType === 'touch' ? 0.006 : 0.0045;
      look.current.yaw -= (e.clientX - drag.x) * s;
      look.current.pitch = Math.max(-1.2, Math.min(1.2, look.current.pitch - (e.clientY - drag.y) * s));
      drag.x = e.clientX; drag.y = e.clientY;
    };
    const pu = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) drag = null; };
    addEventListener('keydown', kd, true); addEventListener('keyup', ku, true); addEventListener('blur', blur);
    el.addEventListener('pointerdown', pd); el.addEventListener('pointermove', pm); el.addEventListener('pointerup', pu); el.addEventListener('pointercancel', pu);
    el.style.cursor = 'grab'; el.style.touchAction = 'none';
    return () => {
      walkers.splice(walkers.indexOf(me), 1); keys.current.clear();
      removeEventListener('keydown', kd, true); removeEventListener('keyup', ku, true); removeEventListener('blur', blur);
      el.removeEventListener('pointerdown', pd); el.removeEventListener('pointermove', pm); el.removeEventListener('pointerup', pu); el.removeEventListener('pointercancel', pu);
      el.style.cursor = '';
    };
  }, [gl]);

  const fwd = new THREE.Vector3(), side = new THREE.Vector3(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05); const k = keys.current; const L = look.current;
    if (k.has('q')) L.yaw += TURN * dt; if (k.has('e')) L.yaw -= TURN * dt;
    let f = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
    let s = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0);
    // the arrows turn as well as step, like a game on a laptop without a mouse
    if (k.has('arrowleft')) L.yaw += TURN * dt; if (k.has('arrowright')) L.yaw -= TURN * dt;
    f += -input.current.y; s += input.current.x;
    const n = Math.hypot(f, s); if (n > 1) { f /= n; s /= n; }
    const v = (k.has('shift') ? RUN : WALK) * dt;
    fwd.set(-Math.sin(L.yaw), 0, -Math.cos(L.yaw)); side.set(Math.cos(L.yaw), 0, -Math.sin(L.yaw));
    const p = pos.current;
    // move in small steps so a quick stride never jumps a wall
    const steps = Math.max(1, Math.ceil((v * Math.max(Math.abs(f), Math.abs(s))) / 0.08));
    for (let i = 0; i < steps; i++) {
      p.addScaledVector(fwd, (f * v) / steps).addScaledVector(side, (s * v) / steps);
      collide(p, blockers);
    }
    p.x = Math.max(bounds[0], Math.min(bounds[2], p.x)); p.z = Math.max(bounds[1], Math.min(bounds[3], p.z));
    p.y = floorY + EYE;
    camera.position.copy(p);
    eul.set(L.pitch, L.yaw, 0); camera.quaternion.setFromEuler(eul);
  });
  return null;
}

