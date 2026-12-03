/**
 * Design the block: a grid-line floor plan of one shell. Walls go on the grid lines one segment at a time (click, or
 * drag along a line to draw several); doors go in partitions, windows (T1-T4) on the outer walls; the rooms the walls
 * make get a type, a wall colour and a floor. The house below is then built from this block (build/block.ts).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ShellType } from '../../data/build';
import {
  FLOORS, ROOM_TYPES, STEPS, WALL_COLOURS, WINDOWS, allSegments, blocks, colourHex, gridOf, isOuter, roomsOf, segEnds, useBlocks,
  type Room, type WinType,
} from '../../build/block';

type Tool = 'wall' | 'door' | 'window' | 'rooms';
const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: 'wall', label: 'Walls', hint: 'Click a grid line to add a wall, click it again to remove it. Drag along the grid to draw several.' },
  { id: 'door', label: 'Doors', hint: 'Click a wall to put a door in it, again to take it out.' },
  { id: 'window', label: 'Windows', hint: 'Click an outer wall to add a window; each click moves through T1, T2, T3, T4 and none.' },
  { id: 'rooms', label: 'Rooms', hint: 'Click a room to choose what it is, its wall colour and its floor.' },
];
const WIN_W: Record<WinType, number> = { T1: 0.42, T2: 0.6, T3: 0.78, T4: 0.96 };   // share of the segment the glazing fills

export default function BlockEditor() {
  const [shell, setShell] = useState<ShellType>('A');
  const [tool, setTool] = useState<Tool>('wall');
  const [sel, setSel] = useState<string | null>(null);
  const b = useBlocks((s) => s[shell]);
  useBlocks((s) => s.rev);
  const { L, D, step } = gridOf(shell, b.step);
  const rooms = useMemo(() => roomsOf(shell, b), [shell, b]);
  const segs = useMemo(() => allSegments(shell, b.step), [shell, b.step]);
  const walls = useMemo(() => new Set(b.walls), [b.walls]);
  const doors = useMemo(() => new Set(b.doors), [b.doors]);
  const room = rooms.find((r) => r.key === sel) ?? null;

  // drag-to-draw: the first segment decides add or remove, the rest follow while the pointer is down
  const drag = useRef<null | boolean>(null);
  useEffect(() => {
    const up = () => { drag.current = null; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    return () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  }, []);
  useEffect(() => { if (sel && !rooms.some((r) => r.key === sel)) setSel(null); }, [rooms, sel]);

  const onSeg = (k: string, start: boolean) => {
    const outer = isOuter(k, shell, b.step);
    if (tool === 'wall' && !outer) {
      if (start) drag.current = !walls.has(k);
      if (drag.current !== null) blocks.setWall(shell, k, drag.current);
    } else if (start && tool === 'door' && walls.has(k)) blocks.toggleDoor(shell, k);
    else if (start && tool === 'window' && outer) blocks.cycleWindow(shell, k);
  };
  const usable = (k: string) => {
    const outer = isOuter(k, shell, b.step);
    return tool === 'wall' ? !outer : tool === 'door' ? walls.has(k) : tool === 'window' ? outer : false;
  };

  const pad = 0.75;
  const wallLen = b.walls.length * step;
  const winCount = WINDOWS.map((w) => [w, Object.values(b.windows).filter((x) => x === w).length] as const).filter(([, n]) => n);
  return (
    <div className="blk">
      <div className="blk__stage">
        <div className="blk__bar">
          <div className="blk__seg" role="group" aria-label="Shell">
            {(['A', 'B'] as ShellType[]).map((t) => (
              <button key={t} className={shell === t ? 'is-on' : ''} aria-pressed={shell === t} onClick={() => { setShell(t); setSel(null); }}>
                Shell {t} <small>{t === 'A' ? '6 × 3 m' : '3 × 3 m'}</small>
              </button>
            ))}
          </div>
          <div className="blk__seg" role="group" aria-label="Tool">
            {TOOLS.map((x) => (
              <button key={x.id} className={tool === x.id ? 'is-on' : ''} aria-pressed={tool === x.id} onClick={() => setTool(x.id)}>{x.label}</button>
            ))}
          </div>
          <div className="blk__seg blk__seg--quiet">
            <label className="blk__grid">
              Grid
              <select value={b.step} onChange={(e) => { if (!b.walls.length || confirm('A new grid spacing starts this plan afresh. Continue?')) blocks.setStep(shell, +e.target.value); }}>
                {STEPS.map((s) => <option key={s} value={s}>{s} m</option>)}
              </select>
            </label>
            <button onClick={() => blocks.undo()} disabled={!blocks.canUndo()}>Undo</button>
            <button onClick={() => { blocks.clear(shell); setSel(null); }}>Clear</button>
          </div>
        </div>

        <svg className={`blk__plan blk__plan--${tool}`} viewBox={`${-pad} ${-pad} ${L + 2 * pad} ${D + 2 * pad}`} role="group"
          aria-label={`Floor plan of Shell ${shell}, ${L} by ${D} metres, grid every ${step} metres: ${rooms.length} room${rooms.length === 1 ? '' : 's'}`}>
          {/* rooms: each a field of its wall colour; clickable with the Rooms tool */}
          {rooms.map((r) => (
            <g key={r.key} className={`blk__room ${sel === r.key ? 'is-sel' : ''}`} onClick={() => { if (tool === 'rooms') setSel(r.key); }}>
              {r.cells.map(([x, z]) => <rect key={`${x},${z}`} x={x * step} y={z * step} width={step} height={step} fill={colourHex(r.meta.colour)} />)}
            </g>
          ))}
          {/* the grid lines */}
          {segs.map((k) => { const [x1, y1, x2, y2] = segEnds(k, step); return <line key={`g${k}`} className="blk__gline" x1={x1} y1={y1} x2={x2} y2={y2} />; })}
          {rooms.map((r) => <Fixtures key={`f${r.key}`} room={r} />)}
          {/* the shell's outer walls, with their windows; the glazed front is z = D */}
          <rect className="blk__shell" x={0} y={0} width={L} height={D} />
          <line className="blk__front" x1={0.2} y1={D + 0.16} x2={L - 0.2} y2={D + 0.16} />
          {Object.entries(b.windows).map(([k, w]) => {
            const [x1, y1, x2, y2] = segEnds(k, step); const f = WIN_W[w] / 2;
            const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = (x2 - x1) * f, dy = (y2 - y1) * f;
            const horiz = y1 === y2;
            return (
              <g key={`w${k}`} className="blk__win">
                <line x1={mx - dx} y1={my - dy} x2={mx + dx} y2={my + dy} />
                <line className="blk__win-glass" x1={mx - dx} y1={my - dy} x2={mx + dx} y2={my + dy} />
                <text x={mx + (horiz ? 0 : (x1 === 0 ? -0.34 : 0.34))} y={my + (horiz ? (y1 === 0 ? -0.3 : 0.42) : 0.07)}>{w}</text>
              </g>
            );
          })}
          {/* partitions, with their doors (a gap and the leaf's swing) */}
          {b.walls.map((k) => {
            const [x1, y1, x2, y2] = segEnds(k, step);
            if (!doors.has(k)) return <line key={`p${k}`} className="blk__wall" x1={x1} y1={y1} x2={x2} y2={y2} />;
            const horiz = y1 === y2, gap = Math.min(0.9, step * 0.8), m = (step - gap) / 2;
            const a = horiz ? [x1 + m, y1] : [x1, y1 + m], c = horiz ? [x2 - m, y2] : [x2, y2 - m];
            const leaf = horiz ? `M${a[0]} ${a[1]} L${a[0]} ${a[1] + gap} A${gap} ${gap} 0 0 0 ${c[0]} ${c[1]}` : `M${a[0]} ${a[1]} L${a[0] + gap} ${a[1]} A${gap} ${gap} 0 0 1 ${c[0]} ${c[1]}`;
            return (
              <g key={`p${k}`}>
                <line className="blk__wall" x1={x1} y1={y1} x2={a[0]} y2={a[1]} /><line className="blk__wall" x1={c[0]} y1={c[1]} x2={x2} y2={y2} />
                <path className="blk__door" d={leaf} />
              </g>
            );
          })}
          {/* room names and areas */}
          {rooms.map((r) => (
            <g key={`l${r.key}`} className="blk__label" transform={`translate(${r.centre[0]} ${r.centre[1]})`}>
              <text y={-0.04}>{r.meta.type}</text>
              <text className="blk__area" y={0.26}>{r.area.toFixed(1)} m²</text>
            </g>
          ))}
          {/* hit targets for the tool in hand */}
          {tool !== 'rooms' && segs.filter(usable).map((k) => {
            const [x1, y1, x2, y2] = segEnds(k, step);
            return (
              <line key={`h${k}`} className={`blk__hit ${walls.has(k) ? 'is-wall' : ''}`} x1={x1} y1={y1} x2={x2} y2={y2}
                onPointerDown={(e) => { e.preventDefault(); (e.target as Element).releasePointerCapture?.(e.pointerId); onSeg(k, true); }}
                onPointerEnter={() => { if (drag.current !== null) onSeg(k, false); }} />
            );
          })}
          {/* dimensions */}
          <g className="blk__dim">
            <text x={L / 2} y={-0.32}>{L} m</text>
            <text x={-0.32} y={D / 2} transform={`rotate(-90 ${-0.32} ${D / 2})`}>{D} m</text>
            <text className="blk__frontlabel" x={L / 2} y={D + 0.52}>Glazed front</text>
          </g>
        </svg>
        <p className="blk__hint">{TOOLS.find((x) => x.id === tool)!.hint}</p>
      </div>

      <aside className="blk__side" aria-label="Rooms and summary">
        <h3 className="blk__h">Rooms</h3>
        <ul className="blk__rooms">
          {rooms.map((r) => (
            <li key={r.key}>
              <button className={sel === r.key ? 'is-on' : ''} onClick={() => { setSel(r.key); setTool('rooms'); }}>
                <i style={{ background: colourHex(r.meta.colour) }} />{r.meta.type}<span>{r.area.toFixed(1)} m²</span>
              </button>
            </li>
          ))}
        </ul>
        {room ? (
          <div className="blk__edit">
            <p className="blk__label-sm">Room</p>
            <div className="blk__chips">
              {ROOM_TYPES.map((t) => <button key={t} className={room.meta.type === t ? 'is-on' : ''} onClick={() => blocks.setRoom(shell, room.key, { type: t })}>{t}</button>)}
            </div>
            <p className="blk__label-sm">Wall colour</p>
            <div className="blk__swatches">
              {WALL_COLOURS.map((c) => (
                <button key={c.id} className={room.meta.colour === c.id ? 'is-on' : ''} style={{ background: c.hex }} aria-label={c.name} title={c.name}
                  onClick={() => blocks.setRoom(shell, room.key, { colour: c.id })} />
              ))}
            </div>
            <p className="blk__label-sm">Floor</p>
            <div className="blk__chips">
              {FLOORS.map((f) => <button key={f.id} className={room.meta.floor === f.id ? 'is-on' : ''} onClick={() => blocks.setRoom(shell, room.key, { floor: f.id })}>{f.name}</button>)}
            </div>
          </div>
        ) : <p className="blk__note">Choose a room to set what it is, its wall colour and its floor.</p>}
        <dl className="blk__sum">
          <div><dt>Partitions</dt><dd>{wallLen.toFixed(1)} m</dd></div>
          <div><dt>Doors</dt><dd>{b.doors.length}</dd></div>
          <div><dt>Windows</dt><dd>{winCount.length ? winCount.map(([w, n]) => `${n} × ${w}`).join(', ') : 'none'}</dd></div>
        </dl>
        <label className="blk__use">
          <input type="checkbox" checked={b.use} onChange={(e) => blocks.setUse(shell, e.target.checked)} />
          Use this block for every Shell {shell} in the house below
        </label>
      </aside>
    </div>
  );
}

