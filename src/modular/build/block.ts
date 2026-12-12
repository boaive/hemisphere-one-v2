/**
 * The block: a floor plan drawn on grid lines, designed before the house is assembled (developer sketch, 2026-12-03:
 * "first we make the block, then we use that block or the default shell to form the house"; 2026-12-03 later: "first
 * we must build the walls, with a default size a usual house would be, and the user can edit the sizes").
 *
 * Three plans: the House (its own size, opening on a ready one-bedroom layout) and one per shell (Shell A 6 x 3 m,
 * Shell B 3 x 3 m, fixed sizes). A wall is one grid segment between two neighbouring grid points, so walls are added
 * one by one and every layout stays buildable; a straight partition from junction to junction can be moved as one
 * (dragged, or a distance typed), and the walls that end on it stretch to follow. The outer walls are fixed and carry
 * the windows; partitions carry the doors. Rooms are found from the walls: the cells a person could walk between
 * without passing a wall. Each room has a type, a wall finish and colour, and a floor.
 *
 * Local coordinates are metres: x along the plan's length (0..L), z across it (0..D), z = D being the front.
 * A tiny external store (get / subscribe / actions, undo), persisted per browser, like build/store.ts.
 */
import { useSyncExternalStore } from 'react';
import type { ShellType } from '../data/build';

export type PlanId = 'H' | ShellType;
export const SHELL_SIZE: Record<ShellType, { L: number; D: number }> = { A: { L: 6, D: 3 }, B: { L: 3, D: 3 } };
/** the house plan opens at a usual one-bedroom size; its size can be changed within these limits */
export const HOUSE_SIZE = { L: 12, D: 9, min: 3, maxL: 18, maxD: 12 };
/** grid spacings offered */
export const STEPS = [0.25, 0.5, 0.75, 1, 1.5] as const;
export const DEFAULT_STEP = 1.5;   // shells: four positions along Shell A, as sketched
export const HOUSE_STEP = 0.5;

export type WinType = 'T1' | 'T2' | 'T3' | 'T4';
export const WINDOWS: WinType[] = ['T1', 'T2', 'T3', 'T4'];
/** window widths in metres; placeholders until the client gives the T1-T4 sizes */
export const WIN_W: Record<WinType, number> = { T1: 0.6, T2: 0.9, T3: 1.2, T4: 1.5 };
export const DOOR_W = 0.9;
/** window styles: how the sash opens (drawn in the plan and in 3D) */
export type WinStyle = 'casement' | 'sliding' | 'fixed' | 'louvre';
export const WIN_STYLES: { id: WinStyle; name: string }[] = [
  { id: 'casement', name: 'Casement' }, { id: 'sliding', name: 'Sliding' }, { id: 'fixed', name: 'Fixed' }, { id: 'louvre', name: 'Louvre' },
];
/** door types and the clear widths each comes in (metres) */
export type DoorType = 'single' | 'double' | 'sliding' | 'pocket';
export const DOOR_TYPES: { id: DoorType; name: string; widths: number[] }[] = [
  { id: 'single', name: 'Single swing', widths: [0.75, 0.8, 0.9, 1.0] },
  { id: 'double', name: 'Double swing', widths: [1.2, 1.5, 1.8] },
  { id: 'sliding', name: 'Sliding', widths: [0.9, 1.2, 1.5, 1.8] },
  { id: 'pocket', name: 'Pocket', widths: [0.75, 0.8, 0.9] },
];
/** a door: its type, clear width, the side it swings into (+1: towards larger z or x), the end its hinge is at, and whether it is shown open */
export interface DoorSpec { type: DoorType; width: number; side: 1 | -1; hinge: 0 | 1; open: boolean }
/** the space a person needs to step through a door that does not swing, either side */
export const WALKWAY = 0.6;

export const ROOM_TYPES = ['Living', 'Bedroom', 'Kitchen', 'Dining', 'Bathroom', 'Hall', 'Store', 'Utility'] as const;
export type RoomType = (typeof ROOM_TYPES)[number];
export const WALL_COLOURS = [
  { id: 'white', name: 'White', hex: '#f6f5f1' },
  { id: 'chalk', name: 'Chalk', hex: '#ece6da' },
  { id: 'sand', name: 'Sand', hex: '#e3d4ba' },
  { id: 'sage', name: 'Sage', hex: '#b8c3ab' },
  { id: 'clay', name: 'Clay', hex: '#cf9a78' },
  { id: 'mist', name: 'Mist', hex: '#bccbd2' },
  { id: 'slate', name: 'Slate', hex: '#7d8c94' },
  { id: 'charcoal', name: 'Charcoal', hex: '#4b5154' },
] as const;
export const WALL_FINISHES = [
  { id: 'paint', name: 'Paint' },
  { id: 'plaster', name: 'Lime plaster' },
  { id: 'brick', name: 'Exposed brick' },
  { id: 'panel', name: 'Wood panelling' },
  { id: 'stone', name: 'Stone cladding' },
] as const;
export const FLOORS = [
  { id: 'wood', name: 'Wood planks' },
  { id: 'herringbone', name: 'Herringbone' },
  { id: 'tile', name: 'Porcelain tile' },
  { id: 'mosaic', name: 'Mosaic' },
  { id: 'marble', name: 'Marble' },
  { id: 'terrazzo', name: 'Terrazzo' },
  { id: 'concrete', name: 'Polished concrete' },
] as const;

export interface RoomMeta { type: RoomType; colour: string; floor: string; finish: string; kit?: RoomKit }
/** the furniture a room is given: a style, the sizes of its main pieces, pieces left out and pieces added */
/** at: pieces the visitor moved, by piece id (kind:n): where they stand (plan metres) and their turn in degrees */
export interface RoomKit { style?: string; bed?: BedSize; sofa?: SofaSize; table?: TableSize; omit?: Kind[]; extra?: Kind[]; at?: Record<string, [number, number, number]> }
export type BedSize = 'single' | 'double' | 'queen' | 'king';
export type SofaSize = '2' | '3' | 'L';
export type TableSize = '4' | '6';
export const BED_SIZES: { id: BedSize; name: string; w: number }[] = [
  { id: 'single', name: 'Single 0.9 m', w: 0.9 }, { id: 'double', name: 'Double 1.4 m', w: 1.4 }, { id: 'queen', name: 'Queen 1.6 m', w: 1.6 }, { id: 'king', name: 'King 1.8 m', w: 1.8 },
];
export const SOFA_SIZES: { id: SofaSize; name: string }[] = [{ id: '2', name: '2-seater' }, { id: '3', name: '3-seater' }, { id: 'L', name: 'Corner' }];
export const TABLE_SIZES: { id: TableSize; name: string }[] = [{ id: '4', name: 'Seats 4' }, { id: '6', name: 'Seats 6' }];
/** furniture styles: the timber, fabric and accent colours the pieces are made in */
export interface FurnStyle { id: string; name: string; wood: string; woodDark: string; fabric: string; fabricDark: string; accent: string; rug: string; metal: string; top: string }
export const FURN_STYLES: FurnStyle[] = [
  { id: 'walnut', name: 'Walnut & olive', wood: '#6f4f31', woodDark: '#5c4129', fabric: '#8a5a2b', fabricDark: '#7a4e24', accent: '#8cc63f', rug: '#7cb342', metal: '#9a9a96', top: '#e7e6e2' },
  { id: 'oak', name: 'Light oak & linen', wood: '#c9a374', woodDark: '#b08a5c', fabric: '#d9cdb8', fabricDark: '#c7b9a0', accent: '#c98b6b', rug: '#d8c7a8', metal: '#b9b5ad', top: '#efe9dd' },
  { id: 'nordic', name: 'Nordic white', wood: '#e8e2d6', woodDark: '#d8d0c0', fabric: '#b9bec2', fabricDark: '#a3a9ae', accent: '#9fb4c7', rug: '#dfe3e6', metal: '#f4f4f2', top: '#f6f5f2' },
  { id: 'industrial', name: 'Industrial', wood: '#4a3a2c', woodDark: '#2d2925', fabric: '#7a4a2a', fabricDark: '#5e381f', accent: '#3d4449', rug: '#6b6e70', metal: '#2b2d2f', top: '#3a3c3e' },
];
export const furnStyle = (id?: string) => FURN_STYLES.find((f) => f.id === id) ?? FURN_STYLES[0];
/** pieces that can be added to any room, with the size each comes in */
export const EXTRAS: { k: Kind; name: string; w: number; d: number }[] = [
  { k: 'desk', name: 'Desk', w: 1.1, d: 0.55 }, { k: 'shelf', name: 'Bookshelf', w: 0.9, d: 0.35 }, { k: 'wardrobe', name: 'Wardrobe', w: 1.2, d: 0.6 },
  { k: 'chair', name: 'Chair', w: 0.45, d: 0.45 }, { k: 'sidetable', name: 'Side table', w: 0.42, d: 0.4 }, { k: 'rug', name: 'Rug', w: 1.6, d: 1.1 },
  { k: 'plant', name: 'Plant', w: 0.45, d: 0.45 }, { k: 'tv', name: 'TV unit', w: 0.4, d: 1.4 }, { k: 'coffee', name: 'Coffee table', w: 0.8, d: 0.45 },
  { k: 'shower', name: 'Shower', w: 0.9, d: 0.9 }, { k: 'basin', name: 'Basin', w: 0.5, d: 0.42 },
];
/** what each piece is called, for the lists */
export const KIND_NAME: Record<Kind, string> = {
  bed: 'Bed', sidetable: 'Side table', wardrobe: 'Wardrobe', sofa: 'Sofa', sofaL: 'Corner sofa', rug: 'Rug', coffee: 'Coffee table', tv: 'TV unit',
  table: 'Dining table', chair: 'Chair', counter: 'Counter', sink: 'Sink', hob: 'Hob', fridge: 'Fridge', wc: 'WC', basin: 'Basin', shower: 'Shower',
  shelf: 'Shelf', plant: 'Plant', desk: 'Desk',
};
/** the floor a room gets unless chosen: wet rooms tiled, the rest timber */
export const floorFor = (t: RoomType) => (t === 'Bathroom' || t === 'Kitchen' || t === 'Utility' ? 'tile' : t === 'Store' ? 'concrete' : 'wood');
export interface BlockLayout {
  step: number;                       // the spacing walls are stored on (as fine as the plan needs)
  snap?: number;                      // the grid the visitor draws on (a multiple of step; default: step)
  L?: number; D?: number;             // the house plan's size (shells have fixed sizes)
  walls: string[];                    // interior wall segments (see segKey)
  doors: string[];                    // interior segments that carry a door (each is also a wall)
  windows: Record<string, WinType>;   // outer segments that carry a window
  doorSpec?: Record<string, Partial<DoorSpec>>;   // by door segment: type, width, swing side, hinge (defaults: single 0.9)
  winStyle?: Record<string, WinStyle>;            // by window segment (default casement)
  rooms: Record<string, RoomMeta>;    // by room key (its first cell)
  use: boolean;                       // shells: use this block for every shell of its type in the house
  inside?: 'ready' | 'mine';          // shells, in the assembler: our ready-made pod inside every shell, or the visitor's own design
}
/** notice: why the last change was refused (not saved) */
export interface BlocksState { H: BlockLayout; A: BlockLayout; B: BlockLayout; rev: number; notice: string; style?: string }
type Dims = Pick<BlockLayout, 'step' | 'L' | 'D'>;

