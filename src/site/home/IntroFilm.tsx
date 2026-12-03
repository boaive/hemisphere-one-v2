import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FILMS, THEMES, type Cue } from '../content';
import { Words, go } from './Sections';

/**
 * The home intro, in three parts: each film (public/films/s1..s3) is its own full-screen section, with the story told
 * in type over the picture, timed to it, and tracking labels pinned to objects in the frame (anchors from the offline
 * renderer). A part plays when it comes on screen and pauses when it leaves; when it ends the page moves on to the next
 * part by itself (the last one hands on to `next` and offers Replay). "Skip intro" is always on screen, and the three
 * part marks jump between parts. With reduced motion nothing autoplays: the poster rests with a play button.
 */
type Anchors = { fps: number; frames: Record<string, Record<string, [number, number, number]>> };
const IN = 0.7, OUT = 0.45;
const ease = (u: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 3);
const prefersReduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** the sections of the three parts */
export const PART_IDS = ['story', 'story-2', 'story-3'];

function pickVariant() {
  const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (w / h < 0.82) return 'portrait';
  return w * dpr > 1500 ? '1080' : '720';
}
/** move to a section and hand it keyboard focus */
const moveOn = (to: string) => { const el = document.getElementById(to); if (!el) return; if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); go(to); el.focus({ preventScroll: true }); };

