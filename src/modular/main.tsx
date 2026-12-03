import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/film.css';
import './styles/sections.css';
import './styles/build.css';
import './styles/journey.css';
import './styles/h1.css';
import { wireChrome } from './chrome';
import Components from './components/sections/Components';
import Difference from './components/sections/Difference';
import FactoryTour from './components/sections/FactoryTour';
import HowItWorks from './components/sections/HowItWorks';
import Installation from './components/sections/Installation';
import ModHero from './components/sections/ModHero';
import Transit from './components/sections/Transit';
import YourHouse from './components/sections/YourHouse';
import { Arrival, BuildSection, Contact, Gallery } from './components/sections/Closing';
import { Footer, Header } from './components/site/Site';
import { numberOf } from './data/site';

/**
 * Hemisphere One · Modular. The modular house, then the whole system in
 * order, and the enquiry form last. Its own page entry (modular/index.html),
 * so its styles never meet the home page's.
 */
function ModularPage() {
  useEffect(() => {
    document.documentElement.classList.replace('no-js', 'js');
    wireChrome();
  }, []);
  return (
    <>
      <div data-top aria-hidden="true" style={{ position: 'absolute', top: 0, left: 0, width: 1, height: 24, pointerEvents: 'none' }} />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main">
        <ModHero />
        <HowItWorks />
        <Components />
        <Difference index={numberOf('difference')} />
        <BuildSection />
        <YourHouse />
        <FactoryTour />
        <Transit />
        <Installation />
        <Arrival />
        <Gallery />
        <Contact index={numberOf('contact')} preset="Modular Home" lead="Tell us where it will stand and the size you have in mind." />
      </main>
      <Footer />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
<ModularPage />
);
