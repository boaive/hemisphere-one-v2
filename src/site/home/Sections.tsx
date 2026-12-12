import { scrollToY } from './smooth';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Sidebar, openInquiry, type SideView } from './Sidebar';
import { CONTACT, FOOTER_MAP, enquiry } from '../content';
import { navigate } from '../sitemap';
import { PRODUCTS, SOLUTIONS } from '../nav';
import { NavDrop } from '../NavDrop';

const goTo = (href: string, e: React.MouseEvent) => { e.preventDefault(); navigate(href); };

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** to a section: through the page's own eased scroll (smooth.ts), so it never fights the glide */
export const go = (id: string) => { const el = document.getElementById(id); if (!el) return; const y = el.getBoundingClientRect().top + window.scrollY; if (reduced()) window.scrollTo(0, y); else scrollToY(y, 1100); };
/** Products: straight to the five, under one roof (the cards after the showroom) */
export const goProducts = () => {
  const el = document.getElementById('products-cards') ?? document.getElementById('showcase'); if (!el) return false;
  scrollTo({ top: el.getBoundingClientRect().top + scrollY, behavior: reduced() ? 'auto' : 'smooth' });
  return true;
};

/** adds `.is-in` once an element enters the viewport (content stays readable without it) */
export function useReveal<T extends HTMLElement>(threshold = 0.25) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add('is-in'); io.disconnect(); } }, { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return ref;
}

/** splits a line of display type into masked words for a staggered rise */
export function Words({ text, base = 0 }: { text: string; base?: number }) {
  const words = text.split(' ');
  return <>{words.map((w, i) => <span key={i}><span className="w"><span style={{ ['--k' as string]: base + i }}>{w}</span></span>{i < words.length - 1 ? ' ' : ''}</span>)}</>;
}

// ------------------------------------------------------------------ intro loader
// (2026-12-03) the loader plays once, on the first arrival at the top of the home page; never when coming back from
// another page or straight to a section (Products → /#products, an inquiry link)
let loaderPlayed = false;
export function Loader() {
  const [state, setState] = useState<'in' | 'out' | 'gone'>(() => (loaderPlayed || location.hash ? 'gone' : 'in'));
  useEffect(() => {
    if (state === 'gone') return;
    loaderPlayed = true;
    const t0 = performance.now();
    const poster = new Image(); poster.src = '/films/s1-poster.webp';
    Promise.all([document.fonts.ready, new Promise((r) => { poster.onload = r; poster.onerror = r; })]).then(() => {
      const wait = Math.max(0, 1300 - (performance.now() - t0));
      setTimeout(() => { setState('out'); setTimeout(() => setState('gone'), 1100); }, reduced() ? 0 : wait);
    });
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  if (state === 'gone') return null;
  return (
    <div className={`loader ${state === 'out' ? 'is-out' : ''}`} role="status" aria-label="Loading Hemisphere One">
      <img className="loader__logo" src="/brand/hemisphere-one-logo.png" alt="" width={460} height={87} />
      <span className="loader__bar"><i /></span>
      <span className="loader__line">Democratising modern construction</span>
    </div>
  );
}

// ------------------------------------------------------------------ header + sidebar
/** `page`: which page the header is on (home: its links scroll; elsewhere they go to the home page). */
export function Header({ theme, page = 'home', bare = false }: { theme: 'light' | 'dark'; page?: 'home' | 'solutions'; bare?: boolean }) {
  const home = page === 'home';
  const toHome = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); if (home) go(id); else navigate('/'); };
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<SideView>('menu');
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const on = () => { setView('form'); setOpen(true); };
    window.addEventListener('h1:inquiry', on);
    return () => window.removeEventListener('h1:inquiry', on);
  }, []);
  const close = useCallback(() => { setOpen(false); trigger.current?.focus({ preventScroll: true }); }, []);
  return (
    <>
      <header className={`hdr hdr--${theme}${bare ? ' hdr--bare' : ''}`}>
        <a className="hdr__logo" href={home ? '#story' : '/'} onClick={toHome('story')} aria-label={home ? 'Hemisphere One, back to the top' : 'Hemisphere One, home'}>
          <img className="hdr__mark hdr__mark--light" src="/brand/hemisphere-one-logo.png" alt="Hemisphere One" width={460} height={87} />
          <img className="hdr__mark hdr__mark--dark" src="/brand/hemisphere-one-logo-ink.png" alt="" aria-hidden="true" width={460} height={87} />
        </a>
        <nav className="hdr__nav" aria-label="Primary">
          {/* (2026-12-03) as on the Modular page: the links in one frosted capsule, Contact us a solid pill beside it */}
          <span className="hdr__lines">
          <a className="hdr__link" href="/" aria-current={home ? 'page' : undefined} onClick={toHome('story')}>Home</a>
          <NavDrop label="Products" items={PRODUCTS} triggerClass="hdr__link" onGo={goTo} onTrigger={() => { if (!home || !goProducts()) navigate('/#products'); }} />
          <NavDrop label="Solutions" items={SOLUTIONS} triggerClass="hdr__link" onGo={goTo} current={page === 'solutions' ? location.pathname.replace(/\/$/, '') : undefined} onTrigger={() => navigate('/solutions')} />
          </span>
          <a className="hdr__link hdr__cta" href="#contact" onClick={(e) => { e.preventDefault(); go('contact'); }}>Contact us</a>
        </nav>
        <div className="hdr__right">
          <button ref={trigger} className="hdr__menu" aria-expanded={open} aria-controls="side" onClick={() => { setView('menu'); setOpen(true); }}>
            <span className="hdr__menu-label">Menu</span><span className="hdr__burger" aria-hidden="true"><i /><i /></span>
          </button>
        </div>
      </header>
      <div id="side"><Sidebar open={open} view={view} onClose={close} onView={setView} /></div>
    </>
  );
}

