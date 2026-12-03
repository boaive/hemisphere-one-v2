/**
 * The block: one shell's floor plan, designed before the house is built from shells (developer sketch, 2026-12-03:
 * "first we make the block, then we use that block or the default shell to form the house").
 *
 * The plan is a grid of lines at a fixed spacing (the "default space between each wall"). A wall is one grid segment
 * between two neighbouring grid points, so walls are added one by one and every layout stays buildable. The shell's
 * outer walls are fixed and carry the windows (T1-T4); partition walls can carry a door. Rooms are found from the walls:
 * the cells a person could walk between without passing a wall (a door counts as wall, it separates rooms). Each room
 * has a type, a wall colour and a floor finish.
 *
 * Local coordinates are metres: x along the shell's length (0..L), z across it (0..D), z = D being the glazed front.
 * A tiny external store (get / subscribe / actions, undo), persisted per browser, like build/store.ts.
 */
import { useSyncExternalStore } from 'react';
import type { ShellType } from '../data/build';

export const SHELL_SIZE: Record<ShellType, { L: number; D: number }> = { A: { L: 6, D: 3 }, B: { L: 3, D: 3 } };
/** grid spacings offered; 1.5 m until the client confirms the module (four positions along Shell A, as sketched) */
export const STEPS = [0.5, 0.75, 1, 1.5] as const;
export const DEFAULT_STEP = 1.5;

export type WinType = 'T1' | 'T2' | 'T3' | 'T4';
export const WINDOWS: WinType[] = ['T1', 'T2', 'T3', 'T4'];
export const ROOM_TYPES = ['Living', 'Bedroom', 'Kitchen', 'Dining', 'Bathroom', 'Store', 'Utility'] as const;
export type RoomType = (typeof ROOM_TYPES)[number];
export const WALL_COLOURS = [
  { id: 'chalk', name: 'Chalk', hex: '#f1ede4' },
  { id: 'sand', name: 'Sand', hex: '#e3d4ba' },
  { id: 'sage', name: 'Sage', hex: '#b8c3ab' },
  { id: 'clay', name: 'Clay', hex: '#cf9a78' },
  { id: 'mist', name: 'Mist', hex: '#bccbd2' },
  { id: 'slate', name: 'Slate', hex: '#7d8c94' },
] as const;
export const FLOORS = [
  { id: 'wood', name: 'Wood' },
  { id: 'tile', name: 'Tile' },
  { id: 'concrete', name: 'Polished concrete' },
] as const;

export interface RoomMeta { type: RoomType; colour: string; floor: string }
/** the floor a room gets unless chosen: wet rooms tiled, the rest timber */
export const floorFor = (t: RoomType) => (t === 'Bathroom' || t === 'Kitchen' || t === 'Utility' ? 'tile' : t === 'Store' ? 'concrete' : 'wood');
export interface BlockLayout {
  step: number;
  walls: string[];                    // interior wall segments (see segKey)
  doors: string[];                    // interior segments that carry a door (each is also a wall)
  windows: Record<string, WinType>;   // outer segments that carry a window
  rooms: Record<string, RoomMeta>;    // by room key (its first cell)
  use: boolean;                       // use this block for every shell of its type in the house
}
export interface BlocksState { A: BlockLayout; B: BlockLayout; rev: number }

const fresh = (): BlockLayout => ({ step: DEFAULT_STEP, walls: [], doors: [], windows: {}, rooms: {}, use: true });
const EMPTY: BlocksState = { A: fresh(), B: fresh(), rev: 0 };

// ---------------------------------------------------------------- grid geometry
/** grid lines across each direction */
export function gridOf(t: ShellType, step: number) {
  const { L, D } = SHELL_SIZE[t];
  return { L, D, nx: Math.round(L / step), nz: Math.round(D / step), step };
}
/** a segment: 'h,i,j' runs from point (i,j) to (i+1,j); 'v,i,j' runs from (i,j) to (i,j+1) */
export const segKey = (d: 'h' | 'v', i: number, j: number) => `${d},${i},${j}`;
export function segEnds(key: string, step: number): [number, number, number, number] {
  const [d, a, b] = key.split(','); const i = +a, j = +b;
  return d === 'h' ? [i * step, j * step, (i + 1) * step, j * step] : [i * step, j * step, i * step, (j + 1) * step];
}
export function isOuter(key: string, t: ShellType, step: number) {
  const { nx, nz } = gridOf(t, step); const [d, a, b] = key.split(',');
  return d === 'h' ? +b === 0 || +b === nz : +a === 0 || +a === nx;
}
export function allSegments(t: ShellType, step: number) {
  const { nx, nz } = gridOf(t, step); const out: string[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) out.push(segKey('h', i, j));
  for (let i = 0; i <= nx; i++) for (let j = 0; j < nz; j++) out.push(segKey('v', i, j));
  return out;
}

