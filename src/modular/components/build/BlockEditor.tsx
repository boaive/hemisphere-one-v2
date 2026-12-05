/**
 * Design the block, step one: the walls. The House plan opens on a ready one-bedroom layout at a usual size, and its
 * size can be changed; Shell A and Shell B keep their fixed sizes. Walls go on the grid lines one segment at a time
 * (click, or drag along a line), in 2D or in 3D; a wall can be picked and moved (dragged, or a distance typed) and the
 * walls that end on it follow. Doors go in partitions, windows on the outer walls. Each room gets a type, a wall
 * finish and colour (previewed in the controls, since a plan cannot show a wall's face) and a floor (build/block.ts).
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Safe from './Safe';
import {
  FLOORS, HOUSE_SIZE, ROOM_TYPES, STEPS, WALL_COLOURS, WALL_FINISHES, WINDOWS, allSegments, blockedDoors, blocks, planChecks, cellRooms, doorSpecOf, segSides, DOOR_TYPES, WIN_STYLES, WIN_W, colourHex, crampedRooms, fitBox, furnishPlan, gridOf, MIN_ROOM,
  isOuter, inwardOf, snapOf, partitionOf, roomsOf, runsOf, segEnds, segKey, solidOf, useBlocks, openingClashes, type BlockLayout, type PlanId, type Run,
} from '../../build/block';
import { FloorPatterns, Piece } from './blockArt';
import { finishURL } from './finishes';
import { floorURL } from './floors';
import { downloadPNG, downloadSVG, planSheet, printPDF } from '../../build/planSheet';
import { BED_SIZES, EXTRAS, FURN_STYLES, POD, KIND_NAME, SOFA_SIZES, TABLE_SIZES, doorClearances, furnish, furnStyle, itemStands, roomPieces, windowStrips, withItemAt, type Kind } from '../../build/block';

// the 3D view (three.js) loads only when it is opened
let block3dReady = false;
let block3d: Promise<unknown> | null = null;
const load3d = () => (block3d ??= import('./Block3D').then((m) => { block3dReady = true; return m; }));
const Block3D = lazy(() => import('./Block3D'));
import { Joystick } from './stick';

type Paper = 'mat' | 'green' | 'blue';
const PAPERS: { id: Paper; name: string }[] = [{ id: 'mat', name: 'Green grid' }, { id: 'green', name: 'Light green grid paper' }, { id: 'blue', name: 'Blue grid paper' }];
type Tool = 'select' | 'wall' | 'door' | 'window' | 'room' | 'view' | 'furn';
/** the planner goes step by step: walls first, then doors and windows, then each room's finishes, then furniture */
type Step = 'walls' | 'openings' | 'rooms' | 'furniture';
const STEP_UI: { id: Step; label: string; tools: Tool[] }[] = [
  { id: 'walls', label: 'Walls', tools: ['select', 'wall'] },
  { id: 'openings', label: 'Doors & windows', tools: ['door', 'window'] },
  { id: 'rooms', label: 'Rooms & finishes', tools: ['room'] },
  { id: 'furniture', label: 'Furniture', tools: ['view', 'furn'] },
];
const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: 'room', label: 'Rooms', hint: 'Click a room to say what it is, then choose its wall finish, wall colour and floor.' },
  { id: 'view', label: 'View', hint: 'Our furniture for each kind of room, kept clear of the doors. Click a room to choose its style, the size of its main piece, and the pieces it keeps or adds.' },
  { id: 'furn', label: 'Move furniture', hint: 'Drag a piece of furniture to move it; R (or Turn) turns the one you picked. Red means it can’t stand there: it must stay in its room, clear of the doors and of other pieces.' },
  { id: 'select', label: 'Move', hint: 'Click a wall to move it: drag it, or type its distance. A room can be no smaller than 1.2 m across.' },
  { id: 'wall', label: 'Walls', hint: 'Click a grid line to add a wall, click it again to remove it. Drag along the grid to draw several.' },
  { id: 'door', label: 'Doors', hint: 'Click a wall to put a door in it; click a door to choose its type, width, swing and hinge. A door in an outer wall is the entrance. Red means it has no room to open.' },
  { id: 'window', label: 'Windows', hint: 'Click an outer wall to add a window; click a window to choose its size (T1 to T4) and how it opens.' },
];
// the pods come first (developer, 2026-12-05: "our priority should be the shell A and shell B")
const PLANS: { id: PlanId; label: string }[] = [{ id: 'A', label: 'Shell A' }, { id: 'B', label: 'Shell B' }, { id: 'H', label: 'House' }];
const T_OUT = 0.2, T_IN = 0.1;
const m = (v: number) => `${v.toFixed(2)} m`;

/** one piece of the drawing grid under the pointer: its stored segments, in order, and its ends */
interface Hit { id: string; keys: string[]; ends: [number, number, number, number] }

