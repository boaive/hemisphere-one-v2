/**
 * Homepage copy. Deliberately brief: the homepage sells the idea; detailed specifications are sent on request.
 * Facts come from hemisphere-one.com product pages (read 2026-11-23) and the client's website dossier.
 */
export const CONTACT = {
  email: 'info@hemisphere-one.com',
  phone: '+91 99 20 561 561',
  phoneHref: 'tel:+919920561561',
  profile: 'https://hemisphere-one.com/wp-content/uploads/2026/01/2026-Hemisphere-One-Corporate-Presentation.pdf',
  offices: [
    { city: 'Mumbai', lines: ['Hemisphere One Concrete Technologies Pvt. Ltd.', '#4-6, Damji Shamji Udyog Bhavan, Veera Desai Road', 'Andheri (West), Mumbai 400 053, India'] },
    { city: 'Sharjah', lines: ['Hemisphere One Global FZE', 'Q1-09-053/A, SAIF Zone', 'Sharjah, United Arab Emirates'] },
  ],
  social: [
    { label: 'LinkedIn', href: 'https://in.linkedin.com/in/hemisphere-one-15165b396' },
    { label: 'Instagram', href: 'https://www.instagram.com/hemisphere.one/' },
    { label: 'Facebook', href: 'https://www.facebook.com/hemisphereone1' },
    { label: 'X', href: 'https://x.com/hemisphere_one' },
  ],
};
export const RTARIUM_URL = 'https://rtarium.com';
export const enquiry = (subject = 'Project enquiry') => `mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}`;

// ------------------------------------------------------------------ films (overlay cues, seconds into each film)
export type Cue =
  | { kind: 'title'; text: string; from: number; to: number; sub?: string }
  | { kind: 'statement'; text: string; from: number; to: number; place?: 'lower' | 'upper' | 'centre' }
  | { kind: 'label'; text: string; note?: string; anchor: string; from: number; to: number }
  | { kind: 'lockup'; from: number; to: number };
export type Film = { id: 's1' | 's2' | 's3'; index: string; chapter: string; duration: number; cues: Cue[] };

export const FILMS: Film[] = [
  {
    id: 's1', index: '01', chapter: 'The apex of modern construction', duration: 19,
    cues: [
      { kind: 'title', text: 'Successful modern construction technology', from: 0.3, to: 2.7 },
      { kind: 'label', text: 'Aluform Systems', anchor: 'aluform', from: 2.3, to: 4.5 },
      { kind: 'label', text: 'Volumetric Precast', anchor: 'precast', from: 5.0, to: 8.8 },
      { kind: 'label', text: 'Panelized Construction', anchor: 'factory', from: 9.4, to: 13.2 },
      { kind: 'statement', text: 'Speed, precision and sustainability, delivered to the industry\u2019s largest projects.', from: 14.4, to: 99, place: 'lower' },
    ],
  },
  {
    id: 's2', index: '02', chapter: 'The reality on the ground', duration: 19.5,
    cues: [
      { kind: 'label', text: 'Plywood shuttering', anchor: 'plywood', from: 5.0, to: 8.2 },
      { kind: 'statement', text: 'High capital entry barriers.', from: 8.8, to: 11.4, place: 'upper' },
      { kind: 'label', text: 'Brickwork, then plaster', anchor: 'brick', from: 12.0, to: 15.2 },
      { kind: 'statement', text: 'The technology gap.', from: 12.4, to: 15.2, place: 'upper' },
      { kind: 'statement', text: 'Modern technology shouldn’t belong only to the giants.', from: 15.9, to: 99, place: 'centre' },
    ],
  },
  {
    id: 's3', index: '03', chapter: 'The Hemisphere One bridge', duration: 26,
    cues: [
      { kind: 'statement', text: 'We are here to bridge the gap.', from: 0.5, to: 3.6, place: 'upper' },
      { kind: 'label', text: 'Jet Plastic Formwork', anchor: 'jet', from: 4.6, to: 7.8 },
      { kind: 'label', text: 'H1-561 Concrete Machinery', anchor: 'h1', from: 8.4, to: 11.4 },
      { kind: 'label', text: 'Concrete Premix', anchor: 'premix', from: 9.0, to: 11.4 },
      { kind: 'label', text: 'Monolithic wall · zero plastering', anchor: 'wall', from: 13.4, to: 15.0 },
      { kind: 'statement', text: 'Machinery, formwork and materials, wherever the work is.', from: 19.6, to: 22.6, place: 'lower' },
      { kind: 'lockup', from: 22.9, to: 99 },
    ],
  },
];

