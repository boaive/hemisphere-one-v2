import { lazy, Suspense, useEffect, useState, type MouseEvent } from 'react';
import { Footer, Header, useReveal } from '../home/Sections';
import { openInquiry } from '../home/Sidebar';
import { navigate } from '../sitemap';
import { SOLUTIONS, type Block, type Solution } from './data';

const Playground = lazy(() => import('../three/Playground'));

/**
 * Solutions overview (/solutions) and each solution's own page (/solutions/<id>). The overview opens on the floating
 * shapes, then the solutions as picture cards on paper; a solution's page gives the detail of the old site's page
 * (data.ts) in this site's type and layout.
 */
const go = (href: string) => (e: MouseEvent) => {
  if (/^https?:/.test(href)) return;
  e.preventDefault();
  navigate(href);
};
const ext = (href: string) => (/^https?:/.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {});

/** the header's colours follow the section under it (paper sections take the ink header) */
function useHeaderTheme(initial: 'light' | 'dark') {
  const [theme, setTheme] = useState(initial);
  useEffect(() => {
    const check = () => {
      for (const el of document.querySelectorAll<HTMLElement>('main [data-theme], footer')) {
        const r = el.getBoundingClientRect();
        if (r.top <= 40 && r.bottom > 40) { setTheme((el.dataset.theme as 'light' | 'dark') ?? 'dark'); return; }
      }
    };
    check();
    addEventListener('scroll', check, { passive: true });
    return () => removeEventListener('scroll', check);
  }, []);
  return theme;
}

/** (2026-12-03) the first overview's rows, now with a photograph for every solution: name and line, what it is, its
 * systems and products, the photograph beside it, and its key figures across the foot */
