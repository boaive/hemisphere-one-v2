import { COMPACT_QUERY } from './film/device';

/**
 * Page behaviour that the source ran from its layout's module script: the
 * header's ground and backing, the mobile menu, reveal-on-enter, and the
 * section rail. Run once, after the page has rendered.
 */
export function wireChrome() {
  if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
    const rootEl = document.documentElement;
    let wide = window.innerWidth;
    let tallest = 0;
    const keep = () => {
      if (window.innerWidth !== wide) {
        wide = window.innerWidth;
        tallest = 0;
      }
      if (window.innerHeight > tallest + 1) {
        tallest = window.innerHeight;
        rootEl.style.setProperty('--vh-max', `${tallest}px`);
      }
    };
    keep();
    window.addEventListener('resize', keep);
  }

  const hdr = document.querySelector<HTMLElement>('[data-hdr]');
  const top = document.querySelector<HTMLElement>('[data-top]');
  if (hdr && top) new IntersectionObserver(([e]) => hdr.classList.toggle('is-solid', !e.isIntersecting)).observe(top);

  const railEl = document.querySelector<HTMLElement>('[data-rail]');
  let chapterTheme: string | undefined;
  const setTheme = (t: string | undefined, remember = true, bare?: boolean) => {
    if (remember) chapterTheme = t;
    if (bare !== undefined) hdr?.classList.toggle('is-bare', bare);
    const dark = t === 'dark';
    hdr?.classList.toggle('theme-dark', dark);
    hdr?.classList.toggle('theme-light', !dark);
    railEl?.classList.toggle('is-dark', dark);
  };
  const bareOf = (el: HTMLElement) => el.dataset.bare !== undefined;
  const themed = document.querySelectorAll<HTMLElement>('[data-theme]');
  if (themed.length) {
    const under = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setTheme((e.target as HTMLElement).dataset.theme, true, bareOf(e.target as HTMLElement));
      },
      { rootMargin: '0px 0px -94% 0px' },
    );
    themed.forEach((el) => under.observe(el));
    window.addEventListener('h1:theme', () => {
      const y = (hdr?.offsetHeight ?? 56) / 2;
      for (const el of themed) {
        const r = el.getBoundingClientRect();
        if (r.top <= y && r.bottom > y) {
          setTheme(el.dataset.theme, true, bareOf(el));
          break;
        }
      }
    });
  }

  const toggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
  const menu = document.querySelector<HTMLElement>('[data-menu]');
  const setMenu = (open: boolean) => {
    if (!toggle || !menu) return;
    toggle.setAttribute('aria-expanded', String(open));
    menu.classList.toggle('is-open', open);
    menu.toggleAttribute('inert', !open);
    document.documentElement.style.overflow = open ? 'hidden' : '';
    hdr?.classList.toggle('is-solid', open || window.scrollY > 24);
    setTheme(open ? 'dark' : chapterTheme, false);
  };
  toggle?.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
  menu?.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('a')) setMenu(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && toggle?.getAttribute('aria-expanded') === 'true') {
      setMenu(false);
      toggle.focus();
    }
  });
  window.matchMedia(COMPACT_QUERY).addEventListener('change', (e) => !e.matches && setMenu(false));

  const reveal = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('is-in');
        reveal.unobserve(e.target);
      }
    },
    { rootMargin: '0px 0px -12% 0px', threshold: 0.05 },
  );
  document.querySelectorAll('[data-reveal]').forEach((el) => reveal.observe(el));

  const rail = [...document.querySelectorAll<HTMLAnchorElement>('[data-rail] a')];
  if (rail.length) {
    const byId = new Map(rail.map((a) => [a.hash.slice(1), a]));
    const spy = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const id = (e.target as HTMLElement).dataset.chapter ?? e.target.id;
          rail.forEach((a) => a.classList.remove('is-current'));
          byId.get(id)?.classList.add('is-current');
        }
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    document.querySelectorAll<HTMLElement>('[data-chapter]').forEach((el) => spy.observe(el));
  }
}