// ------------------------------------------------------------------ the home intro: s1 → s2 → s3 joined into one film
// (public/films/intro-*.mp4 and intro-*-anchors.json are the three films concatenated losslessly; frames offset to match)
export type IntroChapter = { index: string; chapter: string; from: number; to: number; theme: 'light' | 'dark' };
const THEMES: Record<Film['id'], 'light' | 'dark'> = { s1: 'light', s2: 'dark', s3: 'dark' };
export const INTRO = (() => {
  const chapters: IntroChapter[] = [];
  const cues: Cue[] = [];
  let at = 0;
  for (const f of FILMS) {
    const end = at + f.duration, last = f === FILMS[FILMS.length - 1];
    chapters.push({ index: f.index, chapter: f.chapter, from: at, to: end, theme: THEMES[f.id] });
    // "until the end of the film" (to > 90) becomes the end of that film's chapter, except for the closing lockup
    for (const c of f.cues) cues.push({ ...c, from: c.from + at, to: c.to > 90 && !last ? end : c.to > 90 ? 999 : c.to + at });
    at = end;
  }
  return { duration: at, chapters, cues };
})();

// ------------------------------------------------------------------ after film 1: what modern construction is
export const MODERN = {
  kicker: 'Modern construction',
  title: 'A building, engineered like a product.',
  lead: 'Modern construction moves the work off the scaffold and into a controlled process. Walls and slabs are cast in precision forms, rooms are finished in the factory, envelopes close in engineered panels.',
  points: [
    { name: 'Precise', line: 'Every element is made to a drawing and checked before it reaches the structure.' },
    { name: 'Fast', line: 'Floors rise in days, because no trade waits on the one before it.' },
    { name: 'Responsible', line: 'Less waste, less rework and less material for the same building.' },
  ],
  cue: 'Beyond the skyline, most sites are still built the old way.',
};

// ------------------------------------------------------------------ after film 2: why the gap persists
export const GAP = {
  kicker: 'Why it hasn’t changed',
  /** staged lines, each with the words that carry it (marked on reveal) */
  lines: [
    { text: 'Modern construction was built for the giants.', mark: 'the giants', size: 'xl' },
    { text: 'Big machines. Specialist crews. Money up front.', mark: 'Money up front.', size: 'l' },
    { text: 'So everyday sites stay with timber, brick and plaster:', mark: 'timber, brick and plaster', size: 'm' },
    { text: 'familiar, available, paid for one day at a time.', mark: 'one day at a time', size: 'm' },
    { text: 'Nothing modern was ever sized for a single site.', mark: 'a single site', size: 'l' },
  ] as { text: string; mark: string; size: 'xl' | 'l' | 'm' }[],
  cue: { words: 'The Hemisphere One bridge', line: 'Elite engineering, in every builder’s hands.' },
};

// ------------------------------------------------------------------ the ecosystem (wording as V1 and hemisphere-one.com)
export type Product = { id: 'h1' | 'formwork' | 'rtarium' | 'admix' | 'premix'; family: string; name: string; line: string; href: string; external?: boolean };
export const PRODUCTS: Product[] = [
  { id: 'h1', family: 'Mixers & Pump', name: 'H1-561 Mini', line: 'Mixing and pumping on one compact machine: concrete from bag to placement, on site.', href: '/h1-561-series/mini' },
  { id: 'formwork', family: 'Formwork', name: 'Jet Formwork', line: 'Modular plastic formwork that replaces timber shuttering. Reusable, no carpentry, no nails.', href: '/jet-formwork' },
  { id: 'rtarium', family: 'Reinforcement', name: 'RTARIUM™', line: 'Three-dimensional basalt textile reinforcement that never corrodes.', href: RTARIUM_URL, external: true },
  { id: 'admix', family: 'Chemicals', name: 'Actipour & Actimix', line: 'Admixtures engineered for workability, strength and a clean finish.', href: '/concrete/chemicals' },
  { id: 'premix', family: 'Premix', name: 'Enermix & Terramix', line: 'Ready-to-use dry-mix concrete: free-flowing, consistent, every bag.', href: '/concrete/premix' },
];

