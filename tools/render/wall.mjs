/**
 * The showroom's curved screens (Showcase3D): one wide panorama per product, two scenes side by side, as in the owner's
 * reference: the work on one side of the product, the result on the other.
 *   node tools/render/wall.mjs [--only formwork,h1]
 * Output: public/home/wall/<id>.mp4 (2400 x 408, 30 fps, silent, looping) and <id>.webp (its first frame, shown on the
 * screen before the film plays). The wall wraps 190 degrees round the plinth at 5.6 m and stands 3.15 m tall: 5.9:1.
 *
 * Sources: the site's own film 3 (public/films/s3-1080.mp4) for JET, H1-561 and Premix; the RTARIUM site's own footage
 * (macro of mortar flowing through the real mesh, a warehouse floor pour) for RTARIUM; the Chemicals material loop.
 * Each film is slowed a little with motion-compensated frames, so the loops read as a calm backdrop.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const R = (...p) => path.join(root, ...p);
const out = R('public', 'home', 'wall');
fs.mkdirSync(out, { recursive: true });
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const S3 = R('public', 'films', 's3-1080.mp4');
const RT = path.resolve(root, '..', 'rtarium v2', 'public', 'video');            // the RTARIUM site's footage
const W = 2400, H = 408, HW = W / 2;
const x264 = ['-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', '21', '-maxrate', '3.5M', '-bufsize', '7M', '-movflags', '+faststart', '-an'];
/** slow a clip by k with motion-compensated in-between frames */
const slow = (k) => (k === 1 ? 'fps=30' : `setpts=${k}*PTS,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`);
/** one half of a panorama: a band of the source (x, y, w, h in its pixels) scaled to HW x H, slowed by k */
const half = (inp, [x, y, w, h], k, label) => `[${inp}:v]crop=${w}:${h}:${x}:${y},scale=${HW}:${H}:flags=lanczos,setsar=1,${slow(k)}[${label}]`;
/** a whole panorama of two halves from two inputs, cut to `dur` seconds */
function pano(id, a, b, dur) {
  ff([...a.input, ...b.input, '-filter_complex', `${half(0, a.crop, a.k, 'l')};${half(1, b.crop, b.k, 'r')};[l][r]hstack=2,trim=duration=${dur},format=yuv420p[v]`, '-map', '[v]', ...x264, path.join(out, `${id}.mp4`)]);
}
const only = (() => { const i = process.argv.indexOf('--only'); return i < 0 ? null : process.argv[i + 1].split(','); })();
const want = (id) => !only || only.includes(id);
const at = (src, ss, t) => ['-ss', String(ss), '-t', String(t), '-i', src];

// film 3's shots (s): 4.0 JET with the crew · 8.0 H1-561 with the bags · 11.6 the wall shuttered and struck · 19.0 the bridge spreads
// (a 2.94:1 band of a 1920 x 1080 frame is 1920 x 653)
if (want('formwork')) pano('formwork',
  { input: at(S3, 4.0, 4.0), crop: [0, 360, 1920, 653], k: 1.35 },                // the crew with the panels, the column form going up
  { input: at(S3, 11.6, 3.55), crop: [0, 120, 1920, 653], k: 1.52 }, 5.4);        // the wall shuttered in JET, then struck
if (want('h1')) pano('h1',
  { input: at(S3, 8.0, 3.6), crop: [0, 230, 1920, 653], k: 1.5 },                 // the machine, the crew loading it, its hose
  { input: at(S3, 19.0, 3.6), crop: [0, 200, 1920, 653], k: 1.5 }, 5.4);          // the work it takes out across the town
if (want('premix')) pano('premix',
  { input: at(S3, 8.0, 3.6), crop: [200, 330, 1180, 401], k: 1.5 },               // close on the bags and the crew lifting them
  { input: at(S3, 8.0, 3.6), crop: [820, 250, 1100, 374], k: 1.5 }, 5.4);         // the machine they go into, its hose
if (want('rtarium')) pano('rtarium',
  { input: at(path.join(RT, 'client', 'h1.mp4'), 0, 9), crop: [0, 110, 960, 326], k: 1 },     // mortar flowing through the real mesh
  { input: at(path.join(RT, 'aw-pour.mp4'), 2, 9), crop: [0, 92, 816, 278], k: 1 }, 9);       // a warehouse floor poured over it
if (want('admix')) {
  // the Chemicals material loop, across the whole wall
  ff(['-i', R('public', 'home', 'screens', 'admix.mp4'), '-vf', `crop=1920:326:0:157,scale=${W}:${H}:flags=lanczos,setsar=1`, ...x264, path.join(out, 'admix.mp4')]);
}
// a still for each screen (its first frame, so the film starts on it without a jump)
for (const id of ['formwork', 'h1', 'premix', 'rtarium', 'admix']) {
  if (!want(id) || !fs.existsSync(path.join(out, `${id}.mp4`))) continue;
  ff(['-i', path.join(out, `${id}.mp4`), '-frames:v', '1', '-vf', 'scale=1200:204:flags=lanczos', '-c:v', 'libwebp', '-quality', '78', path.join(out, `${id}.webp`)]);
}
console.log('wall films written to public/home/wall');