export default function BlockEditor() {
  const [plan, setPlan] = useState<PlanId>('A');
  const [stepUI, setStepUI] = useState<Step>('walls');
  const [tool, setTool] = useState<Tool>('select');
  const notice = useBlocks((s) => s.notice);
  useEffect(() => { if (!notice) return; const id = setTimeout(() => blocks.dismiss(), 6000); return () => clearTimeout(id); }, [notice]);
  const [selRoom, setSelRoom] = useState<string | null>(null);
  const [selWall, setSelWall] = useState<string | null>(null);
  const [selOpen, setSelOpen] = useState<string | null>(null);   // the door or window picked
  const [view, setViewNow] = useState<'2d' | '3d'>('2d');
  // the 3D view's code is big: while it loads the plan stays on screen with a note, then the view changes
  const [loading3d, setLoading3d] = useState(false);
  // 3D shows only once it has drawn; until then the 2D plan stays, with a note
  const [ready3d, setReady3d] = useState(false);
  const wants3d = useRef(false);
  const setView = (v: '2d' | '3d') => {
    if (v === '3d' && (view === '3d' || loading3d)) return;
    setReady3d(false); wants3d.current = false;
    if (v === '2d') { setLoading3d(false); setViewNow(v); return; }
    setLoading3d(true);
    if (block3dReady) { setViewNow('3d'); return; }
    wants3d.current = true;
    load3d().then(() => { if (wants3d.current) setViewNow('3d'); }, () => setLoading3d(false));
  };
  // fetch it quietly once the planner is idle, so the first press is quick
  useEffect(() => { const w = window as Window & { requestIdleCallback?: (f: () => void) => number }; const go = () => { load3d().catch(() => {}); }; if (w.requestIdleCallback) w.requestIdleCallback(go); else setTimeout(go, 2500); }, []);
  const [cut, setCut] = useState(true);
  const [walk, setWalk] = useState(false);
  const walkInput = useRef({ x: 0, y: 0 });
  useEffect(() => { if (view !== '3d') setWalk(false); }, [view]);
  // grid paper: a green cutting mat (the default), or light green or blue engineering paper
  const [paper, setPaper] = useState<Paper>(() => { const v = typeof localStorage !== 'undefined' ? localStorage.getItem('h1.modular.paper/v2') : null; return PAPERS.some((p) => p.id === v) ? (v as Paper) : 'mat'; });
  useEffect(() => { try { localStorage.setItem('h1.modular.paper/v2', paper); } catch { /* private mode */ } }, [paper]);
  const [hot, setHot] = useState<string | null>(null);   // the grid line under the pointer
  const b = useBlocks((s) => s[plan]);
  useBlocks((s) => s.rev);
  const { L, D, step, nx, nz } = gridOf(plan, b);
  const rooms = useMemo(() => roomsOf(plan, b), [plan, b]);
  const runs = useMemo(() => runsOf(plan, b), [plan, b]);
  const segs = useMemo(() => allSegments(plan, b), [plan, b]);
  // the drawing grid (g) can be coarser than the stored one (step): each piece of it is one or more stored segments
  const g = snapOf(b);
  const onG = (v: number) => Math.abs(v / g - Math.round(v / g)) < 1e-6;
  const hits = useMemo(() => {
    const by = new Map<string, Hit>();
    for (const k of segs) {
      const [d, a, c] = k.split(','); const horiz = d === 'h'; const line = horiz ? +c : +a, idx = horiz ? +a : +c;
      if (!(line === 0 || line === (horiz ? nz : nx) || onG(line * step))) continue;
      const id = `${d},${Math.floor((idx * step + 1e-9) / g)},${line}`;
      const [x1, y1, x2, y2] = segEnds(k, step); const h = by.get(id);
      if (!h) by.set(id, { id, keys: [k], ends: [x1, y1, x2, y2] }); else { h.keys.push(k); h.ends[2] = x2; h.ends[3] = y2; }
    }
    return [...by.values()];
  }, [segs, step, g, nx, nz]);   // eslint-disable-line react-hooks/exhaustive-deps
  const hitOf = useMemo(() => new Map(hits.map((h) => [h.id, h])), [hits]);
  const hitAt = useMemo(() => { const m = new Map<string, Hit>(); for (const h of hits) for (const k of h.keys) m.set(k, h); return m; }, [hits]);
  const walls = useMemo(() => new Set(b.walls), [b.walls]);
  const items = useMemo(() => (stepUI === 'furniture' ? furnishPlan(plan, b, rooms) : []), [stepUI, plan, b, rooms]);
  // moving furniture: the piece picked, and the one being dragged (where it is now, and whether it may stand there)
  const [selItem, setSelItem] = useState<{ room: string; id: string } | null>(null);
  const itemDrag = useRef<null | { room: string; id: string; dx: number; dz: number; r: number; moved: boolean; at?: { room: string; id: string; x: number; z: number; r: number } }>(null);
  const [dragAt, setDragAt] = useState<null | { room: string; id: string; x: number; z: number; r: number }>(null);
  const dragOk = useMemo(() => {
    if (!dragAt) return true; const meta = b.rooms[dragAt.room] ?? rooms.find((q) => q.key === dragAt.room)?.meta; if (!meta) return false;
    return itemStands(plan, withItemAt(b, dragAt.room, meta, dragAt.id, dragAt.x, dragAt.z, dragAt.r), dragAt.room, dragAt.id);
  }, [dragAt, b, plan, rooms]);
  const itemOf = (room: string, id: string) => items.find((it) => it.room === room && it.id === id);
  const turnItem = () => { if (!selItem) return; const it = itemOf(selItem.room, selItem.id); if (it) blocks.placeItem(plan, selItem.room, selItem.id, it.x, it.z, it.r + 90); };
  useEffect(() => { setSelItem(null); setDragAt(null); itemDrag.current = null; }, [plan, stepUI]);
  useEffect(() => {
    const SNAP = 0.05;
    const mv = (e: PointerEvent) => {
      const d = itemDrag.current; if (!d) return; const [x, y] = toPlan(e);
      d.moved = true; d.at = { room: d.room, id: d.id, x: Math.round((x - d.dx) / SNAP) * SNAP, z: Math.round((y - d.dz) / SNAP) * SNAP, r: d.r }; setDragAt(d.at);
    };
    const up = () => {
      const d = itemDrag.current; itemDrag.current = null; if (!d) return;
      if (d.moved && d.at) blocks.placeItem(plan, d.at.room, d.at.id, d.at.x, d.at.z, d.at.r);
      setDragAt(null);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    return () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  }, [plan]);   // eslint-disable-line react-hooks/exhaustive-deps
  const room = rooms.find((r) => r.key === selRoom) ?? null;
  const part = selWall ? partitionOf(b, selWall) : null;
  useEffect(() => { if (selRoom && !room) setSelRoom(null); }, [room, selRoom]);
  const pick = (p: PlanId) => { setPlan(p); setSelRoom(null); setSelWall(null); };
  const go = (s: Step) => { setStepUI(s); setTool(STEP_UI.find((x) => x.id === s)!.tools[0]); setSelRoom(null); setSelWall(null); setSelOpen(null); };
  useEffect(() => { setSelOpen(null); }, [plan, tool]);
  // the picked opening, if it is still there
  const open = selOpen && (b.doors.includes(selOpen) ? 'door' : b.windows[selOpen] ? 'window' : null);
  const stepIdx = STEP_UI.findIndex((x) => x.id === stepUI);

  // the workspace: the planner can fill the screen, like a drawing program, with zoom and pan, a cursor readout and keys
  const root = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  // the first time: a short guide, suggesting the full-screen workspace
  const [guide, setGuide] = useState(() => { try { return !localStorage.getItem('h1.modular.guide'); } catch { return false; } });
  const closeGuide = (goFull: boolean) => { setGuide(false); try { localStorage.setItem('h1.modular.guide', '1'); } catch { /* private mode */ } if (goFull) toggleFull(); };
  const [zoom, setZoom] = useState<null | { x: number; y: number; w: number; h: number }>(null);   // null: the whole plan
  const [cursor, setCursor] = useState<null | [number, number]>(null);
  const toggleFull = () => {
    if (full) { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); setFull(false); setZoom(null); return; }
    setFull(true); root.current?.requestFullscreen?.().catch(() => {});   // the browser's own full screen where allowed; the page fills the window either way
  };
  useEffect(() => {
    const off = () => { if (!document.fullscreenElement) { setFull(false); setZoom(null); } };
    document.addEventListener('fullscreenchange', off); return () => document.removeEventListener('fullscreenchange', off);
  }, []);
  useEffect(() => { if (!full) return; const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o; }; }, [full]);

  // drawing: the first segment decides add or remove, the rest follow while the pointer is down
  const drag = useRef<null | boolean>(null);
  // moving a wall: where the pointer started, across the wall, and how many steps it has moved
  const move = useRef<null | { key: string; from: number; line: number; moved: number; horiz: boolean; marked: boolean }>(null);
  const svg = useRef<SVGSVGElement>(null);
  const toPlan = (e: { clientX: number; clientY: number }) => {
    const ctm = svg.current?.getScreenCTM(); if (!ctm) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse()); return [p.x, p.y];
  };
  useEffect(() => {
    const up = () => { drag.current = null; move.current = null; };
    const mv = (e: PointerEvent) => {
      const mo = move.current; if (!mo) return;
      // the wall lands on the drawing grid's lines (an off-grid wall snaps onto one), once the pointer has really moved
      const [x, y] = toPlan(e); const pos = mo.horiz ? y : x; if (!mo.moved && Math.abs(pos - mo.from) < Math.min(0.15, g / 3)) return;
      const by = Math.round((Math.round(pos / g) * g) / step) - (mo.line + mo.moved); if (!by) return;
      if (!mo.marked) { blocks.mark(); mo.marked = true; }
      const k = blocks.moveWall(plan, mo.key, by, false);
      if (k) { mo.key = k; mo.moved += by; setSelWall(k); }
    };
    addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('pointermove', mv);
    return () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('pointermove', mv); };
  }, [plan, step, g]);

  // pick a wall up with Move: select it, and drag from here
  const grab = (w: string, e?: { clientX: number; clientY: number }) => {
    setSelWall(w); setSelRoom(null);
    if (e) { const [x, y] = toPlan(e); const horiz = w[0] === 'h'; const [, a, c] = w.split(','); move.current = { key: w, from: horiz ? y : x, line: horiz ? +c : +a, moved: 0, horiz, marked: false }; }
  };
  const onSeg = (id: string, start: boolean, e?: { clientX: number; clientY: number }) => {
    const h = hitOf.get(id); if (!h) return;
    const outer = isOuter(h.keys[0], plan, b);
    // doors and windows go in the stored segment at the piece's middle, or the one already holding one
    const k = h.keys.find((x) => b.doors.includes(x) || b.windows[x]) ?? h.keys[Math.floor((h.keys.length - 1) / 2)];
    if (tool === 'select') {
      const w = h.keys.find((x) => walls.has(x));
      if (!start || !w) return;
      grab(w, e);
    } else if (tool === 'wall' && !outer) {
      if (start) { drag.current = !h.keys.every((x) => walls.has(x)); blocks.mark(); }
      if (drag.current !== null) blocks.setWalls(plan, h.keys, drag.current, false);
    } else if (start && tool === 'door' && (walls.has(k) || outer)) {
      // a click on a door picks it; on a plain wall, puts a door in and picks it
      if (!b.doors.includes(k)) blocks.toggleDoor(plan, k);
      setSelOpen(blocks.get()[plan].doors.includes(k) ? k : null);
    } else if (start && tool === 'window' && outer) {
      if (!b.windows[k] && !b.doors.includes(k)) { if (!blocks.setWindow(plan, k, 'T2')) blocks.setWindow(plan, k, 'T1'); }
      setSelOpen(blocks.get()[plan].windows[k] ? k : null);
    }
  };
  const usable = (h: Hit) => {
    const outer = isOuter(h.keys[0], plan, b); const any = h.keys.some((k) => walls.has(k));
    return tool === 'door' ? any || outer : tool === 'select' ? any : tool === 'wall' ? !outer : tool === 'window' ? outer : false;
  };
  // the stored-grid test the 3D view uses (it draws on the stored segments)
  const usableSeg = (k: string) => { const outer = isOuter(k, plan, b); return tool === 'door' ? walls.has(k) || outer : tool === 'select' ? walls.has(k) : tool === 'wall' ? !outer : tool === 'window' ? outer : false; };
  const onRoom = (key: string) => { setSelRoom(key); setSelWall(null); };

  // the selected wall: its distance from the back (or left) wall, and the clear space either side of it
  const wallInfo = useMemo(() => {
    if (!part) return null;
    const mid = Math.floor((part.lo + part.hi + 1) / 2 - 0.5);
    const lim = part.horiz ? nz : nx;
    const hit = (line: number) => line === 0 || line === lim || walls.has(part.horiz ? segKey('h', mid, line) : segKey('v', line, mid));
    let a = part.line - 1; while (!hit(a)) a--;
    let c = part.line + 1; while (!hit(c)) c++;
    return { len: part.segs.length * step, at: part.line * step, before: (part.line - a) * step, after: (c - part.line) * step, a: a * step, c: c * step, mid: (mid + 0.5) * step };
  }, [part, nz, nx, walls, step]);
  const [typed, setTyped] = useState('');
  useEffect(() => { setTyped(wallInfo ? wallInfo.at.toFixed(2) : ''); }, [wallInfo?.at, selWall]);   // eslint-disable-line react-hooks/exhaustive-deps
  const moveTo = (metres: number) => {
    if (!part || !selWall || !Number.isFinite(metres)) return;
    const k = blocks.moveWall(plan, selWall, Math.round(metres / step) - part.line); if (k) setSelWall(k);
  };
  // one press: to the next line of the drawing grid that way
  const nudge = (dir: number) => {
    if (!selWall || !part) return;
    const at = part.line * step; const to = dir > 0 ? (Math.floor(at / g + 1e-6) + 1) * g : (Math.ceil(at / g - 1e-6) - 1) * g;
    const k = blocks.moveWall(plan, selWall, Math.round(to / step) - part.line); if (k) setSelWall(k);
  };

  // dimension chains: where the partitions meet the back wall and the left wall
  const chains = useMemo(() => {
    const xs = new Set([0, L]), zs = new Set([0, D]);
    for (const r of runs) if (!r.outer) { if (!r.horiz && r.u0 === 0) xs.add(r.at); if (r.horiz && r.u0 === 0) zs.add(r.at); }
    const s = (v: Set<number>) => [...v].sort((p, q) => p - q);
    return { xs: s(xs), zs: s(zs) };
  }, [runs, L, D]);

  // a line the tool in hand may not use shows red, with what it would spoil: the too-small room, or the door it blocks
  const ghost = useMemo(() => {
    const h = hot ? hitOf.get(hot) : null; if (!h) return null;
    const mid = h.keys.find((x) => b.doors.includes(x)) ?? h.keys[Math.floor((h.keys.length - 1) / 2)];
    let next;
    if (tool === 'wall' && !h.keys.every((k) => walls.has(k)) && !isOuter(mid, plan, b)) next = { ...b, walls: [...new Set([...b.walls, ...h.keys])] };
    else if (tool === 'door' && (walls.has(mid) || isOuter(mid, plan, b)) && !b.doors.includes(mid)) { const windows = { ...b.windows }; delete windows[mid]; next = { ...b, doors: [...b.doors, mid], windows }; }
    else return null;
    const id = (r: { cells: number[][] }) => r.cells.map((c) => c.join(',')).join(';');
    const before = new Set(crampedRooms(plan, b).map(id));
    const rooms = tool === 'wall' ? crampedRooms(plan, next).filter((r) => !before.has(id(r))) : [];
    const was = new Set(blockedDoors(plan, b).map((z) => z.key));
    const zones = blockedDoors(plan, next).filter((z) => !was.has(z.key));
    if (!rooms.length && !zones.length) return null;
    return { rooms, zones, why: rooms.length ? `Too small: a room needs ${MIN_ROOM.width} m across and ${MIN_ROOM.area} m²` : tool === 'door' ? 'No room for this door to open' : 'In a door’s way' };
  }, [tool, hot, walls, plan, b]);
  // the door or window the tool would put in at stored segment k, as the plan would be with it: drawn yellow where it fits,
  // red where it would be refused (no room to open, or it runs into a junction or another opening)
  const openingAt = (k: string): { layout: BlockLayout; key: string; bad: boolean; r: Run; o: Run['openings'][number] } | null => {
    if (b.doors.includes(k) || b.windows[k]) return null;
    const outer = isOuter(k, plan, b);
    const tries: BlockLayout[] = [];
    if (tool === 'door' && (walls.has(k) || outer)) { const windows = { ...b.windows }; delete windows[k]; tries.push({ ...b, doors: [...b.doors, k], windows }); }
    if (tool === 'window' && outer) for (const w of ['T2', 'T1'] as const) tries.push({ ...b, windows: { ...b.windows, [k]: w } });
    if (!tries.length) return null;
    const clash0 = openingClashes(plan, b).length, block0 = blockedDoors(plan, b).length;
    const fits = (n: BlockLayout) => openingClashes(plan, n).length <= clash0 && blockedDoors(plan, n).length <= block0;
    const layout = tries.find(fits) ?? tries[0];
    for (const r of runsOf(plan, layout)) { const o = r.openings.find((x) => x.key === k); if (o) return { layout, key: k, bad: !fits(layout), r, o }; }
    return null;
  };
  const preview = useMemo(() => {
    const h = hot ? hitOf.get(hot) : null; if (!h || (tool !== 'door' && tool !== 'window')) return null;
    if (h.keys.some((x) => b.doors.includes(x) || b.windows[x])) return null;   // a click there picks the one that is in
    return openingAt(h.keys[Math.floor((h.keys.length - 1) / 2)]);
  }, [hot, hitOf, tool, b, plan, walls]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pad = 1.25;
  const whole = { x: -pad, y: -pad, w: L + 2 * pad, h: D + 2 * pad };
  const vb = zoom ?? whole;
  useEffect(() => { setZoom(null); }, [plan, L, D]);
  // zoom by a factor about the middle of the view (the + and - buttons)
  const zoomBy = (f: number) => setZoom((z) => {
    const c = z ?? whole; const w = Math.min(Math.max(c.w * f, 1.5), whole.w * 3); const g = w / c.w;
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2; return { x: cx - (c.w * g) / 2, y: cy - (c.h * g) / 2, w, h: c.h * g };
  });
  // in the workspace the wheel zooms about the pointer, and the middle button (or Space held) pans
  const pan = useRef<null | { x: number; y: number; vb: typeof vb }>(null);
  const space = useRef(false);
  useEffect(() => {
    const el = svg.current; if (!el || view !== '2d') return;
    const wheel = (e: WheelEvent) => {
      // in full screen the wheel zooms; in the page it scrolls the page, and Ctrl + wheel (or a pinch) zooms
      if (!full && !e.ctrlKey) return;
      e.preventDefault();
      const [px, py] = toPlan(e); const k = Math.min(Math.max(e.deltaY > 0 ? 1.15 : 1 / 1.15, 0), 10);
      setZoom((z) => {
        const c = z ?? whole; const w = Math.min(Math.max(c.w * k, 1.5), whole.w * 3); const f = w / c.w;
        return { x: px - (px - c.x) * f, y: py - (py - c.y) * f, w, h: c.h * f };
      });
    };
    const down = (e: PointerEvent) => {
      const t = e.target as Element; const onPaper = t.classList?.contains('blk__paper-hit') || !!t.closest?.('.blk__room');   // the grid or a room's floor: drag to pan
      if (e.button !== 1 && !(e.button === 0 && (space.current || onPaper))) return;
      e.preventDefault(); e.stopPropagation(); pan.current = { x: e.clientX, y: e.clientY, vb };
    };
    const mv = (e: PointerEvent) => {
      const p = pan.current; if (!p) return;
      const r = el.getBoundingClientRect(); const s = Math.max(p.vb.w / r.width, p.vb.h / r.height);
      setZoom({ ...p.vb, x: p.vb.x - (e.clientX - p.x) * s, y: p.vb.y - (e.clientY - p.y) * s });
    };
    const up = () => { pan.current = null; };
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('pointerdown', down, true);
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', down, true); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
  });
  // keys: V move, W walls, D doors, N windows, R rooms, F furniture, 2 / 3 views, Ctrl+Z undo, Delete removes the picked wall,
  // 0 fits the plan, Space pans, Esc leaves the picked wall (and then the workspace)
  const removePicked = () => {
    if (selWall) { blocks.removeWall(plan, selWall); setSelWall(null); }
    else if (selOpen && open === 'door') { blocks.toggleDoor(plan, selOpen); setSelOpen(null); }
    else if (selOpen && open === 'window') { blocks.setWindow(plan, selOpen, null); setSelOpen(null); }
  };
  // the plan as a drawing sheet: PDF (print), PNG or SVG
  const [sheetOpen, setSheetOpen] = useState(false);
  const exportPlan = (kind: 'pdf' | 'png' | 'svg') => {
    setSheetOpen(false);
    const name = PLANS.find((p) => p.id === plan)!.label;
    const { svg } = planSheet(plan, b, { title: plan === 'H' ? 'House plan' : `${name} plan`, planName: name });
    const file = `hemisphere-one-${name.toLowerCase().replace(/\s+/g, '-')}-plan`;
    if (kind === 'svg') downloadSVG(svg, file); else if (kind === 'png') downloadPNG(svg, file);
    else if (!printPDF(svg, file)) blocks.notify('Allow pop-ups for this site to print the plan, or download it as PNG.');
  };
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest?.('input, select, textarea')) return;
    const k = e.key.toLowerCase();
    // walking: the walker has the keys; Esc steps back out (the click that looks round leaves focus on the page, so take it from anywhere)
    if (walk) { if (k === 'escape') { e.preventDefault(); setWalk(false); } return; }
    if (!full && !root.current?.contains(t)) return;
    const use = (tl: Tool) => { const st = STEP_UI.find((x) => x.tools.includes(tl))!; if (st.id !== stepUI) go(st.id); setTool(tl); setSelWall(null); };
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); blocks.undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === ' ') { space.current = true; if (full) e.preventDefault(); return; }
    const acts: Record<string, () => void> = {
      v: () => use('select'), w: () => use('wall'), d: () => use('door'), n: () => use('window'), f: () => use('view'), m: () => use('furn'),
      // R turns the picked piece of furniture; otherwise it picks the Rooms tool
      r: () => { if (tool === 'furn' && selItem) turnItem(); else use('room'); },
      '2': () => setView('2d'), '3': () => setView('3d'), '0': () => setZoom(null),
      delete: () => removePicked(),
      backspace: () => removePicked(),
      escape: () => { if (selWall || selRoom || selOpen) { setSelWall(null); setSelRoom(null); setSelOpen(null); } else if (full) toggleFull(); },
    };
    if (acts[k]) { e.preventDefault(); acts[k](); }
  };
  useEffect(() => {
    const kd = (e: KeyboardEvent) => keyRef.current(e);
    const ku = (e: KeyboardEvent) => { if (e.key === ' ') space.current = false; };
    addEventListener('keydown', kd); addEventListener('keyup', ku);
    return () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); };
  }, []);
  const area = rooms.reduce((s, r) => s + r.area, 0);
  const checks = useMemo(() => planChecks(plan, b), [plan, b]);
  const wallLen = b.walls.length * step;
  const winCount = WINDOWS.map((w) => [w, Object.values(b.windows).filter((x) => x === w).length] as const).filter(([, n]) => n);
  const label = (p: PlanId) => (p === 'H' ? `${L} × ${D} m` : p === 'A' ? '6 × 3 m' : '3 × 3 m');

  return (
    <div ref={root} className={`blk ${full ? 'blk--full' : ''}`} tabIndex={-1}>
      <ol className="blk__steps" aria-label="Steps">
        {STEP_UI.map((x, i) => (
          <li key={x.id}>
            <button className={stepUI === x.id ? 'is-on' : i < stepIdx ? 'is-done' : ''} aria-current={stepUI === x.id ? 'step' : undefined} onClick={() => go(x.id)}>
              <b>{i + 1}</b>{x.label}
            </button>
          </li>
        ))}
      </ol>
      <div className="blk__stage">
        <div className="blk__bar">
          <div className="blk__seg" role="group" aria-label="Plan">
            {PLANS.map((p) => (
              <button key={p.id} className={plan === p.id ? 'is-on' : ''} aria-pressed={plan === p.id} onClick={() => pick(p.id)}>
                {p.label} <small>{p.id === plan || p.id !== 'H' ? label(p.id) : ''}</small>
              </button>
            ))}
          </div>
          <div className="blk__seg" role="group" aria-label="View">
            {(['2d', '3d'] as const).map((v) => (
              <button key={v} className={view === v ? 'is-on' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{v.toUpperCase()}</button>
            ))}
          </div>
          {STEP_UI[stepIdx].tools.length > 1 && <div className="blk__seg" role="group" aria-label="Tool">
            {TOOLS.filter((x) => STEP_UI[stepIdx].tools.includes(x.id)).map((x) => (
              <button key={x.id} className={tool === x.id ? 'is-on' : ''} aria-pressed={tool === x.id} onClick={() => { setTool(x.id); setSelWall(null); }}>{x.label}</button>
            ))}
          </div>}
          <div className="blk__seg blk__seg--quiet">
            <label className="blk__grid">
              Grid
              <select value={g} onChange={(e) => blocks.setStep(plan, +e.target.value)}>
                {STEPS.filter((s) => plan === 'H' || (L / s) % 1 === 0).map((s) => <option key={s} value={s}>{s} m</option>)}
              </select>
            </label>
            {view === '2d' && (
              <span className="blk__paper" role="group" aria-label="Grid paper">
                {PAPERS.map((c) => <button key={c.id} className={`is-${c.id} ${paper === c.id ? 'is-on' : ''}`} aria-pressed={paper === c.id} aria-label={c.name} title={c.name} onClick={() => setPaper(c.id)} />)}
              </span>
            )}
            <button onClick={() => blocks.undo()} disabled={!blocks.canUndo()}>Undo</button>
            <button onClick={() => { if (confirm(plan === 'H' ? 'Go back to the ready one-bedroom layout?' : `Go back to the ready-made Shell ${plan} pod? Your changes to it go.`)) { blocks.reset(plan); setSelRoom(null); setSelWall(null); } }}>{plan === 'H' ? 'Reset' : 'Ready-made pod'}</button>
            <button onClick={() => { blocks.clear(plan); setSelRoom(null); setSelWall(null); }}>{plan === 'H' ? 'Clear' : 'Start empty'}</button>
            <span className="blk__export">
              <button onClick={() => setSheetOpen((v) => !v)} aria-expanded={sheetOpen}>Download plan</button>
              {sheetOpen && (
                <span className="blk__menu" role="menu">
                  <button role="menuitem" onClick={() => exportPlan('pdf')}>PDF (print, A3)</button>
                  <button role="menuitem" onClick={() => exportPlan('png')}>PNG image</button>
                  <button role="menuitem" onClick={() => exportPlan('svg')}>SVG drawing</button>
                </span>
              )}
            </span>
            <button className="blk__fullbtn" onClick={toggleFull} aria-pressed={full} title={full ? 'Leave the workspace (Esc)' : 'Open the full-screen workspace'}>
              {full ? 'Exit full screen' : 'Full screen'}
            </button>
          </div>
        </div>

        {guide && (
          <div className="blk__guide" role="dialog" aria-modal="false" aria-labelledby="blk-guide-h">
            <div>
              <h3 id="blk-guide-h">Plan your home in four steps</h3>
              <ol>
                <li><b>Walls:</b> start from our ready-made Shell A or Shell B pod; move its one inside wall, or draw your own I or L wall.</li>
                <li><b>Doors &amp; windows:</b> an entrance, a door into every room, windows for light.</li>
                <li><b>Rooms &amp; finishes:</b> what each room is, its wall finish, colour and floor.</li>
                <li><b>Furniture:</b> our pieces for each room, in your style and sizes.</li>
              </ol>
              <p>For the best experience, use <b>full screen</b>: a bigger drawing, zoom and pan, a cursor readout and keyboard shortcuts. Press Esc to come back.</p>
              <div className="blk__guide-btns">
                <button className="is-next" onClick={() => closeGuide(true)}>Open full screen</button>
                <button onClick={() => closeGuide(false)}>Continue here</button>
              </div>
            </div>
          </div>
        )}
        {loading3d && <p className="blk__loading3d" role="status"><span className="blk__spin" aria-hidden="true" />Rendering the 3D view. This can take a few seconds…</p>}
        {notice && <p className="blk__notice" role="status">{notice}<button onClick={() => blocks.dismiss()} aria-label="Dismiss">×</button></p>}
        {view === '3d' && (
          <div className={`blk__3dwrap ${ready3d ? '' : 'is-starting'}`} aria-hidden={!ready3d || undefined}>
            <Safe what="3D view" onClose={() => setView('2d')}>
            <Suspense fallback={<div className="blk__3dwait">Building the 3D view…</div>}>
              <Block3D t={plan} b={b} cut={cut} tool={tool} usable={(k) => hitAt.has(k) && usableSeg(k)} preview={(k) => { const h = hitAt.get(k); if (!h || h.keys.some((x) => b.doors.includes(x) || b.windows[x])) return null; const p = openingAt(h.keys[Math.floor((h.keys.length - 1) / 2)]); return p && { layout: p.layout, key: p.key, bad: p.bad }; }} onSeg={(k, s) => { const h = hitAt.get(k); if (h) onSeg(h.id, s); }} onRoom={onRoom}
                selWall={part?.segs ?? []} selRoom={selRoom} dragging={() => drag.current !== null} furnished={stepUI === 'furniture'}
                walk={walk} walkInput={walkInput} onReady={() => { setReady3d(true); setLoading3d(false); }} />
            </Suspense>
            </Safe>
            <div className="blk__3dtools">
              <button className={`blk__walkbtn ${walk ? 'is-on' : ''}`} onClick={() => setWalk((w) => !w)} aria-pressed={walk}>
                {walk ? 'Stop walking' : 'Walk through'}
              </button>
              {!walk && <button className="blk__cut" onClick={() => setCut((c) => !c)} aria-pressed={!cut}>{cut ? 'Show full height' : 'Cut the walls'}</button>}
            </div>
            {walk ? <>
              <p className="blk__3dhint blk__3dhint--walk"><span className="walk__keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows to walk · drag to look · <kbd>Shift</kbd> to hurry · <kbd>Esc</kbd> to stop</span><span className="walk__touch">Use the stick to walk · drag to look</span></p>
              <Joystick input={walkInput} />
            </> : <p className="blk__3dhint">Drag the floor to look around · scroll to zoom</p>}
          </div>
        )}
        {!(view === '3d' && ready3d) && (
        <div className="blk__planwrap">
        <svg ref={svg} className={`blk__plan blk__plan--${tool} blk__plan--${paper}`} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="group"
          onPointerMove={(e) => { const [x, y] = toPlan(e); setCursor([x, y]); }} onPointerLeave={() => setCursor(null)}
          aria-label={`Floor plan, ${L} by ${D} metres, grid every ${step} metres: ${rooms.length} room${rooms.length === 1 ? '' : 's'}`}>
          <FloorPatterns />
          <defs>
            <pattern id="paper" width="1" height="1" patternUnits="userSpaceOnUse">
              {[0.2, 0.4, 0.6, 0.8].map((v) => <g key={v}><line className="blk__paper-minor" x1={v} y1={0} x2={v} y2={1} /><line className="blk__paper-minor" x1={0} y1={v} x2={1} y2={v} /></g>)}
              <path className="blk__paper-major" d="M0 0 H1 M0 0 V1" />
            </pattern>
          </defs>
          {/* grid paper, metre squares in fifths */}
          {/* the paper runs well past the plan, so it fills whatever shape the view is */}
          <rect className="blk__paper-bg" x={-60} y={-60} width={L + 120} height={D + 120} />
          <rect className="blk__paper-hit" x={-60} y={-60} width={L + 120} height={D + 120} fill="url(#paper)" />
          {/* rooms: their floor finish; a click with Select picks the room */}
          {rooms.map((r) => (
            <g key={r.key} className={`blk__room ${selRoom === r.key ? 'is-sel' : ''}`} onClick={() => { if (tool === 'room' || tool === 'view') onRoom(r.key); }}>
              {r.cells.map(([x, z]) => <rect key={`${x},${z}`} x={x * step - 0.002} y={z * step - 0.002} width={step + 0.004} height={step + 0.004} fill={stepIdx >= 2 ? `url(#flr-${r.meta.floor})` : 'transparent'} />)}
            </g>
          ))}
          {/* the grid */}
          <g className="blk__grid-lines">
            {hits.map((h) => { const [x1, y1, x2, y2] = h.ends; return <line key={`g${h.id}`} x1={x1} y1={y1} x2={x2} y2={y2} />; })}
          </g>
          <g className={`blk__furniture ${tool === 'furn' ? 'is-movable' : ''}`} aria-hidden="true">{items.map((it, i) => {
            const dragging = dragAt && dragAt.room === it.room && dragAt.id === it.id;
            const shown = dragging ? { ...it, x: dragAt.x, z: dragAt.z, r: dragAt.r } : it;
            const sel = selItem && selItem.room === it.room && selItem.id === it.id;
            const turned = Math.round(shown.r / 90) % 2 !== 0; const fw = turned ? shown.d : shown.w, fd = turned ? shown.w : shown.d;
            return (
              <g key={i} className={`blk__item ${sel ? 'is-sel' : ''} ${dragging ? (dragOk ? 'is-drag' : 'is-drag is-bad') : ''}`}
                onPointerDown={tool === 'furn' ? (e) => {
                  e.preventDefault(); e.stopPropagation(); (e.target as Element).releasePointerCapture?.(e.pointerId);
                  // the planner takes the keys from here (R turns the piece)
                  root.current?.focus({ preventScroll: true });
                  const [x, y] = toPlan(e); setSelItem({ room: it.room!, id: it.id! }); setSelRoom(it.room!); setSelWall(null);
                  itemDrag.current = { room: it.room!, id: it.id!, dx: x - it.x, dz: y - it.z, r: it.r, moved: false };
                } : undefined}>
                <Piece it={shown} />
                {tool === 'furn' && <rect className="blk__itemhit" x={shown.x - fw / 2} y={shown.z - fd / 2} width={fw} height={fd} />}
              </g>
            );
          })}</g>
          {/* walls, cut round their doors and windows */}
          <g className="blk__walls">{runs.map((r, i) => <Wall key={i} r={r} />)}</g>
          {/* a partition off the drawing grid shows red: move it onto a line, or draw on a finer grid */}
          {g > step + 1e-9 && runs.filter((r) => !r.outer && (!onG(r.at) || !(r.u0 < 1e-6 || onG(r.u0)) || !(Math.abs(r.u1 - (r.horiz ? L : D)) < 1e-6 || onG(r.u1)))).map((r, i) => (
            <line key={`off${i}`} className="blk__offgrid"
              onPointerDown={(e) => { if (tool !== 'select') return; e.preventDefault(); e.stopPropagation(); (e.target as Element).releasePointerCapture?.(e.pointerId); grab(r.segs[0], e); }} x1={r.horiz ? r.u0 : r.at} y1={r.horiz ? r.at : r.u0} x2={r.horiz ? r.u1 : r.at} y2={r.horiz ? r.at : r.u1}>
              <title>{`Off the ${g} m grid: drag it onto a line with Move, or pick a finer grid`}</title>
            </line>
          ))}
          {/* the picked door or window */}
          {selOpen && runs.flatMap((r) => r.openings.filter((o) => o.key === selOpen).map((o) => {
            const t = 0.34; const box = r.horiz ? { x: o.u0, y: r.at - t / 2, width: o.u1 - o.u0, height: t } : { x: r.at - t / 2, y: o.u0, width: t, height: o.u1 - o.u0 };
            return <rect key={`so${o.key}`} className="blk__selopen" {...box} />;
          }))}
          {/* the selected wall, from junction to junction */}
          {part && part.segs.map((k) => {
            const [x1, y1, x2, y2] = segEnds(k, step); const t = T_IN + 0.03;
            return <rect key={`s${k}`} className="blk__selwall" x={Math.min(x1, x2) - (part.horiz ? 0 : t / 2)} y={Math.min(y1, y2) - (part.horiz ? t / 2 : 0)} width={part.horiz ? step : t} height={part.horiz ? t : step} />;
          })}
          {/* the selected wall's place: the clear space either side */}
          {part && wallInfo && (
            <g className="blk__dim blk__dim--live">
              <Dim horiz={!part.horiz} a={wallInfo.a} c={wallInfo.at} at={wallInfo.mid} />
              <Dim horiz={!part.horiz} a={wallInfo.at} c={wallInfo.c} at={wallInfo.mid} />
            </g>
          )}
          {/* the room a refused wall would make */}
          {ghost?.rooms.map((r) => <g key={`gh${r.key}`} className="blk__ghost">{r.cells.map(([x, z]) => <rect key={`${x},${z}`} x={x * step} y={z * step} width={step} height={step} />)}</g>)}
          {/* ...or the floor a door needs clear */}
          {ghost?.zones.map(({ key, rect: [x0, z0, x1, z1] }) => <g key={`gz${key}`} className="blk__ghost blk__ghost--door"><rect x={x0} y={z0} width={x1 - x0} height={z1 - z0} /></g>)}
          {/* room names, areas and sizes */}
          {rooms.map((r) => {
            const [x0, z0, x1, z1] = fitBox(r); const rect = Math.abs((x1 - x0) * (z1 - z0) - r.area) < 1e-6;
            return (
              <g key={`l${r.key}`} className="blk__label" transform={`translate(${r.centre[0]} ${r.centre[1]})`}>
                <text y={-0.06}>{r.meta.type}</text>
                <text className="blk__area" y={0.2}>{r.area.toFixed(1)} m²{rect ? ` · ${(x1 - x0).toFixed(2)} × ${(z1 - z0).toFixed(2)}` : ''}</text>
              </g>
            );
          })}
          {/* the door or window about to go in, as it will look */}
          {preview && <g className={`blk__preview ${preview.bad ? 'is-bad' : ''}`} pointerEvents="none"><Opening r={preview.r} o={preview.o} className="is-preview" /></g>}
          {/* hit targets for the tool in hand */}
          {hits.filter(usable).map((h) => {
            const k = h.id; const [x1, y1, x2, y2] = h.ends;
            return (
              <line key={`h${k}`} className={`blk__hit ${h.keys.every((x) => walls.has(x)) ? 'is-wall' : ''} ${hot === k && ghost ? 'is-bad' : ''} ${hot === k && preview ? 'is-previewed' : ''}`} x1={x1} y1={y1} x2={x2} y2={y2}
                onPointerDown={(e) => { e.preventDefault(); (e.target as Element).releasePointerCapture?.(e.pointerId); onSeg(k, true, e); }}
                onPointerEnter={() => { setHot(k); if (drag.current !== null) onSeg(k, false); }} onPointerLeave={() => setHot((h) => (h === k ? null : h))}>
                {hot === k && ghost && <title>{ghost.why}</title>}
                {hot === k && !ghost && preview?.bad && <title>{tool === 'door' ? 'No door fits here: no room to open, or it runs into a junction or another opening' : 'No window fits here: it runs into a wall junction or another opening'}</title>}
              </line>
            );
          })}
          {/* overall size and the partitions' places along the back and left walls */}
          <g className="blk__dim">
            <Chain horiz stops={chains.xs} at={-0.42} />
            <Dim horiz a={0} c={L} at={-0.85} />
            <Chain horiz={false} stops={chains.zs} at={-0.42} />
            <Dim horiz={false} a={0} c={D} at={-0.85} />
            <text className="blk__frontlabel" x={L / 2} y={D + 0.62}>Front</text>
          </g>
        </svg>
        <div className="blk__zoom" role="group" aria-label="Zoom">
          <button onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom in" title="Zoom in (Ctrl + scroll)">+</button>
          <button className="blk__zoompct" onClick={() => setZoom(null)} disabled={!zoom} title="Fit the whole plan">{Math.round((whole.w / vb.w) * 100)}%</button>
          <button onClick={() => zoomBy(1.25)} aria-label="Zoom out" title="Zoom out">−</button>
          <i aria-hidden="true" />
          <button className="blk__zoomfull" onClick={toggleFull} aria-pressed={full} aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen (Esc)' : 'Full screen'}>
            <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              {full ? <path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" /> : <path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4" />}
            </svg>
          </button>
        </div>
        {zoom && <p className="blk__panhint">Drag the floor or grid to move about</p>}
        </div>
        )}
        {full && (
          <div className="blk__status" aria-live="off">
            <span>{cursor && view === '2d' ? `X ${cursor[0].toFixed(2)} m · Y ${cursor[1].toFixed(2)} m` : '—'}</span>
            <span>Grid {g} m · {Math.round((whole.w / vb.w) * 100)}%{zoom && <button onClick={() => setZoom(null)}>Fit</button>}</span>
            <span className="blk__keys"><kbd>V</kbd> move <kbd>W</kbd> walls <kbd>D</kbd> doors <kbd>N</kbd> windows <kbd>R</kbd> rooms <kbd>F</kbd> furniture <kbd>2</kbd>/<kbd>3</kbd> view <kbd>Del</kbd> remove <kbd>Ctrl Z</kbd> undo · wheel zoom · Space-drag pan</span>
          </div>
        )}
        <div className="blk__nav">
          {stepIdx > 0 ? <button onClick={() => go(STEP_UI[stepIdx - 1].id)}>← {STEP_UI[stepIdx - 1].label}</button> : <span />}
          <p className="blk__hint">{TOOLS.find((x) => x.id === tool)!.hint}</p>
          {stepIdx < STEP_UI.length - 1 ? <button className="is-next" onClick={() => go(STEP_UI[stepIdx + 1].id)}>Next: {STEP_UI[stepIdx + 1].label} →</button> : <span />}
        </div>
      </div>

      <aside className="blk__side" aria-label="Plan, walls and rooms">
        {plan !== 'H' && stepUI === 'walls' && (
          <div className="blk__size">
            <h3 className="blk__h">Shell {plan} pod <small>{plan === 'A' ? '6 × 3 m' : '3 × 3 m'}</small></h3>
            <p className="blk__note">{POD.walls[plan] === 1 ? 'One inside wall' : `Up to ${POD.walls[plan]} inside walls`}, each straight (I) or with one corner (L or T), kept at least {POD.gap} m apart and from the outer walls. Up to {POD.windows[plan]} windows, one entrance and {POD.innerDoors[plan] === 1 ? 'one inside door' : `${POD.innerDoors[plan]} inside doors`}.</p>
          </div>
        )}
        {plan === 'H' && stepUI === 'walls' && (
          <div className="blk__size">
            <h3 className="blk__h">House size</h3>
            <div className="blk__fields">
              <SizeField label="Width" value={L} max={HOUSE_SIZE.maxL} step={step} onSet={(v) => blocks.setSize('H', v, D)} />
              <span aria-hidden="true">×</span>
              <SizeField label="Depth" value={D} max={HOUSE_SIZE.maxD} step={step} onSet={(v) => blocks.setSize('H', L, v)} />
            </div>
            <p className="blk__note">Walls and windows outside a smaller size are taken out.</p>
          </div>
        )}

        {open === 'door' && selOpen ? (
          <DoorPanel plan={plan} b={b} k={selOpen} rooms={rooms} onRemove={() => { blocks.toggleDoor(plan, selOpen); setSelOpen(null); }} />
        ) : open === 'window' && selOpen ? (
          <WindowPanel plan={plan} b={b} k={selOpen} onRemove={() => { blocks.setWindow(plan, selOpen, null); setSelOpen(null); }} />
        ) : room && stepUI === 'furniture' ? (
          <>
            {tool === 'furn' && (
              <div className="blk__edit blk__movefurn">
                <h3 className="blk__h">Move furniture <small>{room.meta.type}</small></h3>
                {selItem && selItem.room === room.key && itemOf(selItem.room, selItem.id)
                  ? <p className="blk__note">Picked: <b>{KIND_NAME[itemOf(selItem.room, selItem.id)!.k]}</b>. Drag it, or turn it.</p>
                  : <p className="blk__note">Drag any piece in the plan to move it. Click one to pick it.</p>}
                <div className="blk__chips">
                  <button disabled={!selItem || selItem.room !== room.key} onClick={turnItem}>Turn 90° <small>R</small></button>
                  <button disabled={!Object.keys(room.meta.kit?.at ?? {}).length} onClick={() => { blocks.resetItems(plan, room.key); setSelItem(null); }}>Put the furniture back</button>
                </div>
              </div>
            )}
            <FurniturePanel plan={plan} b={b} room={room} />
          </>
        ) : part && wallInfo ? (
          <div className="blk__edit">
            <h3 className="blk__h">Wall <small>{m(wallInfo.len)} long</small></h3>
            <label className="blk__field">
              <span>{part.horiz ? 'From the back wall' : 'From the left wall'}</span>
              <span className="blk__num">
                <button onClick={() => nudge(-1)} aria-label="Move one grid step back">−</button>
                <input type="number" inputMode="decimal" step={step} min={step} max={(part.horiz ? D : L) - step} value={typed}
                  onChange={(e) => setTyped(e.target.value)} onBlur={() => moveTo(+typed)} onKeyDown={(e) => { if (e.key === 'Enter') moveTo(+typed); }} />
                <button onClick={() => nudge(1)} aria-label="Move one grid step on">+</button>
                <em>m</em>
              </span>
            </label>
            <p className="blk__note">Clear space: {m(wallInfo.before)} on one side, {m(wallInfo.after)} on the other.</p>
            <button className="blk__danger" onClick={() => { blocks.removeWall(plan, selWall!); setSelWall(null); }}>Remove this wall</button>
          </div>
        ) : room && stepUI === 'rooms' ? (
          <div className="blk__edit">
            <h3 className="blk__h">{room.meta.type} <small>{room.area.toFixed(1)} m²</small></h3>
            <p className="blk__label-sm">Room</p>
            <div className="blk__chips">
              {(plan === 'H' ? ROOM_TYPES : POD.types).map((t) => <button key={t} className={room.meta.type === t ? 'is-on' : ''} onClick={() => blocks.setRoom(plan, room.key, { type: t })}>{t}</button>)}
            </div>
            <p className="blk__label-sm">Wall finish</p>
            <div className="blk__finishes">
              {WALL_FINISHES.map((f) => (
                <button key={f.id} className={room.meta.finish === f.id ? 'is-on' : ''} aria-pressed={room.meta.finish === f.id} onClick={() => blocks.setRoom(plan, room.key, { finish: f.id })}>
                  <img src={finishURL(f.id, colourHex(room.meta.colour))} alt="" width={120} height={120} /><span>{f.name}</span>
                </button>
              ))}
            </div>
            <p className="blk__label-sm">Wall colour</p>
            <div className="blk__swatches">
              {WALL_COLOURS.map((c) => (
                <button key={c.id} className={room.meta.colour === c.id ? 'is-on' : ''} style={{ background: c.hex }} aria-label={c.name} title={c.name}
                  onClick={() => blocks.setRoom(plan, room.key, { colour: c.id })} />
              ))}
            </div>
            <p className="blk__label-sm">Floor</p>
            <div className="blk__finishes">
              {FLOORS.map((f) => (
                <button key={f.id} className={room.meta.floor === f.id ? 'is-on' : ''} aria-pressed={room.meta.floor === f.id} onClick={() => blocks.setRoom(plan, room.key, { floor: f.id })}>
                  <img src={floorURL(f.id, 120)} alt="" /><span>{f.name}</span>
                </button>
              ))}
            </div>
          </div>
        ) : <p className="blk__note">{{
          walls: `Draw the walls first. Every room must be at least ${MIN_ROOM.width} m across and ${MIN_ROOM.area} m², so a wall that would make a room too small is refused.`,
          openings: 'Put an entrance in an outer wall, a door into every room, and windows in the outer walls (T1 smallest to T4 largest). Living rooms, bedrooms and kitchens each need a window.',
          rooms: 'Click a room on the plan, or in the list, to choose what it is and how it is finished.',
          furniture: 'Each room is furnished for its kind. Furniture is never placed in a door’s swing or over another piece.',
        }[stepUI]}</p>}

        {checks.length > 0 && stepIdx >= 1 && (
          <div className="blk__checks" role="status">
            <h3 className="blk__h">Plan checks <small>{checks.length}</small></h3>
            <ul>{checks.map((c, n) => (
              <li key={n}>{c.room ? <button onClick={() => { setSelRoom(c.room!); setSelWall(null); }}>{c.text}</button> : c.text}</li>
            ))}</ul>
          </div>
        )}
        <h3 className="blk__h">Rooms</h3>
        <ul className="blk__rooms">
          {rooms.map((r) => (
            <li key={r.key}>
              <button className={selRoom === r.key ? 'is-on' : ''} onClick={() => { if (stepUI !== 'rooms' && stepUI !== 'furniture') go('rooms'); onRoom(r.key); }}>
                <i style={{ backgroundImage: `url(${finishURL(r.meta.finish, colourHex(r.meta.colour), 48)})` }} />{r.meta.type}<span>{r.area.toFixed(1)} m²</span>
              </button>
            </li>
          ))}
        </ul>
        <dl className="blk__sum">
          <div><dt>Floor area</dt><dd>{area.toFixed(1)} m²</dd></div>
          <div><dt>Partitions</dt><dd>{wallLen.toFixed(1)} m</dd></div>
          <div><dt>Doors</dt><dd>{b.doors.length}</dd></div>
          <div><dt>Windows</dt><dd>{winCount.length ? winCount.map(([w, n]) => `${n} × ${w}`).join(', ') : 'none'}</dd></div>
        </dl>
        {plan !== 'H' && (
          <label className="blk__use">
            <input type="checkbox" checked={b.use} onChange={(e) => blocks.setUse(plan, e.target.checked)} />
            Use this layout for every Shell {plan} in the house below
          </label>
        )}
      </aside>
    </div>
  );
}

