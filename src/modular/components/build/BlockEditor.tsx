/**
 * Design the block, step one: the walls. The House plan opens on a ready one-bedroom layout at a usual size, and its
 * size can be changed; Shell A and Shell B keep their fixed sizes. Walls go on the grid lines one segment at a time
 * (click, or drag along a line), in 2D or in 3D; a wall can be picked and moved (dragged, or a distance typed) and the
 * walls that end on it follow. Doors go in partitions, windows on the outer walls. Each room gets a type, a wall
 * finish and colour (previewed in the controls, since a plan cannot show a wall's face) and a floor (build/block.ts).
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  FLOORS, HOUSE_SIZE, ROOM_TYPES, STEPS, WALL_COLOURS, WALL_FINISHES, WINDOWS, allSegments, blocks, colourHex, crampedRooms, fitBox, furnishPlan, gridOf, MIN_ROOM,
  isOuter, partitionOf, roomsOf, runsOf, segEnds, segKey, solidOf, useBlocks, type PlanId, type Run,
} from '../../build/block';
import { FloorPatterns, Piece } from './blockArt';
import { finishURL } from './finishes';

// the 3D view (three.js) loads only when it is opened
const Block3D = lazy(() => import('./Block3D'));

type Tool = 'select' | 'wall' | 'door' | 'window' | 'room' | 'view';
/** the planner goes step by step: walls first, then doors and windows, then each room's finishes, then furniture */
type Step = 'walls' | 'openings' | 'rooms' | 'furniture';
const STEP_UI: { id: Step; label: string; tools: Tool[] }[] = [
  { id: 'walls', label: 'Walls', tools: ['select', 'wall'] },
  { id: 'openings', label: 'Doors & windows', tools: ['door', 'window'] },
  { id: 'rooms', label: 'Rooms & finishes', tools: ['room'] },
  { id: 'furniture', label: 'Furniture', tools: ['view'] },
];
const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: 'room', label: 'Rooms', hint: 'Click a room to say what it is, then choose its wall finish, wall colour and floor.' },
  { id: 'view', label: 'View', hint: 'Our furniture for each kind of room, kept clear of the doors. Choosing your own pieces comes next.' },
  { id: 'select', label: 'Move', hint: 'Click a wall to move it: drag it, or type its distance. A room can be no smaller than 1.2 m across.' },
  { id: 'wall', label: 'Walls', hint: 'Click a grid line to add a wall, click it again to remove it. Drag along the grid to draw several.' },
  { id: 'door', label: 'Doors', hint: 'Click a wall to put a door in it, again to take it out.' },
  { id: 'window', label: 'Windows', hint: 'Click an outer wall to add a window; each click moves through T1, T2, T3, T4 and none.' },
];
const PLANS: { id: PlanId; label: string }[] = [{ id: 'H', label: 'House' }, { id: 'A', label: 'Shell A' }, { id: 'B', label: 'Shell B' }];
const T_OUT = 0.2, T_IN = 0.1;
const m = (v: number) => `${v.toFixed(2)} m`;