/** a by-segment record with its keys moved (a key mapped to null is dropped) */
function rekey<V>(rec: Record<string, V> | undefined, f: (k: string) => string | null): Record<string, V> {
  const out: Record<string, V> = {}; for (const [k, v] of Object.entries(rec ?? {})) { const n = f(k); if (n) out[n] = v; } return out;
}
const fresh = (step = DEFAULT_STEP): BlockLayout => ({ step, walls: [], doors: [], windows: {}, rooms: {}, use: true });

// ---------------------------------------------------------------- grid geometry
export function sizeOf(t: PlanId, b: { L?: number; D?: number }) {
  return t === 'H' ? { L: b.L ?? HOUSE_SIZE.L, D: b.D ?? HOUSE_SIZE.D } : SHELL_SIZE[t];
}
/** grid lines across each direction */
export function gridOf(t: PlanId, b: Dims) {
  const { L, D } = sizeOf(t, b);
  return { L, D, nx: Math.round(L / b.step), nz: Math.round(D / b.step), step: b.step };
}
/** a segment: 'h,i,j' runs from point (i,j) to (i+1,j); 'v,i,j' runs from (i,j) to (i,j+1) */
export const segKey = (d: 'h' | 'v', i: number, j: number) => `${d},${i},${j}`;
export function segEnds(key: string, step: number): [number, number, number, number] {
  const [d, a, b] = key.split(','); const i = +a, j = +b;
  return d === 'h' ? [i * step, j * step, (i + 1) * step, j * step] : [i * step, j * step, i * step, (j + 1) * step];
}
export function isOuter(key: string, t: PlanId, b: Dims) {
  const { nx, nz } = gridOf(t, b); const [d, a, c] = key.split(',');
  return d === 'h' ? +c === 0 || +c === nz : +a === 0 || +a === nx;
}
/** whether a segment lies on the grid, and is inside it (interior) or on its edge (outer) */
function onGrid(key: string, nx: number, nz: number, outer: boolean) {
  const [d, a, c] = key.split(','); const i = +a, j = +c;
  if (d === 'h') return i >= 0 && i < nx && (outer ? j === 0 || j === nz : j > 0 && j < nz);
  return j >= 0 && j < nz && (outer ? i === 0 || i === nx : i > 0 && i < nx);
}
export function allSegments(t: PlanId, b: Dims) {
  const { nx, nz } = gridOf(t, b); const out: string[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) out.push(segKey('h', i, j));
  for (let i = 0; i <= nx; i++) for (let j = 0; j < nz; j++) out.push(segKey('v', i, j));
  return out;
}

export interface Room { key: string; cells: [number, number][]; area: number; meta: RoomMeta; centre: [number, number]; box: [number, number, number, number] }
/** rooms: flood fill over the grid cells, walls (and doors) separate them */
export function roomsOf(t: PlanId, b: BlockLayout): Room[] {
  const { nx, nz, step } = gridOf(t, b);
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
    const t0: RoomType = rooms.length === 0 ? 'Living' : 'Bedroom';
    const meta: RoomMeta = { type: t0, colour: 'white', floor: floorFor(t0), finish: 'paint', ...(b.rooms[key] as Partial<RoomMeta> | undefined) };
    rooms.push({ key, cells, area: cells.length * step * step, meta, centre: [cx, cz], box });
  }
  return rooms;
}
export const colourHex = (id: string) => WALL_COLOURS.find((c) => c.id === id)?.hex ?? WALL_COLOURS[0].hex;

/** a straight run of wall along one grid line, with its door and window openings (metres along the run) */
export interface Opening { kind: 'door' | 'window'; key: string; u0: number; u1: number; win?: WinType; door?: DoorSpec; style?: WinStyle }
export interface Run { horiz: boolean; at: number; u0: number; u1: number; outer: boolean; segs: string[]; openings: Opening[] }
/** a door's full spec, with the defaults filled in; an entrance always swings inward */
/** across an outer wall, the way into the plan: +1 from the back or left wall, -1 from the front or right */
export const inwardOf = (key: string): 1 | -1 => { const [d, a, c] = key.split(','); return (d === 'h' ? +c : +a) === 0 ? 1 : -1; };
export function doorSpecOf(t: PlanId, b: BlockLayout, key: string): DoorSpec {
  const s = b.doorSpec?.[key] ?? {}; const type = s.type ?? 'single';
  const widths = DOOR_TYPES.find((d) => d.id === type)!.widths;
  const width = s.width && widths.includes(s.width) ? s.width : type === 'single' ? 0.9 : widths[0];
  // an entrance opens inward unless set to open outward
  const side = s.side ?? (isOuter(key, t, b) ? inwardOf(key) : 1);
  return { type, width, side, hinge: s.hinge ?? 0, open: s.open ?? true };
}
/** how far a door's leaf reaches into the room it swings into (a double door: each leaf, half the width) */
export const leafOf = (d: DoorSpec, w: number) => (d.type === 'single' ? w : d.type === 'double' ? w / 2 : 0);
/** every wall as straight runs: the outer walls and the partitions, merged where segments meet end to end */
export function runsOf(t: PlanId, b: BlockLayout): Run[] {
  const { nx, nz, step } = gridOf(t, b);
  const walls = new Set(b.walls), doors = new Set(b.doors);
  const out: Run[] = [];
  const close = (horiz: boolean, line: number, start: number, segs: string[], outer: boolean) => {
    const u0 = start * step, u1 = (start + segs.length) * step; const openings: Opening[] = [];
    for (let n = 0; n < segs.length; n++) {
      const k = segs[n]; const mid = (start + n + 0.5) * step;
      const spec = doors.has(k) ? doorSpecOf(t, b, k) : null;
      const want = spec ? spec.width : b.windows[k] ? WIN_W[b.windows[k]] : 0; if (!want) continue;
      const w = Math.min(want, u1 - u0 - (spec ? 0.2 : 0.3));
      let a = mid - w / 2; a = Math.max(u0 + 0.1, Math.min(a, u1 - 0.1 - w));
      openings.push(spec ? { kind: 'door', key: k, u0: a, u1: a + w, door: spec }
        : { kind: 'window', key: k, u0: a, u1: a + w, win: b.windows[k], style: b.winStyle?.[k] ?? 'casement' });
    }
    out.push({ horiz, at: line * step, u0, u1, outer, segs, openings });
  };
  for (const horiz of [true, false]) {
    const lines = horiz ? nz : nx, along = horiz ? nx : nz;
    for (let line = 0; line <= lines; line++) {
      const outer = line === 0 || line === lines; let cur: string[] = []; let start = 0;
      for (let u = 0; u <= along; u++) {
        const k = u < along ? (horiz ? segKey('h', u, line) : segKey('v', line, u)) : null;
        if (k && (outer || walls.has(k))) { if (!cur.length) start = u; cur.push(k); }
        else if (cur.length) { close(horiz, line, start, cur, outer); cur = []; }
      }
    }
  }
  return out;
}
/** the stretches of a run left solid between its openings */
export function solidOf(r: Run): [number, number][] {
  const out: [number, number][] = []; let a = r.u0;
  for (const o of [...r.openings].sort((p, q) => p.u0 - q.u0)) { if (o.u0 > a) out.push([a, o.u0]); a = Math.max(a, o.u1); }
  if (r.u1 > a) out.push([a, r.u1]);
  return out;
}

/** the partition a wall segment belongs to: the straight wall it is part of, from junction to junction */
export interface Partition { segs: string[]; horiz: boolean; line: number; lo: number; hi: number }
export function partitionOf(b: BlockLayout, key: string): Partition | null {
  const walls = new Set(b.walls); if (!walls.has(key)) return null;
  const [d, a, c] = key.split(','); const horiz = d === 'h';
  const line = horiz ? +c : +a, at = horiz ? +a : +c;
  const seg = (u: number) => (horiz ? segKey('h', u, line) : segKey('v', line, u));
  const perp = (p: number) => (horiz ? walls.has(segKey('v', p, line - 1)) || walls.has(segKey('v', p, line))
    : walls.has(segKey('h', line - 1, p)) || walls.has(segKey('h', line, p)));
  let lo = at, hi = at;
  while (walls.has(seg(lo - 1)) && !perp(lo)) lo--;
  while (walls.has(seg(hi + 1)) && !perp(hi + 1)) hi++;
  const segs: string[] = []; for (let u = lo; u <= hi; u++) segs.push(seg(u));
  return { segs, horiz, line, lo, hi };
}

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

