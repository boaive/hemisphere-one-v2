/**
 * The block plan's drawing, after the client's reference plans: timber, tile and concrete floors as patterns, and
 * furniture drawn from above (green bedding, timber sofa, grey counters, white sanitaryware). Sizes are metres.
 */
import type { Item } from '../../build/block';

/** floor patterns, one per finish; a room fills its cells with url(#flr-<id>) */
export function FloorPatterns() {
  return (
    <defs>
      <pattern id="flr-wood" width="0.9" height="0.2" patternUnits="userSpaceOnUse">
        <rect width="0.9" height="0.2" fill="#c8995f" />
        <rect y="0.1" width="0.9" height="0.1" fill="#bf8f55" />
        <line x1="0" y1="0" x2="0.9" y2="0" stroke="#a87a45" strokeWidth="0.008" />
        <line x1="0" y1="0.1" x2="0.9" y2="0.1" stroke="#a87a45" strokeWidth="0.008" />
        <line x1="0.3" y1="0" x2="0.3" y2="0.1" stroke="#a87a45" strokeWidth="0.008" />
        <line x1="0.72" y1="0.1" x2="0.72" y2="0.2" stroke="#a87a45" strokeWidth="0.008" />
        <path d="M0.05 0.05 Q0.2 0.035 0.28 0.055 M0.4 0.15 Q0.55 0.135 0.66 0.155" stroke="#b5874f" strokeWidth="0.006" fill="none" />
      </pattern>
      <pattern id="flr-tile" width="0.4" height="0.4" patternUnits="userSpaceOnUse">
        <rect width="0.4" height="0.4" fill="#f1efea" />
        <path d="M0 0 H0.4 M0 0 V0.4" stroke="#cfcac0" strokeWidth="0.012" />
      </pattern>
      <pattern id="flr-concrete" width="0.6" height="0.6" patternUnits="userSpaceOnUse">
        <rect width="0.6" height="0.6" fill="#bdb9b1" />
        {[[0.1, 0.12], [0.42, 0.08], [0.25, 0.4], [0.5, 0.48], [0.08, 0.5], [0.36, 0.26]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={0.012} fill="#a9a49b" />)}
      </pattern>
    </defs>
  );
}

const S = { line: '#3b3530', w: 0.018 };