/** one straight wall: solid between its openings, a window drawn as frame and glass, a door as leaf and swing */
function Wall({ r }: { r: Run }) {
  const th = r.outer ? T_OUT : T_IN; const ext = r.outer ? th / 2 : 0;
  const box = (a: number, c: number, t = th) => (r.horiz ? { x: a, y: r.at - t / 2, width: c - a, height: t } : { x: r.at - t / 2, y: a, width: t, height: c - a });
  const pt = (u: number, off = 0) => (r.horiz ? [u, r.at + off] : [r.at + off, u]);
  return (
    <g>
      {solidOf(r).map(([a0, c0], i) => {
        const a = a0 <= r.u0 + 1e-6 ? a0 - ext : a0, c = c0 >= r.u1 - 1e-6 ? c0 + ext : c0;
        return <rect key={i} className="blk__solid" {...box(a, c)} />;
      })}
      {r.openings.map((o) => <Opening key={o.key} r={r} o={o} />)}
    </g>
  );
}

/** a window drawn as frame and glass, a door as leaf and swing (also the preview of one about to go in) */
function Opening({ r, o, className = '' }: { r: Run; o: Run['openings'][number]; className?: string }) {
  const th = r.outer ? T_OUT : T_IN;
  const box = (a: number, c: number, t = th) => (r.horiz ? { x: a, y: r.at - t / 2, width: c - a, height: t } : { x: r.at - t / 2, y: a, width: t, height: c - a });
  const pt = (u: number, off = 0) => (r.horiz ? [u, r.at + off] : [r.at + off, u]);
  const w = o.u1 - o.u0; const mid = (o.u0 + o.u1) / 2;
  const ln = (u1: number, o1: number, u2: number, o2: number, cls?: string, k?: string | number) => {
    const [x1, y1] = pt(u1, o1), [x2, y2] = pt(u2, o2); return <line key={k} className={cls} x1={x1} y1={y1} x2={x2} y2={y2} />;
  };
  if (o.kind === 'window') {
    const [lx, ly] = pt(mid, r.at === 0 ? (r.horiz ? -0.18 : -0.24) : (r.horiz ? 0.3 : 0.26));
    const st = o.style ?? 'casement';
    return (
      <g className={`blk__win blk__win--${st} ${className}`}>
        <rect {...box(o.u0, o.u1)} />
        {st === 'sliding' ? <>{ln(o.u0, -0.03, mid + 0.06, -0.03)}{ln(mid - 0.06, 0.03, o.u1, 0.03)}</>
          : st === 'fixed' ? ln(o.u0, 0, o.u1, 0)
          : st === 'louvre' ? <>{ln(o.u0, 0, o.u1, 0)}{Array.from({ length: Math.max(2, Math.round(w / 0.12)) }, (_, n) => { const u = o.u0 + ((n + 0.5) * w) / Math.max(2, Math.round(w / 0.12)); return ln(u - 0.04, -0.06, u + 0.04, 0.06, undefined, n); })}</>
          : <>{ln(o.u0, -0.025, o.u1, -0.025)}{ln(o.u0, 0.025, o.u1, 0.025)}{ln(mid, -0.06, mid, 0.06)}</>}
        <text x={lx} y={ly + (r.horiz ? 0 : 0.07)}>{o.win}</text>
      </g>
    );
  }
  const d = o.door!; const sg = d.side;
  // a swing leaf from hinge h, of length lw, closing towards the far end e
  const leaf = (h: number, e: number, k: string) => {
    const lw = Math.abs(e - h); const [hx, hy] = pt(h), [ex, ey] = pt(e), [tx, ty] = pt(h, sg * lw);
    // the arc runs from the open leaf's tip back to the closed position; a shut door lies in the wall, its swing faint
    const cross = (tx - hx) * (ey - hy) - (ty - hy) * (ex - hx);
    return <g key={k} className={d.open ? '' : 'is-shut'}>{d.open ? <line x1={hx} y1={hy} x2={tx} y2={ty} /> : <line className="blk__leaf-shut" x1={hx} y1={hy} x2={ex} y2={ey} />}<path d={`M${tx} ${ty} A${lw} ${lw} 0 0 ${cross > 0 ? 1 : 0} ${ex} ${ey}`} /></g>;
  };
  return (
    <g className={`blk__door blk__door--${d.type} ${className}`}>{className && <rect className="blk__gap" {...box(o.u0, o.u1, th + 0.02)} />}
      {d.type === 'single' && (d.hinge === 0 ? leaf(o.u0, o.u1, 'a') : leaf(o.u1, o.u0, 'a'))}
      {d.type === 'double' && <>{leaf(o.u0, mid, 'a')}{leaf(o.u1, mid, 'b')}</>}
      {d.type === 'sliding' && <>{d.open ? <>{ln(o.u0 - w / 2 + 0.04, sg * 0.05, o.u0 + 0.04, sg * 0.05, 'blk__panel')}{ln(mid - 0.04, sg * 0.11, o.u1, sg * 0.11, 'blk__panel')}</>
        : <>{ln(o.u0, sg * 0.05, mid + 0.04, sg * 0.05, 'blk__panel')}{ln(mid - 0.04, sg * 0.11, o.u1, sg * 0.11, 'blk__panel')}</>}
        {ln(o.u0 - w / 2, sg * 0.16, o.u1, sg * 0.16, 'blk__track')}</>}
      {d.type === 'pocket' && <>{d.open ? ln(o.u0, 0, mid, 0, 'blk__panel') : ln(o.u0, 0, o.u1, 0, 'blk__panel')}{ln(o.u0 - w / 2, 0, o.u0, 0, 'blk__pocket')}</>}
    </g>
  );
}