export interface Room { key: string; cells: [number, number][]; area: number; meta: RoomMeta; centre: [number, number]; box: [number, number, number, number] }
/** rooms: flood fill over the grid cells, walls (and doors) separate them */
export function roomsOf(t: ShellType, b: BlockLayout): Room[] {
  const { nx, nz, step } = gridOf(t, b.step);
  const wall = new Set(b.walls);
  const seen = new Set<string>(); const rooms: Room[] = [];
  for (let cj = 0; cj < nz; cj++) for (let ci = 0; ci < nx; ci++) {
    const k0 = `${ci},${cj}`; if (seen.has(k0)) continue;
    const cells: [number, number][] = []; const stack: [number, number][] = [[ci, cj]]; seen.add(k0);
    while (stack.length) {
      const [x, z] = stack.pop()!; cells.push([x, z]);
      const nb: [number, number, string][] = [
        [x + 1, z, segKey('v', x + 1, z)], [x - 1, z, segKey('v', x, z)], [x, z + 1, segKey('h', x, z + 1)], [x, z - 1, segKey('h', x, z)],
      ];
      for (const [qx, qz, between] of nb) {
        if (qx < 0 || qz < 0 || qx >= nx || qz >= nz || wall.has(between)) continue;
        const k = `${qx},${qz}`; if (seen.has(k)) continue; seen.add(k); stack.push([qx, qz]);
      }
    }
    cells.sort((p, q) => p[1] - q[1] || p[0] - q[0]);
    const key = `${cells[0][0]},${cells[0][1]}`;
    const xs = cells.map((c) => c[0]), zs = cells.map((c) => c[1]);
    const box: [number, number, number, number] = [Math.min(...xs) * step, Math.min(...zs) * step, (Math.max(...xs) + 1) * step, (Math.max(...zs) + 1) * step];
    const cx = cells.reduce((s, c) => s + c[0] + 0.5, 0) / cells.length * step, cz = cells.reduce((s, c) => s + c[1] + 0.5, 0) / cells.length * step;
    const i = rooms.length;
    const t0: RoomType = i === 0 ? 'Living' : 'Bedroom';
    const meta = b.rooms[key] ?? { type: t0, colour: WALL_COLOURS[0].id, floor: floorFor(t0) };
    rooms.push({ key, cells, area: cells.length * step * step, meta, centre: [cx, cz], box });
  }
  return rooms;
}
export const colourHex = (id: string) => WALL_COLOURS.find((c) => c.id === id)?.hex ?? WALL_COLOURS[0].hex;

/** a block drawn in plan space for one placed shell: local (x along L, z across D, z = D the front) turned like the unit */
export function toPlot(t: ShellType, turn: number, x0: number, z0: number) {
  const { L, D } = SHELL_SIZE[t];
  return (lx: number, lz: number): [number, number] => {
    switch (((turn % 4) + 4) % 4) {
      case 0: return [x0 + lx, z0 + lz];
      case 1: return [x0 + lz, z0 + (L - lx)];
      case 2: return [x0 + (L - lx), z0 + (D - lz)];
      default: return [x0 + (D - lz), z0 + lx];
    }
  };
}

// ---------------------------------------------------------------- the store
const KEY = 'h1.modular.blocks/v1';
let state: BlocksState = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();
const past: BlocksState[] = [];

function load() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (j && j.A && j.B) state = { A: { ...fresh(), ...j.A }, B: { ...fresh(), ...j.B }, rev: 0 };
  } catch { /* a broken save starts afresh */ }
}
function set(next: BlocksState, undoable = true) {
  if (undoable) { past.push(state); if (past.length > 60) past.shift(); }
  state = { ...next, rev: state.rev + 1 };
  try { localStorage.setItem(KEY, JSON.stringify({ A: state.A, B: state.B })); } catch { /* private mode */ }
  listeners.forEach((l) => l());
}
const edit = (t: ShellType, f: (b: BlockLayout) => BlockLayout, undoable = true) => set({ ...state, [t]: f(state[t]) }, undoable);
const toggle = (list: string[], k: string, on?: boolean) => {
  const has = list.includes(k); const want = on ?? !has;
  return want === has ? list : want ? [...list, k] : list.filter((x) => x !== k);
};

