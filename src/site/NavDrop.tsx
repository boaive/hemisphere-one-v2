import { useEffect, useId, useRef, useState, type MouseEvent, type PointerEvent as RPointerEvent } from 'react';
import { isExternal, type NavLink } from './nav';

/**
 * A top-menu entry with a list under it (Products, Solutions). Opens on
 * hover with a mouse, and on click or Enter/Space; Escape, a click outside
 * or focus leaving it closes it. Shared by the home page and the Modular
 * page: each page styles `.navdrop` in its own stylesheet.
 */
export function NavDrop({
  label,
  items,
  triggerClass,
  current,
  onGo,
  onTrigger,
}: {
  label: string;
  items: NavLink[];
  triggerClass: string;
  /** href of the page being shown, if it is in this list */
  current?: string;
  /** internal navigation (the home page's router); external links open in a new tab */
  onGo?: (href: string, e: MouseEvent) => void;
  /** when given, a click on the label goes somewhere (Products → the home showcase) instead of toggling the list; hover still opens it */
  onTrigger?: (e: MouseEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const shut = useRef<number>(0);
  // when hover opened it: a click that follows straight after must not close it again
  const hoveredAt = useRef(0);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  useEffect(() => () => window.clearTimeout(shut.current), []);

  const hover = (on: boolean) => (e: RPointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    window.clearTimeout(shut.current);
    if (on) { if (!open) hoveredAt.current = performance.now(); setOpen(true); }
    else shut.current = window.setTimeout(() => setOpen(false), 160);
  };

  return (
    <div
      ref={root}
      className={`navdrop${open ? ' is-open' : ''}`}
      onPointerEnter={hover(true)}
      onPointerLeave={hover(false)}
      onBlur={(e) => { if (!root.current?.contains(e.relatedTarget as Node)) setOpen(false); }}
    >
      <button
        ref={btn}
        type="button"
        className={`${triggerClass} navdrop__btn`}
        aria-expanded={open}
        aria-controls={id}
        aria-current={current && items.some((i) => i.href === current) ? 'page' : undefined}
        onClick={(e) => {
          if (onTrigger) { setOpen(false); onTrigger(e); return; }
          setOpen((o) => (o && performance.now() - hoveredAt.current < 600 ? true : !o));
        }}
      >
        {label}
        <svg className="navdrop__chev" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div className="navdrop__panel" id={id} hidden={!open}>
        <ul>
          {items.map((it) => {
            const ext = isExternal(it.href);
            return (
              <li key={it.href}>
                <a
                  href={it.href}
                  aria-current={it.href === current ? 'page' : undefined}
                  {...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  onClick={(e) => { setOpen(false); if (!ext && onGo) onGo(it.href, e); }}
                >
                  <span className="navdrop__label">
                    {it.label}
                    {ext && <span aria-hidden="true"> ↗</span>}
                  </span>
                  {it.note && <span className="navdrop__note">{it.note}</span>}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
