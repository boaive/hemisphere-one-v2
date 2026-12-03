/**
 * The house assembled from the planner's designs: each placed shell gets its type's design inside (when the visitor
 * uses it), with the doors the house needs rather than the design's own entrance:
 *  - its one outer door on the face the assembler gives it (doorFaces), if it has one;
 *  - a doorway through every wall it shares with another shell on the same floor, so the shells open into each other;
 *  - no window in a wall another shell stands against.
 */
import { DOOR_AT, type DoorFace } from '../data/system';
import type { ShellType, Turn } from '../data/build';
import { CELL, FRONT, cells, faceSide, type Unit, type WallFace } from './model';
import { SHELL_SIZE, gridOf, isOuter, segKey, type BlockLayout, type BlocksState } from './block';

/** world point (metres from the plot corner) to a shell's own plan, the inverse of toPlot */
export function toLocal(t: ShellType, turn: number, x0: number, z0: number) {
  const { L, D } = SHELL_SIZE[t];
  return (wx: number, wz: number): [number, number] => {
    const a = wx - x0, c = wz - z0;
    switch (((turn % 4) + 4) % 4) {
      case 0: return [a, c];
      case 1: return [L - c, a];
      case 2: return [L - a, D - c];
      default: return [c, D - a];
    }
  };
}

/** the outer segment of a shell's plan under a point on its outline */
function outerSegAt(t: ShellType, b: BlockLayout, lx: number, lz: number): string | null {
  const { L, D, nx, nz, step } = gridOf(t, b); const e = 0.05;
  if (Math.abs(lz) < e || Math.abs(lz - D) < e) return segKey('h', Math.min(nx - 1, Math.max(0, Math.floor(lx / step))), Math.abs(lz) < e ? 0 : nz);
  if (Math.abs(lx) < e || Math.abs(lx - L) < e) return segKey('v', Math.abs(lx) < e ? 0 : nx, Math.min(nz - 1, Math.max(0, Math.floor(lz / step))));
  return null;
}

/** the plan's outer segment a door on face f sits in (DOOR_AT: metres from the middle, along the face) */
function faceDoorSeg(t: ShellType, b: BlockLayout, f: WallFace): string {
  const { L, D } = SHELL_SIZE[t]; const at = DOOR_AT[t][f];
  const [lx, lz] = f === 'front' ? [L / 2 + at, D] : f === 'back' ? [L / 2 + at, 0] : f === 'left' ? [0, D / 2 + at] : [L, D / 2 + at];
  return outerSegAt(t, b, lx, lz)!;
}

const cellKey = (x: number, z: number, y: number) => `${x},${z},${y}`;

export function shellLayout(u: Unit, units: readonly Unit[], doors: ReadonlyMap<number, DoorFace>, blocks: BlocksState): BlockLayout {
  const src = blocks[u.t];
  const base: BlockLayout = src.use ? src : { ...src, walls: [], doors: [], windows: {}, rooms: {}, doorSpec: {}, winStyle: {} };
  const own = new Set(cells(u).map(([x, z]) => cellKey(x, z, u.y)));
  const taken = new Map<string, number>();
  for (const o of units) for (const [x, z] of cells(o)) taken.set(cellKey(x, z, o.y), o.id);
  const local = toLocal(u.t, u.r, u.x * CELL, u.z * CELL);

  // the design's own outer doors give way to the house's
  const inner = base.doors.filter((k) => !isOuter(k, u.t, base));
  const outerDoors: string[] = [];
  const f = doors.get(u.id);
  if (f && f !== 'none') outerDoors.push(faceDoorSeg(u.t, base, f as WallFace));
  // shared walls: a doorway in each (at a point off the cell's middle, so both shells pick the same stretch), no windows
  const shared = new Set<string>();
  for (const [x, z] of cells(u)) {
    for (const s of [0, 1, 2, 3] as Turn[]) {
      const [dx, dz] = FRONT[s]; const nb = cellKey(x + dx, z + dz, u.y);
      if (own.has(nb) || !taken.has(nb)) continue;
      // the edge between the two cells, from its low end, in world metres
      const ex = dx === 1 ? (x + 1) * CELL : dx === -1 ? x * CELL : null, ez = dz === 1 ? (z + 1) * CELL : dz === -1 ? z * CELL : null;
      const along = (m: number): [number, number] => (ex !== null ? [ex, z * CELL + m] : [x * CELL + m, ez!]);
      for (let m = 0.2; m < CELL; m += 0.4) { const k = outerSegAt(u.t, base, ...local(...along(m))); if (k) shared.add(k); }
      const k = outerSegAt(u.t, base, ...local(...along(1.6))); if (k) outerDoors.push(k);
    }
  }
  const windows = Object.fromEntries(Object.entries(base.windows).filter(([k]) => !shared.has(k) && !outerDoors.includes(k)));
  const doorSpec = { ...(base.doorSpec ?? {}) };
  for (const k of outerDoors) doorSpec[k] = { type: 'single', width: 0.9 };
  return { ...base, doors: [...new Set([...inner, ...outerDoors])], windows, doorSpec };
}

/** where a shell's outer door opens to, as a world side */
export const doorSideOf = (u: Unit, f: DoorFace) => (f === 'none' ? null : faceSide(f as WallFace, u.r));