// ---------------------------------------------------------------- the ready house: a one-bedroom home, 9 x 6 m
/** The ready one-bedroom house (exported for the motion deck, src/deck). */
export function houseDefault(): BlockLayout {
  const step = HOUSE_STEP; const g = (m: number) => Math.round(m / step);
  const H = (z: number, x0: number, x1: number) => { const o: string[] = []; for (let i = g(x0); i < g(x1); i++) o.push(segKey('h', i, g(z))); return o; };
  const V = (x: number, z0: number, z1: number) => { const o: string[] = []; for (let j = g(z0); j < g(z1); j++) o.push(segKey('v', g(x), j)); return o; };
  const hs = (x: number, z: number) => segKey('h', g(x), g(z)), vs = (x: number, z: number) => segKey('v', g(x), g(z));
  /*
   * 12 x 9 m, about 108 m2. At the front, a living room, a dining room and a kitchen in a row; at the back, the master
   * bedroom and a second bedroom either side of a small hall, with the bathroom off the hall.
   *   back  | Master 4.5x4.5 | Bath 3x2.5 / Hall 3x2 | Bedroom 4.5x4.5 |
   *   front | Living 6.5x4.5         | Dining 3x4.5 | Kitchen 2.5x4.5  |
   */
  const entrance = hs(3, 9);
  return {
    step, L: 12, D: 9, use: true,
    walls: [...H(4.5, 0, 12), ...V(4.5, 0, 4.5), ...V(7.5, 0, 4.5), ...H(2.5, 4.5, 7.5), ...V(6.5, 4.5, 9), ...V(9.5, 4.5, 9)],
    doors: [entrance, hs(5.5, 4.5), vs(4.5, 3.5), vs(7.5, 3.5), hs(5, 2.5), vs(6.5, 6.5), vs(9.5, 7)],
    doorSpec: {
      [entrance]: { type: 'double', width: 1.5 },
      [hs(5.5, 4.5)]: { side: 1 },              // hall into the living room
      [vs(4.5, 3.5)]: { side: -1 },             // into the master bedroom
      [vs(7.5, 3.5)]: { side: 1 },              // into the second bedroom
      [hs(5, 2.5)]: { type: 'pocket', width: 0.8 },   // the bathroom: a pocket door keeps the floor free
      [vs(6.5, 6.5)]: { type: 'sliding', width: 1.8 }, // living and dining open into each other
      [vs(9.5, 7)]: { side: 1 },
    },
    windows: {
      [hs(1, 9)]: 'T4', [vs(0, 6.5)]: 'T3', [hs(7.5, 9)]: 'T3', [hs(10.5, 9)]: 'T2', [vs(12, 6.5)]: 'T2',
      [hs(2, 0)]: 'T4', [vs(0, 2)]: 'T2', [hs(5.5, 0)]: 'T1', [hs(9.5, 0)]: 'T4', [vs(12, 2)]: 'T2',
    },
    winStyle: { [hs(1, 9)]: 'sliding', [hs(2, 0)]: 'sliding', [hs(9.5, 0)]: 'sliding' },
    rooms: {
      '0,0': { type: 'Bedroom', colour: 'sage', floor: 'herringbone', finish: 'panel', kit: { bed: 'king', style: 'walnut' } },
      [`${g(4.5)},0`]: { type: 'Bathroom', colour: 'white', floor: 'marble', finish: 'stone' },
      [`${g(4.5)},${g(2.5)}`]: { type: 'Hall', colour: 'chalk', floor: 'wood', finish: 'paint' },
      [`${g(7.5)},0`]: { type: 'Bedroom', colour: 'mist', floor: 'wood', finish: 'paint', kit: { bed: 'queen', style: 'oak' } },
      [`0,${g(4.5)}`]: { type: 'Living', colour: 'sand', floor: 'wood', finish: 'plaster', kit: { sofa: 'L', style: 'oak' } },
      [`${g(6.5)},${g(4.5)}`]: { type: 'Dining', colour: 'chalk', floor: 'wood', finish: 'paint', kit: { table: '6', style: 'oak' } },
      [`${g(9.5)},${g(4.5)}`]: { type: 'Kitchen', colour: 'white', floor: 'terrazzo', finish: 'paint' },
    },
  };
}
/** the plan the planner used to start from (9 x 6 m): a save still holding it untouched moves up to the new one */
const OLD_DEFAULT = { walls: 'v,10,0|v,10,1|v,10,2|v,10,3|v,10,4|v,10,5|v,10,6|v,10,7|v,10,8|v,10,9|v,10,10|v,10,11|h,0,5|h,1,5|h,2,5|h,3,5|h,4,5|h,5,5|h,6,5|h,7,5|h,8,5|h,9,5|h,10,5|h,11,5|h,12,5|h,13,5|h,14,5|h,15,5|h,16,5|h,17,5|v,14,0|v,14,1|v,14,2|v,14,3|v,14,4', L: 9, D: 6 };
const isOldDefault = (h: Partial<BlockLayout>) => h.L === OLD_DEFAULT.L && h.D === OLD_DEFAULT.D && (h.walls ?? []).join('|') === OLD_DEFAULT.walls;
// ---------------------------------------------------------------- the pods: Shell A and Shell B
/**
 * A shell is a pod (developer, 2026-12-05, after a D5 pod sheet): one inside wall at most, straight (I) or with one
 * corner (L), never closer than POD.gap to the wall beside it; a few windows, one inside door, one entrance, and a few
 * pieces of furniture. Each opens on a ready-made interior the visitor can keep, change, or clear for their own.
 */
export const POD = {
  gap: 1.5,                              // an inside wall keeps this far from the outer wall it runs alongside
  windows: { A: 3, B: 2 } as Record<ShellType, number>,
  walls: { A: 2, B: 1 } as Record<ShellType, number>,   // a 6 m pod can be split in three, a 3 m pod in two
  innerDoors: { A: 2, B: 1 } as Record<ShellType, number>, entrances: 1,
  extras: 2,                             // pieces added to a room, beyond the ones it comes with
  types: ['Bedroom', 'Living', 'Bathroom', 'Kitchen', 'Store'] as RoomType[],
};
export function podDefault(k: ShellType, use = true): BlockLayout {
  const step = 0.5; const g = (m: number) => Math.round(m / step);
  const hs = (x: number, z: number) => segKey('h', g(x), g(z)), vs = (x: number, z: number) => segKey('v', g(x), g(z));
  const V = (x: number, z0: number, z1: number) => { const o: string[] = []; for (let j = g(z0); j < g(z1); j++) o.push(segKey('v', g(x), j)); return o; };
  const H = (z: number, x0: number, x1: number) => { const o: string[] = []; for (let i = g(x0); i < g(x1); i++) o.push(segKey('h', i, g(z))); return o; };
  if (k === 'A') {
    // 6 x 3 m, like a sleeping pod: the bathroom across one end (an I wall), the bedroom with a wide front window
    const bath = vs(1.5, 1), entrance = hs(5, 3);
    return {
      step, use, inside: 'ready',
      walls: V(1.5, 0, 3), doors: [bath, entrance],
      doorSpec: { [bath]: { type: 'pocket', width: 0.75 }, [entrance]: { side: -1 } },
      windows: { [hs(3, 3)]: 'T4', [hs(0.5, 0)]: 'T1' },
      winStyle: { [hs(3, 3)]: 'sliding' },
      rooms: {
        '0,0': { type: 'Bathroom', colour: 'white', floor: 'marble', finish: 'stone' },
        [`${g(1.5)},0`]: { type: 'Bedroom', colour: 'sand', floor: 'wood', finish: 'panel', kit: { bed: 'queen', style: 'walnut' } },
      },
    };
  }
  // 3 x 3 m: a shower room in the back corner (an L wall), a day room with a single bed round it
  const bath = hs(1, 1.5), entrance = hs(0.5, 3);
  return {
    step, use, inside: 'ready',
    walls: [...H(1.5, 0, 1.5), ...V(1.5, 0, 1.5)], doors: [bath, entrance],
    doorSpec: { [bath]: { type: 'pocket', width: 0.75 }, [entrance]: { side: -1 } },
    windows: { [vs(3, 1)]: 'T3', [hs(0.5, 0)]: 'T1' },
    winStyle: { [vs(3, 1)]: 'sliding' },
    rooms: {
      '0,0': { type: 'Bathroom', colour: 'white', floor: 'tile', finish: 'paint' },
      [`${g(1.5)},0`]: { type: 'Bedroom', colour: 'chalk', floor: 'wood', finish: 'panel', kit: { bed: 'single', style: 'oak' } },
    },
  };
}
/** a pod's inside walls as straight pieces: [horizontal?, line, from, to] in grid steps */
function straights(b: BlockLayout): [boolean, number, number, number][] {
  const out: [boolean, number, number, number][] = [];
  for (const d of ['h', 'v'] as const) {
    const byLine = new Map<number, number[]>();
    for (const k of b.walls) { const [dd, a, c] = k.split(','); if (dd !== d) continue; const line = d === 'h' ? +c : +a, u = d === 'h' ? +a : +c; byLine.set(line, [...(byLine.get(line) ?? []), u]); }
    for (const [line, us] of byLine) {
      us.sort((p, q) => p - q); let lo = us[0], prev = us[0];
      for (const u of [...us.slice(1), Infinity]) { if (u !== prev + 1) { out.push([d === 'h', line, lo, prev + 1]); lo = u; } prev = u; }
    }
  }
  return out;
}
/**
 * what is wrong with a pod's walls: more walls than the pod takes (each wall straight, or two pieces meeting as an L or T),
 * a wall closer than POD.gap to the outer wall beside it, or two walls side by side closer than POD.gap
 */
export function podIssues(t: PlanId, b: BlockLayout): string[] {
  if (t === 'H') return [];
  const out: string[] = []; const { L, D } = SHELL_SIZE[t]; const s = b.step; const gap = POD.gap - 1e-6;
  const parts = straights(b);
  for (const [h, line] of parts) { const m = line * s, end = h ? D : L; if (m < gap || end - m < gap) out.push('near'); }
  // walls side by side: parallel pieces whose spans overlap keep a usable room between them
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    const [a, c] = [parts[i], parts[j]];
    if (a[0] === c[0] && a[1] !== c[1] && Math.min(a[3], c[3]) - Math.max(a[2], c[2]) > 0 && Math.abs(a[1] - c[1]) * s < gap) out.push('near');
  }
  // walls: pieces that touch belong to one wall
  const touch = (a: (typeof parts)[number], c: (typeof parts)[number]) => {
    if (a[0] === c[0]) return false;
    const [hz, vt] = a[0] ? [a, c] : [c, a];
    return vt[1] >= hz[2] && vt[1] <= hz[3] && hz[1] >= vt[2] && hz[1] <= vt[3];
  };
  const seen = new Set<number>(); let walls = 0;
  for (let i = 0; i < parts.length; i++) {
    if (seen.has(i)) continue; walls++;
    const group = [i]; seen.add(i);
    for (let q = 0; q < group.length; q++) for (let j = 0; j < parts.length; j++) if (!seen.has(j) && touch(parts[group[q]], parts[j])) { seen.add(j); group.push(j); }
    if (group.length > 2) out.push('shape');
    else if (group.length === 2) {
      // an L or a T: one piece ends on the other (not a cross)
      const [hz, vt] = parts[group[0]][0] ? [parts[group[0]], parts[group[1]]] : [parts[group[1]], parts[group[0]]];
      if (!(hz[2] === vt[1] || hz[3] === vt[1] || vt[2] === hz[1] || vt[3] === hz[1])) out.push('shape');
    }
  }
  if (walls > POD.walls[t]) out.push('shape');
  return out;
}
const podShape = (t: ShellType) => POD.walls[t] === 1
  ? `A Shell ${t} takes one inside wall: straight (I), or with one corner (L or T).`
  : `A Shell ${t} takes up to ${POD.walls[t]} inside walls, each straight (I) or with one corner (L or T).`;
