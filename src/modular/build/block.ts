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
export const ROOM_TYPES = ['Living', 'Bedroom', 'Kitchen', 'Bathroom', 'Store', 'Utility'] as const;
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
  { id: 'tile', name: 'Tile' },
  { id: 'wood', name: 'Wood' },
  { id: 'concrete', name: 'Polished concrete' },
] as const;

export interface RoomMeta { type: RoomType; colour: string; floor: string }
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
    const meta = b.rooms[key] ?? { type: i === 0 ? 'Living' : 'Bedroom', colour: WALL_COLOURS[0].id, floor: FLOORS[0].id };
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
    edit(t, (x) => ({ ...x, rooms: { ...x.rooms, [key]: { ...room.meta, ...patch } } }));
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