export const blocks = {
  get: () => { load(); return state; },
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
  /** add or remove one wall (interior segments only); removing a wall also removes its door */
  setWall(t: ShellType, key: string, on?: boolean) {
    load(); const b = state[t]; if (isOuter(key, t, b.step)) return;
    const walls = toggle(b.walls, key, on); if (walls === b.walls) return;
    edit(t, (x) => ({ ...x, walls, doors: walls.includes(key) ? x.doors : x.doors.filter((d) => d !== key) }));
  },
  /** a door in a partition: only on a wall */
  toggleDoor(t: ShellType, key: string) {
    load(); const b = state[t]; if (!b.walls.includes(key)) return;
    edit(t, (x) => ({ ...x, doors: toggle(x.doors, key) }));
  },
  /** windows on the outer walls: none -> T1 -> T2 -> T3 -> T4 -> none */
  cycleWindow(t: ShellType, key: string) {
    load(); const b = state[t]; if (!isOuter(key, t, b.step)) return;
    const cur = b.windows[key]; const next = cur ? WINDOWS[WINDOWS.indexOf(cur) + 1] : 'T1';
    const windows = { ...b.windows }; if (next) windows[key] = next; else delete windows[key];
    edit(t, (x) => ({ ...x, windows }));
  },
  setRoom(t: ShellType, key: string, patch: Partial<RoomMeta>) {
    load(); const room = roomsOf(t, state[t]).find((r) => r.key === key); if (!room) return;
    const next = { ...room.meta, ...patch };
    if (patch.type && !patch.floor && room.meta.floor === floorFor(room.meta.type)) next.floor = floorFor(patch.type);
    edit(t, (x) => ({ ...x, rooms: { ...x.rooms, [key]: next } }));
  },
  /** a new grid spacing starts the plan afresh (walls live on the old grid) */
  setStep(t: ShellType, step: number) { load(); edit(t, () => ({ ...fresh(), step, use: state[t].use })); },
  setUse(t: ShellType, use: boolean) { load(); edit(t, (x) => ({ ...x, use }), false); },
  clear(t: ShellType) { load(); edit(t, (x) => ({ ...fresh(), step: x.step, use: x.use })); },
  undo() { const p = past.pop(); if (p) set({ ...p }, false); },
  canUndo: () => past.length > 0,
};

export function useBlocks<T>(select: (s: BlocksState) => T): T {
  return useSyncExternalStore(blocks.subscribe, () => select(blocks.get()), () => select(EMPTY));
}

// ---------------------------------------------------------------- shared by the 2D plan and the 3D view
/** which room each grid cell belongs to */
export function cellRooms(rooms: Room[]) {
  const m = new Map<string, Room>();
  for (const r of rooms) for (const [x, z] of r.cells) m.set(`${x},${z}`, r);
  return m;
}
/** the two cells either side of a segment ('h': above / below, 'v': left / right); null outside the shell */
export function segSides(key: string, t: ShellType, step: number): [string | null, string | null] {
  const { nx, nz } = gridOf(t, step); const [d, a, b] = key.split(','); const i = +a, j = +b;
  const cell = (x: number, z: number) => (x < 0 || z < 0 || x >= nx || z >= nz ? null : `${x},${z}`);
  return d === 'h' ? [cell(i, j - 1), cell(i, j)] : [cell(i - 1, j), cell(i, j)];
}

/** a piece of furniture or a fixture, in the block's local metres: centre, size, turn (degrees) */
export type Kind = 'bed' | 'sidetable' | 'wardrobe' | 'sofa' | 'sofaL' | 'rug' | 'coffee' | 'tv' | 'table' | 'chair' | 'counter' | 'sink' | 'hob' | 'fridge'
  | 'wc' | 'basin' | 'shower' | 'shelf' | 'plant' | 'desk';
export interface Item { k: Kind; x: number; z: number; w: number; d: number; r: number }

/** the largest rectangle of whole cells inside a room, so an L-shaped room keeps its furniture inside its walls */
function fitBox(room: Room): [number, number, number, number] {
  const step = Math.sqrt(room.area / room.cells.length);
  const has = new Set(room.cells.map(([x, z]) => `${x},${z}`));
  const xs = room.cells.map((c) => c[0]), zs = room.cells.map((c) => c[1]);
  const [ax, bx, az, bz] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  let best: [number, number, number, number] = room.box; let bestA = 0;
  for (let x0 = ax; x0 <= bx; x0++) for (let x1 = x0; x1 <= bx; x1++) for (let z0 = az; z0 <= bz; z0++) for (let z1 = z0; z1 <= bz; z1++) {
    const a = (x1 - x0 + 1) * (z1 - z0 + 1); if (a <= bestA) continue;
    let full = true;
    for (let x = x0; x <= x1 && full; x++) for (let z = z0; z <= z1 && full; z++) if (!has.has(`${x},${z}`)) full = false;
    if (full) { bestA = a; best = [x0 * step, z0 * step, (x1 + 1) * step, (z1 + 1) * step]; }
  }
  return best;
}

