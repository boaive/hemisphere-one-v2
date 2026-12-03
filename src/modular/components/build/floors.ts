/**
 * Floor finishes, drawn once on a canvas and shared: the 3D floors use it as a texture, the plan as a pattern and the
 * controls as a swatch, so all three show the same floor. One drawing covers FLOOR_M metres square and tiles seamlessly.
 */
export const FLOOR_M = 1.8;

// a small seeded random, so a floor looks the same every time it is drawn
function rnd(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function drawFloor(x: CanvasRenderingContext2D, s: number, id: string) {
  const r = rnd(id.length * 977 + id.charCodeAt(0));
  const px = s / FLOOR_M;   // pixels per metre
  switch (id) {
    case 'wood': {   // planks 0.2 m wide, staggered joints
      const rows = 9, rh = s / rows;
      for (let k = 0; k < rows; k++) {
        x.fillStyle = k % 2 ? '#c4935a' : '#cd9e64'; x.fillRect(0, k * rh, s, rh);
        x.strokeStyle = '#a77a45'; x.lineWidth = s / 256; x.beginPath(); x.moveTo(0, k * rh); x.lineTo(s, k * rh); x.stroke();
        const off = (k * 173 * s) / 512 % s; x.beginPath(); x.moveTo(off, k * rh); x.lineTo(off, (k + 1) * rh); x.stroke();
        x.strokeStyle = 'rgba(120,80,40,0.18)'; x.lineWidth = s / 512;
        for (let g = 0; g < 4; g++) { const y = k * rh + (rh * (g + 0.7)) / 4.5; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(s * 0.3, y - rh * 0.06, s * 0.7, y + rh * 0.1, s, y); x.stroke(); }
      }
      break;
    }
    case 'herringbone': {   // 0.3 x 0.075 m blocks; the pattern repeats every 8 block widths (0.6 m) both ways
      const n = 4, u = (FLOOR_M / 24) * px, P = 8; const tones = ['#cf9f66', '#c08b52', '#d6a971', '#b98549', '#c9965c'];
      x.fillStyle = '#c99a62'; x.fillRect(0, 0, s, s); x.lineWidth = s / 600; x.strokeStyle = '#8f6537';
      const blk = (bx: number, by: number, w: number, h: number) => {
        const col = tones[Math.floor(r() * tones.length)];
        for (const ox of [-P, 0, P]) for (const oy of [-P, 0, P]) for (let tx = 0; tx < 3; tx++) for (let ty = 0; ty < 3; ty++) {
          const X = (((bx % P) + P) % P + ox + tx * P) * u, Y = (((by % P) + P) % P + oy + ty * P) * u;
          if (X > s || Y > s || X + w * u < 0 || Y + h * u < 0) continue;
          x.fillStyle = col; x.fillRect(X, Y, w * u, h * u); x.strokeRect(X, Y, w * u, h * u);
        }
      };
      // a staircase of blocks (a horizontal one, then a vertical one, a step down and right); with the repeat it fills the floor
      for (let k = 0; k < P; k++) { blk(k, k, n, 1); blk(k, k + 1, 1, n); }
      break;
    }
    case 'tile': {   // 0.3 m porcelain
      x.fillStyle = '#f3f1ec'; x.fillRect(0, 0, s, s);
      const n = 6, g = s / n; x.strokeStyle = '#c9c3b8'; x.lineWidth = s / 170;
      for (let k = 0; k <= n; k++) { x.beginPath(); x.moveTo(k * g, 0); x.lineTo(k * g, s); x.stroke(); x.beginPath(); x.moveTo(0, k * g); x.lineTo(s, k * g); x.stroke(); }
      break;
    }
    case 'mosaic': {   // 25 mm glass and stone squares in blues, greens and sand
      const n = Math.round(FLOOR_M / 0.05), g = s / n; const tones = ['#3f7f8c', '#5b9aa5', '#7fb3b3', '#2f6470', '#a9cbc4', '#d8cfb8', '#c2b48f', '#e9e4d6'];
      x.fillStyle = '#e8e4da'; x.fillRect(0, 0, s, s);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = tones[Math.floor(r() * tones.length)]; x.fillRect(i * g + g * 0.08, j * g + g * 0.08, g * 0.84, g * 0.84); }
      break;
    }
    case 'marble': {   // 0.6 m slabs, white with grey veins
      x.fillStyle = '#f1efea'; x.fillRect(0, 0, s, s);
      x.lineCap = 'round';
      for (let v = 0; v < 14; v++) {
        x.strokeStyle = `rgba(110,112,118,${0.08 + r() * 0.2})`; x.lineWidth = (s / 512) * (0.6 + r() * 2.2);
        let cx = r() * s, cy = r() * s; x.beginPath(); x.moveTo(cx, cy);
        for (let k = 0; k < 8; k++) { const nx = cx + (r() - 0.3) * s * 0.18, ny = cy + (r() - 0.5) * s * 0.12; x.quadraticCurveTo((cx + nx) / 2 + (r() - 0.5) * 20, (cy + ny) / 2, nx, ny); cx = nx; cy = ny; }
        x.stroke();
      }
      const n = 3, g = s / n; x.strokeStyle = 'rgba(180,176,168,0.8)'; x.lineWidth = s / 400;
      for (let k = 0; k <= n; k++) { x.beginPath(); x.moveTo(k * g, 0); x.lineTo(k * g, s); x.stroke(); x.beginPath(); x.moveTo(0, k * g); x.lineTo(s, k * g); x.stroke(); }
      break;
    }
    case 'terrazzo': {   // chips of stone in a pale ground
      x.fillStyle = '#e9e5dc'; x.fillRect(0, 0, s, s);
      const tones = ['#b9b3a6', '#8f8a80', '#d3a58a', '#7b8f8a', '#f7f5f0', '#a9a092'];
      for (let k = 0; k < 1400; k++) {
        const cx = r() * s, cy = r() * s, rr = (s / 512) * (1 + r() * 5);
        x.fillStyle = tones[Math.floor(r() * tones.length)]; x.beginPath();
        for (let p = 0; p < 5; p++) { const a = (p / 5) * Math.PI * 2 + r(); const d = rr * (0.6 + r() * 0.6); x.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); }
        x.fill();
      }
      break;
    }
    default: {   // polished concrete
      x.fillStyle = '#bcb8b0'; x.fillRect(0, 0, s, s);
      for (let k = 0; k < 1800; k++) { x.fillStyle = `rgba(90,85,78,${r() * 0.18})`; x.fillRect(r() * s, r() * s, s / 256, s / 256); }
      for (let k = 0; k < 10; k++) { x.fillStyle = `rgba(255,255,255,${0.03 + r() * 0.04})`; x.beginPath(); x.ellipse(r() * s, r() * s, s * (0.1 + r() * 0.2), s * (0.05 + r() * 0.1), r() * 3, 0, Math.PI * 2); x.fill(); }
    }
  }
}

const urls = new Map<string, string>();
/** a floor as an image (data URL), for the plan's patterns and the swatches */
export function floorURL(id: string, s = 256) {
  const k = `${id}|${s}`; let u = urls.get(k);
  if (!u) { const c = document.createElement('canvas'); c.width = c.height = s; drawFloor(c.getContext('2d')!, s, id); u = c.toDataURL('image/jpeg', 0.86); urls.set(k, u); }
  return u;
}
