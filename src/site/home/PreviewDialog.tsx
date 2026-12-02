import { useEffect, useRef } from 'react';
import type { Service } from '../content';
import { navigate } from '../sitemap';

/**
 * The small preview of a product or service: its stage picture, what it does, key points, sub-pages and a link to
 * its page (RTARIUM opens rtarium.com). A native modal dialog: Esc, the X and a click outside all close it, and focus
 * returns to whatever opened it.
 */
export function PreviewDialog({ open, onClose }: { open: Service | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open && !dialog.current?.open) dialog.current?.showModal(); }, [open]);
  const close = () => dialog.current?.close();
  const picture = open?.stage ?? (open?.visual.kind === 'img' ? open.visual.src : undefined);
  return (
    <dialog ref={dialog} className="svc__dialog" aria-labelledby="svc-dialog-title" onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      {open && (
        <div className={`svc__panel ${picture ? 'svc__panel--stage' : ''}`}>
          <button className="svc__close" onClick={close} aria-label="Close preview" autoFocus>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.7" /></svg>
          </button>
          {picture && <img className="svc__shot" src={picture} alt={`${open.name}: its stage, with the tools and materials it works with`} width={1600} height={900} />}
          <div className="svc__body">
            <p className="svc__fam">{open.family}</p>
            <h3 id="svc-dialog-title" className="svc__dtitle">{open.name}</h3>
            <p className="svc__about">{open.about}</p>
            <ul className="svc__points">{open.points.map((p) => <li key={p}>{p}</li>)}</ul>
            {open.links && (
              <div className="svc__links">
                {open.links.map((l) => <a key={l.href} href={l.href} onClick={(e) => { e.preventDefault(); close(); navigate(l.href); }}>{l.label}</a>)}
              </div>
            )}
            {open.external
              ? <a className="btn btn--accent svc__cta" href={open.href} target="_blank" rel="noopener noreferrer">{open.cta} <span aria-hidden="true">↗</span></a>
              : <a className="btn btn--accent svc__cta" href={open.href} onClick={(e) => { e.preventDefault(); close(); navigate(open.href); }}>{open.cta} <span aria-hidden="true">→</span></a>}
          </div>
        </div>
      )}
    </dialog>
  );
}
