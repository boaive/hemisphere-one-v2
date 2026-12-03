import { useEffect, useRef } from 'react';
import { differenceCopy, differences } from '../../data/difference';

/* The six points, a ledger of six cells, then the comparisons (converted from the Astro source). */
const icons: Record<string, string> = {
  // From the footing to the roof, in one line.
  'end-to-end':
    '<path d="M4 43h40"/><path class="i-draw" pathLength="1" d="M9 43v-6h8v6M13 37V21L26 10l13 11v22"/><circle class="i-move" cx="13" cy="43" r="2.2"/>',
  // A wall in section: two faces and what is cast between them.
  insulated:
    '<path d="M11 5v38M37 5v38"/><path class="i-draw" pathLength="1" d="M24 5l-7 4.75 14 4.75-14 4.75 14 4.75-14 4.75 14 4.75-14 4.75L24 43"/>',
  // Round again.
  sustainable:
    '<g class="i-turn"><path d="M39 24a15 15 0 0 1-26.6 9.5M9 24a15 15 0 0 1 26.6-9.5"/><path d="M36 7.5v7.5h-7.5M12 40.5V33h7.5"/></g><path class="i-draw" pathLength="1" d="M24 31c-5-1-7.5-5-7-11 6 0 10 2.5 11 7M24 31v-7"/>',
  // The sun and an array.
  energy:
    '<circle cx="14" cy="13" r="5"/><g class="i-turn i-rays"><path d="M14 2.5v3M14 20.5v3M3.5 13h3M21.5 13h3M6.6 5.6l2.1 2.1M19.3 18.3l2.1 2.1M21.4 5.6l-2.1 2.1M8.7 18.3l-2.1 2.1"/></g><path d="M15 44l6-15h22l-6 15z"/><path class="i-draw" pathLength="1" d="M28.3 29l-6 15M35.7 29l-6 15M18 36.5h22"/>',
  // Checked.
  code: '<path d="M24 4.5l15 5v12.5c0 10-6.4 17.2-15 21.5-8.6-4.3-15-11.5-15-21.5V9.5z"/><path class="i-draw" pathLength="1" d="M16.5 24l5.5 5.5 10-11.5"/>',
  /*
   * A price tag, and the price on it coming down ("keeps the cost down").
   * Before 2026-10-10 it was a row of bars getting shorter under a falling
   * line, which reads as a thing losing its value (client: "communicates low
   * value rather than affordability").
   */
  affordable:
    '<path class="i-draw" pathLength="1" d="M7 7h17l18 18-17 17L7 24z"/><circle cx="14.5" cy="14.5" r="2.5"/><g class="i-move"><path d="M27.5 18.5v13.5"/><path d="M22.6 27.4l4.9 4.9 4.9-4.9"/></g>',
};
const pad = (i: number) => String(i + 1).padStart(2, '0');
const compared = differences.filter((d) => d.other);
const v = (i: number) => ({ ['--i' as string]: i });

export default function Difference({ index }: { index: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).has('still');
    let io: IntersectionObserver | undefined;
    if (!calm && 'IntersectionObserver' in window) {
      root.classList.add('is-armed');
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            e.target.classList.add('is-in');
            io!.unobserve(e.target);
          }
        },
        { rootMargin: '0px 0px -10% 0px', threshold: 0.12 },
      );
      root.querySelectorAll('[data-rv]').forEach((el) => io!.observe(el));
    }
    const linked = [...root.querySelectorAll<HTMLElement>('[data-id]')];
    const hot = (id: string | undefined, on: boolean) => linked.forEach((el) => el.dataset.id === id && el.classList.toggle('is-hot', on));
    const offs: (() => void)[] = [];
    linked.forEach((el) => {
      const enter = (e: PointerEvent) => e.pointerType === 'mouse' && hot(el.dataset.id, true);
      const leave = () => hot(el.dataset.id, false);
      el.addEventListener('pointerenter', enter);
      el.addEventListener('pointerleave', leave);
      offs.push(() => { el.removeEventListener('pointerenter', enter); el.removeEventListener('pointerleave', leave); });
    });
    return () => { io?.disconnect(); offs.forEach((f) => f()); };
  }, []);

  return (
    <section ref={ref} className="diff theme-light" id="difference" data-theme="light" data-chapter="difference" aria-labelledby="difference-heading" data-diff>
      <div className="wrap">
        <header className="diff__head">
          <p className="eyebrow" data-rv><b>{index}</b> {differenceCopy.eyebrow}</p>
          <h2 className="diff__title" id="difference-heading">
            {differenceCopy.title.map((line, i) => (
              <span key={i} className="diff__ln" data-rv style={v(i)}><span>{line}</span></span>
            ))}
          </h2>
          <p className="diff__lead" data-rv style={v(2)}>{differenceCopy.lead}</p>
        </header>
        <ol className="diff__grid">
          {differences.map((d, i) => (
            <li key={d.id} className="diff__cell" data-rv data-id={d.id} style={v(i % 3)}>
              <p className="t-label diff__n" aria-hidden="true">{pad(i)}</p>
              <svg className="diff__icon" viewBox="0 0 48 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icons[d.id] }} />
              <h3 className="diff__word">{d.word}</h3>
              <p className="diff__claim">{d.claim}</p>
              <p className="diff__detail">{d.detail}</p>
              {d.marks && (
                <ul className="diff__marks" aria-label="Referenced bodies">
                  {d.marks.map((m) => <li key={m}>{m}</li>)}
                </ul>
              )}
              {d.other && (
                <p className="diff__instead"><span>{differenceCopy.others}</span><s>{d.other}</s></p>
              )}
            </li>
          ))}
        </ol>
        <div className="diff__vs">
          <div className="diff__vs-head" data-rv aria-hidden="true">
            <span></span>
            <p>{differenceCopy.ours}</p>
            <p>{differenceCopy.others}</p>
          </div>
          <ul className="diff__rows">
            {compared.map((d) => (
              <li key={d.id} className="diff__row" data-rv data-id={d.id}>
                <p className="t-label diff__tag">{d.word}</p>
                <p className="diff__ours">{d.claim}</p>
                <p className="diff__other"><span className="sr-only">Instead of: </span><span className="diff__struck">{d.other}</span></p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