/** what a room holds, placed in its largest rectangle: the head of a bed and the counters against the back wall (z0) */
export function furnish(room: Room): Item[] {
  const [x0, z0, x1, z1] = fitBox(room); const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const it: Item[] = []; const add = (k: Kind, x: number, z: number, iw: number, id: number, r = 0) => it.push({ k, x, z, w: iw, d: id, r });
  switch (room.meta.type) {
    case 'Bedroom': {
      if (w < 1.4 || d < 2.1) break;
      const bw = w >= 2.6 ? 1.6 : 0.95, bx = w >= 3.6 ? x0 + 0.75 + bw / 2 + 0.55 : cx;
      add('bed', bx, z0 + 1.05, bw, 2.0);
      if (w >= 2.6) { add('sidetable', bx - bw / 2 - 0.3, z0 + 0.25, 0.42, 0.4); add('sidetable', bx + bw / 2 + 0.3, z0 + 0.25, 0.42, 0.4); }
      if (w >= 3.6) add('wardrobe', x0 + 0.33, cz, 0.6, Math.min(d - 0.4, 1.8));
      else if (d >= 3.2) add('wardrobe', cx, z1 - 0.33, Math.min(w - 0.4, 1.6), 0.6);
      if (w >= 2.4 && d >= 2.9) add('plant', x1 - 0.3, z1 - 0.3, 0.4, 0.4);
      break;
    }
    case 'Living': {
      if (w < 2 || d < 2) break;
      const L = w >= 3 && d >= 2.6;
      if (L) add('sofaL', x0 + 1.05, cz + 0.1, 1.9, Math.min(2.2, d - 0.5));
      else add('sofa', cx, z0 + 0.48, Math.min(2.1, w - 0.4), 0.85);
      add('rug', L ? x0 + 2.0 : cx, L ? cz + 0.1 : z0 + 1.55, 1.5, 1.1);
      add('coffee', L ? x0 + 2.0 : cx, L ? cz + 0.1 : z0 + 1.55, 0.9, 0.5);
      if (L) add('tv', x1 - 0.25, cz + 0.1, 0.4, 1.5, 0);
      add('plant', x0 + 0.32, z0 + 0.32, 0.45, 0.45);
      break;
    }
    case 'Dining': {
      if (w < 1.8 || d < 1.8) break;
      const tw = Math.min(1.8, w - 1.2), td = Math.min(0.95, d - 1.1);
      add('table', cx, cz, tw, td);
      const n = tw > 1.3 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const x = cx - tw / 2 + (tw / (n + 1)) * (k + 1);
        add('chair', x, cz - td / 2 - 0.28, 0.45, 0.45, 0); add('chair', x, cz + td / 2 + 0.28, 0.45, 0.45, 180);
      }
      if (w >= 2.6) { add('chair', cx - tw / 2 - 0.3, cz, 0.45, 0.45, 90); add('chair', cx + tw / 2 + 0.3, cz, 0.45, 0.45, 270); }
      break;
    }
    case 'Kitchen': {
      if (w < 1.2 || d < 1.2) break;
      add('counter', cx, z0 + 0.3, w - 0.04, 0.6);
      if (d >= 2.2) add('counter', x0 + 0.3, z0 + 0.6 + (d - 0.64) / 2, 0.6, d - 0.64);
      add('sink', x0 + Math.min(w * 0.35, 1.2), z0 + 0.3, 0.5, 0.4);
      add('hob', x0 + Math.min(w * 0.68, 2.2), z0 + 0.3, 0.55, 0.45);
      if (w >= 2) add('fridge', x1 - 0.38, z1 - 0.38, 0.68, 0.68);
      break;
    }
    case 'Bathroom': {
      if (w < 0.9 || d < 0.9) break;
      add('wc', x0 + 0.28, z0 + 0.34, 0.4, 0.62);
      add('basin', x1 - 0.32, z0 + 0.24, 0.5, 0.42);
      if (w >= 1.4 && d >= 1.4) add('shower', x1 - 0.46, z1 - 0.46, 0.86, 0.86);
      break;
    }
    case 'Store': case 'Utility': {
      add('shelf', cx, z0 + 0.22, Math.max(0.5, w - 0.2), 0.4);
      if (d >= 1.5) add('shelf', x0 + 0.22, cz + 0.2, 0.4, Math.max(0.5, d - 0.7));
      if (room.meta.type === 'Utility' && w >= 1.2) add('desk', x1 - 0.5, z1 - 0.35, 0.9, 0.55);
      break;
    }
  }
  return it;
}