// ------------------------------------------------------------------ chapter rail (desktop): quiet marks, no numbering
const RAIL = [{ id: 'story', label: 'The intro film' }, { id: 'showcase', label: 'Product showcase' }, { id: 'contact', label: 'Contact' }];
const RAIL_MAP: Record<string, string> = { story: 'story', range: 'showcase', 'products-cards': 'showcase', possibilities: 'showcase', 'show-h1': 'showcase', 'show-formwork': 'showcase', 'show-rtarium': 'showcase', 'show-premix': 'showcase', 'show-admix': 'showcase', contact: 'contact' };
export function Rail({ theme, at: section, off = false }: { theme: 'light' | 'dark'; at: string; off?: boolean }) {
  const at = RAIL_MAP[section] ?? 'story';
  return (
    <nav className={`rail rail--${theme}${off ? ' is-off' : ''}`} aria-label="Chapters">
      {RAIL.map((r) => (
        <button key={r.id} className={at === r.id ? 'is-active' : ''} onClick={() => go(r.id)} aria-label={r.label} title={r.label}><i /></button>
      ))}
    </nav>
  );
}

// ------------------------------------------------------------------ footer: closing call to action + sitemap + contact
const internal = (href: string) => href.startsWith('/');
export function Footer() {
  const ref = useReveal<HTMLElement>(0.15);
  return (
    <footer ref={ref} id="contact" className="ftr" data-theme="dark">
      <div className="wrap ftr__close">
        <h2 className="ftr__title"><Words text="Building Future." /> <span className="ftr__accent"><Words text="Together." base={2} /></span></h2>
        <div className="ftr__cta">
          <p>Tell us about your project. Our engineers will recommend the right system, machinery and materials.</p>
          <div className="ftr__btns">
            <button className="btn btn--accent btn--lg" onClick={openInquiry}>Send an inquiry</button>
            <a className="btn btn--line btn--lg" href={CONTACT.profile} target="_blank" rel="noopener noreferrer">Company profile <span aria-hidden="true">↗</span></a>
          </div>
        </div>
      </div>

      <div className="wrap ftr__grid">
        <div className="ftr__brand">
          <img src="/brand/hemisphere-one-logo.png" alt="Hemisphere One" width={460} height={87} loading="lazy" />
          <p className="ftr__tag">Construction. Integrated.</p>
        </div>
        <div className="ftr__col">
          <h3>Contact</h3>
          <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
          <a href={CONTACT.phoneHref}>{CONTACT.phone}</a>
          <a href={enquiry()}>Write to us</a>
        </div>
        {FOOTER_MAP.map((c) => (
          <nav className="ftr__col" key={c.title} aria-label={c.title}>
            <h3>{c.title}</h3>
            {c.links.map(([label, href]) => (
              <a key={label} href={href} {...(internal(href) ? { onClick: (e: React.MouseEvent) => { e.preventDefault(); navigate(href); } } : { target: '_blank', rel: 'noopener noreferrer' })}>{label}</a>
            ))}
          </nav>
        ))}
        <div className="ftr__offices">
          {CONTACT.offices.map((o) => (
            <address key={o.city}><b>{o.lines[0]}</b>{o.lines.slice(1).map((l) => <span key={l}>{l}</span>)}</address>
          ))}
        </div>
      </div>

      <div className="wrap ftr__legal">
        <span>© {new Date().getFullYear()} Hemisphere One.</span>
        <nav className="ftr__social" aria-label="Social">{CONTACT.social.map((s) => <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer">{s.label}</a>)}</nav>
        <span><a href="https://hemisphere-one.com/privacy-policy/" target="_blank" rel="noopener noreferrer">Privacy</a><a href="https://hemisphere-one.com/terms-of-use/" target="_blank" rel="noopener noreferrer">Terms</a></span>
      </div>
    </footer>
  );
}