export default function BlockEditor() {
  const [plan, setPlan] = useState<PlanId>('H');
  const [stepUI, setStepUI] = useState<Step>('walls');
  const [tool, setTool] = useState<Tool>('select');
  const notice = useBlocks((s) => s.notice);
  useEffect(() => { if (!notice) return; const id = setTimeout(() => blocks.dismiss(), 6000); return () => clearTimeout(id); }, [notice]);
  const [selRoom, setSelRoom] = useState<string | null>(null);
  const [selWall, setSelWall] = useState<string | null>(null);
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [cut, setCut] = useState(true);
  const [paper, setPaper] = useState<'green' | 'blue'>(() => (typeof localStorage !== 'undefined' && localStorage.getItem('h1.modular.paper') === 'blue' ? 'blue' : 'green'));
  useEffect(() => { try { localStorage.setItem('h1.modular.paper', paper); } catch { /* private mode */ } }, [paper]);
  const [hot, setHot] = useState<string | null>(null);   // the grid line under the pointer
  const b = useBlocks((s) => s[plan]);
  useBlocks((s) => s.rev);
  const { L, D, step, nx, nz } = gridOf(plan, b);
  const rooms = useMemo(() => roomsOf(plan, b), [plan, b]);
  const runs = useMemo(() => runsOf(plan, b), [plan, b]);
  const segs = useMemo(() => allSegments(plan, b), [plan, b]);
  const walls = useMemo(() => new Set(b.walls), [b.walls]);
  const items = useMemo(() => (stepUI === 'furniture' ? furnishPlan(plan, b, rooms) : []), [stepUI, plan, b, rooms]);
  const room = rooms.find((r) => r.key === selRoom) ?? null;
  const part = selWall ? partitionOf(b, selWall) : null;
  useEffect(() => { if (selRoom && !room) setSelRoom(null); }, [room, selRoom]);
  const pick = (p: PlanId) => { setPlan(p); setSelRoom(null); setSelWall(null); };
  const go = (s: Step) => { setStepUI(s); setTool(STEP_UI.find((x) => x.id === s)!.tools[0]); setSelRoom(null); setSelWall(null); };
  const stepIdx = STEP_UI.findIndex((x) => x.id === stepUI);

  // drawing: the first segment decides add or remove, the rest follow while the pointer is down
  const drag = useRef<null | boolean>(null);
  // moving a wall: where the pointer started, across the wall, and how many steps it has moved
  const move = useRef<null | { key: string; from: number; moved: number; horiz: boolean; marked: boolean }>(null);
  const svg = useRef<SVGSVGElement>(null);
  const toPlan = (e: { clientX: number; clientY: number }) => {
    const ctm = svg.current?.getScreenCTM(); if (!ctm) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse()); return [p.x, p.y];
  };
  useEffect(() => {
    const up = () => { drag.current = null; move.current = null; };
    const mv = (e: PointerEvent) => {
      const mo = move.current; if (!mo) return;
      const [x, y] = toPlan(e); const by = Math.round(((mo.horiz ? y : x) - mo.from) / step) - mo.moved; if (!by) return;
      if (!mo.marked) { blocks.mark(); mo.marked = true; }
      const k = blocks.moveWall(plan, mo.key, by, false);
      if (k) { mo.key = k; mo.moved += by; setSelWall(k); }
    };
    addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('pointermove', mv);
    return () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('pointermove', mv); };
  }, [plan, step]);

  const onSeg = (k: string, start: boolean, e?: { clientX: number; clientY: number }) => {
    const outer = isOuter(k, plan, b);
    if (tool === 'select') {
      if (!start || !walls.has(k)) return;
      setSelWall(k); setSelRoom(null);
      if (e) { const [x, y] = toPlan(e); const horiz = k[0] === 'h'; move.current = { key: k, from: horiz ? y : x, moved: 0, horiz, marked: false }; }
    } else if (tool === 'wall' && !outer) {
      if (start) { drag.current = !walls.has(k); blocks.mark(); }
      if (drag.current !== null) blocks.setWall(plan, k, drag.current, false);
    } else if (start && tool === 'door' && walls.has(k)) blocks.toggleDoor(plan, k);
    else if (start && tool === 'window' && outer) blocks.cycleWindow(plan, k);
  };
  const usable = (k: string) => {
    const outer = isOuter(k, plan, b);
    return tool === 'select' || tool === 'door' ? walls.has(k) : tool === 'wall' ? !outer : tool === 'window' ? outer : false;
  };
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
  const nudge = (by: number) => { if (selWall) { const k = blocks.moveWall(plan, selWall, by); if (k) setSelWall(k); } };

  // dimension chains: where the partitions meet the back wall and the left wall
  const chains = useMemo(() => {
    const xs = new Set([0, L]), zs = new Set([0, D]);
    for (const r of runs) if (!r.outer) { if (!r.horiz && r.u0 === 0) xs.add(r.at); if (r.horiz && r.u0 === 0) zs.add(r.at); }
    const s = (v: Set<number>) => [...v].sort((p, q) => p - q);
    return { xs: s(xs), zs: s(zs) };
  }, [runs, L, D]);

  // with Walls in hand: a line that would leave a room too small shows red, with the room it would make
  const ghost = useMemo(() => {
    if (tool !== 'wall' || !hot || walls.has(hot) || isOuter(hot, plan, b)) return null;
    const before = new Set(crampedRooms(plan, b).map((r) => r.cells.map((c) => c.join(',')).join(';')));
    const after = crampedRooms(plan, { ...b, walls: [...b.walls, hot] }).filter((r) => !before.has(r.cells.map((c) => c.join(',')).join(';')));
    return after.length ? after : null;
  }, [tool, hot, walls, plan, b]);
  const pad = 1.25;
  const area = rooms.reduce((s, r) => s + r.area, 0);
  const wallLen = b.walls.length * step;
  const winCount = WINDOWS.map((w) => [w, Object.values(b.windows).filter((x) => x === w).length] as const).filter(([, n]) => n);
  const label = (p: PlanId) => (p === 'H' ? `${L} × ${D} m` : p === 'A' ? '6 × 3 m' : '3 × 3 m');

  return (
    <div className="blk">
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
              <select value={b.step} onChange={(e) => blocks.setStep(plan, +e.target.value)}>
                {STEPS.filter((s) => plan === 'H' || (L / s) % 1 === 0).map((s) => <option key={s} value={s}>{s} m</option>)}
              </select>
            </label>
            {view === '2d' && (
              <span className="blk__paper" role="group" aria-label="Grid paper">
                {(['green', 'blue'] as const).map((c) => <button key={c} className={`is-${c} ${paper === c ? 'is-on' : ''}`} aria-pressed={paper === c} aria-label={`${c} grid paper`} title={`${c[0].toUpperCase()}${c.slice(1)} grid paper`} onClick={() => setPaper(c)} />)}
              </span>
            )}
            <button onClick={() => blocks.undo()} disabled={!blocks.canUndo()}>Undo</button>
            <button onClick={() => { if (confirm(plan === 'H' ? 'Go back to the ready one-bedroom layout?' : 'Empty this shell?')) { blocks.reset(plan); setSelRoom(null); setSelWall(null); } }}>Reset</button>
            <button onClick={() => { blocks.clear(plan); setSelRoom(null); setSelWall(null); }}>Clear</button>
          </div>
        </div>

        {notice && <p className="blk__notice" role="status">{notice}<button onClick={() => blocks.dismiss()} aria-label="Dismiss">×</button></p>}
        {view === '3d' ? (
          <div className="blk__3dwrap">
            <Suspense fallback={<div className="blk__3dwait">Building the 3D view…</div>}>
              <Block3D t={plan} b={b} cut={cut} tool={tool} usable={usable} onSeg={(k, s) => onSeg(k, s)} onRoom={onRoom}
                selWall={part?.segs ?? []} selRoom={selRoom} dragging={() => drag.current !== null} furnished={stepUI === 'furniture'} />
            </Suspense>
            <button className="blk__cut" onClick={() => setCut((c) => !c)} aria-pressed={!cut}>{cut ? 'Show full height' : 'Cut the walls'}</button>
            <p className="blk__3dhint">Drag the floor to look around · scroll to zoom</p>
          </div>
        ) : (
        <svg ref={svg} className={`blk__plan blk__plan--${tool} blk__plan--${paper}`} viewBox={`${-pad} ${-pad} ${L + 2 * pad} ${D + 2 * pad}`} role="group"
          aria-label={`Floor plan, ${L} by ${D} metres, grid every ${step} metres: ${rooms.length} room${rooms.length === 1 ? '' : 's'}`}>
          <FloorPatterns />
          <defs>
            <pattern id="paper" width="1" height="1" patternUnits="userSpaceOnUse">
              {[0.2, 0.4, 0.6, 0.8].map((v) => <g key={v}><line className="blk__paper-minor" x1={v} y1={0} x2={v} y2={1} /><line className="blk__paper-minor" x1={0} y1={v} x2={1} y2={v} /></g>)}
              <path className="blk__paper-major" d="M0 0 H1 M0 0 V1" />
            </pattern>
          </defs>
          {/* grid paper, metre squares in fifths */}
          <rect className="blk__paper-bg" x={-pad} y={-pad} width={L + 2 * pad} height={D + 2 * pad} />
          <rect x={-pad} y={-pad} width={L + 2 * pad} height={D + 2 * pad} fill="url(#paper)" />
          {/* rooms: their floor finish; a click with Select picks the room */}
          {rooms.map((r) => (
            <g key={r.key} className={`blk__room ${selRoom === r.key ? 'is-sel' : ''}`} onClick={() => { if (tool === 'room') onRoom(r.key); }}>
              {r.cells.map(([x, z]) => <rect key={`${x},${z}`} x={x * step - 0.002} y={z * step - 0.002} width={step + 0.004} height={step + 0.004} fill={stepIdx >= 2 ? `url(#flr-${r.meta.floor})` : 'transparent'} />)}
            </g>
          ))}
          {/* the grid */}
          <g className="blk__grid-lines">
            {segs.map((k) => { const [x1, y1, x2, y2] = segEnds(k, step); return <line key={`g${k}`} x1={x1} y1={y1} x2={x2} y2={y2} />; })}
          </g>
          <g className="blk__furniture" aria-hidden="true">{items.map((it, i) => <Piece key={i} it={it} />)}</g>
          {/* walls, cut round their doors and windows */}
          <g className="blk__walls">{runs.map((r, i) => <Wall key={i} r={r} />)}</g>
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
          {ghost?.map((r) => <g key={`gh${r.key}`} className="blk__ghost">{r.cells.map(([x, z]) => <rect key={`${x},${z}`} x={x * step} y={z * step} width={step} height={step} />)}</g>)}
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
          {/* hit targets for the tool in hand */}
          {segs.filter(usable).map((k) => {
            const [x1, y1, x2, y2] = segEnds(k, step);
            return (
              <line key={`h${k}`} className={`blk__hit ${walls.has(k) ? 'is-wall' : ''} ${hot === k && ghost ? 'is-bad' : ''}`} x1={x1} y1={y1} x2={x2} y2={y2}
                onPointerDown={(e) => { e.preventDefault(); (e.target as Element).releasePointerCapture?.(e.pointerId); onSeg(k, true, e); }}
                onPointerEnter={() => { setHot(k); if (drag.current !== null) onSeg(k, false); }} onPointerLeave={() => setHot((h) => (h === k ? null : h))}>
                {hot === k && ghost && <title>{`Too small: a room needs ${MIN_ROOM.width} m across and ${MIN_ROOM.area} m²`}</title>}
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
        )}
        <p className="blk__hint">{TOOLS.find((x) => x.id === tool)!.hint}</p>
        <div className="blk__nav">
          {stepIdx > 0 ? <button onClick={() => go(STEP_UI[stepIdx - 1].id)}>← {STEP_UI[stepIdx - 1].label}</button> : <span />}
          {stepIdx < STEP_UI.length - 1 && <button className="is-next" onClick={() => go(STEP_UI[stepIdx + 1].id)}>Next: {STEP_UI[stepIdx + 1].label} →</button>}
        </div>
      </div>

      <aside className="blk__side" aria-label="Plan, walls and rooms">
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

        {part && wallInfo ? (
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
              {ROOM_TYPES.map((t) => <button key={t} className={room.meta.type === t ? 'is-on' : ''} onClick={() => blocks.setRoom(plan, room.key, { type: t })}>{t}</button>)}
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
            <div className="blk__chips">
              {FLOORS.map((f) => <button key={f.id} className={room.meta.floor === f.id ? 'is-on' : ''} onClick={() => blocks.setRoom(plan, room.key, { floor: f.id })}>{f.name}</button>)}
            </div>
          </div>
        ) : <p className="blk__note">{{
          walls: `Draw the walls first. Every room must be at least ${MIN_ROOM.width} m across and ${MIN_ROOM.area} m², so a wall that would make a room too small is refused.`,
          openings: 'Put a door in each partition you want to walk through, and windows in the outer walls (T1 smallest to T4 largest).',
          rooms: 'Click a room on the plan, or in the list, to choose what it is and how it is finished.',
          furniture: 'Each room is furnished for its kind. Furniture is never placed in a door’s swing or over another piece.',
        }[stepUI]}</p>}

        <h3 className="blk__h">Rooms</h3>
        <ul className="blk__rooms">
          {rooms.map((r) => (
            <li key={r.key}>
              <button className={selRoom === r.key ? 'is-on' : ''} onClick={() => { if (stepUI !== 'rooms') go('rooms'); onRoom(r.key); }}>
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
      {r.openings.map((o) => {
        const w = o.u1 - o.u0;
        if (o.kind === 'window') {
          const [lx, ly] = pt((o.u0 + o.u1) / 2, r.at === 0 ? (r.horiz ? -0.18 : -0.24) : (r.horiz ? 0.3 : 0.26));
          return (
            <g key={o.key} className="blk__win">
              <rect {...box(o.u0, o.u1)} />
              <line x1={pt(o.u0, -0.025)[0]} y1={pt(o.u0, -0.025)[1]} x2={pt(o.u1, -0.025)[0]} y2={pt(o.u1, -0.025)[1]} />
              <line x1={pt(o.u0, 0.025)[0]} y1={pt(o.u0, 0.025)[1]} x2={pt(o.u1, 0.025)[0]} y2={pt(o.u1, 0.025)[1]} />
              <text x={lx} y={ly + (r.horiz ? 0 : 0.07)}>{o.win}</text>
            </g>
          );
        }
        const [hx, hy] = pt(o.u0), [ex, ey] = pt(o.u1), [tx, ty] = r.horiz ? [o.u0, r.at + w] : [r.at + w, o.u0];
        return (
          <g key={o.key} className="blk__door">
            <line x1={hx} y1={hy} x2={tx} y2={ty} />
            <path d={`M${tx} ${ty} A${w} ${w} 0 0 ${r.horiz ? 0 : 1} ${ex} ${ey}`} />
          </g>
        );
      })}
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
