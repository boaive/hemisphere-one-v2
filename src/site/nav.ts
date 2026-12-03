/**
 * The top menu, the same on every page, as on hemisphere-one.com:
 * Home · Products ▾ · Solutions ▾ · Contact us. Modular is one of the
 * Solutions. No side effects here: the Modular page imports it too.
 */
export type NavLink = { label: string; href: string; note?: string };
export type NavItem = NavLink | { label: string; items: NavLink[] };

export const RTARIUM_HREF = 'https://rtarium.com';

export const PRODUCTS: NavLink[] = [
  { label: 'H1-561 Series', href: '/h1-561-series', note: 'Mobile mixers and pumping plants' },
  { label: 'JET Formwork', href: '/jet-formwork', note: 'Reusable plastic formwork' },
  { label: 'RTARIUM', href: RTARIUM_HREF, note: 'Basalt 3D spacer mesh' },
  { label: 'Concrete', href: '/concrete', note: 'Premix and chemicals' },
];

export const SOLUTIONS: NavLink[] = [
  { label: 'All solutions', href: '/solutions', note: 'Overview of every solution' },
  { label: 'Modular', href: '/modular/', note: 'Factory-made modular houses' },
  { label: 'Walling', href: '/solutions/walling' },
  { label: 'Precast', href: '/solutions/precast' },
  { label: 'Flooring', href: '/solutions/flooring' },
  { label: 'Infra', href: '/solutions/infra' },
];

export const isExternal = (href: string) => /^https?:/.test(href);
