import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FILMS, THEMES, type Cue } from '../content';
import { Words, go } from './Sections';

/**
 * The home intro: one full-screen section that plays the three films (public/films/s1..s3) back to back, as one
 * continuous sequence. The story is told in type over the picture, timed to it, with tracking labels pinned to objects
 * in the frame (anchors from the offline renderer). The three videos sit stacked; the next one is preloaded and
 * cross-fades in when the current one ends. A line at the bottom names the three parts and shows progress (click a
 * part to jump to it). It plays while on screen and pauses when it leaves; at the end it hands on to `next`.
 * With reduced motion nothing autoplays: the poster rests with a play button.
 */
type Anchors = { fps: number; frames: Record<string, Record<string, [number, number, number]>> };
const IN = 0.7, OUT = 0.45;
const ease = (u: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 3);
const prefersReduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** the closing lockup over a pale sky turns the type dark; the deployed part 3 closes on a busy city, so it stays light */
const BRIGHT_CLOSE = false as boolean;

function pickVariant() {
  const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (w / h < 0.82) return 'portrait';
  return w * dpr > 1500 ? '1080' : '720';
}
/** move to a section and hand it keyboard focus */
const moveOn = (to: string) => { const el = document.getElementById(to); if (!el) return; if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); go(to); el.focus({ preventScroll: true }); };

