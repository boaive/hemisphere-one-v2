import { lazy, Suspense } from 'react';
import { gallery, galleryHeading } from '../../data/gallery';
import type { ProjectCategory } from '../../data/site';
import { numberOf, shown, site } from '../../data/site';
import EnquiryForm from '../forms/EnquiryForm';
import { Reach } from '../site/Site';

/* The sections that were Astro files in the source: Build your own, Arrival, Gallery, Contact. */

const Configurator = lazy(() => import('../build/Configurator'));
const BlockEditor = lazy(() => import('../build/BlockEditor'));
const v = (i: number) => ({ ['--i' as string]: i });

/** Before the house: design the block, one shell's floor plan on a grid, wall by wall (developer sketch, 2026-12-03). */
export function BlockSection() {
  return (
    <section className="section build theme-light" id="block" data-theme="light" data-chapter="block" aria-labelledby="block-heading">
      <div className="wrap">
        <header className="intro">
          <p className="eyebrow">
            <b>{numberOf('block')}</b> Design the block
          </p>
          <h2 className="t-h2" id="block-heading" data-reveal>
            Plan your home, wall by wall.
          </h2>
          <p className="t-lead" data-reveal style={v(1)}>
            Start from our ready-made Shell A or Shell B pod, or a whole house plan. Move the inside wall, add doors and windows, and choose each room’s wall finish, floor and furniture, in 2D or 3D.
          </p>
        </header>
        <Suspense fallback={<div style={{ minHeight: '60vh' }} />}>
          <BlockEditor />
        </Suspense>
      </div>
    </section>
  );
}

export function BuildSection() {
  return (
    <section className="section build theme-light" id="configure" data-theme="light" data-chapter="configure" aria-labelledby="configure-heading">
      <div className="wrap">
        <header className="intro">
          <p className="eyebrow">
            <b>{numberOf('configure')}</b> Build your own
          </p>
          <h2 className="t-h2" id="configure-heading" data-reveal>
            Design it, shell by shell.
          </h2>
          <p className="t-lead" data-reveal style={v(1)}>
            Place the shells, add floors and extras, and watch the estimate update live.
          </p>
        </header>
        <Suspense fallback={<div style={{ minHeight: '70vh' }} />}>
          <Configurator />
        </Suspense>
      </div>
    </section>
  );
}

const facts = [
  { n: '2', unit: 'shells', text: 'Shell A and Shell B.' },
  { n: '5', unit: 'floors', text: 'Up to G+4, the Mid-Rise Apartment.' },
  { n: '3', unit: 'foundation parts', text: 'Plug footing, L plinth, jack pier.' },
  { n: '8', unit: 'add-ons', text: 'From deck platform to roof solar.' },
];

export function Arrival() {
  return (
    <section className="section arrival theme-dark" id="build-yours" data-theme="dark" data-chapter="installation" aria-labelledby="arrival-heading">
      <div className="wrap">
        <ul className="arrival__facts">
          {facts.map((f, i) => (
            <li key={f.unit} data-reveal style={v(i)}>
              <p className="arrival__n">
                {f.n}
                <span>{f.unit}</span>
              </p>
              <p className="arrival__text">{f.text}</p>
            </li>
          ))}
        </ul>
        <div className="arrival__cta">
          <h2 className="t-display" id="arrival-heading" data-reveal>
            Now design yours.
          </h2>
          <div className="arrival__actions" data-reveal style={v(1)}>
            <a className="btn btn--light" href="#configure">
              Build your own
            </a>
            {shown.catalogue && (
              <a className="link" href="#catalogue">
                Browse the catalogue
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export function Gallery() {
  return (
    <section className="section gallery theme-light" id="gallery" data-theme="light" data-chapter="gallery" aria-labelledby="gallery-heading">
      <div className="wrap">
        <header className="intro">
          <p className="eyebrow">
            <b>{numberOf('gallery')}</b> Photo gallery
          </p>
          <h2 className="t-h2" id="gallery-heading" data-reveal>
            {galleryHeading}
          </h2>
        </header>
        <ol className="gallery__grid">
          {gallery.map((item, i) => (
            <li key={item.src} className="gallery__item" data-reveal style={v(i % 4)}>
              <figure>
                <div className="gallery__frame">
                  <img src={item.src} alt={item.alt} loading="lazy" decoding="async" />
                </div>
                <figcaption>
                  <span className="t-label gallery__cat">{item.stage}</span>
                  <span className="gallery__cap">{item.caption}</span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Contact({ index, preset, lead = 'Tell us what you would like to build, and where.' }: { index?: string; preset?: ProjectCategory; lead?: string }) {
  return (
    <section className="section contact theme-dark" id="contact" data-theme="dark" data-chapter="contact" aria-labelledby="contact-heading">
      <div className="wrap contact__grid">
        <div>
          <p className="eyebrow" style={{ marginBottom: '1.75rem' }}>
            {index && <b>{index}</b>} Enquire
          </p>
          <h2 className="contact__title" id="contact-heading" data-reveal>
            <span>
              Build smarter<em>.</em>
            </span>
            <span>
              Build with {site.short}
              <em>.</em>
            </span>
          </h2>
          <p className="t-lead contact__lead mute" data-reveal style={v(1)}>
            {lead}
          </p>
          <Reach />
        </div>
        <div data-reveal style={v(2)}>
          <EnquiryForm variant="contact" preset={preset} />
        </div>
      </div>
    </section>
  );
}
