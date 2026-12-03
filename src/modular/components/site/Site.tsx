import { PRODUCTS, SOLUTIONS } from '../../../site/nav';
import { NavDrop } from '../../../site/NavDrop';
import { bandNav, sections, site, story } from '../../data/site';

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
            <NavDrop label="Products" items={PRODUCTS} triggerClass="hdr__link hdr__link--line" />
            <NavDrop label="Solutions" items={SOLUTIONS} triggerClass="hdr__link hdr__link--line" current="/modular/" />
          </span>
          <a className="hdr__link hdr__link--cta" href="#contact">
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
          <a href="#contact">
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

export function Footer() {
  const year = new Date().getFullYear();
  const { email, phone, address } = site.contact;
  return (
    <footer className="ftr theme-dark" data-theme="dark">
      <div className="wrap">
        <div className="ftr__top">
          <div>
            <Brand className="brand--lg" />
            <p className="ftr__statement">Democratising modern construction. Machinery, formwork, reinforcement, concrete and modular houses, in one ecosystem.</p>
          </div>
          <div className="ftr__cols">
            <div className="ftr__col">
              <h2 className="t-label">Products</h2>
              {PRODUCTS.map((n) => (
                <a key={n.href} href={n.href} {...ext(n.href)}>
                  <span className="ftr__code">{n.label}</span>
                  {n.note}
                </a>
              ))}
            </div>
            <div className="ftr__col">
              <h2 className="t-label">Solutions</h2>
              {SOLUTIONS.map((n) => (
                <a key={n.href} href={n.href}>
                  {n.label}
                </a>
              ))}
            </div>
            <div className="ftr__col">
              <h2 className="t-label">Modular</h2>
              {sections.slice(1, -1).map((s) => (
                <a key={s.id} href={`${story}#${s.id}`}>
                  {s.label}
                </a>
              ))}
            </div>
            <div className="ftr__col">
              <h2 className="t-label">Contact</h2>
              <a href="#contact">Start an enquiry</a>
              {email && (
                <a href={`mailto:${email}`}>
                  {email.split('@')[0]}@<wbr />
                  {email.split('@')[1]}
                </a>
              )}
              {phone && <a href={`tel:${phone.replace(/\s+/g, '')}`}>{phone}</a>}
              {address && <p>{address}</p>}
            </div>
          </div>
        </div>
        <div className="ftr__base t-label">
          <span>
            © {year} {site.contact.legalName ?? site.name}
          </span>
          <span>Building future. Together.</span>
        </div>
      </div>
      <div className="band theme-light">
        <div className="wrap band__in">
          <nav className="band__nav" aria-label="More">
            {bandNav.map((n) => (
              <a key={n.href} href={n.href}>
                {n.label}
              </a>
            ))}
          </nav>
          <p className="band__by">
            <a className="t-label" href="https://hemisphere-one.com/privacy-policy/" target="_blank" rel="noopener noreferrer">
              Privacy
            </a>
            <a className="t-label" href="https://hemisphere-one.com/terms-of-use/" target="_blank" rel="noopener noreferrer">
              Terms
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