const POD_NEAR = `Walls stay at least ${POD.gap} m apart, from each other and from the outer walls, so every room is wide enough to use.`;
/** the design that goes inside every shell of a type in the assembled house (empty when the visitor turned it off) */
export function designOf(s: BlocksState, k: ShellType): BlockLayout {
  const own = s[k];
  let b: BlockLayout = !own.use ? { ...own, walls: [], doors: [], windows: {}, rooms: {}, doorSpec: {}, winStyle: {} }
    : (own.inside ?? 'mine') === 'ready' ? podDefault(k) : own;
  if (s.style && own.use) {
    // one furniture style through the whole house
    const rooms = { ...b.rooms }; for (const r of roomsOf(k, b)) rooms[r.key] = { ...r.meta, kit: { ...r.meta.kit, style: s.style } };
    b = { ...b, rooms };
  }
  return b;
}
const isBare = (b: Partial<BlockLayout>) => !(b.walls ?? []).length && !(b.doors ?? []).length && !Object.keys(b.windows ?? {}).length && !Object.keys(b.rooms ?? {}).length;
const EMPTY: BlocksState = { H: houseDefault(), A: podDefault('A'), B: podDefault('B'), rev: 0, notice: '' };

// ---------------------------------------------------------------- what makes a usable room
/** a room must hold at least a 1.2 m square clear and 1.8 m² of floor (a small bathroom), or nothing fits inside */
export const MIN_ROOM = { width: 1.2, area: 1.8 };
export function roomFits(r: Room) {
  const [x0, z0, x1, z1] = fitBox(r);
  return r.area >= MIN_ROOM.area - 1e-6 && Math.min(x1 - x0, z1 - z0) >= MIN_ROOM.width - 1e-6;
}
export const crampedRooms = (t: PlanId, b: BlockLayout) => roomsOf(t, b).filter((r) => !roomFits(r));
const REFUSED = `That would leave a room too small to use. Every room needs at least ${MIN_ROOM.width} m clear across and ${MIN_ROOM.area} m² of floor.`;
const CLASH = 'That would put a wall through a door or window. Walls can meet a wall only beside its openings.';
const IN_THE_WAY = 'That would stand in a door’s way. The floor a door swings over, and the space to walk through it, must stay clear of walls.';

// ---------------------------------------------------------------- doors need room to open
/** the floor each door needs clear: the square its leaf swings over, and the same on the other side to walk through */
export function doorZones(t: PlanId, b: BlockLayout): { key: string; horiz: boolean; at: number; rect: [number, number, number, number] }[] {
  return runsOf(t, b).flatMap((r) => r.openings.filter((o) => o.kind === 'door').map((o) => {
    const w = o.u1 - o.u0; const d = o.door!;
    // the side it swings into needs the leaf's reach; the other side (and both, for sliding and pocket doors) a walkway.
    // An entrance needs only the floor inside.
    const swing = Math.max(leafOf(d, w), WALKWAY);
    const plus = d.side > 0 ? swing : WALKWAY, minus = d.side < 0 ? swing : WALKWAY;
    // an entrance: only the floor inside counts (the leaf's reach if it opens inward, else a walkway); outside is open ground
    const lo = r.outer && r.at === 0 ? r.at : r.at - minus, hi = r.outer && r.at > 0 ? r.at : r.at + plus;
    if (r.outer) { const into = inwardOf(o.key), reach = d.side === into ? swing : WALKWAY; const a = r.at, c = r.at + into * reach;
      const [l2, h2] = [Math.min(a, c), Math.max(a, c)];
      return { key: o.key, horiz: r.horiz, at: r.at, rect: (r.horiz ? [o.u0, l2, o.u1, h2] : [l2, o.u0, h2, o.u1]) as [number, number, number, number] }; }
    return { key: o.key, horiz: r.horiz, at: r.at, rect: (r.horiz ? [o.u0, lo, o.u1, hi] : [lo, o.u0, hi, o.u1]) as [number, number, number, number] };
  }));
}
/** whether a wall segment passes through the inside of a rectangle (touching its edge is fine) */
function segCrosses(key: string, step: number, [x0, z0, x1, z1]: [number, number, number, number]) {
  const [ax, az, bx, bz] = segEnds(key, step); const e = 0.02;
  if (az === bz) return az > z0 + e && az < z1 - e && Math.min(bx, x1) - Math.max(ax, x0) > e;
  return ax > x0 + e && ax < x1 - e && Math.min(bz, z1) - Math.max(az, z0) > e;
}
/** doors that cannot open or be walked through: a wall (or the outer wall) inside their clear floor, or it runs outside the plan */
export function blockedDoors(t: PlanId, b: BlockLayout) {
  const { L, D, step } = gridOf(t, b); const segs = allSegments(t, b).filter((k) => isOuter(k, t, b) || b.walls.includes(k));
  // the door's own wall runs through its zone, and that is fine: only walls across it, or the plan's edge, get in the way
  const own = (k: string, horiz: boolean, at: number) => { const [ax, az, bx] = segEnds(k, step); return (ax === bx) !== horiz && Math.abs((horiz ? az : ax) - at) < 0.01; };
  return doorZones(t, b).filter(({ rect, horiz, at }) => rect[0] < -0.01 || rect[1] < -0.01 || rect[2] > L + 0.01 || rect[3] > D + 0.01
    || segs.some((k) => !own(k, horiz, at) && segCrosses(k, step, rect)));
}

/** doors and windows that run into a place where another wall meets theirs, or into each other */
export function openingClashes(t: PlanId, b: BlockLayout): string[] {
  const { step } = gridOf(t, b); const walls = new Set(b.walls); const out = new Set<string>();
  const half = 0.06;   // half an inside wall, and a little for the frame
  for (const r of runsOf(t, b)) {
    const line = Math.round(r.at / step);
    const meets: number[] = [];
    for (let u = Math.round(r.u0 / step) + 1; u < Math.round(r.u1 / step); u++) {
      const pair = r.horiz ? [segKey('v', u, line - 1), segKey('v', u, line)] : [segKey('h', line - 1, u), segKey('h', line, u)];
      if (pair.some((k) => walls.has(k))) meets.push(u * step);
    }
    const os = [...r.openings].sort((p, q) => p.u0 - q.u0);
    os.forEach((o, n) => {
      if (meets.some((p) => o.u0 < p + half && o.u1 > p - half)) out.add(o.key);
      const nx = os[n + 1]; if (nx && nx.u0 < o.u1 + 0.1) { out.add(o.key); out.add(nx.key); }
    });
  }
  return [...out];
}

/** a door's swing goes into the room on the + side of its wall, but always inward for an entrance */
export function swingSign(r: Run) { return r.outer && r.at > 0 ? -1 : 1; }

/** what a builder would query on the plan as drawn: no way in, rooms with no door, living rooms with no window */
export interface PlanCheck { text: string; room?: string }
const NEEDS_WINDOW: RoomType[] = ['Living', 'Bedroom', 'Kitchen', 'Dining'];
export function planChecks(t: PlanId, b: BlockLayout): PlanCheck[] {
  const rooms = roomsOf(t, b); if (!rooms.length) return [];
  const byCell = cellRooms(rooms); const out: PlanCheck[] = [];
  const roomAt = (c: string | null) => (c ? byCell.get(c) ?? null : null);
  // the rooms joined by doors, and the ones an entrance opens into
  const links = new Map<string, Set<string>>(rooms.map((r) => [r.key, new Set()]));
  const entered = new Set<string>();
  for (const d of b.doors) {
    const [p, q] = segSides(d, t, b).map(roomAt);
    if (p && q && p !== q) { links.get(p.key)!.add(q.key); links.get(q.key)!.add(p.key); }
    else if (isOuter(d, t, b)) { const r = p ?? q; if (r) entered.add(r.key); }
  }
  if (t === 'H') {
    if (!entered.size) out.push({ text: 'There is no way into the house: put an entrance door in an outer wall.' });
    else {
      const seen = new Set(entered); const todo = [...entered];
      while (todo.length) for (const n of links.get(todo.pop()!)!) if (!seen.has(n)) { seen.add(n); todo.push(n); }
      for (const r of rooms) if (!seen.has(r.key)) out.push({ room: r.key, text: `${r.meta.type}: there is no door to reach it from the entrance.` });
    }
  } else for (const r of rooms) if (rooms.length > 1 && !links.get(r.key)!.size) out.push({ room: r.key, text: `${r.meta.type}: it has no door.` });
  for (const r of rooms) {
    if (!NEEDS_WINDOW.includes(r.meta.type)) continue;
    const cells = new Set(r.cells.map((c) => c.join(',')));
    const lit = Object.keys(b.windows).some((k) => segSides(k, t, b).some((c) => c && cells.has(c)));
    if (!lit) out.push({ room: r.key, text: `${r.meta.type}: it needs a window for daylight and air.` });
  }
  for (const k of openingClashes(t, b)) out.push({ text: `A ${b.doors.includes(k) ? 'door' : 'window'} runs into a wall or another opening: move it along.` });
  return out;
}

// ---------------------------------------------------------------- keeping rooms' settings through an edit
/** after the walls change, each new room takes the settings of the old room it mostly covers */
function carry(t: PlanId, prev: BlockLayout, next: BlockLayout): BlockLayout {
  const old = roomsOf(t, prev); const at = new Map<string, Room>();
  for (const r of old) for (const [x, z] of r.cells) at.set(`${x},${z}`, r);
  const rooms: Record<string, RoomMeta> = {};
  for (const r of roomsOf(t, { ...next, rooms: {} })) {
    const tally = new Map<Room, number>();
    for (const [x, z] of r.cells) {
      const ox = Math.floor(((x + 0.5) * next.step) / prev.step), oz = Math.floor(((z + 0.5) * next.step) / prev.step);
      const o = at.get(`${ox},${oz}`); if (o) tally.set(o, (tally.get(o) ?? 0) + 1);
    }
    let best: Room | null = null; let n = 0;
    for (const [o, c] of tally) if (c > n) { best = o; n = c; }
    if (best) rooms[r.key] = best.meta;
  }
  return { ...next, rooms };
}

