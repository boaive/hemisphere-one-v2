/** A small plan of one of the visitor's designs: rooms in their colours, walls, windows and door gaps. No 3D code. */
import { colourHex, gridOf, roomsOf, runsOf, solidOf, type BlockLayout, type PlanId } from '../../build/block';

export default function DesignThumb({ t, b }: { t: PlanId; b: BlockLayout }) {
  const { L, D, step } = gridOf(t, b);
  const rooms = roomsOf(t, b); const runs = runsOf(t, b);
  const pad = 0.35;
  const at = (horiz: boolean, line: number, u: number): [number, number] => (horiz ? [u, line] : [line, u]);
  return (
    <svg className="dthumb" viewBox={`${-pad} ${-pad} ${L + 2 * pad} ${D + 2 * pad}`} role="img" aria-label={`${L} by ${D} metre plan, ${rooms.length} ${rooms.length === 1 ? 'room' : 'rooms'}`}>
      {rooms.map((r) => r.cells.map(([cx, cz]) => (
        <rect key={`${r.key}${cx},${cz}`} x={cx * step} y={cz * step} width={step + 0.01} height={step + 0.01} fill={colourHex(r.meta.colour)} />
      )))}
      {runs.map((r, i) => (
        <g key={i}>
          {solidOf(r).map(([a, c], j) => { const [x1, y1] = at(r.horiz, r.at, a), [x2, y2] = at(r.horiz, r.at, c); return <line key={j} className={r.outer ? 'dthumb__outer' : 'dthumb__wall'} x1={x1} y1={y1} x2={x2} y2={y2} />; })}
          {r.openings.filter((o) => o.kind !== 'door').map((o, j) => { const [x1, y1] = at(r.horiz, r.at, o.u0), [x2, y2] = at(r.horiz, r.at, o.u1); return <line key={`w${j}`} className="dthumb__win" x1={x1} y1={y1} x2={x2} y2={y2} />; })}
        </g>
      ))}
    </svg>
  );
}