/** a dimension line from a to c, at a distance `at` across, with ticks and its length */
function Dim({ horiz, a, c, at }: { horiz: boolean; a: number; c: number; at: number }) {
  if (c - a < 0.01) return null;
  const P = (u: number, o = 0) => (horiz ? [u, at + o] : [at + o, u]);
  const [x1, y1] = P(a), [x2, y2] = P(c), [tx, ty] = P((a + c) / 2, -0.09);
  const tick = (u: number) => { const [x, y] = P(u); return <line key={u} className="blk__tick" x1={x - 0.06} y1={y + 0.06} x2={x + 0.06} y2={y - 0.06} />; };
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} />{tick(a)}{tick(c)}
      <text x={tx} y={ty} transform={horiz ? undefined : `rotate(-90 ${tx} ${ty})`}>{(c - a).toFixed(2)}</text>
    </g>
  );
}
function Chain({ horiz, stops, at }: { horiz: boolean; stops: number[]; at: number }) {
  if (stops.length < 3) return null;
  return <g className="blk__chain">{stops.slice(1).map((c, i) => <Dim key={i} horiz={horiz} a={stops[i]} c={c} at={at} />)}</g>;
}

/** a size in metres, set when the field is left or Enter is pressed */
function SizeField({ label, value, max, step, onSet }: { label: string; value: number; max: number; step: number; onSet: (v: number) => void }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => { const n = +v; if (Number.isFinite(n) && n > 0) onSet(n); else setV(String(value)); };
  return (
    <label className="blk__field blk__field--size">
      <span>{label}</span>
      <span className="blk__num">
        <input type="number" inputMode="decimal" min={HOUSE_SIZE.min} max={max} step={step} value={v}
          onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />
        <em>m</em>
      </span>
    </label>
  );
}