/** what a bathroom or kitchen holds, drawn in the room's bounding box */
function Fixtures({ room }: { room: Room }) {
  const [x0, z0, x1, z1] = room.box; const w = x1 - x0, d = z1 - z0;
  if (room.meta.type === 'Bathroom' && w >= 1 && d >= 1) {
    return (
      <g className="blk__fix" aria-hidden="true">
        <rect x={x0 + 0.12} y={z0 + 0.12} width={0.4} height={0.55} rx={0.12} />
        <ellipse cx={x0 + 0.32} cy={z0 + 0.52} rx={0.17} ry={0.2} />
        <rect x={x1 - 0.62} y={z0 + 0.12} width={0.5} height={0.38} rx={0.06} />
        <rect x={x1 - 0.95} y={z1 - 0.95} width={0.83} height={0.83} />
        <line x1={x1 - 0.95} y1={z1 - 0.95} x2={x1 - 0.12} y2={z1 - 0.12} /><line x1={x1 - 0.12} y1={z1 - 0.95} x2={x1 - 0.95} y2={z1 - 0.12} />
      </g>
    );
  }
  if (room.meta.type === 'Kitchen' && w >= 1.2) {
    return (
      <g className="blk__fix" aria-hidden="true">
        <rect x={x0 + 0.06} y={z0 + 0.06} width={w - 0.12} height={0.6} />
        <circle cx={x0 + w * 0.3} cy={z0 + 0.36} r={0.12} /><circle cx={x0 + w * 0.3 + 0.3} cy={z0 + 0.36} r={0.12} />
        <rect x={x1 - 0.7} y={z0 + 0.16} width={0.45} height={0.36} rx={0.08} />
      </g>
    );
  }
  if (room.meta.type === 'Bedroom' && w >= 2 && d >= 2) {
    return (
      <g className="blk__fix" aria-hidden="true">
        <rect x={x0 + (w - 1.5) / 2} y={z0 + 0.1} width={1.5} height={1.9} rx={0.06} />
        <rect x={x0 + (w - 1.5) / 2 + 0.12} y={z0 + 0.18} width={0.56} height={0.32} rx={0.06} /><rect x={x0 + (w - 1.5) / 2 + 0.82} y={z0 + 0.18} width={0.56} height={0.32} rx={0.06} />
      </g>
    );
  }
  return null;
}