// ------------------------------------------------------------------ home: the services conveyor (follows sitemap.ts)
/** `visual` is a live 3D product (ProductScene id) or a still image */
export type Service = {
  id: string; family: string; name: string; line: string; about: string; points: string[];
  links?: { label: string; href: string }[]; href: string; external?: boolean; cta: string;
  /** the product's stage still (Blender, tools/stage/stage.py), shown at the top of its preview */
  stage?: string;
  visual: { kind: '3d'; id: Product['id'] } | { kind: 'img'; src: string };
};
export const SERVICES: Service[] = [
  { id: 'h1', family: 'Mixers & Pump', name: 'H1-561 Series', visual: { kind: '3d', id: 'h1' }, stage: '/home/stages/h1.webp', href: '/h1-561-series', cta: 'View the H1-561 Series',
    line: 'Mobile mixers and pumping plants for on-site concrete production.',
    about: 'Mixing and pumping on one compact machine: concrete goes from bag to placement on site, without waiting on a batching plant.',
    points: ['Mixes and pumps on one machine', 'Sized for a single site', 'Four models, from PRO to ECO'],
    links: ['PRO', 'CORE', 'MINI', 'ECO'].map((m) => ({ label: `H1-561-${m}`, href: `/h1-561-series/${m.toLowerCase()}` })) },
  { id: 'formwork', family: 'Formwork', name: 'JET Formwork', visual: { kind: '3d', id: 'formwork' }, stage: '/home/stages/formwork.webp', href: '/jet-formwork', cta: 'View JET Formwork',
    line: 'Modular plastic formwork that replaces timber shuttering.',
    about: 'Reusable modular plastic formwork for walls and slabs. Panels lock together without carpentry or nails, and the cast wall comes out ready, with no plastering.',
    points: ['Reusable over 300 times', 'Recyclable', 'Gang-set and repeatable'] },
  { id: 'rtarium', family: 'Reinforcement', name: 'RTARIUM™', visual: { kind: '3d', id: 'rtarium' }, stage: '/home/stages/rtarium.webp', href: RTARIUM_URL, external: true, cta: 'Visit rtarium.com',
    line: 'Three-dimensional basalt textile reinforcement that never corrodes.',
    about: 'Three-dimensional basalt textile reinforcement: a 3D spacer mesh for concrete that never corrodes. RTARIUM has its own site with the full range and technical detail.',
    points: ['Basalt fibre: never corrodes', '3D spacer mesh', '15 | 10 | 6 | 3 mm'] },
  { id: 'premix', family: 'Premix', name: 'Concrete Premix', visual: { kind: '3d', id: 'premix' }, stage: '/home/stages/premix.webp', href: '/concrete/premix', cta: 'View Concrete Premix',
    line: 'Ready-to-use dry-mix concrete: consistent, every bag.',
    about: 'Free-flowing dry-mix concrete that only needs water. Every bag mixes the same, so quality on site no longer depends on hand batching.',
    points: ['Free-flowing', 'Consistent from bag to bag', 'Just add water'],
    links: [{ label: 'ENERMIX', href: '/concrete/premix/enermix' }, { label: 'TERRAMIX', href: '/concrete/premix/terramix' }] },
  { id: 'admix', family: 'Chemicals', name: 'Concrete Chemicals', visual: { kind: '3d', id: 'admix' }, stage: '/home/stages/admix.webp', href: '/concrete/chemicals', cta: 'View Concrete Chemicals',
    line: 'Admixtures for workability, strength and a clean finish.',
    about: 'Admixtures engineered for the way concrete is placed on site: easier to work, stronger when cured and cleaner off the formwork.',
    points: ['Workability', 'Strength', 'Clean finish'],
    links: [{ label: 'ACTIPOUR', href: '/concrete/chemicals/actipour' }, { label: 'ACTIMIX', href: '/concrete/chemicals/actimix' }] },
  { id: 'solutions', family: 'Solutions', name: 'Solutions', visual: { kind: 'img', src: '/home/solutions.webp' }, href: '/solutions', cta: 'View all solutions',
    line: 'Modular, walling, precast, flooring and infrastructure.',
    about: 'Machinery, formwork, reinforcement and concrete chemistry combined into complete systems for the work you are building.',
    points: ['One partner for the whole system', 'Sized for every builder'],
    links: [['Modular', '/modular/'], ['Walling', '/solutions/walling'], ['Precast', '/solutions/precast'], ['Flooring', '/solutions/flooring'], ['Infrastructure', '/solutions/infra']].map(([label, href]) => ({ label, href })) },
];

// ------------------------------------------------------------------ footer sitemap (pages are placeholders for now)
export const FOOTER_MAP = [
  { title: 'Products', links: [['H1-561 Series', '/h1-561-series'], ['Jet Formwork', '/jet-formwork'], ['RTARIUM™', RTARIUM_URL], ['Concrete Premix', '/concrete/premix'], ['Concrete Chemicals', '/concrete/chemicals']] },
  { title: 'Solutions', links: [['All solutions', '/solutions'], ['Modular', '/modular/'], ['Walling', '/solutions/walling'], ['Precast', '/solutions/precast'], ['Flooring', '/solutions/flooring'], ['Infrastructure', '/solutions/infra']] },
  { title: 'Company', links: [['About', '/about'], ['Join our ecosystem', '/ecosystem'], ['Contact', '/contact']] },
] as const;
export const INQUIRY_URL = 'https://hemisphere-one.com/contact-us/';