/** the plan on a new grid spacing: walls, doors and windows kept wherever the new grid lines meet them */
function regrid(t: PlanId, b: BlockLayout, step: number): BlockLayout {
  const isInt = (v: number) => Math.abs(v - Math.round(v)) < 1e-6;
  let { L, D } = sizeOf(t, b);
  if (t === 'H') { L = Math.max(HOUSE_SIZE.min, Math.round(L / step) * step); D = Math.max(HOUSE_SIZE.min, Math.round(D / step) * step); }
  const next: BlockLayout = { ...b, step, walls: [], doors: [], windows: {}, ...(t === 'H' ? { L, D } : {}) };
  const { nx, nz } = gridOf(t, next);
  // the segment of a grid (spacing s) containing the point (x, z) on a line of the given direction
  const segAt = (s: number, horiz: boolean, x: number, z: number) => {
    if (horiz) { const j = z / s; return isInt(j) ? segKey('h', Math.floor(x / s + 1e-9), Math.round(j)) : null; }
    const i = x / s; return isInt(i) ? segKey('v', Math.round(i), Math.floor(z / s + 1e-9)) : null;
  };
  const mid = (k: string, s: number) => { const [x1, z1, x2, z2] = segEnds(k, s); return [(x1 + x2) / 2, (z1 + z2) / 2, z1 === z2 ? 1 : 0] as const; };
  const old = new Set(b.walls);
  for (const k of allSegments(t, next)) {
    if (!onGrid(k, nx, nz, false)) continue;
    const [x, z, h] = mid(k, step); const o = segAt(b.step, !!h, x, z); if (o && old.has(o)) next.walls.push(k);
  }
  const walls = new Set(next.walls);
  const to = (k: string) => { const [x, z, h] = mid(k, b.step); return segAt(step, !!h, x, z); };
  for (const k of b.doors) { const n = to(k); if (n && (walls.has(n) || onGrid(n, nx, nz, true))) next.doors.push(n); }
  for (const [k, w] of Object.entries(b.windows)) { const n = to(k); if (n && onGrid(n, nx, nz, true)) next.windows[n] = w; }
  next.doorSpec = rekey(b.doorSpec, to); next.winStyle = rekey(b.winStyle, to);
  return carry(t, b, next);
}

/** the grid the visitor draws on: the chosen snap, never finer than the stored spacing */
export const snapOf = (b: Pick<BlockLayout, 'step' | 'snap'>) => (b.snap && b.snap > b.step + 1e-9 ? b.snap : b.step);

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
    // a shell saved empty (before the pods had a ready interior) opens on its pod
    const shell = (k: ShellType) => (isBare(j[k]) ? podDefault(k, j[k].use ?? true) : { ...fresh(), ...j[k] });
    if (j && j.A && j.B) state = { H: j.H && !isOldDefault(j.H) ? { ...fresh(HOUSE_STEP), ...j.H } : houseDefault(), A: shell('A'), B: shell('B'), rev: 0, notice: '', style: j.style };
  } catch { /* a broken save starts afresh */ }
}
function set(next: BlocksState, undoable = true) {
  if (undoable) { past.push(state); if (past.length > 80) past.shift(); }
  state = { ...next, rev: state.rev + 1 };
  try { localStorage.setItem(KEY, JSON.stringify({ H: state.H, A: state.A, B: state.B, style: state.style })); } catch { /* private mode */ }
  listeners.forEach((l) => l());
}
const edit = (t: PlanId, f: (b: BlockLayout) => BlockLayout, undoable = true) => set({ ...state, [t]: f(state[t]), notice: '' }, undoable);
/**
 * an edit that changes the walls: rooms keep their settings, and an edit that would leave a room too small to use
 * (more cramped rooms than before) is refused with a notice. Returns whether it went through.
 */
function refuse(why: string) {
  if (state.notice !== why) { state = { ...state, notice: why, rev: state.rev + 1 }; listeners.forEach((l) => l()); }
}
function editWalls(t: PlanId, f: (b: BlockLayout) => BlockLayout, undoable = true) {
  const b = state[t]; const next = carry(t, b, f(b));
  const pn = podIssues(t, next), pb = podIssues(t, b);
  const why = pn.filter((x) => x === 'shape').length > pb.filter((x) => x === 'shape').length ? podShape(t as ShellType)
    : pn.filter((x) => x === 'near').length > pb.filter((x) => x === 'near').length ? POD_NEAR
    : crampedRooms(t, next).length > crampedRooms(t, b).length ? REFUSED
    : blockedDoors(t, next).length > blockedDoors(t, b).length ? IN_THE_WAY
    : openingClashes(t, next).length > openingClashes(t, b).length ? CLASH : '';
  if (why) { refuse(why); return false; }
  set({ ...state, [t]: next, notice: '' }, undoable);
  return true;
}
const toggle = (list: string[], k: string, on?: boolean) => {
  const has = list.includes(k); const want = on ?? !has;
  return want === has ? list : want ? [...list, k] : list.filter((x) => x !== k);
};

