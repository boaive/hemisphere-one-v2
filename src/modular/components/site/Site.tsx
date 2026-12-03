import { PRODUCTS, SOLUTIONS } from '../../../site/nav';
import { NavDrop } from '../../../site/NavDrop';
import { CONTACT, FOOTER_MAP, enquiry } from '../../../site/content';
import { sections, site } from '../../data/site';

/** Hemisphere One logo: the light drawing on ink, the ink drawing on paper (public/brand). */
export const LOGO_LIGHT = '/brand/hemisphere-one-logo.png';
export const LOGO_INK = '/brand/hemisphere-one-logo-ink.png';

const external = (href: string) => /^https?:/.test(href);
const ext = (href: string) => (external(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {});

export function Brand({ className = '' }: { className?: string }) {
  return (
    <a className={`brand ${className}`.trim()} href="/" aria-label={`${site.name} — home`}>
      <img className="brand__h1 brand__h1--light" src={LOGO_LIGHT} alt="" height={28} decoding="async" />
      <img className="brand__h1 brand__h1--ink" src={LOGO_INK} alt="" height={28} decoding="async" />
    </a>
  );
}

export function Header() {
  return (
    <>
      <header className="hdr" data-hdr>
        <Brand />
        <nav className="hdr__nav" aria-label="Primary">
          <span className="hdr__lines">
            <a className="hdr__link hdr__link--line" href="/">
              Home
            </a>
            <NavDrop label="Products" items={PRODUCTS} triggerClass="hdr__link hdr__link--line" onTrigger={() => window.location.assign('/#showcase')} />
            <NavDrop label="Solutions" items={SOLUTIONS} triggerClass="hdr__link hdr__link--line" current="/modular/" onTrigger={() => window.location.assign('/solutions')} />
          </span>
          <a className="hdr__link hdr__link--cta" href="/#enquire-modular">
            Contact us
          </a>
        </nav>
        <button className="hdr__toggle" type="button" aria-expanded="false" aria-controls="site-menu" data-menu-toggle>
          <span>Menu</span>
          <span className="hdr__toggle-bars" aria-hidden="true"></span>
        </button>
      </header>

      <div className="menu theme-dark" id="site-menu" data-menu {...{ inert: '' }}>
        <nav className="menu__primary" aria-label="Primary">
          <a href="/">
            Home
            <span>Overview</span>
          </a>
          {[...PRODUCTS, ...SOLUTIONS].map((item) => (
            <a key={item.href} href={item.href} aria-current={item.href === '/modular/' ? 'page' : undefined} {...ext(item.href)}>
              {item.label}
              <span>{PRODUCTS.includes(item) ? 'Product' : 'Solution'}</span>
            </a>
          ))}
          <a href="/#enquire-modular">
            Contact us
            <span>Enquire</span>
          </a>
        </nav>
        <nav className="menu__sections" aria-label="On this page">
          {sections.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              <span>{s.n}</span>
              {s.label}
            </a>
          ))}
        </nav>
      </div>

      <nav className="rail" aria-label="On this page" data-rail>
        {sections.map((s) => (
          <a key={s.id} href={`#${s.id}`} aria-label={`${s.n} ${s.label}`}>
            <span aria-hidden="true">
              {s.n} · {s.label}
            </span>
          </a>
        ))}
      </nav>
    </>
  );
}

export function Reach() {
  const { email, phone } = site.contact;
  if (!email && !phone) return null;
  const [user, domain] = (email ?? '').split('@');
  return (
    <div className="reach" data-reveal style={{ ['--i' as string]: 2 }}>
      <p className="reach__line">{site.reach.first}</p>
      <ul className="reach__list">
        {email && (
          <li>
            <span className="t-label">Email</span>
            <a href={`mailto:${email}`}>
              {user}@<wbr />
              {domain}
            </a>
          </li>
        )}
        {phone && (
          <li>
            <span className="t-label">Phone</span>
            <a href={`tel:${phone.replace(/\s+/g, '')}`}>{phone}</a>
          </li>
        )}
      </ul>
      <p className="reach__line mute">{site.reach.form}</p>
    </div>
  );
}

/**
 * The site's footer, the same as the home page's (src/site/home/Sections.tsx,
 * Footer): closing call to action, contact, the sitemap, the offices and the
 * legal line. Its own `hf` classes (h1.css), so it never meets this page's `.ftr`.
 */
export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="hf theme-dark" data-theme="dark">
      <div className="wrap hf__close">
        <h2 className="hf__title">
          Building Future. <span className="hf__accent">Together.</span>
        </h2>
        <div className="hf__cta">
          <p>Tell us about your project. Our engineers will recommend the right system, machinery and materials.</p>
          <div className="hf__btns">
            <a className="hf__btn hf__btn--accent" href="/#enquire-modular">Send an inquiry</a>
            <a className="hf__btn hf__btn--line" href={CONTACT.profile} target="_blank" rel="noopener noreferrer">
              Company profile <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </div>
      <div className="wrap hf__grid">
        <div className="hf__brand">
          <img src={LOGO_LIGHT} alt="Hemisphere One" width={460} height={87} loading="lazy" />
          <p className="hf__tag">Construction. Integrated.</p>
        </div>
        <div className="hf__col">
          <h3>Contact</h3>
          <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
          <a href={CONTACT.phoneHref}>{CONTACT.phone}</a>
          <a href={enquiry()}>Write to us</a>
        </div>
        {FOOTER_MAP.map((c) => (
          <nav className="hf__col" key={c.title} aria-label={c.title}>
            <h3>{c.title}</h3>
            {c.links.map(([label, href]) => (
              <a key={label} href={href} {...ext(href)}>
                {label}
              </a>
            ))}
          </nav>
        ))}
        <div className="hf__offices">
          {CONTACT.offices.map((o) => (
            <address key={o.city}>
              <b>{o.lines[0]}</b>
              {o.lines.slice(1).map((l) => (
                <span key={l}>{l}</span>
              ))}
            </address>
          ))}
        </div>
      </div>
      <div className="wrap hf__legal">
        <span>© {year} Hemisphere One.</span>
        <nav className="hf__social" aria-label="Social">
          {CONTACT.social.map((x) => (
            <a key={x.label} href={x.href} target="_blank" rel="noopener noreferrer">
              {x.label}
            </a>
          ))}
        </nav>
        <span className="hf__legal-links">
          <a href="https://hemisphere-one.com/privacy-policy/" target="_blank" rel="noopener noreferrer">Privacy</a>
          <a href="https://hemisphere-one.com/terms-of-use/" target="_blank" rel="noopener noreferrer">Terms</a>
        </span>
      </div>
    </footer>
  );
}
