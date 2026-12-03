export interface NavItem {
  label: string;
  href: string;
  note?: string;
  /** One of the three lines of building (MOD, POD, FAB): listed under Products in the footer. */
  line?: boolean;
}

/** Hemisphere One's Modular page: names, links and contact. */
export const site = {
  name: 'Hemisphere One',
  short: 'Hemisphere One',
  url: 'https://hemisphere-one.com',
  locale: 'en_IN',
  tagline: 'Modular precast construction system',
  description:
    'Hemisphere One makes factory-made buildings: modular houses from two precast concrete shells, 6 m × 3 m × 3 m and 3 m × 3 m × 3 m, made in the factory and set on your site.',
  /**
   * Email and phone: developer, 2026-11-16. Email is the first way to reach
   * Hemisphere One; the enquiry form is the other, and Hemisphere One answers it (`reach`, shown
   * beside every form by Reach.astro, and in the footer). The address and
   * the legal name were not supplied: nothing is rendered while null.
   */
  contact: {
    email: 'info@hemisphere-one.com' as string | null,
    phone: '+91 99 20 561 561' as string | null,
    address: null as string | null,
    legalName: null as string | null,
  },
  reach: {
    first: 'Email is the best way to reach us.',
    form: 'Or send an enquiry, and we will contact you.',
  },
  /** Client, 2026-10-09: "add powered by HEMISPHERE ONE". Logo supplied the same day (src/assets/brand). */
  poweredBy: 'Hemisphere One',
} as const;

/**
 * Where the whole story of the system is told (how it works, the
 * configurator, the factory, delivery, on site): the MOD page since
 * 2026-11-07 (developer: "since this is the home screen, we don't have to
 * show everything in here ... the removed item will go to the mod"). Home
 * keeps the banners, the three lines and the enquiry form.
 */
export const story = '/modular/';

/** The top menu: Hemisphere One's own sections (src/site/sitemap.ts). `line` marks the products listed in the footer. */
export const primaryNav: NavItem[] = [
  { label: 'Home', href: '/', note: 'Overview' },
  { label: 'H1-561', href: '/h1-561-series', note: 'Mixers and pumping plants', line: true },
  { label: 'JET', href: '/jet-formwork', note: 'Plastic formwork', line: true },
  { label: 'RTARIUM', href: 'https://rtarium.com', note: 'Basalt 3D spacer mesh', line: true },
  { label: 'Concrete', href: '/concrete', note: 'Premix and chemicals', line: true },
  { label: 'Modular', href: '/modular/', note: 'Modular house', line: true },
  { label: 'Contact', href: '/#enquire-modular', note: 'Enquire' },
];

/** The bottom band: the other Applications and the company's own pages. */
export const bandNav: NavItem[] = [
  { label: 'Walling', href: '/solutions/walling' },
  { label: 'Precast', href: '/solutions/precast' },
  { label: 'Flooring', href: '/solutions/flooring' },
  { label: 'Infra', href: '/solutions/infra' },
  { label: 'Technology', href: `${story}#how-it-works` },
];

/**
 * Sections of the main page that are built but not shown. The catalogue
 * "is not currently required, but it may be needed later" (client,
 * 2026-10-10): its code and data stay as they are. Set it to true and it is
 * back, with its place in the numbering, the rail, the menus and the links
 * that lead to it.
 */
export const shown = { catalogue: false } as const;

/**
 * The MOD page's chapters, in order: the main page's until 2026-11-07, when
 * they moved there behind the page's own opening (the modular house, then
 * its land), which takes the first number (5 Build your own, 6 3D tour, 7
 * The factory, 8 Delivery, as the client's notes of 2026-10-09 number them;
 * 9 On site since 2026-10-14).
 * The numbers are counted from this list, so a hidden chapter leaves no gap.
 */
const chapters: { id: string; label: string; show?: boolean }[] = [
  { id: 'modular', label: 'Modular house' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'components', label: 'Componentized building' },
  { id: 'difference', label: 'Key differences' },
  { id: 'block', label: 'Design the block' },
  { id: 'configure', label: 'Build your own' },
  { id: 'your-house', label: '3D tour' },
  { id: 'factory', label: 'The factory' },
  { id: 'delivery', label: 'Delivery' },
  // A chapter of its own since 2026-10-14 (developer: "if it is marked as 08, then onsite should follow 09 not the same 08").
  { id: 'installation', label: 'On site' },
  { id: 'catalogue', label: 'Catalogue', show: shown.catalogue },
  { id: 'gallery', label: 'Photo gallery' },
];

export const sections = chapters.filter((c) => c.show !== false).map((c, i) => ({ id: c.id, n: String(i + 1).padStart(2, '0'), label: c.label }));

/** A chapter's number as the page shows it ("09"). */
export const numberOf = (id: string) => sections.find((s) => s.id === id)?.n ?? '';

export const projectCategories = ['Modular Home', 'H1-561 Series', 'JET Formwork', 'Concrete', 'Partnership'] as const;
export type ProjectCategory = (typeof projectCategories)[number];