/** the picked door: its type, width, the room it swings into and the end its hinge is at */
function DoorPanel({ plan, b, k, rooms, onRemove }: { plan: PlanId; b: ReturnType<typeof blocks.get>['H']; k: string; rooms: ReturnType<typeof roomsOf>; onRemove: () => void }) {
  const d = doorSpecOf(plan, b, k); const outer = isOuter(k, plan, b);
  const byCell = cellRooms(rooms); const [ca, cb] = segSides(k, plan, b);
  const name = (c: string | null) => (c ? byCell.get(c)?.meta.type ?? 'Room' : 'Outside');
  const horiz = k[0] === 'h'; const swings = d.type === 'single' || d.type === 'double';
  const type = DOOR_TYPES.find((x) => x.id === d.type)!;
  return (
    <div className="blk__edit">
      <h3 className="blk__h">{outer ? 'Entrance door' : 'Door'} <small>{type.name} · {d.width.toFixed(2)} m</small></h3>
      <p className="blk__label-sm">Type</p>
      <div className="blk__chips">{DOOR_TYPES.map((x) => <button key={x.id} className={d.type === x.id ? 'is-on' : ''} onClick={() => blocks.setDoor(plan, k, { type: x.id })}>{x.name}</button>)}</div>
      <p className="blk__label-sm">Clear width</p>
      <div className="blk__chips">{type.widths.map((w) => <button key={w} className={d.width === w ? 'is-on' : ''} onClick={() => blocks.setDoor(plan, k, { width: w })}>{w.toFixed(2)} m</button>)}</div>
      {outer ? (<>
        <p className="blk__label-sm">{swings ? 'Opens' : 'Slides on the'}</p>
        <div className="blk__chips">
          {([inwardOf(k), -inwardOf(k) as 1 | -1] as const).map((sd, i) => <button key={sd} className={d.side === sd ? 'is-on' : ''} onClick={() => blocks.setDoor(plan, k, { side: sd })}>{swings ? (i ? 'Outward' : 'Inward') : (i ? 'Outside' : 'Inside')}</button>)}
        </div>
      </>) : (<>
        <p className="blk__label-sm">{swings ? 'Opens into' : 'Slides on the side of'}</p>
        <div className="blk__chips">
          {([-1, 1] as const).map((sd) => <button key={sd} className={d.side === sd ? 'is-on' : ''} onClick={() => blocks.setDoor(plan, k, { side: sd })}>{name(sd < 0 ? ca : cb)}</button>)}
        </div>
      </>)}
      <p className="blk__label-sm">Show it</p>
      <div className="blk__chips">
        {([true, false] as const).map((op) => <button key={String(op)} className={d.open === op ? 'is-on' : ''} onClick={() => blocks.setDoor(plan, k, { open: op })}>{op ? 'Open' : 'Closed'}</button>)}
      </div>
      {d.type === 'single' && (<>
        <p className="blk__label-sm">Hinge</p>
        <div className="blk__chips">
          {([0, 1] as const).map((h) => <button key={h} className={d.hinge === h ? 'is-on' : ''} onClick={() => blocks.setDoor(plan, k, { hinge: h })}>{horiz ? (h ? 'Right end' : 'Left end') : (h ? 'Front end' : 'Back end')}</button>)}
        </div>
      </>)}
      <p className="blk__note">{outer && d.side !== inwardOf(k) ? 'Opening outward: the floor inside keeps a walkway clear. ' : ''}A closed door blocks the way in the walk-through. The floor it {swings ? 'swings over' : 'needs to step through'} is kept clear of walls and furniture.</p>
      <button className="blk__danger" onClick={onRemove}>Remove this door</button>
    </div>
  );
}