/** one piece, drawn about its centre */
export function Piece({ it }: { it: Item }) {
  const { w, d } = it; const hw = w / 2, hd = d / 2;
  const g = (children: React.ReactNode) => <g transform={`translate(${it.x} ${it.z}) rotate(${it.r})`} stroke={S.line} strokeWidth={S.w}>{children}</g>;
  switch (it.k) {
    case 'bed':
      return g(<>
        <rect x={-hw} y={-hd} width={w} height={d} rx={0.04} fill="#7a5a3a" />
        <rect x={-hw + 0.05} y={-hd + 0.05} width={w - 0.1} height={d - 0.1} rx={0.04} fill="#f6f4ef" />
        <rect x={-hw + 0.05} y={-hd + 0.55} width={w - 0.1} height={d - 0.6} rx={0.04} fill="#8cc63f" />
        <path d={`M${-hw + 0.05} ${-hd + 0.7} H${hw - 0.05}`} stroke="#6fa52e" />
        {w > 1.2
          ? <><rect x={-hw + 0.12} y={-hd + 0.12} width={hw - 0.18} height={0.32} rx={0.08} fill="#fff" /><rect x={0.06} y={-hd + 0.12} width={hw - 0.18} height={0.32} rx={0.08} fill="#fff" /></>
          : <rect x={-hw + 0.12} y={-hd + 0.12} width={w - 0.24} height={0.32} rx={0.08} fill="#fff" />}
      </>);
    case 'sidetable': return g(<><rect x={-hw} y={-hd} width={w} height={d} rx={0.03} fill="#8a6440" /><circle r={0.09} fill="#f3e7b5" /></>);
    case 'wardrobe': return g(<><rect x={-hw} y={-hd} width={w} height={d} fill="#8f6741" /><path d={w > d ? `M0 ${-hd} V${hd}` : `M${-hw} 0 H${hw}`} /></>);
    case 'sofa':
      return g(<>
        <rect x={-hw} y={-hd} width={w} height={d} rx={0.12} fill="#8a5a2b" />
        <rect x={-hw + 0.18} y={-hd + 0.22} width={w - 0.36} height={d - 0.3} rx={0.06} fill="#a06a35" />
        {[...Array(3)].map((_, i) => <line key={i} x1={-hw + 0.18 + ((w - 0.36) / 3) * i} y1={-hd + 0.22} x2={-hw + 0.18 + ((w - 0.36) / 3) * i} y2={hd - 0.08} />)}
      </>);
    case 'sofaL':
      return g(<>
        <path d={`M${-hw} ${-hd} H${-hw + 0.85} V${hd - 0.85} H${hw} V${hd} H${-hw} Z`} fill="#8a5a2b" strokeLinejoin="round" />
        <path d={`M${-hw + 0.2} ${-hd + 0.15} H${-hw + 0.7} V${hd - 0.7} H${hw - 0.15} V${hd - 0.2} H${-hw + 0.2} Z`} fill="#a06a35" />
        <circle cx={-hw + 0.45} cy={-hd + 0.4} r={0.11} fill="#e8d9a0" /><circle cx={hw - 0.4} cy={hd - 0.45} r={0.11} fill="#e8d9a0" />
      </>);
    case 'rug': return g(<><ellipse rx={hw} ry={hd} fill="#7cb342" /><ellipse rx={hw - 0.1} ry={hd - 0.1} fill="none" stroke="#5f9a2a" strokeWidth={0.03} /></>);
    case 'coffee': return g(<rect x={-hw} y={-hd} width={w} height={d} rx={0.05} fill="#6b4a2e" />);
    case 'tv': return g(<><rect x={-hw} y={-hd} width={w} height={d} fill="#5d4331" /><rect x={-0.05} y={-hd + 0.2} width={0.08} height={d - 0.4} fill="#222" /></>);
    case 'table': return g(<rect x={-hw} y={-hd} width={w} height={d} rx={Math.min(hw, hd)} fill="#e4e4e2" />);
    case 'chair': return g(<><rect x={-hw} y={-hd} width={w} height={d} rx={0.06} fill="#b9bcbf" /><rect x={-hw} y={-hd} width={w} height={0.09} rx={0.03} fill="#8f9396" /></>);
    case 'counter': return g(<rect x={-hw} y={-hd} width={w} height={d} fill="#9aa0a4" />);
    case 'sink': return g(<><rect x={-hw} y={-hd} width={w} height={d} rx={0.04} fill="#d8dbde" /><rect x={-hw + 0.05} y={-hd + 0.05} width={hw - 0.08} height={d - 0.1} rx={0.04} fill="#c2c6ca" /><rect x={0.03} y={-hd + 0.05} width={hw - 0.08} height={d - 0.1} rx={0.04} fill="#c2c6ca" /></>);
    case 'hob': return g(<><rect x={-hw} y={-hd} width={w} height={d} rx={0.03} fill="#2b2b2b" />{[[-0.13, -0.1], [0.13, -0.1], [-0.13, 0.1], [0.13, 0.1]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={0.07} fill="none" stroke="#777" />)}</>);
    case 'fridge': return g(<><rect x={-hw} y={-hd} width={w} height={d} fill="#e6e8ea" /><line x1={-hw} y1={-hd + 0.12} x2={hw} y2={-hd + 0.12} /></>);
    case 'wc': return g(<><rect x={-hw} y={-hd} width={w} height={0.2} rx={0.04} fill="#fff" /><ellipse cy={0.08} rx={hw - 0.02} ry={hd - 0.12} fill="#fff" /><ellipse cy={0.1} rx={hw - 0.1} ry={hd - 0.24} fill="#eef3f7" /></>);
    case 'basin': return g(<><rect x={-hw} y={-hd} width={w} height={d} rx={0.06} fill="#fff" /><ellipse cy={0.02} rx={hw - 0.08} ry={hd - 0.1} fill="#eef3f7" /><circle cy={-hd + 0.07} r={0.025} fill="#999" /></>);
    case 'shower': return g(<><rect x={-hw} y={-hd} width={w} height={d} fill="#fff" /><path d={`M${-hw} ${-hd} L${hw} ${hd} M${hw} ${-hd} L${-hw} ${hd}`} stroke="#c9d3da" /><circle r={0.04} fill="#b0b8be" /></>);
    case 'shelf': return g(<><rect x={-hw} y={-hd} width={w} height={d} fill="#c8a57a" />{[...Array(Math.max(1, Math.floor(Math.max(w, d) / 0.5)))].map((_, i, a) => w > d ? <line key={i} x1={-hw + (w / a.length) * (i + 1)} y1={-hd} x2={-hw + (w / a.length) * (i + 1)} y2={hd} /> : <line key={i} x1={-hw} y1={-hd + (d / a.length) * (i + 1)} x2={hw} y2={-hd + (d / a.length) * (i + 1)} />)}</>);
    case 'desk': return g(<><rect x={-hw} y={-hd} width={w} height={d} fill="#6b4a2e" /><rect x={-0.15} y={-hd + 0.08} width={0.3} height={0.2} fill="#ddd" /></>);
    case 'plant': return g(<>{[0, 60, 120, 180, 240, 300].map((a) => <ellipse key={a} rx={hw * 0.9} ry={hw * 0.28} transform={`rotate(${a})`} fill="#8bc34a" stroke="#5f9a2a" />)}<circle r={hw * 0.25} fill="#6a9e2f" /></>);
  }
  return null;
}
