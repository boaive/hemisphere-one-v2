import { lazy, Suspense, useEffect, useState } from 'react';
import { IntroFilm } from './IntroFilm';
import { RangeIntro } from './RangeIntro';
import { UnderOneRoof } from './UnderOneRoof';
import { Possibilities } from './Possibilities';
import { Loader, Header, Rail, Footer, goProducts } from './Sections';
import { startSmoothScroll } from './smooth';

// the services conveyor (live 3D) loads after the intro film is on screen
// products and services as hanging frames (replaces the conveyor, Services.tsx)
// the product showcase (scroll-scrubbed Blender stages) follows the intro
const Showcase = lazy(() => import('./Showcase'));
// the live 3D showcase (one baked room, live products); the image-sequence version stays for reduced motion / no WebGL
const Showcase3D = lazy(() => import('./Showcase3D'));
const live3d = (() => {
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
})();

/**
 * Homepage: the skippable intro film in three parts (one section per film, the story told in type over the picture) → the products and
 * services → footer with the closing call to action. The Modern / Why interludes (Interludes.tsx) are no longer shown.
 */
export function Home() {
  // header colour and chapter rail follow the section under the header (live DOM: works with lazy sections)
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [at, setAt] = useState('story');
  const [bare, setBare] = useState(true);   // (2026-12-03) over the intro film the header is free: no bar, just its links
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const els = document.querySelectorAll<HTMLElement>('main section[data-theme], footer');
      let top: HTMLElement | null = null, mid: HTMLElement | null = null;
      els.forEach((el) => { const r = el.getBoundingClientRect(); if (r.top <= 40 && r.bottom > 40) top = el; if (r.top <= innerHeight / 2 && r.bottom > innerHeight / 2) mid = el; });
      if (top) setTheme(((top as HTMLElement).dataset.theme as 'light' | 'dark') ?? 'dark');
      setBare(!!top && (top as HTMLElement).id === 'story');
      if (mid) setAt((mid as HTMLElement).id);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(check); };
    window.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on);
    const t = setInterval(check, 800);     // catches lazily mounted sections without a scroll
    check();
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); clearInterval(t); if (raf) cancelAnimationFrame(raf); };
  }, []);

  // (2026-12-12) the page glides: one eased scroll for the whole home page (smooth.ts)
  useEffect(() => startSmoothScroll(), []);

  // the Modular page's Enquire / Contact links (/#enquire): open the inquiry panel
  useEffect(() => {
    if (!location.hash.startsWith('#enquire')) return;
    if (location.hash === '#enquire-modular') try { sessionStorage.setItem('h1:enquiry-from', 'modular'); } catch { /* private mode */ }
    const t = setTimeout(() => { window.dispatchEvent(new CustomEvent('h1:inquiry')); history.replaceState(history.state, '', '/'); }, 400);
    return () => clearTimeout(t);
  }, []);
  // arriving from another page's Products link (/#products, the finale) or a /#showcase link: land on the showcase once it has mounted and the page has its height
  useEffect(() => {
    const toEnd = location.hash === '#products';   // Products: the finale at the showcase's end
    if (location.hash !== '#showcase' && !toEnd) return;
    let n = 0;
    const t = setInterval(() => {
      const el = document.getElementById('showcase');
      if ((el && el.offsetHeight >= innerHeight * 0.9) || ++n > 60) {
        clearInterval(t);
        if (toEnd) goProducts(); else el?.scrollIntoView({ behavior: 'auto' });
        history.replaceState(history.state, '', '/');
      }
    }, 100);
    return () => clearInterval(t);
  }, []);

  return (
    <>
      <Loader />
      <a className="skip" href="#showcase">Skip to the products</a>
      <Header theme={theme} bare={bare} />
      {/* (2026-12-12) the intro has its own chapter controls: the page rail stays away over it */}
      <Rail theme={theme} at={at} off={bare} />
      <main>
        <IntroFilm next="range" />
        {/* (2026-12-12) the range, in words: one plain screen between the films and the line-up of the five */}
        <RangeIntro id="range" next="showcase" />
        {/* (2026-12-12) the showroom, then the five under one roof, then what can be built with them */}
        <Suspense fallback={<div id="showcase" style={{ minHeight: '100svh', background: '#120e0c' }} />}>
          {live3d ? <Showcase3D id="showcase" /> : <Showcase id="showcase" />}
        </Suspense>
        <UnderOneRoof id="products-cards" />
        <Possibilities id="possibilities" />
      </main>
      <Footer />
    </>
  );
}