export function IntroFilm({ part, next }: { part: number; next: string }) {
  const film = FILMS[part];
  const id = PART_IDS[part];
  const last = part === FILMS.length - 1;
  const after = last ? next : PART_IDS[part + 1];
  // cues "until the end of the film" stay up to the last frame
  const cues = useMemo<Cue[]>(() => film.cues.map((c) => (c.to > 90 ? { ...c, to: 999 } : c)), [film]);
  const root = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const cueEls = useRef<(HTMLElement | null)[]>([]);
  const bar = useRef<HTMLElement>(null);
  const anchors = useRef<Anchors | null>(null);
  const [variant] = useState(pickVariant);
  const [reduced] = useState(prefersReduced);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [started, setStarted] = useState(false);   // playback has begun at least once (reduced motion: by the visitor)
  const [blocked, setBlocked] = useState(false);  // the browser refused autoplay
  const userPaused = useRef(false);
  const portrait = variant === 'portrait';
  const pv = portrait ? '-portrait' : '';
  const theme = THEMES[film.id];
  const BASE = `/films/${film.id}`;

  useEffect(() => {
    fetch(`${BASE}${pv}-anchors.json`).then((r) => (r.ok ? r.json() : null)).then((j) => { anchors.current = j; }).catch(() => {});
  }, [pv, BASE]);

  const play = useCallback(() => {
    const v = video.current; if (!v) return;
    userPaused.current = false;
    if (v.ended) v.currentTime = 0;
    v.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
  }, []);

  // play when the part is on screen (not with reduced motion, unless the visitor started it); pause when it leaves
  useEffect(() => {
    const vis = new IntersectionObserver(([e]) => {
      const v = video.current; if (!v) return;
      if (e.intersectionRatio < 0.35) v.pause();
      else if (e.intersectionRatio > 0.6 && !userPaused.current && !v.ended && (started || !reduced) && v.paused) play();
    }, { threshold: [0, 0.35, 0.6, 1] });
    vis.observe(root.current!);
    return () => vis.disconnect();
  }, [reduced, play, started]);

  // one rAF loop: cues, labels, progress and the chapter (which sets the light/dark treatment)
  const paint = useCallback(() => {
    const v = video.current, el = root.current;
    if (!v || !el) return;
    const rest = (reduced && !started) || (v.paused && v.currentTime < 0.05);  // before playback: the title reads
    const t = rest ? 1.4 : v.currentTime;
    if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, t / (v.duration || film.duration)).toFixed(4)})`;
    const rect = el.getBoundingClientRect();
    const vw = v.videoWidth || (portrait ? 720 : 1920), vh = v.videoHeight || (portrait ? 1280 : 1080);
    const sc = Math.max(rect.width / vw, rect.height / vh);
    const ox = (rect.width - vw * sc) / 2, oy = (rect.height - vh * sc) / 2;
    const A = anchors.current;
    const f = A ? String(Math.min(Math.round(t * A.fps), Object.keys(A.frames).length - 1)) : null;
    cues.forEach((cue, i) => {
      const n = cueEls.current[i]; if (!n) return;
      const a = ease((t - cue.from) / IN), z = cue.to > 900 ? 1 : 1 - ease((t - (cue.to - OUT)) / OUT);
      let o = rest ? (i === 0 ? 1 : 0) : Math.min(a, z);
      if (cue.kind === 'label') {
        const p = A && f ? A.frames[f]?.[cue.anchor] : undefined;
        if (!p || !p[2]) o = 0;
        else {
          const x = ox + p[0] * vw * sc, y = oy + p[1] * vh * sc;
          n.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
          n.classList.toggle('tag--left', x > rect.width - 300);       // keep the label inside the frame
          n.classList.toggle('tag--below', y < 170);
          if (x < 8 || x > rect.width - 8 || y < 60 || y > rect.height - 120) o = 0;
        }
        n.style.setProperty('--draw', String(o));
      } else {
        n.style.setProperty('--in', String(rest ? 1 : a));
      }
      n.style.opacity = String(o);
      n.style.visibility = o > 0.002 ? 'visible' : 'hidden';
    });
  }, [portrait, reduced, started, cues, film]);

  useEffect(() => {
    let raf = 0;
    const loop = () => { paint(); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [paint]);

  const skip = () => {
    const v = video.current;
    if (v && !v.paused) { userPaused.current = true; v.pause(); }
    moveOn(next);
  };
  const onEnded = () => {
    setPlaying(false); setEnded(true);
    // move on by itself, but only if the visitor is still watching the film
    const r = root.current?.getBoundingClientRect();
    if (r && r.top > -r.height * 0.4 && r.top < r.height * 0.4) window.setTimeout(() => moveOn(after), last ? 900 : 500);
  };
  const toggle = () => {
    const v = video.current; if (!v) return;
    if (v.paused || v.ended) { setStarted(true); play(); } else { userPaused.current = true; v.pause(); }
  };
  const replay = () => { const v = video.current; if (!v) return; v.currentTime = 0; setEnded(false); setStarted(true); play(); };

  const label = playing ? 'Pause film' : ended ? 'Replay film' : 'Play film';
  const showBigPlay = !playing && !ended && !started && (reduced || blocked);
  return (
    <section ref={root} id={id} className={`film film--intro film--${theme} ${playing ? 'is-playing' : ''} ${ended ? 'is-ended' : ''}`} data-theme={theme} aria-label={`The intro film, part ${part + 1} of ${FILMS.length}: ${film.chapter}`}>
      <video
        ref={video} className="film__video" muted playsInline disablePictureInPicture preload="auto"
        poster={`${BASE}${pv}-poster.webp`} aria-hidden="true" tabIndex={-1}
        onPlay={() => { setPlaying(true); setEnded(false); setStarted(true); }} onPause={() => setPlaying(false)} onEnded={onEnded}
      >
        <source src={`${BASE}-${portrait ? 'portrait' : variant}.mp4`} type="video/mp4" />
      </video>
      <div className="film__scrim" aria-hidden="true" />

      <div className="film__cues">
        {cues.map((c, i) => <CueEl key={i} cue={c} first={part === 0 && i === 0} refEl={(n) => (cueEls.current[i] = n)} />)}
      </div>

      <p className="film__kicker"><span className="film__idx">{film.index}</span>{film.chapter}</p>

      {showBigPlay && (
        <button className="film__play" onClick={toggle}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2 12.6 8 5 12.8Z" /></svg>
          <span>Play the film</span>
        </button>
      )}

      <div className="film__hud">
        <button className="film__btn" onClick={ended ? replay : toggle} aria-label={label}>
          {playing ? <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="3" width="2.6" height="10" /><rect x="9.4" y="3" width="2.6" height="10" /></svg>
            : ended ? <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3a5 5 0 1 0 4.6 3.1" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M12.8 2.6v3.6H9.2" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
              : <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2 12.6 8 5 12.8Z" /></svg>}
        </button>
        <nav className="film__stages" aria-label="Intro film parts">
          {FILMS.map((f, i) => (
            <button key={f.id} className={`film__stage ${i < part ? 'is-done' : i === part ? 'is-on' : ''}`} aria-current={i === part ? 'step' : undefined}
              onClick={() => moveOn(PART_IDS[i])} aria-label={`Part ${i + 1}: ${f.chapter}`} title={f.chapter}>
              <span className="film__track" aria-hidden="true"><i ref={i === part ? bar : undefined} /></span>
            </button>
          ))}
        </nav>
        {ended && <button className="film__replay" onClick={replay}>Replay</button>}
      </div>

      <button className="film__skip" onClick={skip}>
        {ended && last ? 'Continue' : 'Skip intro'}
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3.5 9 8l-5 4.5M10.5 3.5v9" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      </button>
    </section>
  );
}

function CueEl({ cue, first, refEl }: { cue: Cue; first: boolean; refEl: (n: HTMLElement | null) => void }) {
  if (cue.kind === 'label') {
    return (
      <div className="tag" ref={refEl} aria-hidden="true">
        <span className="tag__dot" /><span className="tag__line" />
        <span className="tag__box"><span className="tag__text">{cue.text}</span>{cue.note && <span className="tag__note">{cue.note}</span>}</span>
      </div>
    );
  }
  if (cue.kind === 'lockup') {
    return (
      <div className="lockup" ref={refEl}>
        <img className="lockup__logo" src="/brand/hemisphere-one-logo.png" alt="Hemisphere One" width={460} height={87} />
        <p className="lockup__line">Building Future. Together.</p>
      </div>
    );
  }
  if (cue.kind === 'title') {
    const Tag = first ? 'h1' : 'h2';
    return (
      <div className="cue cue--title" ref={refEl}>
        {cue.sub && <p className="cue__sub">{cue.sub}</p>}
        <Tag className="cue__title"><Words text={cue.text} /></Tag>
      </div>
    );
  }
  return (
    <div className={`cue cue--statement cue--${cue.place ?? 'lower'}`} ref={refEl}>
      <p className="cue__statement"><Words text={cue.text} /></p>
    </div>
  );
}