/** the picked window: its size (T1-T4) and how it opens */
function WindowPanel({ plan, b, k, onRemove }: { plan: PlanId; b: ReturnType<typeof blocks.get>['H']; k: string; onRemove: () => void }) {
  const win = b.windows[k]; const style = b.winStyle?.[k] ?? 'casement';
  return (
    <div className="blk__edit">
      <h3 className="blk__h">Window <small>{win} · {WIN_W[win].toFixed(2)} m wide</small></h3>
      <p className="blk__label-sm">Size</p>
      <div className="blk__chips">{WINDOWS.map((w) => <button key={w} className={win === w ? 'is-on' : ''} onClick={() => blocks.setWindow(plan, k, w)}>{w} <small>{WIN_W[w].toFixed(2)} m</small></button>)}</div>
      <p className="blk__label-sm">Opens as</p>
      <div className="blk__chips">{WIN_STYLES.map((x) => <button key={x.id} className={style === x.id ? 'is-on' : ''} onClick={() => blocks.setWinStyle(plan, k, x.id)}>{x.name}</button>)}</div>
      <p className="blk__note">T1-T4 widths are placeholders until the final sizes are confirmed.</p>
      <button className="blk__danger" onClick={onRemove}>Remove this window</button>
    </div>
  );
}

/** the picked room's furniture: its style, the size of its main piece, the pieces kept and the pieces added */
function FurniturePanel({ plan, b, room }: { plan: PlanId; b: ReturnType<typeof blocks.get>['H']; room: ReturnType<typeof roomsOf>[number] }) {
  const kit = room.meta.kit ?? {}; const style = furnStyle(kit.style);
  const base = roomPieces(room); const omit = new Set(kit.omit ?? []); const extra = kit.extra ?? [];
  const placed = useMemo(() => { const runs = runsOf(plan, b); return furnish(room, doorClearances(runs), windowStrips(runs)); }, [room, plan, b]);
  const missing = extra.length - placed.filter((p) => p.extra).length;
  const set = (patch: Parameters<typeof blocks.setKit>[2]) => blocks.setKit(plan, room.key, patch);
  const toggle = (k: Kind) => set({ omit: omit.has(k) ? [...omit].filter((x) => x !== k) : [...omit, k] });
  return (
    <div className="blk__edit">
      <h3 className="blk__h">{room.meta.type} <small>furniture</small></h3>
      <p className="blk__label-sm">Style</p>
      <div className="blk__styles">
        {FURN_STYLES.map((f) => (
          <button key={f.id} className={style.id === f.id ? 'is-on' : ''} aria-pressed={style.id === f.id} onClick={() => set({ style: f.id })}>
            <span className="blk__sw">{[f.wood, f.fabric, f.accent, f.top].map((c) => <i key={c} style={{ background: c }} />)}</span>{f.name}
          </button>
        ))}
      </div>
      {room.meta.type === 'Bedroom' && (<>
        <p className="blk__label-sm">Bed</p>
        <div className="blk__chips">{BED_SIZES.map((x) => <button key={x.id} className={kit.bed === x.id ? 'is-on' : ''} onClick={() => set({ bed: x.id })}>{x.name}</button>)}</div>
      </>)}
      {room.meta.type === 'Living' && (<>
        <p className="blk__label-sm">Sofa</p>
        <div className="blk__chips">{SOFA_SIZES.map((x) => <button key={x.id} className={kit.sofa === x.id ? 'is-on' : ''} onClick={() => set({ sofa: x.id })}>{x.name}</button>)}</div>
      </>)}
      {room.meta.type === 'Dining' && (<>
        <p className="blk__label-sm">Table</p>
        <div className="blk__chips">{TABLE_SIZES.map((x) => <button key={x.id} className={kit.table === x.id ? 'is-on' : ''} onClick={() => set({ table: x.id })}>{x.name}</button>)}</div>
      </>)}
      {base.length > 0 && (<>
        <p className="blk__label-sm">Our pieces <small>(click to leave one out)</small></p>
        <div className="blk__chips">{base.map((k) => <button key={k} className={omit.has(k) ? 'is-off' : 'is-on'} aria-pressed={!omit.has(k)} onClick={() => toggle(k)}>{KIND_NAME[k]}</button>)}</div>
      </>)}
      <p className="blk__label-sm">Add a piece {plan !== 'H' && <small>(a pod room takes up to {POD.extras})</small>}</p>
      <div className="blk__chips">{EXTRAS.map((e) => <button key={e.k} disabled={plan !== 'H' && extra.length >= POD.extras} onClick={() => set({ extra: [...extra, e.k] })}>+ {e.name}</button>)}</div>
      {extra.length > 0 && (
        <div className="blk__chips">{extra.map((k, i) => <button key={i} className="is-on" onClick={() => set({ extra: extra.filter((_, j) => j !== i) })} aria-label={`Remove ${KIND_NAME[k]}`}>{KIND_NAME[k]} ×</button>)}</div>
      )}
      {missing > 0 && <p className="blk__note blk__note--warn">{missing === 1 ? 'One added piece has' : `${missing} added pieces have`} no clear spot left in this room, so {missing === 1 ? 'it is' : 'they are'} not shown.</p>}
      <p className="blk__note">Pieces are placed clear of the doors and of each other.</p>
      <button className="blk__danger" onClick={() => blocks.setRoom(plan, room.key, { kit: undefined })}>Use our default</button>
    </div>
  );
}
