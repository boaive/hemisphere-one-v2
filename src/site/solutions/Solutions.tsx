import { lazy, Suspense, useEffect, type MouseEvent } from 'react';
import { Footer, Header, useReveal } from '../home/Sections';
import { openInquiry } from '../home/Sidebar';
import { navigate } from '../sitemap';
import { RTARIUM_HREF } from '../nav';

const Playground = lazy(() => import('../three/Playground'));

/**
 * Solutions overview (/solutions). Wording and figures follow
 * hemisphere-one.com/solutions and its sub-pages (December 2026); Modular
 * follows the Modular page. Infrastructure has no published detail yet.
 */
type Fact = { value: string; label: string };
type Solution = {
  id: string;
  name: string;
  line: string;
  about: string;
  facts: Fact[];
  parts?: string[];
  uses?: { label: string; href: string }[];
  href: string;
  cta: string;
  image?: string;
};

const SOLUTIONS: Solution[] = [
  {
    id: 'modular', name: 'Modular', line: 'Factory-made modular houses.', href: '/modular/', cta: 'Explore Modular', image: '/modular/images/range/kind-mod.webp',
    about: 'Insulated precast concrete homes built from two standard shells, made in the factory, carried to site and set on their foundation.',
    facts: [{ value: '2', label: 'standard shells' }, { value: '300–800', label: 'sq.ft footprints' }, { value: 'G+4', label: 'up to five floors' }, { value: '8', label: 'add-ons' }],
  },
  {
    id: 'walling', name: 'Walling', line: 'Smart walling for precision, speed and structural reliability.', href: '/solutions/walling', cta: 'View Walling',
    about: 'Monolithic concrete walls cast in reusable formwork: partitions, boundary walls, insulated external walls and retaining walls.',
    parts: ['Partition wall', 'Rapid boundary wall', 'External thermal wall', 'Retainer wall'],
    facts: [{ value: '3–9 m', label: 'partition walls cast in a single pour' }, { value: '500 m', label: 'of boundary wall a month' }, { value: '0.30–0.45', label: 'U-value, W/m²·K, external thermal wall' }, { value: '300+', label: 'reuses of the formwork' }],
    uses: [{ label: 'H1-561 Series', href: '/h1-561-series' }, { label: 'JET Formwork', href: '/jet-formwork' }],
  },
  {
    id: 'precast', name: 'Precast', line: 'A lighter precast boundary wall.', href: '/solutions/precast', cta: 'View Precast',
    about: 'Precast boundary wall panels made on a mobile or site-based setup, on a footing or pile foundation, without fixed moulds or a large factory.',
    facts: [{ value: 'Up to 60%', label: 'lighter than conventional precast' }, { value: '3 × 4 m', label: 'panels, up to 3 m high and 4 m long' }, { value: 'Footing or pile', label: 'foundation, to suit the site' }],
  },
  {
    id: 'flooring', name: 'Flooring', line: 'Industrial flooring and top screed, reinforced with RTARIUM.', href: '/solutions/flooring', cta: 'View Flooring',
    about: 'Industrial floors and self-levelling, pumpable top screeds built on RTARIUM basalt reinforcement, compared here with conventional flooring and screed.',
    parts: ['Industrial flooring', 'Top screed'],
    facts: [{ value: '50%', label: 'thinner slab' }, { value: '70%', label: 'less concrete' }, { value: '80%', label: 'more tensile and impact strength' }, { value: '20 mm', label: 'typical screed, against 30–50 mm' }],
    uses: [{ label: 'RTARIUM™', href: RTARIUM_HREF }],
  },
  {
    id: 'infra', name: 'Infrastructure', line: 'Systems for infrastructure work.', href: '/solutions/infra', cta: 'View Infrastructure',
    about: 'Infrastructure solutions are being prepared. Tell us about your project and our engineers will recommend the right system.',
    facts: [],
  },
];

const go = (href: string) => (e: MouseEvent) => {
  if (/^https?:/.test(href)) return;
  e.preventDefault();
  navigate(href);
};
const ext = (href: string) => (/^https?:/.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {});

function Block({ s, i }: { s: Solution; i: number }) {
  const ref = useReveal<HTMLElement>(0.15);
  return (
    <article ref={ref} id={s.id} className={`sol${s.image ? ' sol--image' : ''}`} aria-labelledby={`${s.id}-title`}>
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
        {s.uses && (
          <p className="sol__uses">
            <span>Built with</span>
            {s.uses.map((u) => <a key={u.href} href={u.href} onClick={go(u.href)} {...ext(u.href)}>{u.label}</a>)}
          </p>
        )}
        <div className="sol__actions">
          <a className={`btn ${s.id === 'modular' ? 'btn--accent' : 'btn--line'}`} href={s.href} onClick={go(s.href)}>{s.cta} <span aria-hidden="true">→</span></a>
          {s.facts.length === 0 && <button className="btn btn--accent" onClick={openInquiry}>Send an inquiry</button>}
        </div>
      </div>
      {s.image ? (
        <a className="sol__media" href={s.href} onClick={go(s.href)} tabIndex={-1} aria-hidden="true">
          <img src={s.image} alt="" width={960} height={600} loading="lazy" decoding="async" />
        </a>
      ) : null}
      {s.facts.length > 0 && (
        <dl className="sol__facts">
          {s.facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}

export function Solutions() {
  const hero = useReveal<HTMLElement>(0.1);
  useEffect(() => {
    const was = document.title;
    document.title = 'Solutions · Hemisphere One';
    return () => { document.title = was; };
  }, []);
  return (
    <>
      <a className="skip" href="#solutions-list">Skip to the solutions</a>
      <Header theme="dark" page="solutions" />
      <main className="sols">
        <section ref={hero} className="sols__hero" data-theme="dark" aria-labelledby="sols-title">
          <div className="sols__stage"><Suspense fallback={null}><Playground source={hero} dark /></Suspense></div>
          <div className="wrap sols__hero-in">
            <div>
              <p className="kicker">Solutions</p>
              <h1 className="sols__title" id="sols-title">Your full-stack<br />construction partner.</h1>
              <p className="sols__lead">Machinery, formwork, reinforcement and concrete chemistry, combined into complete systems for the work you are building: faster, with less waste and better performance.</p>
              <nav className="sols__index" aria-label="Solutions">
                {SOLUTIONS.map((s, i) => (
                  <a key={s.id} href={`#${s.id}`}><span>{String(i + 1).padStart(2, '0')}</span>{s.name}</a>
                ))}
              </nav>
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
