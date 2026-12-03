/**
 * Wall finishes drawn on a canvas, so the 3D walls and the small previews in the controls share one look. One texture
 * covers FINISH_M metres of wall; brick courses, boards and stone rows are sized to tile cleanly at that scale.
 * The room's wall colour tints every finish (paint is the colour itself; brick, timber and stone lean towards it).
 */
export const FINISH_M = 1.2;

const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const css = (c: number[]) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(',')})`;
const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return x.map((v, i) => v + (y[i] - v) * t); };
const shade = (c: number[], f: number) => css(c.map((v) => v * f));
function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** draws one finish on a square canvas of s pixels (= FINISH_M metres) */
export function drawFinish(x: CanvasRenderingContext2D, s: number, finish: string, hex: string) {
  const r = rng(11); const ppm = s / FINISH_M;
  switch (finish) {
    case 'plaster': {
      x.fillStyle = hex; x.fillRect(0, 0, s, s);
      for (let k = 0; k < 160; k++) {
        const cx = r() * s, cy = r() * s, rad = (0.05 + r() * 0.18) * ppm, light = r() > 0.5;
        const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
        g.addColorStop(0, light ? 'rgba(255,255,255,0.10)' : 'rgba(60,50,40,0.07)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
      break;
    }
    case 'brick': {
      const base = mix(hex, '#a9553a', 0.55); x.fillStyle = css(mix(hex, '#e4ddd2', 0.65)); x.fillRect(0, 0, s, s);
      const course = 0.075 * ppm, len = 0.24 * ppm, m = 0.01 * ppm;   // 16 courses and 5 bricks per texture
      for (let row = 0; row < 16; row++) {
        const off = row % 2 ? len / 2 : 0;
        for (let bx = -len; bx < s + len; bx += len) {
          x.fillStyle = shade(base, 0.86 + r() * 0.24);
          x.fillRect(bx + off + m / 2, row * course + m / 2, len - m, course - m);   // five bricks a row, so the edges meet
        }
      }
      break;
    }
    case 'panel': {
      const base = mix(hex, '#b07f52', 0.6); const bw = 0.15 * ppm;   // 8 boards per texture
      for (let k = 0; k < 8; k++) {
        x.fillStyle = shade(base, 0.9 + r() * 0.16); x.fillRect(k * bw, 0, bw, s);
        x.strokeStyle = 'rgba(60,35,15,0.14)'; x.lineWidth = 1;
        for (let g = 0; g < 5; g++) {
          const gx = k * bw + bw * (0.15 + 0.7 * r()); x.beginPath(); x.moveTo(gx, 0);
          x.bezierCurveTo(gx + 4 * (r() - 0.5), s * 0.33, gx + 4 * (r() - 0.5), s * 0.66, gx, s); x.stroke();
        }
        x.fillStyle = 'rgba(40,25,10,0.45)'; x.fillRect(k * bw, 0, Math.max(1, 0.006 * ppm), s);
      }
      break;
    }
    case 'stone': {
      const base = mix(hex, '#a39b8f', 0.55); x.fillStyle = css(mix(hex, '#6f6a62', 0.6)); x.fillRect(0, 0, s, s);
      const rows = [0.2, 0.15, 0.25, 0.2, 0.15, 0.25]; let y = 0; const m = 0.012 * ppm;
      for (const h of rows) {
        let px = r() * 0.3 * ppm; const ph = h * ppm; const start = px;
        while (px < start + s) {
          const len = (0.22 + r() * 0.3) * ppm; x.fillStyle = shade(base, 0.82 + r() * 0.3);
          for (const wrap of [0, -s]) x.fillRect(px + wrap + m / 2, y + m / 2, Math.min(len, start + s - px) - m, ph - m);
          px += len;
        }
        y += ph;
      }
      break;
    }
    default: {   // paint: the colour, with the faintest roller texture
      x.fillStyle = hex; x.fillRect(0, 0, s, s);
      for (let k = 0; k < 500; k++) { x.fillStyle = `rgba(0,0,0,${r() * 0.025})`; x.fillRect(r() * s, r() * s, 2, 2); }
    }
  }
}

const urls = new Map<string, string>();
/** a small preview of a finish, as an image URL for the controls */
export function finishURL(finish: string, hex: string, s = 120) {
  const k = `${finish}|${hex}|${s}`; let u = urls.get(k);
  if (!u) {
    const c = document.createElement('canvas'); c.width = c.height = s;
    drawFinish(c.getContext('2d')!, s, finish, hex); u = c.toDataURL('image/png'); urls.set(k, u);
  }
  return u;
}
