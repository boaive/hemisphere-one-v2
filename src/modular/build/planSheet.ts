/**
 * The plan as a drawing sheet (A3 landscape), built straight from the layout: walls poched solid, doors with their
 * swings, windows with their sashes, room names and areas, a dimension chain on two sides, a scale bar and a title
 * block with the room, door and window schedules. Returned as a standalone SVG string (millimetre units), which is
 * downloaded as SVG, rasterised to PNG, or printed to PDF.
 */
import {
  DOOR_TYPES, FLOORS, WIN_STYLES, WIN_W, fitBox, gridOf, roomsOf, runsOf, solidOf, sizeOf,
  type BlockLayout, type PlanId, type Run,
} from './block';

const W = 420, H = 297;          // A3 landscape, mm
const M = 12;                    // sheet margin
const TB = 118;                  // title block width
const SCALES = [20, 25, 50, 75, 100, 200];
const T_OUT = 0.2, T_IN = 0.1;
const FONT = `font-family="Inter, 'Segoe UI', Helvetica, Arial, sans-serif"`;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f2 = (v: number) => v.toFixed(2);
const n = (v: number) => +v.toFixed(3);

export interface SheetInfo { title: string; planName: string }

export function planSheet(t: PlanId, b: BlockLayout, info: SheetInfo): { svg: string; scale: number } {
  const { L, D } = sizeOf(t, b); const { step } = gridOf(t, b);
  const runs = runsOf(t, b); const rooms = roomsOf(t, b);
  // the drawing area, and the largest standard scale the plan (with room for its dimensions) fits at
  const aw = W - 2 * M - TB - 10, ah = H - 2 * M - 16;
  const scale = SCALES.find((s) => (L * 1000) / s + 50 <= aw && (D * 1000) / s + 50 <= ah) ?? 200;
  const k = 1000 / scale;   // mm on paper per metre
  const ox = M + 26 + (aw - 26 - L * k) / 2, oy = M + 26 + (ah - 30 - D * k) / 2;
  const X = (x: number) => n(ox + x * k), Y = (z: number) => n(oy + z * k);
  const out: string[] = [];
  const P = (u: number, r: Run, off = 0): [number, number] => (r.horiz ? [X(u), Y(r.at + off)] : [X(r.at + off), Y(u)]);
  const line = (a: [number, number], c: [number, number], st: string) => `<line x1="${a[0]}" y1="${a[1]}" x2="${c[0]}" y2="${c[1]}" ${st}/>`;

  // rooms: a light tint, so the poché reads
  for (const r of rooms) for (const [cx, cz] of r.cells) out.push(`<rect x="${X(cx * step)}" y="${Y(cz * step)}" width="${n(step * k + 0.05)}" height="${n(step * k + 0.05)}" fill="#fbfaf7"/>`);

  // walls
  const doors: { id: string; r: Run; o: Run['openings'][number] }[] = [];
  const wins: { id: string; r: Run; o: Run['openings'][number] }[] = [];
  for (const r of runs) {
    const th = r.outer ? T_OUT : T_IN; const ext = r.outer ? th / 2 : 0;
    for (const [a0, c0] of solidOf(r)) {
      const a = a0 <= r.u0 + 1e-6 ? a0 - ext : a0, c = c0 >= r.u1 - 1e-6 ? c0 + ext : c0;
      const [x1, y1] = P(a, r, -th / 2), [x2, y2] = P(c, r, th / 2);
      out.push(`<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${n(Math.abs(x2 - x1))}" height="${n(Math.abs(y2 - y1))}" fill="#1b1f22"/>`);
    }
    for (const o of r.openings) (o.kind === 'door' ? doors : wins).push({ id: '', r, o });
  }
  doors.forEach((d, i) => { d.id = `D${i + 1}`; }); wins.forEach((w, i) => { w.id = `W${i + 1}`; });

  // windows: frame, glass lines by style, a tag outside
  for (const { id, r, o } of wins) {
    const th = r.outer ? T_OUT : T_IN; const mid = (o.u0 + o.u1) / 2;
    const [x1, y1] = P(o.u0, r, -th / 2), [x2, y2] = P(o.u1, r, th / 2);
    out.push(`<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${n(Math.abs(x2 - x1))}" height="${n(Math.abs(y2 - y1))}" fill="#fff" stroke="#1b1f22" stroke-width="0.25"/>`);
    const st = 'stroke="#1b1f22" stroke-width="0.18"';
    if (o.style === 'sliding') { out.push(line(P(o.u0, r, -0.03), P(mid + 0.06, r, -0.03), st), line(P(mid - 0.06, r, 0.03), P(o.u1, r, 0.03), st)); }
    else if (o.style === 'fixed') out.push(line(P(o.u0, r), P(o.u1, r), st));
    else { out.push(line(P(o.u0, r, -0.025), P(o.u1, r, -0.025), st), line(P(o.u0, r, 0.025), P(o.u1, r, 0.025), st)); if (o.style !== 'louvre') out.push(line(P(mid, r, -th / 2), P(mid, r, th / 2), st)); }
    const off = (r.at === 0 ? -1 : 1) * (4.5 / k + T_OUT / 2); const [tx, ty] = P(mid, r, off);
    out.push(`<text x="${tx}" y="${n(ty + 1.2)}" font-size="2.6" font-weight="600" text-anchor="middle" fill="#2e5f86" ${FONT}>${id}</text>`);
  }

  // doors: leaves and swings by type, a tag in the opening
  for (const { id, r, o } of doors) {
    const d = o.door!; const w = o.u1 - o.u0; const mid = (o.u0 + o.u1) / 2;
    const st = 'stroke="#1b1f22" stroke-width="0.3" fill="none"', arcSt = 'stroke="#1b1f22" stroke-width="0.18" fill="none" stroke-dasharray="1 0.7"';
    const leaf = (h: number, e: number) => {
      const lw = Math.abs(e - h); const [hx, hy] = P(h, r), [ex, ey] = P(e, r), [tx, ty] = P(h, r, d.side * lw);
      const cross = (tx - hx) * (ey - hy) - (ty - hy) * (ex - hx);
      out.push(line([hx, hy], [tx, ty], st), `<path d="M${tx} ${ty} A${n(lw * k)} ${n(lw * k)} 0 0 ${cross > 0 ? 1 : 0} ${ex} ${ey}" ${arcSt}/>`);
    };
    if (d.type === 'single') d.hinge === 0 ? leaf(o.u0, o.u1) : leaf(o.u1, o.u0);
    else if (d.type === 'double') { leaf(o.u0, mid); leaf(o.u1, mid); }
    else if (d.type === 'sliding') out.push(line(P(o.u0, r, d.side * 0.05), P(mid + 0.04, r, d.side * 0.05), st), line(P(mid - 0.04, r, d.side * 0.11), P(o.u1, r, d.side * 0.11), st));
    else out.push(line(P(o.u0, r), P(mid, r), st), line(P(o.u0 - w / 2, r), P(o.u0, r), arcSt));
    const [tx, ty] = P(mid, r, -d.side * 0.32);   // on the side it does not swing into
    out.push(`<text x="${tx}" y="${n(ty + 0.9)}" font-size="2.2" font-weight="600" text-anchor="middle" fill="#8a3b12" ${FONT}>${id}</text>`);
  }

  // room names, areas and sizes
  for (const r of rooms) {
    const [x0, z0, x1, z1] = fitBox(r); const rect = Math.abs((x1 - x0) * (z1 - z0) - r.area) < 1e-6;
    const cx = X(r.centre[0]), cy = Y(r.centre[1]);
    out.push(`<text x="${cx}" y="${n(cy - 0.6)}" font-size="3.4" font-weight="700" letter-spacing="0.25" text-anchor="middle" fill="#1b1f22" ${FONT}>${esc(r.meta.type.toUpperCase())}</text>`);
    out.push(`<text x="${cx}" y="${n(cy + 3.4)}" font-size="2.5" text-anchor="middle" fill="#4f5960" ${FONT}>${r.area.toFixed(1)} m²${rect ? ` · ${f2(x1 - x0)} × ${f2(z1 - z0)}` : ''}</text>`);
  }

  // dimensions: a chain where the partitions meet the back and left walls, and the overall size
  const dimSt = 'stroke="#3d464c" stroke-width="0.18"';
  const dim = (horiz: boolean, stops: number[], at: number) => {
    const p = (u: number, o = 0): [number, number] => (horiz ? [X(u), n(Y(0) - at + o)] : [n(X(0) - at + o), Y(u)]);
    out.push(line(p(stops[0]), p(stops[stops.length - 1]), dimSt));
    for (const s of stops) { const [a, c] = [p(s, -1.2), p(s, 1.2)]; out.push(line(a, c, dimSt)); const [tx, ty] = p(s); out.push(`<line x1="${n(tx - 0.8)}" y1="${n(ty + 0.8)}" x2="${n(tx + 0.8)}" y2="${n(ty - 0.8)}" stroke="#1b1f22" stroke-width="0.35"/>`); }
    for (let i = 0; i < stops.length - 1; i++) {
      const m = (stops[i] + stops[i + 1]) / 2; const [tx, ty] = p(m, -1.4);
      out.push(horiz ? `<text x="${tx}" y="${ty}" font-size="2.3" text-anchor="middle" fill="#3d464c" ${FONT}>${f2(stops[i + 1] - stops[i])}</text>`
        : `<text x="${tx}" y="${ty}" font-size="2.3" text-anchor="middle" fill="#3d464c" transform="rotate(-90 ${tx} ${ty})" ${FONT}>${f2(stops[i + 1] - stops[i])}</text>`);
    }
  };
  const xs = new Set([0, L]), zs = new Set([0, D]);
  for (const r of runs) if (!r.outer) { if (!r.horiz && r.u0 === 0) xs.add(r.at); if (r.horiz && r.u0 === 0) zs.add(r.at); }
  const sorted = (v: Set<number>) => [...v].sort((p, q) => p - q);
  dim(true, sorted(xs), 12); dim(true, [0, L], 19); dim(false, sorted(zs), 12); dim(false, [0, D], 19);
  out.push(`<text x="${X(L / 2)}" y="${n(Y(D) + 9)}" font-size="2.4" font-weight="600" letter-spacing="0.6" text-anchor="middle" fill="#6b747a" ${FONT}>FRONT</text>`);

  // scale bar (0-5 m) under the drawing
  const sbY = H - M - 5, sbX = M + 4; const seg = Math.min(1, 5);
  for (let i = 0; i < 5; i++) out.push(`<rect x="${n(sbX + i * seg * k)}" y="${sbY}" width="${n(seg * k)}" height="1.6" fill="${i % 2 ? '#fff' : '#1b1f22'}" stroke="#1b1f22" stroke-width="0.2"/>`);
  for (let i = 0; i <= 5; i++) out.push(`<text x="${n(sbX + i * seg * k)}" y="${n(sbY - 1.2)}" font-size="2" text-anchor="middle" fill="#3d464c" ${FONT}>${i}</text>`);
  out.push(`<text x="${n(sbX + 5 * k + 3)}" y="${n(sbY + 1.5)}" font-size="2.2" fill="#3d464c" ${FONT}>m   ·   Scale 1:${scale} at A3</text>`);

  // title block
  const tx = W - M - TB; let ty = M;
  const tb: string[] = [];
  tb.push(`<rect x="${tx}" y="${M}" width="${TB}" height="${H - 2 * M}" fill="none" stroke="#1b1f22" stroke-width="0.35"/>`);
  const row = (h: number) => { ty += h; tb.push(`<line x1="${tx}" y1="${ty}" x2="${tx + TB}" y2="${ty}" stroke="#1b1f22" stroke-width="0.2"/>`); };
  const txt = (x: number, y: number, s: string, size = 2.6, weight = 400, fill = '#1b1f22', anchor = 'start') =>
    tb.push(`<text x="${n(x)}" y="${n(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" ${FONT}>${esc(s)}</text>`);
  txt(tx + 5, ty + 9, 'HEMISPHERE ONE', 4.2, 800); txt(tx + 5, ty + 14.5, 'Modular house · floor plan', 2.8, 500, '#4f5960'); row(20);
  txt(tx + 5, ty + 6, info.title, 3.4, 700); txt(tx + 5, ty + 11.5, `${info.planName} · ${f2(L)} × ${f2(D)} m · grid ${step} m`, 2.5, 400, '#4f5960'); row(16);
  const area = rooms.reduce((s, r) => s + r.area, 0);
  txt(tx + 5, ty + 6, `Floor area ${area.toFixed(1)} m²`, 2.6, 600); txt(tx + TB - 5, ty + 6, `Footprint ${(L * D).toFixed(1)} m²`, 2.6, 400, '#4f5960', 'end'); row(10);

  // schedules
  const head = (s: string) => { txt(tx + 5, ty + 6, s, 2.4, 700, '#6b747a'); row(9); };
  const cols = (vals: string[], at: number[], size = 2.3) => vals.forEach((v, i) => txt(tx + at[i], ty + 4.6, v, size, i === 0 ? 600 : 400, i === 0 ? '#1b1f22' : '#3d464c'));
  head('ROOMS');
  for (const r of rooms) {
    const [x0, z0, x1, z1] = fitBox(r);
    cols([r.meta.type, `${r.area.toFixed(1)} m²`, `${f2(x1 - x0)} × ${f2(z1 - z0)}`, FLOORS.find((f) => f.id === r.meta.floor)?.name ?? r.meta.floor], [5, 32, 50, 76]); ty += 6.2;
  }
  row(2);
  head('DOORS');
  for (const { id, o } of doors) { const d = o.door!; cols([id, DOOR_TYPES.find((x) => x.id === d.type)!.name, `${f2(d.width)} m`, 'H 2.10 m'], [5, 18, 56, 76]); ty += 6.2; }
  row(2);
  head('WINDOWS');
  for (const { id, o } of wins) cols([id, `${o.win} · ${WIN_STYLES.find((x) => x.id === o.style)?.name ?? 'Casement'}`, `${f2(WIN_W[o.win!])} m`, 'sill 0.90 m'], [5, 18, 56, 76]), (ty += 6.2);
  row(2);
  const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  txt(tx + 5, H - M - 12, `Drawn ${date}`, 2.3, 400, '#4f5960'); txt(tx + TB - 5, H - M - 12, `1:${scale} @ A3`, 2.3, 600, '#1b1f22', 'end');
  txt(tx + 5, H - M - 6, 'Dimensions in metres, to wall centres. Window sizes are provisional.', 1.9, 400, '#6b747a');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">`
    + `<rect width="${W}" height="${H}" fill="#ffffff"/>`
    + `<rect x="${M - 4}" y="${M - 4}" width="${W - 2 * M + 8}" height="${H - 2 * M + 8}" fill="none" stroke="#1b1f22" stroke-width="0.5"/>`
    + out.join('') + tb.join('') + '</svg>';
  return { svg, scale };
}

/** save a file the browser builds */
function save(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
export function downloadSVG(svg: string, name: string) { save(new Blob([svg], { type: 'image/svg+xml' }), `${name}.svg`); }
/** the sheet as a PNG, at about 200 dpi */
export function downloadPNG(svg: string, name: string) {
  const img = new Image(); const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = Math.round((W / 25.4) * 200); c.height = Math.round((H / 25.4) * 200);
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url); c.toBlob((b) => b && save(b, `${name}.png`), 'image/png');
  };
  img.src = url;
}
/** the sheet in a print window, set up for A3 landscape: the browser's Save as PDF makes the PDF */
export function printPDF(svg: string, name: string) {
  const w = window.open('', '_blank'); if (!w) return false;
  w.document.write(`<!doctype html><html><head><title>${esc(name)}</title><style>@page{size:A3 landscape;margin:0}html,body{margin:0}svg{width:420mm;height:297mm;display:block}</style></head><body>${svg}</body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  return true;
}