export function IntroFilm({ next }: { next: string }) {
  const [part, setPart] = useState(0);
  const film = FILMS[part];
  const last = part === FILMS.length - 1;
  // cues "until the end of the film" stay up to the last frame
  const cues = useMemo<Cue[]>(() => film.cues.map((c) => (c.to > 90 ? { ...c, to: 999 } : c)), [film]);
  const root = useRef<HTMLElement>(null);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const cueEls = useRef<(HTMLElement | null)[]>([]);
  const bar = useRef<HTMLElement>(null);
  const anchors = useRef<(Anchors | null)[]>([]);
  const partRef = useRef(0); partRef.current = part;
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
  const cur = () => videos.current[partRef.current];

  useEffect(() => {
    FILMS.forEach((f, i) => {
      fetch(`/films/${f.id}${pv}-anchors.json`).then((r) => (r.ok ? r.json() : null)).then((j) => { anchors.current[i] = j; }).catch(() => {});
    });
  }, [pv]);

  const play = useCallback(() => {
    const v = cur(); if (!v) return;
    userPaused.current = false;
    if (v.ended) v.currentTime = 0;
    v.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
  }, []);

  /** jump to a part: rewind it, stop the others, and play it */
  const toPart = useCallback((i: number, autoplay = true) => {
    videos.current.forEach((v, k) => { if (v && k !== i) v.pause(); });
    const v = videos.current[i]; if (v) v.currentTime = 0;
    partRef.current = i; setPart(i); setEnded(false);
    if (autoplay) { setStarted(true); play(); }
  }, [play]);

  // play when the intro is on screen (not with reduced motion, unless the visitor started it); pause when it leaves
  useEffect(() => {
    const vis = new IntersectionObserver(([e]) => {
      const v = cur(); if (!v) return;
      if (e.intersectionRatio < 0.35) v.pause();
      else if (e.intersectionRatio > 0.6 && !userPaused.current && !v.ended && (started || !reduced) && v.paused) play();
    }, { threshold: [0, 0.35, 0.6, 1] });
    vis.observe(root.current!);
    return () => vis.disconnect();
  }, [reduced, play, started]);

  // one rAF loop: cues, labels and progress
  const paint = useCallback(() => {
    const v = cur(), el = root.current;
    if (!v || !el) return;
    const rest = partRef.current === 0 && ((reduced && !started) || (v.paused && v.currentTime < 0.05));  // before playback: the title reads
    const t = rest ? 1.4 : v.currentTime;
    // the closing lockup sits on a pale sky: from it on, the type, the controls and the header go dark
    const lock = film.cues.find((c) => c.kind === 'lockup');
    // (2026-12-03) back on the deployed part 3 (its close is a busy city, not the pale sky): the type stays light
    const bright = BRIGHT_CLOSE && partRef.current === FILMS.length - 1 && !!lock && t >= lock.from - 0.3;
    el.classList.toggle('is-bright', bright);
    const th = bright ? 'light' : THEMES[FILMS[partRef.current].id];
    if (el.dataset.theme !== th) el.dataset.theme = th;
    if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, t / (v.duration || film.duration)).toFixed(4)})`;
    const rect = el.getBoundingClientRect();
    const vw = v.videoWidth || (portrait ? 720 : 1920), vh = v.videoHeight || (portrait ? 1280 : 1080);
    const sc = Math.max(rect.width / vw, rect.height / vh);
    const ox = (rect.width - vw * sc) / 2, oy = (rect.height - vh * sc) / 2;
    const A = anchors.current[partRef.current];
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

  // Skip lands on the film's last frame, the Hemisphere One lockup over the skyline, and rests there; from it,
  // Continue moves on to the page
  const skip = () => {
    if (ended && last) { moveOn(next); return; }
    const k = FILMS.length - 1;
    userPaused.current = true;
    videos.current.forEach((v) => v?.pause());
    partRef.current = k; setPart(k); setStarted(true); setPlaying(false); setEnded(true);
    window.dispatchEvent(new Event('h1:intro-done'));
    const v = videos.current[k]; if (!v) return;
    const toEnd = () => { v.currentTime = Math.max(0, (v.duration || FILMS[k].duration) - 0.05); };
    if (v.readyState >= 1) toEnd(); else { v.preload = 'auto'; v.addEventListener('loadedmetadata', toEnd, { once: true }); v.load(); }
  };
  const onEnded = (i: number) => {
    if (i !== partRef.current) return;
    if (i < FILMS.length - 1) { toPart(i + 1); return; }      // straight on into the next part
    setPlaying(false); setEnded(true);
    window.dispatchEvent(new Event('h1:intro-done'));         // the showcase below may build now
    // hand on to the page, but only if the visitor is still watching the film
    const r = root.current?.getBoundingClientRect();
    if (r && r.top > -r.height * 0.4 && r.top < r.height * 0.4) window.setTimeout(() => moveOn(next), 900);
  };
  const toggle = () => {
    const v = cur(); if (!v) return;
    if (v.paused || v.ended) { setStarted(true); play(); } else { userPaused.current = true; v.pause(); }
  };
  const replay = () => toPart(0);

  const label = playing ? 'Pause film' : ended ? 'Replay film' : 'Play film';
  const showBigPlay = !playing && !ended && !started && (reduced || blocked);
  return (
    <section ref={root} id="story" className={`film film--intro film--${theme} ${playing ? 'is-playing' : ''} ${ended ? 'is-ended' : ''}`} data-theme={theme} aria-label={`The intro film, part ${part + 1} of ${FILMS.length}: ${film.chapter}`}>
      {FILMS.map((f, i) => (
        <video
          key={f.id} ref={(n) => { videos.current[i] = n; }} className={`film__video ${i === part ? 'is-on' : ''}`} muted playsInline disablePictureInPicture
          preload={i <= part + 1 ? 'auto' : 'metadata'} poster={i === 0 ? `/films/${f.id}${pv}-poster.webp` : undefined} aria-hidden="true" tabIndex={-1}
          onPlay={() => { if (i === partRef.current) { setPlaying(true); setEnded(false); setStarted(true); } }}
          onPause={() => { if (i === partRef.current) setPlaying(false); }} onEnded={() => onEnded(i)}
        >
          <source src={`/films/${f.id}-${portrait ? 'portrait' : variant}.mp4`} type="video/mp4" />
        </video>
      ))}
      <div className="film__scrim" aria-hidden="true" />

      <div className="film__cues" key={part}>
        {cues.map((c, i) => <CueEl key={i} cue={c} first={part === 0 && i === 0} refEl={(n) => (cueEls.current[i] = n)} />)}
      </div>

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
              onClick={() => toPart(i)} aria-label={`Part ${i + 1}: ${f.chapter}`}>
              <span className="film__track" aria-hidden="true"><i ref={i === part ? bar : undefined} /></span>
              <span className="film__stage-name" aria-hidden="true">{f.chapter}</span>
            </button>
          ))}
        </nav>
      </div>

      <button className="film__skip" onClick={skip}>
        {ended && last ? 'Continue' : 'Skip'}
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
        <img className="lockup__logo lockup__logo--light" src="/brand/hemisphere-one-logo.png" alt="Hemisphere One" width={460} height={87} />
        <img className="lockup__logo lockup__logo--ink" src="/brand/hemisphere-one-logo-ink.png" alt="" aria-hidden="true" width={460} height={87} />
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