function Block({ s, i }: { s: Solution; i: number }) {
  const ref = useReveal<HTMLElement>(0.15);
  const cta = s.id === 'modular' ? 'Explore Modular' : `View ${s.name}`;
  return (
    <article ref={ref} id={s.id} className="sol sol--image" aria-labelledby={`${s.id}-title`}>
      <header className="sol__head">
        <p className="sol__n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</p>
        <h2 className="sol__name" id={`${s.id}-title`}>{s.name}</h2>
        <p className="sol__line">{s.line}</p>
      </header>
      <div className="sol__body">
        <p className="sol__about">{s.about}</p>
        {s.parts && (
          <ul className="sol__parts" aria-label={`${s.name} systems`}>
            {s.parts.map((p) => <li key={p}>{p}</li>)}
          </ul>
        )}
        {s.blocks?.flatMap((b) => b.uses ?? []).filter((u, k, all) => all.findIndex((x) => x.href === u.href) === k).length ? (
          <p className="sol__uses">
            <span>Built with</span>
            {s.blocks.flatMap((b) => b.uses ?? []).filter((u, k, all) => all.findIndex((x) => x.href === u.href) === k)
              .map((u) => <a key={u.href} href={u.href} onClick={go(u.href)} {...ext(u.href)}>{u.label}</a>)}
          </p>
        ) : null}
        <div className="sol__actions">
          <a className={`btn ${s.id === 'modular' ? 'btn--accent' : 'btn--line'}`} href={s.href} onClick={go(s.href)}>{cta} <span aria-hidden="true">→</span></a>
          {!s.facts?.length && <button className="btn btn--accent" onClick={openInquiry}>Send an inquiry</button>}
        </div>
      </div>
      <a className="sol__media" href={s.href} onClick={go(s.href)} tabIndex={-1} aria-hidden="true">
        <img src={s.image} alt="" width={960} height={600} loading="lazy" decoding="async" />
      </a>
      {s.facts && s.facts.length > 0 && (
        <dl className="sol__facts">
          {s.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
        </dl>
      )}
    </article>
  );
}

export function Solutions() {
  const hero = useReveal<HTMLElement>(0.1);
  const theme = useHeaderTheme('dark');
  useEffect(() => {
    const was = document.title;
    document.title = 'Solutions · Hemisphere One';
    return () => { document.title = was; };
  }, []);
  return (
    <>
      <a className="skip" href="#solutions-list">Skip to the solutions</a>
      <Header theme={theme} page="solutions" />
      <main className="sols">
        <section ref={hero} className="sols__hero" data-theme="dark" aria-labelledby="sols-title">
          <div className="sols__stage"><Suspense fallback={null}><Playground source={hero} dark /></Suspense></div>
          <div className="wrap sols__hero-in">
            <div>
              <p className="kicker">Solutions</p>
              <h1 className="sols__title" id="sols-title">Your full-stack<br />construction partner.</h1>
              <p className="sols__lead">Machinery, formwork, reinforcement and concrete chemistry, combined into complete systems for the work you are building: faster, with less waste and better performance.</p>
            </div>
          </div>
        </section>
        <section id="solutions-list" className="wrap sols__list" data-theme="dark" aria-label="All solutions">
          {SOLUTIONS.map((s, i) => <Block key={s.id} s={s} i={i} />)}
        </section>
      </main>
      <Footer />
    </>
  );
}

function Detail({ b, i }: { b: Block; i: number }) {
  const ref = useReveal<HTMLElement>(0.12);
  return (
    <section ref={ref} className={`sold${i % 2 ? ' sold--flip' : ''}`} aria-labelledby={`b${i}`}>
      {b.image && <div className="sold__media"><img src={b.image} alt="" loading="lazy" decoding="async" /></div>}
      <div className="sold__body">
        <p className="sold__n">{String(i + 1).padStart(2, '0')}</p>
        <h2 className="sold__title" id={`b${i}`}>{b.title}</h2>
        {b.text && <p className="sold__text">{b.text}</p>}
        {b.points && (
          <dl className="sold__points">
            {b.points.map((p) => <div key={p.title}><dt>{p.title}</dt>{p.text && <dd>{p.text}</dd>}</div>)}
          </dl>
        )}
        {b.stats && (
          <dl className="sold__stats">
            {b.stats.map((s) => <div key={s.label}><dd>{s.value}</dd><dt>{s.label}</dt></div>)}
          </dl>
        )}
        {b.specs && (
          <dl className="sold__specs">
            {b.specs.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        )}
        {b.list && <ul className="sold__list">{b.list.map((l) => <li key={l}>{l}</li>)}</ul>}
        {b.uses && (
          <p className="sold__uses"><span>Built with</span>{b.uses.map((u) => <a key={u.href} href={u.href} onClick={go(u.href)} {...ext(u.href)}>{u.label}</a>)}</p>
        )}
      </div>
      {b.compare && (
        <div className="sold__compare">
          {'rows' in b.compare ? (
            <table>
              <thead><tr><th scope="col"><span className="sr">Aspect</span></th><th scope="col" className="is-us">{b.compare.us}</th><th scope="col">{b.compare.them}</th></tr></thead>
              <tbody>{b.compare.rows.map(([k, a, c]) => <tr key={k}><th scope="row">{k}</th><td className="is-us">{a}</td><td>{c}</td></tr>)}</tbody>
            </table>
          ) : (
            <div className="sold__vs">
              <div className="is-us"><h3>{b.compare.us}</h3><ul>{b.compare.lists[0].map((l) => <li key={l}>{l}</li>)}</ul></div>
              <div><h3>{b.compare.them}</h3><ul>{b.compare.lists[1].map((l) => <li key={l}>{l}</li>)}</ul></div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function SolutionPage({ s }: { s: Solution }) {
  const theme = useHeaderTheme('light');
  const others = SOLUTIONS.filter((o) => o.id !== s.id);
  useEffect(() => {
    const was = document.title;
    document.title = `${s.name} · Solutions · Hemisphere One`;
    return () => { document.title = was; };
  }, [s.name]);
  return (
    <>
      <a className="skip" href="#detail">Skip to the detail</a>
      <Header theme={theme} page="solutions" />
      <main className="paper solp">
        <section className="solp__hero" data-theme="light" aria-labelledby="solp-title">
          <div className="wrap solp__hero-in">
            <div>
              <a className="solp__back" href="/solutions" onClick={go('/solutions')}><span aria-hidden="true">←</span> All solutions</a>
              <h1 className="solp__title" id="solp-title">{s.name}</h1>
              <p className="solp__line">{s.line}</p>
              <p className="solp__about">{s.about}</p>
              {s.parts && s.blocks && s.blocks.length > 1 && (
                <nav className="solp__index" aria-label={`${s.name} systems`}>
                  {s.blocks.map((b, i) => <a key={b.title} href={`#b${i}`}>{b.title}</a>)}
                </nav>
              )}
              <div className="solp__actions">
                <button className="btn btn--dark" onClick={openInquiry}>Send an inquiry</button>
              </div>
            </div>
            <div className="solp__media"><img src={s.image} alt="" /></div>
          </div>
        </section>
        <div id="detail" className="wrap solp__blocks" data-theme="light">
          {s.blocks?.map((b, i) => <Detail key={b.title} b={b} i={i} />)}
          {!s.blocks && <p className="solp__soon">Detail for {s.name.toLowerCase()} is being prepared. Send us an inquiry and our engineers will recommend the right system for your project.</p>}
        </div>
        <section className="solp__more" data-theme="light" aria-labelledby="more-title">
          <div className="wrap">
            <h2 className="solp__more-title" id="more-title">Other solutions</h2>
            <div className="solp__more-row">
              {others.map((o) => (
                <a key={o.id} className="solm" href={o.href} onClick={go(o.href)}>
                  <img src={o.image} alt="" loading="lazy" decoding="async" />
                  <span>{o.name} <span aria-hidden="true">→</span></span>
                </a>
              ))}
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