export const blocks = {
  get: () => { load(); return state; },
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
  /** add or remove one wall (interior segments only); removing a wall also removes its door */
  setWall(t: PlanId, key: string, on?: boolean, undoable = true) {
    load(); const b = state[t]; if (isOuter(key, t, b)) return;
    const walls = toggle(b.walls, key, on); if (walls === b.walls) return;
    editWalls(t, (x) => ({ ...x, walls, doors: walls.includes(key) ? x.doors : x.doors.filter((d) => d !== key) }), undoable);
  },
  /** several segments at once (one piece of the drawing grid): all on or all off, as one change */
  setWalls(t: PlanId, keys: string[], on: boolean, undoable = true) {
    load(); const b = state[t]; if (keys.some((k) => isOuter(k, t, b))) return;
    let walls = b.walls; for (const k of keys) walls = toggle(walls, k, on); if (walls === b.walls) return;
    editWalls(t, (x) => ({ ...x, walls, doors: x.doors.filter((d) => !keys.includes(d) || walls.includes(d)) }), undoable);
  },
  /** a door in a partition: only on a wall */
  toggleDoor(t: PlanId, key: string) {
    load(); const b = state[t]; if (!b.walls.includes(key) && !isOuter(key, t, b)) return;
    const windows = { ...b.windows }; delete windows[key];   // an entrance door takes the place of a window
    const next = { ...b, doors: toggle(b.doors, key), windows };
    if (next.doors.length > b.doors.length && t !== 'H') {
      const outer = isOuter(key, t, b); const n = b.doors.filter((d) => isOuter(d, t, b) === outer).length;
      if (n >= (outer ? POD.entrances : POD.innerDoors[t])) { refuse(outer ? 'A pod has one entrance door. Take the other out first.' : `A Shell ${t} takes ${POD.innerDoors[t] === 1 ? 'one inside door' : `up to ${POD.innerDoors[t]} inside doors`}. Take one out first.`); return; }
    }
    if (next.doors.length > b.doors.length) {
      if (blockedDoors(t, next).length > blockedDoors(t, b).length) { refuse('There isn’t room for a door to open there: a wall is in its way.'); return; }
      if (openingClashes(t, next).length > openingClashes(t, b).length) { refuse('A door there would run into a wall junction or another opening. Try a little further along.'); return; }
    }
    edit(t, () => next);
  },
  /** change a door's type, width, swing side or hinge; refused if it would no longer open or would hit a wall */
  setDoor(t: PlanId, key: string, patch: Partial<DoorSpec>) {
    load(); const b = state[t]; if (!b.doors.includes(key)) return false;
    const cur = doorSpecOf(t, b, key); const nextSpec = { ...cur, ...patch };
    if (patch.type && patch.type !== cur.type && !patch.width) {
      const ws = DOOR_TYPES.find((d) => d.id === patch.type)!.widths; nextSpec.width = ws.reduce((p, q) => (Math.abs(q - cur.width) < Math.abs(p - cur.width) ? q : p));
    }
    const next = { ...b, doorSpec: { ...b.doorSpec, [key]: nextSpec } };
    const fits = runsOf(t, next).some((r) => r.openings.some((o) => o.key === key && o.u1 - o.u0 >= nextSpec.width - 1e-6));
    if (!fits) { refuse(`A ${nextSpec.width} m door does not fit in that stretch of wall.`); return false; }
    if (blockedDoors(t, next).length > blockedDoors(t, b).length) { refuse('That door would have no room to open: a wall is in its way.'); return false; }
    if (openingClashes(t, next).length > openingClashes(t, b).length) { refuse('That door would run into a wall junction or another opening.'); return false; }
    edit(t, () => next); return true;
  },
  /** put a window in an outer wall (or change its size; null takes it out); refused if it would hit a wall or opening */
  setWindow(t: PlanId, key: string, win: WinType | null) {
    load(); const b = state[t]; if (!isOuter(key, t, b) || b.doors.includes(key)) return false;
    const windows = { ...b.windows }; if (win) windows[key] = win; else delete windows[key];
    const next = { ...b, windows };
    if (win && !b.windows[key] && t !== 'H' && Object.keys(b.windows).length >= POD.windows[t]) { refuse(`A Shell ${t} takes up to ${POD.windows[t]} windows.`); return false; }
    if (win) {
      const fits = runsOf(t, next).some((r) => r.openings.some((o) => o.key === key && o.u1 - o.u0 >= WIN_W[win] - 1e-6));
      if (!fits) { refuse(`A ${win} window (${WIN_W[win]} m) does not fit in that wall.`); return false; }
      if (openingClashes(t, next).length > openingClashes(t, b).length) { refuse('That window would run into a wall junction or another opening.'); return false; }
    }
    edit(t, () => next); return true;
  },
  setWinStyle(t: PlanId, key: string, style: WinStyle) {
    load(); if (!state[t].windows[key]) return; edit(t, (x) => ({ ...x, winStyle: { ...x.winStyle, [key]: style } }));
  },
  /** windows on the outer walls: none -> T1 -> T2 -> T3 -> T4 -> none */
  cycleWindow(t: PlanId, key: string) {
    load(); const b = state[t]; if (!isOuter(key, t, b) || b.doors.includes(key)) return;
    const cur = b.windows[key]; const was = openingClashes(t, b).length;
    if (!cur && t !== 'H' && Object.keys(b.windows).length >= POD.windows[t]) { refuse(`A Shell ${t} takes up to ${POD.windows[t]} windows.`); return; }
    // the next size up that fits beside the walls and openings around it; past the largest, none
    for (const w of [...WINDOWS.slice(cur ? WINDOWS.indexOf(cur) + 1 : 0), undefined]) {
      const windows = { ...b.windows }; if (w) windows[key] = w; else delete windows[key];
      if (w && openingClashes(t, { ...b, windows }).length > was) continue;
      if (!cur && !w) { refuse('No window fits there: it would run into a wall junction or another opening.'); return; }
      edit(t, (x) => ({ ...x, windows })); return;
    }
  },
  /**
   * move a partition (the straight wall `key` is part of) by `by` grid steps across itself; walls that end on it
   * stretch or shorten to follow, its doors move with it. Returns the moved segment's new key, or null if it cannot go.
   */
  moveWall(t: PlanId, key: string, by: number, undoable = true): string | null {
    load(); const b = state[t]; const p = partitionOf(b, key); if (!p) return null; if (!by) return key;
    const { nx, nz } = gridOf(t, b); const to = p.line + by; if (to <= 0 || to >= (p.horiz ? nz : nx)) return null;
    const walls = new Set(b.walls), doors = new Set(b.doors);
    const shift = (k: string) => { const [d, a, c] = k.split(','); return d === 'h' ? segKey('h', +a, +c + by) : segKey('v', +a + by, +c); };
    for (const k of p.segs) walls.delete(k);
    const end = p.horiz ? nx : nz;
    for (let q = p.lo; q <= p.hi + 1; q++) {
      if (q === 0 || q === end) continue;   // the outer walls stay
      const pk = (f: number) => (p.horiz ? segKey('v', q, f) : segKey('h', f, q));   // the crossing segment from line f to f + 1
      const low = walls.has(pk(p.line - 1)), high = walls.has(pk(p.line));
      if (low === high) continue;   // a wall crossing it, or none
      const grow = low ? by > 0 : by < 0;
      for (let f = Math.min(p.line, to); f < Math.max(p.line, to); f++) {
        if (grow) walls.add(pk(f)); else { walls.delete(pk(f)); doors.delete(pk(f)); }
      }
    }
    const moved = new Map<string, string>();
    for (const k of p.segs) { walls.add(shift(k)); if (doors.has(k)) { doors.delete(k); doors.add(shift(k)); moved.set(k, shift(k)); } }
    return editWalls(t, (x) => ({ ...x, walls: [...walls], doors: [...doors].filter((k) => walls.has(k) || isOuter(k, t, x)), doorSpec: rekey(x.doorSpec, (k) => moved.get(k) ?? k) }), undoable) ? shift(key) : null;
  },
  /** take out a whole partition, from junction to junction */
  removeWall(t: PlanId, key: string) {
    load(); const b = state[t]; const p = partitionOf(b, key); if (!p) return;
    const gone = new Set(p.segs);
    editWalls(t, (x) => ({ ...x, walls: x.walls.filter((k) => !gone.has(k)), doors: x.doors.filter((k) => !gone.has(k)) }));
  },
  /** the house plan's size, on its grid; walls and windows outside the new size go */
  setSize(t: PlanId, L: number, D: number) {
    load(); if (t !== 'H') return; const b = state.H; const s = b.step;
    const fit = (v: number, max: number) => Math.min(max, Math.max(HOUSE_SIZE.min, Math.round(v / s) * s));
    const next = { ...b, L: fit(L, HOUSE_SIZE.maxL), D: fit(D, HOUSE_SIZE.maxD) };
    if (next.L === sizeOf('H', b).L && next.D === sizeOf('H', b).D) return;
    const { nx: ox, nz: oz } = gridOf('H', b); const { nx, nz } = gridOf('H', next);
    // the right and front walls move: partitions that met them stretch (or shorten) to meet them again,
    // and their windows go with them
    const grown = new Set(b.walls);
    for (const k of b.walls) {
      const [d, a, c] = k.split(','); const i = +a, j = +c;
      if (d === 'h' && i === ox - 1) for (let u = ox; u < nx; u++) grown.add(segKey('h', u, j));
      if (d === 'v' && j === oz - 1) for (let u = oz; u < nz; u++) grown.add(segKey('v', i, u));
    }
    const walls = [...grown].filter((k) => onGrid(k, nx, nz, false));
    // openings on the right and front walls move with them
    const out = (k: string) => { const [d, a, c] = k.split(','); return d === 'v' && +a === ox ? segKey('v', nx, +c) : d === 'h' && +c === oz ? segKey('h', +a, nz) : k; };
    const windows: Record<string, WinType> = {};
    for (const [k, w] of Object.entries(b.windows)) { const m = out(k); if (onGrid(m, nx, nz, true)) windows[m] = w; }
    const doors = b.doors.map(out).filter((k) => walls.includes(k) || onGrid(k, nx, nz, true));
    editWalls('H', () => ({ ...next, walls, doors, windows, doorSpec: rekey(b.doorSpec, out), winStyle: rekey(b.winStyle, out) }));
  },
  /** change a room's furniture: style, sizes, pieces left out or added */
  /** stand one piece of furniture where the visitor put it; refused (and not saved) if it would not fit there */
  placeItem(t: PlanId, room: string, id: string, x: number, z: number, r: number) {
    load(); const b = state[t]; const meta = b.rooms[room] ?? roomsOf(t, b).find((q) => q.key === room)?.meta; if (!meta) return false;
    const next = withItemAt(b, room, meta, id, x, z, r);
    if (!itemStands(t, next, room, id)) { refuse('It doesn’t fit there: furniture stays inside its room, clear of the doors and of other pieces.'); return false; }
    edit(t, () => next); return true;
  },
  /**
   * turn a piece a quarter (or more, until one fits) at about the same spot: the nearest place it stands, with its
   * back to a wall where it has one. Refused if no way round fits nearby.
   */
  turnItem(t: PlanId, room: string, id: string) {
    load(); const b = state[t]; const runs = runsOf(t, b); const clear = doorClearances(runs), wins = windowStrips(runs);
    const rm = roomsOf(t, b).find((r) => r.key === room); if (!rm) return false;
    const cur = furnish(rm, clear, wins).find((i) => i.id === id); if (!cur) return false;
    const box = fitBox(rm); const R = 1.2, S = 0.1;
    const stands = (x: number, z: number, r: number) => {
      const next = withItemAt(b, room, rm.meta, id, x, z, r); const m = next.rooms[room];
      return furnish({ ...rm, meta: m }, clear, wins).find((i) => i.id === id && i.moved);
    };
    for (const dr of [90, 180, 270]) {
      const r = (cur.r + dr) % 360; let best: [number, number] | null = null; let bs = Infinity;
      for (let dx = -R; dx <= R + 1e-9; dx += S) for (let dz = -R; dz <= R + 1e-9; dz += S) {
        const d = Math.hypot(dx, dz); if (d > R || d >= bs) continue;
        const x = Math.round((cur.x + dx) * 100) / 100, z = Math.round((cur.z + dz) * 100) / 100;
        const it = stands(x, z, r); if (!it) continue;
        const sc = d + (BACKED[cur.k] && !backToWall(it, box) ? 1 : 0);
        if (sc < bs) { bs = sc; best = [x, z]; }
      }
      if (best) { edit(t, () => withItemAt(b, room, rm.meta, id, best![0], best![1], r)); return true; }
    }
    refuse('It can’t turn here: no way round fits nearby. Move it somewhere roomier first.'); return false;
  },
  /** put a room's furniture back where we place it */
  resetItems(t: PlanId, room: string) { load(); const m = state[t].rooms[room]; if (!m?.kit?.at) return; edit(t, (x) => ({ ...x, rooms: { ...x.rooms, [room]: { ...m, kit: { ...m.kit, at: {} } } } })); },
  setKit(t: PlanId, key: string, patch: Partial<RoomKit>) {
    load(); const room = roomsOf(t, state[t]).find((r) => r.key === key); if (!room) return;
    if (t !== 'H' && patch.extra && patch.extra.length > POD.extras && patch.extra.length > (room.meta.kit?.extra ?? []).length) { refuse(`A pod room takes up to ${POD.extras} added pieces.`); return; }
    edit(t, (x) => ({ ...x, rooms: { ...x.rooms, [key]: { ...room.meta, kit: { ...room.meta.kit, ...patch } } } }));
  },
  setRoom(t: PlanId, key: string, patch: Partial<RoomMeta>) {
    load(); const room = roomsOf(t, state[t]).find((r) => r.key === key); if (!room) return;
    const next = { ...room.meta, ...patch };
    if (patch.type && !patch.floor && room.meta.floor === floorFor(room.meta.type)) next.floor = floorFor(patch.type);
    edit(t, (x) => ({ ...x, rooms: { ...x.rooms, [key]: next } }));
  },
  /** a new grid spacing keeps the walls wherever the new grid lines meet them */
  /** the drawing grid: walls stay where they are; the stored spacing only ever gets finer (to one both grids share), so nothing is lost */
  setStep(t: PlanId, snap: number) {
    load();
    const q = (v: number) => Math.round(v * 4); const gcd = (a: number, c: number): number => (c ? gcd(c, a % c) : a);
    edit(t, (x) => { const fine = gcd(q(x.step), q(snap)) / 4; return { ...(fine < x.step - 1e-9 ? regrid(t, x, fine) : x), snap }; });
  },
  setUse(t: PlanId, use: boolean) { load(); edit(t, (x) => ({ ...x, use }), false); },
  /** the assembler: what goes inside every shell of a type (our ready pod, the visitor's own design, or nothing) */
  setInside(t: ShellType, pick: 'ready' | 'mine' | 'none') { load(); edit(t, (x) => (pick === 'none' ? { ...x, use: false } : { ...x, use: true, inside: pick }), false); },
  /** one furniture style through the assembled house (undefined: each room keeps its own) */
  setStyle(style?: string) { load(); set({ ...state, style, notice: '' }, false); },
  /** an empty plan to design your own (a shell's design is then the one used inside it) */
  clear(t: PlanId) { load(); edit(t, (x) => ({ ...fresh(x.step), L: x.L, D: x.D, use: x.use, ...(t === 'H' ? {} : { inside: 'mine' as const }) })); },
  /** back to the ready layout: the one-bedroom house, or the shell's ready-made pod */
  reset(t: PlanId) { load(); edit(t, (x) => (t === 'H' ? houseDefault() : podDefault(t, x.use))); },
  /** forget the last refusal */
  /** show a message in the notice line */
  notify(msg: string) { refuse(msg); },
  dismiss() { if (state.notice) { state = { ...state, notice: '', rev: state.rev + 1 }; listeners.forEach((l) => l()); } },
  /** one undo entry before a drag that makes many small edits */
  mark() { load(); past.push(state); if (past.length > 80) past.shift(); },
  undo() { const p = past.pop(); if (p) set({ ...p, notice: '' }, false); },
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
/** the two cells either side of a segment ('h': above / below, 'v': left / right); null outside the plan */
export function segSides(key: string, t: PlanId, b: Dims): [string | null, string | null] {
  const { nx, nz } = gridOf(t, b); const [d, a, c] = key.split(','); const i = +a, j = +c;
  const cell = (x: number, z: number) => (x < 0 || z < 0 || x >= nx || z >= nz ? null : `${x},${z}`);
  return d === 'h' ? [cell(i, j - 1), cell(i, j)] : [cell(i - 1, j), cell(i, j)];
}


/** a piece of furniture or a fixture, in the block's local metres: centre, size, turn (degrees) */
export type Kind = 'bed' | 'sidetable' | 'wardrobe' | 'sofa' | 'sofaL' | 'rug' | 'coffee' | 'tv' | 'table' | 'chair' | 'counter' | 'sink' | 'hob' | 'fridge'
  | 'wc' | 'basin' | 'shower' | 'shelf' | 'plant' | 'desk';
/** id: kind and number within its room (bed:0, chair:2); room: the room's key; moved: placed by the visitor */
export interface Item { k: Kind; x: number; z: number; w: number; d: number; r: number; s?: string; extra?: boolean; id?: string; room?: string; moved?: boolean }

/** the largest rectangle of whole cells inside a room, so an L-shaped room keeps its furniture inside its walls */
export function fitBox(room: Room): [number, number, number, number] {
  const step = Math.sqrt(room.area / room.cells.length);
  const has = new Set(room.cells.map(([x, z]) => `${x},${z}`));
  const xs = room.cells.map((c) => c[0]), zs = room.cells.map((c) => c[1]);
  const [ax, bx, az, bz] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  let best: [number, number, number, number] = room.box; let bestA = 0, bestD = 0;
  for (let x0 = ax; x0 <= bx; x0++) for (let x1 = x0; x1 <= bx; x1++) for (let z0 = az; z0 <= bz; z0++) for (let z1 = z0; z1 <= bz; z1++) {
    // the largest; between two as large (an L-shaped room), the deeper one, where a bed or a sofa stands against a wall
    const a = (x1 - x0 + 1) * (z1 - z0 + 1); if (a < bestA || (a === bestA && z1 - z0 + 1 <= bestD)) continue;
    let full = true;
    for (let x = x0; x <= x1 && full; x++) for (let z = z0; z <= z1 && full; z++) if (!has.has(`${x},${z}`)) full = false;
    if (full) { bestA = a; bestD = z1 - z0 + 1; best = [x0 * step, z0 * step, (x1 + 1) * step, (z1 + 1) * step]; }
  }
  return best;
}

type Rect = [number, number, number, number];
/** the floor a piece covers (an L-shaped sofa covers two strips, so a rug can sit in its corner) */
/** a rectangle in the piece's own frame (x across, z front to back, head or back at -d/2), turned and placed on the plan */
function part(it: Item, a: number, b: number, c: number, e: number): Rect {
  const t = (it.r * Math.PI) / 180, cs = Math.round(Math.cos(t)), sn = Math.round(Math.sin(t));
  const pts = [[a, b], [c, b], [a, e], [c, e]].map(([lx, lz]) => [it.x + lx * cs - lz * sn, it.z + lx * sn + lz * cs]);
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
}
function footprint(it: Item): Rect[] {
  const hw = it.w / 2, hd = it.d / 2;
  if (it.k === 'sofaL') return [part(it, -hw, -hd, -hw + 0.85, hd), part(it, -hw, hd - 0.85, hw, hd)];
  return [part(it, -hw, -hd, hw, hd)];
}
/** pieces too tall to stand in front of a window; a bed only by its headboard */
const TALL: Partial<Record<Kind, true>> = { tv: true, wardrobe: true, fridge: true, shelf: true };
function tallPart(it: Item): Rect | null {
  if (it.k === 'bed') return part(it, -it.w / 2, -it.d / 2, it.w / 2, -it.d / 2 + 0.3);
  return TALL[it.k] ? footprint(it)[0] : null;
}
/** how much each piece matters when a room is laid out: the bed, the sofa and the TV come before a plant */
const WEIGHT: Partial<Record<Kind, number>> = { bed: 10, sofa: 9, sofaL: 9, tv: 8, table: 7, counter: 6, shower: 6, wc: 5, wardrobe: 5, fridge: 4, basin: 3, coffee: 2, rug: 2 };
/** the floor in front of every window, both sides: tall pieces keep off it */
export function windowStrips(runs: Run[]): Rect[] {
  const D = 0.45;
  return runs.flatMap((r) => r.openings.filter((o) => o.kind === 'window').map((o): Rect => (r.horiz ? [o.u0, r.at - D, o.u1, r.at + D] : [r.at - D, o.u0, r.at + D, o.u1])));
}
const hits = (a: Rect, b: Rect) => a[0] < b[2] - 0.01 && b[0] < a[2] - 0.01 && a[1] < b[3] - 0.01 && b[1] < a[3] - 0.01;
/** the floor each door's leaf sweeps: furniture keeps clear of it */
export function doorClearances(runs: Run[]): Rect[] {
  return runs.flatMap((r) => r.openings.filter((o) => o.kind === 'door').flatMap((o): Rect[] => {
    const w = o.u1 - o.u0, a = r.at, reach = Math.max(leafOf(o.door!, w), WALKWAY);
    // the side it opens into; an entrance that opens outward keeps a walkway clear inside
    const c = r.outer && o.door!.side !== inwardOf(o.key) ? r.at + inwardOf(o.key) * WALKWAY : r.at + o.door!.side * reach;
    // and the other side keeps a walkway too: nothing stands in front of a doorway, whichever way it opens
    const back = a - Math.sign(c - a) * WALKWAY;
    const box = (p: number, q: number): Rect => (r.horiz ? [o.u0, Math.min(p, q), o.u1, Math.max(p, q)] : [Math.min(p, q), o.u0, Math.max(p, q), o.u1]);
    return [box(a, c), box(a, back)];
  }));
}
/** the default furniture for a whole plan, clear of the doors */
/** the plan with one piece moved (not checked) */
export function withItemAt(b: BlockLayout, room: string, meta: RoomMeta, id: string, x: number, z: number, r: number): BlockLayout {
  const kit = meta.kit ?? {}; const rr = ((Math.round(r / 90) * 90) % 360 + 360) % 360;
  return { ...b, rooms: { ...b.rooms, [room]: { ...meta, kit: { ...kit, at: { ...(kit.at ?? {}), [id]: [Math.round(x * 100) / 100, Math.round(z * 100) / 100, rr] } } } } };
}
/** whether a moved piece stands where it was put in this plan (inside its room, clear of doors and other pieces) */
export function itemStands(t: PlanId, b: BlockLayout, room: string, id: string) {
  return furnishPlan(t, b).some((it) => it.room === room && it.id === id && it.moved);
}
export function furnishPlan(t: PlanId, b: BlockLayout, rooms = roomsOf(t, b)): Item[] {
  const runs = runsOf(t, b); const clear = doorClearances(runs), wins = windowStrips(runs);
  return rooms.flatMap((r) => furnish(r, clear, wins));
}

/**
 * what a room holds, placed in its largest rectangle: the head of a bed and the counters against the back wall (z0).
 * A piece that would overlap another, block a door or stand outside the room is left out (a rug may lie under its table).
 */
export function furnish(room: Room, keepOut: Rect[] = [], windows: Rect[] = []): Item[] {
  const box = fitBox(room);
  // every piece gets an id (its kind and number), the same whichever way round the room is laid out
  const n: Partial<Record<Kind, number>> = {};
  const ours = place(room).map((p) => ({ ...p, id: `${p.k}:${(n[p.k] = (n[p.k] ?? -1) + 1)}`, room: room.key }));
  // like a designer: try the layout as drawn and mirrored each way, and keep the one where the pieces that matter
  // (the bed, the sofa, the TV) stand where they belong: against a solid wall, clear of doorways and windows
  let best: { kept: Item[]; score: number } | null = null;
  for (const [fx, fz] of [[false, false], [true, false], [false, true], [true, true]] as const) {
    const res = layoutRoom(room, box, ours.map((p) => mirror(p, box, fx, fz)), ours, keepOut, windows);
    if (!best || res.score > best.score + 1e-6) best = res;
  }
  return best!.kept;
}
/** corner pieces: the corner (x, z signs) that sits in the room's corner when unturned */
const CORNER: Partial<Record<Kind, [number, number]>> = { sofaL: [-1, 1], shower: [1, 1] };
/** that corner after q quarter turns (clockwise on the plan) */
const cornerAt = ([sx, sz]: [number, number], q: number): [number, number] => {
  let x = sx, z = sz; for (let i = 0; i < q; i++) [x, z] = [-z, x]; return [x, z];
};
/** pieces with a back that belongs against a wall (a WC's cistern, a bed's headboard, a sofa's back) */
const BACKED: Partial<Record<Kind, true>> = { bed: true, sofa: true, tv: true, wardrobe: true, counter: true, wc: true, basin: true, shelf: true, desk: true, fridge: true, sidetable: true, sink: true, hob: true };
/** whether a piece's back is against the side of the box it should be */
function backToWall(it: Item, box: Rect) {
  const fp = footprint(it)[0]; const q = ((Math.round(it.r / 90) % 4) + 4) % 4; const e = 0.12;
  return q === 0 ? fp[1] - box[1] < e : q === 2 ? box[3] - fp[3] < e : q === 1 ? box[2] - fp[2] < e : fp[0] - box[0] < e;
}
/** a piece mirrored across the room's middle (an L-sofa turned so its corner goes to the mirrored corner) */
function mirror(p: Item, box: Rect, fx: boolean, fz: boolean): Item {
  if (!fx && !fz) return p;
  const x = fx ? box[0] + box[2] - p.x : p.x, z = fz ? box[1] + box[3] - p.z : p.z;
  const c0 = CORNER[p.k];
  if (c0) {
    // a corner piece (an L-sofa, a shower with glass on its two room sides) turns so its corner goes to the mirrored corner
    const q = ((Math.round(p.r / 90) % 4) + 4) % 4; const [sx, sz] = cornerAt(c0, q); const want: [number, number] = [fx ? -sx : sx, fz ? -sz : sz];
    const q2 = [0, 1, 2, 3].find((n) => { const c = cornerAt(c0, n); return c[0] === want[0] && c[1] === want[1]; })!;
    return (q2 - q) % 2 ? { ...p, x, z, r: q2 * 90, w: p.d, d: p.w } : { ...p, x, z, r: q2 * 90 };
  }
  let r = p.r; if (fx) r = 360 - r; if (fz) r = 180 - r;
  return { ...p, x, z, r: ((r % 360) + 360) % 360 };
}
function layoutRoom(room: Room, box: Rect, ours: Item[], base: Item[], keepOut: Rect[], windows: Rect[]): { kept: Item[]; score: number } {
  const kept: Item[] = []; let score = 0;
  const fits = (it: Item) => {
    const fp = footprint(it);
    if (fp.some((r) => r[0] < box[0] - 0.01 || r[1] < box[1] - 0.01 || r[2] > box[2] + 0.01 || r[3] > box[3] + 0.01)) return false;
    if (it.k !== 'rug' && fp.some((r) => keepOut.some((k) => hits(r, k)))) return false;
    const tp = tallPart(it); if (tp && windows.some((k) => hits(tp, k))) return false;
    return !kept.some((o) => !mayShare(o.k, it.k) && footprint(o).some((a) => fp.some((c) => hits(a, c))));
  };
  let bedShift: [number, number] = [0, 0];
  const style = room.meta.kit?.style; const at = room.meta.kit?.at ?? {};
  // pieces the visitor moved stand where they were put, and go first
  for (const p of base) {
    const m = at[p.id!]; if (!m) continue; const it = { ...p, x: m[0], z: m[1], r: m[2], moved: true }; if (!fits(it)) continue;
    kept.push({ ...it, s: style }); score += WEIGHT[p.k] ?? 1;
  }
  const bed = ours.find((p) => p.k === 'bed'), bedMoved = bed && at[bed.id!];
  if (bed && bedMoved && bedMoved[2] === base.find((p) => p.id === bed.id)!.r) bedShift = [bedMoved[0] - bed.x, bedMoved[1] - bed.z];   // its side tables go with it
  for (const p0 of ours) {
    // a moved piece that no longer fits where it was put (the room changed) goes back to our place for it
    if (kept.some((k) => k.id === p0.id)) continue;
    // side tables follow the bed; small pieces that are in the way are left out rather than moved
    const it = p0.k === 'sidetable' ? { ...p0, x: p0.x + bedShift[0], z: p0.z + bedShift[1] } : p0;
    const wt = WEIGHT[it.k] ?? 1;
    if (fits(it)) { kept.push({ ...it, s: style }); score += wt; continue; }
    if (it.extra) {
      // an added piece: the clear spot nearest where it was put, either way round
      let best: Item | null = null; let bd = Infinity;
      for (let x = box[0] + 0.2; x <= box[2] - 0.2; x += 0.1) for (let z = box[1] + 0.2; z <= box[3] - 0.2; z += 0.1) for (const r of [0, 90]) {
        const c = { ...it, x, z, r }; const dd = Math.hypot(x - it.x, z - it.z) + (r ? 0.05 : 0);
        if (dd < bd && fits(c)) { best = c; bd = dd; }
      }
      if (best) { kept.push({ ...best, s: style }); score += wt * 0.5; }
      continue;
    }
    if (it.k === 'sidetable' || it.k === 'plant' || it.k === 'chair' || it.k === 'sofaL') continue;
    // in the way: slide it, nearest first, until it is clear. A piece against a wall slides along that wall only,
    // so a TV or a wardrobe never ends up standing in the middle of the room
    const [a0, b0, a1, b1] = footprint(it)[0]; const near = 0.15;
    const onX = a0 - box[0] < near || box[2] - a1 < near, onZ = b0 - box[1] < near || box[3] - b1 < near;
    // a piece with a back (a WC, a bed) keeps it to its wall: it slides along that wall only
    const q = ((Math.round(it.r / 90) % 4) + 4) % 4, backed = BACKED[it.k] && backToWall(it, box);
    const alongX = backed ? q % 2 === 0 : !onX || onZ, alongZ = backed ? q % 2 === 1 : !onZ || onX;
    let moved: Item | null = null;
    for (const d of [0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1, 1.25, -1.25, 1.5, -1.5, 2, -2, 2.5, -2.5]) {
      const tries = [...(alongX ? [{ ...it, x: it.x + d }] : []), ...(alongZ ? [{ ...it, z: it.z + d }] : [])];
      for (const c of tries) if (!moved && fits(c)) moved = c;
      if (moved) break;
    }
    if (moved) { kept.push({ ...moved, s: style }); score += wt * 0.6; if (it.k === 'bed') bedShift = [moved.x - it.x, moved.z - it.z]; }
  }
  return { kept, score };
}
/** the pieces we give a room of its type and size, before any are left out or added */
export function roomPieces(room: Room): Kind[] {
  const kit = room.meta.kit ?? {};
  return [...new Set(place({ ...room, meta: { ...room.meta, kit: { ...kit, omit: [], extra: [] } } }).map((p) => p.k))];
}
/** pieces that may share floor: a rug under its table, a sink or hob set in a counter, counters meeting at a corner */
function mayShare(a: Kind, b: Kind) {
  const p = new Set([a, b]);
  return (p.has('rug') && p.has('coffee')) || (p.has('counter') && (p.has('sink') || p.has('hob') || p.size === 1));
}
function place(room: Room): Item[] {
  const [x0, z0, x1, z1] = fitBox(room); const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const it: Item[] = []; const add = (k: Kind, x: number, z: number, iw: number, id: number, r = 0) => it.push({ k, x, z, w: iw, d: id, r });
  const kit = room.meta.kit ?? {};
  switch (room.meta.type) {
    case 'Bedroom': {
      if (d < 2.1 && w >= 2.1 && d >= 1.2) {
        // a shallow room (a pod's day room): the bed along the long wall, its head at the end wall
        const bw = BED_SIZES.find((x) => x.id === kit.bed)?.w ?? 0.9; const b = Math.min(bw, d - 0.3);
        add('bed', x1 - 1.0, z1 - b / 2 - 0.05, b, 2.0, 90);
        break;
      }
      if (w < 1.4 || d < 2.1) break;
      const want = BED_SIZES.find((x) => x.id === kit.bed)?.w;
      const bw = want && want <= w - 0.3 ? want : w >= 2.6 ? 1.6 : 0.95, bx = w >= 3.6 ? x0 + 0.75 + bw / 2 + 0.55 : cx;
      add('bed', bx, z0 + 1.05, bw, 2.0);
      if (w >= bw + 1.0) { add('sidetable', bx - bw / 2 - 0.3, z0 + 0.25, 0.42, 0.4); add('sidetable', bx + bw / 2 + 0.3, z0 + 0.25, 0.42, 0.4); }
      if (w >= 3.6) add('wardrobe', x0 + 0.33, cz, 0.6, Math.min(d - 0.4, 1.8));
      else if (d >= 3.2) add('wardrobe', cx, z1 - 0.33, Math.min(w - 0.4, 1.6), 0.6);
      if (w >= 2.4 && d >= 2.9) add('plant', x1 - 0.3, z1 - 0.3, 0.4, 0.4);
      break;
    }
    case 'Living': {
      if (w < 2 || d < 2) break;
      const L = kit.sofa ? kit.sofa === 'L' && w >= 3 && d >= 2.6 : w >= 3 && d >= 2.6;
      if (L) {
        // the L-sofa in a corner, the rug and table in its corner, and the TV on the wall facing the sofa's long seat,
        // centred on the coffee table, about three metres from where you sit
        const sd = Math.min(2.2, d - 0.5), sz = z1 - 0.1 - sd / 2;
        add('sofaL', x0 + 0.1 + 0.95, sz, 1.9, sd);
        const rx = x0 + 0.1 + 0.85 + 0.15 + 0.65, rz = sz + sd / 2 - 0.85 - 0.15 - 0.5;
        add('rug', rx, rz, 1.3, 1.0); add('coffee', rx, rz, 0.8, 0.45);
        add('tv', Math.min(rx, x1 - 0.8), z0 + 0.25, 0.4, 1.4, 90);
      } else {
        add('sofa', cx, z0 + 0.48, Math.min(kit.sofa === '2' ? 1.6 : 2.1, w - 0.4), 0.85);
        add('rug', cx, z0 + 1.55, 1.4, 1.0); add('coffee', cx, z0 + 1.55, 0.9, 0.5);
        // the TV across from the sofa, on the far wall
        if (d >= 2.8) add('tv', cx, z1 - 0.25, 0.4, 1.4, 90);
      }
      add('plant', x0 + 0.32, z0 + 0.32, 0.45, 0.45);
      break;
    }
    case 'Dining': {
      if (w < 1.8 || d < 1.8) break;
      const tw = Math.min(kit.table === '4' ? 1.2 : 1.8, w - 1.2), td = Math.min(kit.table === '4' ? 0.8 : 0.95, d - 1.1);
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
      // the shower takes the far corner first (glass on its two room sides), then the WC and basin along the back wall
      if (w >= 1.4 && d >= 1.4) { const sw = w >= 2.6 && d >= 2.2 ? 1.2 : 0.9, sd = d >= 2.2 ? 0.9 : 0.86; add('shower', x1 - sw / 2 - 0.02, z1 - sd / 2 - 0.02, sw, sd); }
      add('wc', x0 + 0.28, z0 + 0.34, 0.4, 0.62);
      add('basin', x1 - 0.32, z0 + 0.24, 0.5, 0.42);
      if (w >= 2.6) add('basin', x1 - 0.9, z0 + 0.24, 0.5, 0.42);
      break;
    }
    case 'Hall': {
      // a hall stays clear to walk through: a plant in a corner at most
      if (w >= 1.8 && d >= 1.8) add('plant', x0 + 0.3, z0 + 0.3, 0.4, 0.4);
      break;
    }
    case 'Store': case 'Utility': {
      add('shelf', cx, z0 + 0.22, Math.max(0.5, w - 0.2), 0.4);
      if (d >= 1.5) add('shelf', x0 + 0.22, cz + 0.2, 0.4, Math.max(0.5, d - 0.7));
      if (room.meta.type === 'Utility' && w >= 1.2) add('desk', x1 - 0.5, z1 - 0.35, 0.9, 0.55);
      break;
    }
  }
  // pieces left out, then pieces added (put by the back wall to start; furnish finds each a clear spot)
  const omit = new Set(kit.omit ?? []);
  const out = it.filter((p) => !omit.has(p.k));
  for (const k of kit.extra ?? []) { const e = EXTRAS.find((x) => x.k === k); if (e) out.push({ k, x: cx, z: z0 + e.d / 2 + 0.05, w: e.w, d: e.d, r: 0, extra: true }); }
  return out;
}
