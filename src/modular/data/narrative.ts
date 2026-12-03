/**
 * Copy for the pinned films. `at` is where a step becomes the active
 * caption (0–1 of the film's scroll), `pose` is the progress at which its
 * scene is settled (used for step buttons and reduced motion), and `cue` is
 * where its card crosses the reading line (defaults to `pose`).
 * Text is taken from the client's brief; edits are logged in
 * the project notes.
 */
import { scrollAt } from '../film/componentsClock';
import { FACTORY_STEPS as FS } from '../film/factoryTimeline';
import { HERO_CUTS } from '../film/heroTimeline';
import { INSTALL_STEPS as IS } from '../film/installTimeline';
import { filmStacks, footprints, shells } from './system';

export interface FilmStep {
  id: string;
  at: number;
  pose: number;
  cue?: number;
  kicker: string;
  title: string;
  body?: string;
  note?: string;
  link?: { label: string; href: string };
  tags?: string[];
  /** A small tag beside the kicker ("Coming soon"). */
  badge?: string;
  /** Caption theme while this step is active, when the scene behind it needs it. */
  theme?: 'light' | 'dark';
  /** The number over the caption while this step is on, where each step has its own (the hero's banners). */
  index?: string;
}

/* ---------- 01 Hero ---------- */

/**
 * The three kinds of building (client, 2026-10-09): the opening card shows
 * one of each, and each has a statement for a heading and a line of text.
 * `code` is the top menu's name for the line. Wording is the client's,
 * set right for print on 2026-11-07 (hyphens, no exclamation marks; notes V). `soon`: not on sale yet, and tagged so
 * wherever it is shown (the prefab building since 2026-10-10; the capsule
 * from 2026-10-09 until the developer took it off on 2026-11-09: "remove the
 * coming soon from the pod, have similar actions as like in mod").
 */
const SOON = 'Coming soon';
export const kinds = [
  {
    id: 'mod',
    code: 'MOD',
    word: 'Modular.',
    name: 'Modular house',
    line: 'Factory-made insulated concrete homes.',
    // CONFIRM: on-site installation time (notes B4).
    punch: 'Installed in one day.',
    href: '/modular/',
    soon: false,
  },
  {
    id: 'pod',
    code: 'POD',
    word: 'Capsule.',
    name: 'Capsule home',
    // The client's "Luxury spaceship pod." until 2026-11-07 (notes V).
    line: 'Luxury capsule living.',
    // CONFIRM: the capsule's shell is concrete (notes B8).
    punch: 'Enveloped in concrete.',
    href: '/capsule/',
    soon: false,
  },
  {
    id: 'fab',
    code: 'FAB',
    word: 'Prefab building.',
    name: 'Prefab building',
    // The client's "Comfort accommodation." until 2026-11-07, when the prefab became the G+2 precast-panel building (notes V).
    line: 'Schools, health centres and institutions.',
    // CONFIRM: construction time, and for what size of building (notes B9).
    punch: 'Built in days.',
    href: '/prefab/',
    soon: true,
  },
] as const;

const [MOD, POD, FAB] = kinds;

/*
 * `at` is the cut between the hero's sets itself (film/heroTimeline.ts):
 * the picture, the step's mark and the caption change in the same frame
 * (client, 2026-10-10: "a noticeable delay between the tab changing and its
 * text"; before, a caption came a ninth of a screen after its set). No
 * figures in the headings (client, 2026-10-09): the objects carry them (pod
 * lengths, the 36′ panel).
 */
/*
 * Three banners since 2026-11-07 (developer: the workforce housing banner
 * was deleted, and each banner is numbered, 01, 02, 03, in place of the
 * chapter's one number over all of them).
 */
export const heroSteps: FilmStep[] = [
  {
    id: 'farmhouse',
    at: 0,
    pose: 0,
    index: '01',
    kicker: MOD.code,
    title: `${MOD.name}.`,
    body: MOD.line,
    note: MOD.punch,
  },
  {
    id: 'capsule',
    at: HERO_CUTS[0],
    // Where the capsule's set settles: the same place in its stretch as among four sets.
    pose: 0.426,
    index: '02',
    theme: 'dark',
    kicker: POD.code,
    title: `${POD.name}.`,
    body: POD.line,
    note: POD.punch,
    link: { label: 'See the capsule home', href: POD.href },
  },
  {
    id: 'institutional',
    at: HERO_CUTS[1],
    pose: 1,
    index: '03',
    kicker: `${FAB.code} · Institutional`,
    badge: SOON,
    // Set as the other two are (developer, 2026-11-07: short, one line each); the brief's "Lean. Clean. Resilient." is its point (notes V).
    title: `${FAB.name}.`,
    body: 'Three floors of factory-made precast panels, set on site.',
    note: 'Lean. Clean. Resilient.',
    link: { label: 'See the prefab building', href: FAB.href },
  },
];

/**
 * The opening card on a phone or a tablet held upright (developer,
 * 2026-10-14: "the landing page shows that 3 building in that card option";
 * "scroll horizontal to view those three, and vertical to move hero
 * sections"): the three kinds as cards, one standing on the floor at a
 * time, swiped sideways; the four steps after the card are scrolled
 * through as on desktop. One card a kind: the menu's code and the kind's
 * name. The pictures are the real-time model's own, captured from the
 * phone's hero (public/images/cards; notes R).
 */
export const heroCards = kinds.map((k) => ({ src: `/modular/images/cards/kind-${k.id}.webp`, code: k.soon ? `${k.code} · Soon` : k.code, name: k.name }));

/* ---------- MOD page: its opening ---------- */

/**
 * The MOD page opens on the modular house (developer, 2026-11-07: "we start
 * with simply the modular home, then scrolling that it will get you the
 * background with different text ... show the build your own and enquire
 * now button"). The first screen is the house alone on the studio floor,
 * with the client's line for it; scrolling brings its land and sky in, and
 * the second screen's words say what the visitor can do with it. Only the
 * brief's facts: the two shells, the footprints, the foundation, the
 * configurator's estimate (notes V).
 */
export const modOpening = {
  kicker: `Hemisphere One · Modular`,
  line: ['Modular', 'house.'],
  sub: `${MOD.line} ${MOD.punch}`,
} as const;

export const modSteps: FilmStep[] = [
  {
    id: 'land',
    at: 0,
    pose: 0.5,
    kicker: 'On your land',
    title: 'Your home. Your land.',
    body: 'Finished in the factory, installed on a precast foundation. Design yours and get an instant estimate.',
  },
];

/* ---------- 02 How it works ---------- */

/*
 * Wording of 2.1 to 2.5 as the client set it on 2026-10-09 (notes J7); the
 * capitals are ours. `at` and `pose` follow film/systemTimeline.ts.
 */
const [VILLA, MIDRISE] = filmStacks;

export const systemSteps: FilmStep[] = [
  {
    id: 'shells',
    at: 0,
    pose: 0.1,
    cue: 0.04,
    kicker: '2.1 — Two core shells',
    title: 'Two standardized shells.',
    body: `${shells.A.name}: ${shells.A.label}. ${shells.B.name}: ${shells.B.label}. Every Hemisphere One home starts here.`,
  },
  {
    id: 'hook-cleat',
    at: 0.15,
    pose: 0.225,
    kicker: '2.2 — Lift & shift',
    title: 'Building as a product.',
    body: 'Fully finished modules, with complete freedom of design.',
  },
  {
    id: 'footprints',
    at: 0.3,
    pose: 0.48,
    kicker: '2.3 — Multiple footprints',
    title: 'One system. Six footprints.',
    body: `Shells join side by side: ${footprints.map((f) => f.sqft).join(' → ')} sq.ft.`,
  },
  {
    id: VILLA.id,
    at: 0.62,
    pose: 0.74,
    kicker: '2.4 — Multi-floor',
    // CONFIRM: "net zero" and "off-grid capability" (notes B10).
    title: 'Net zero.',
    body: 'A multi-family home, ready to run off-grid.',
  },
  {
    id: MIDRISE.id,
    at: 0.82,
    pose: 1,
    kicker: '2.5 — Up to five floors',
    title: 'Mid-rise apartment.',
    body: MIDRISE.description,
    note: `For ${MIDRISE.idealFor.charAt(0).toLowerCase()}${MIDRISE.idealFor.slice(1)}`,
  },
];

/* ---------- 03 Componentized building ---------- */

export const addOns = [
  'Deck platform',
  'Deck post',
  'Spandrel',
  'Handrail',
  'Steps',
  'Window / door shades',
  'Sloped roof option',
  'Roof solar arrays',
] as const;

/*
 * Wording as the client set it on 2026-10-09 (notes J9). "Add-ons" is the
 * brief's spelling; the client's capitals read "ADD-ON's".
 *
 * `at` and `pose` are places on the scroll, given as times on the film's
 * clock (film/componentsClock.ts): the opening has more scroll than its
 * share of the clock.
 */
export const componentSteps: FilmStep[] = [
  {
    id: 'overview',
    at: 0,
    // Settled once all three have come apart into their own parts (componentsTimeline, BURST.pose).
    pose: scrollAt(0.2),
    cue: 0.04,
    kicker: 'Kit of parts',
    title: 'Foundation. Module. Add-ons.',
    body: 'Built like a car: precise parts that fit together.',
  },
  {
    id: 'foundation',
    at: scrollAt(0.24),
    pose: scrollAt(0.4),
    kicker: '3.1 — Foundation',
    title: 'Foundation',
    // The jack pier is set when the add-ons are (developer, 2026-10-10), so two of the brief's three are shown here.
    body: 'Plug footings and L plinths carry the building. Jack piers, supplied with the add-ons, fine-tune the height.',
    tags: ['Plug footing', 'L plinth'],
  },
  {
    id: 'module',
    at: scrollAt(0.44),
    // Settled once the door and the glass are in (componentsTimeline, MODULE.fit).
    pose: scrollAt(0.735),
    kicker: '3.2 — Module',
    title: 'Insulated concrete shell',
    // CONFIRM: "eco-friendly" and the materials named (notes B11).
    body: 'Steel frame, 3D EPS insulation and micro concrete, in one strong, insulated shell.',
  },
  {
    id: 'addons',
    at: scrollAt(0.74),
    pose: 1,
    kicker: '3.3 — Add-ons',
    title: 'Add-ons',
    // "Optional" is the client's point of 2026-10-10: the deck, the steps and the roof are add-ons too, not standard parts.
    body: 'Deck, steps, sloped roof and more, chosen for each home. Deck posts and steps stand on jack piers.',
    tags: [...addOns],
  },
];

/** The three layers of the exploded view, and the three parts of the module: each call-out is a box in its own colour (film.css). */
export const componentCallouts = {
  layers: { foundation: 'Foundation', module: 'Module', addons: 'Add-ons' },
  parts: { frame: 'Structural frame', panels: 'Insulated panels', concrete: 'Micro concrete' },
  /** The small line over the name of an optional part, in the picture. */
  addOn: 'Add-on',
} as const;

/* ---------- 05 Your house (after the configurator) ---------- */

const revealRest: FilmStep[] = [
  {
    id: 'whole',
    at: 0.5,
    pose: 0.86,
    kicker: 'Factory-finished',
    title: 'Every shell leaves the factory finished.',
    // The client's sentence of 2026-10-09, with "casted with concrete" set right (notes E).
    body: 'Cast, painted, glazed and fitted with doors before it ships.',
  },
];

/**
 * Section 6, "3D tour" (client, 2026-10-09: "drag to check top, down, left,
 * right & centre"). The five views, in the order the scene knows them
 * (RevealScene, VIEWS): each is a button too, so a view the drag cannot
 * reach on a touch screen (up and down are the page's scroll there) is one
 * tap away.
 */
export const revealViews = {
  heading: '3D tour',
  hint: 'Drag to look around',
  keys: ['Top', 'Down', 'Left', 'Right', 'Centre'],
} as const;

/** The factory tour's title screen: it takes the whole screen after "your house", then opens onto the yard. */
export const factoryTitle = { kicker: 'Factory tour', line: ['See how Hemisphere One', 'builds it.'] } as const;

export const revealSteps: FilmStep[] = [
  { id: 'yours', at: 0, pose: 0.14, cue: 0.05, kicker: 'Your build', title: 'Your design, in 3D.', body: 'Exactly as you configured it.' },
  ...revealRest,
];

export const revealSample: FilmStep[] = [
  {
    id: 'yours',
    at: 0,
    pose: 0.14,
    cue: 0.05,
    kicker: 'Sample build',
    title: 'This could be your house.',
    body: 'Design your own above to see it here.',
    link: { label: 'Open the configurator', href: '#configure' },
  },
  ...revealRest,
];

/* ---------- 07 The factory ---------- */

/*
 * The order and the names are the client's (2026-10-10): the line begins
 * with the structural frame, "Structural frame – core shell", and the
 * shell is finished in the bay it is made in. `at` and `pose` are the
 * film's own (film/factoryTimeline.ts). Before, the brief's seven stations
 * began at the gates.
 */
export const factorySteps: FilmStep[] = [
  {
    id: 'frame',
    ...FS.frame,
    kicker: 'Station 1',
    title: 'Structural frame – core shell',
    body: 'Adjustable piers set the level. The steel frame goes up: floor ring, corner columns, top ring and four lifting hooks.',
  },
  {
    id: 'panels',
    ...FS.panels,
    kicker: 'Station 2',
    title: 'Insulation panels',
    body: 'Panels go into the frame: floor, walls with their openings, then the roof.',
  },
  {
    id: 'formwork',
    ...FS.formwork,
    kicker: 'Station 3',
    title: 'Formwork installation',
    body: 'Green JET Formwork boards close around the panels and lock in place.',
  },
  {
    id: 'concreting',
    ...FS.concreting,
    kicker: 'Station 4',
    title: 'Concreting cycle',
    body: 'Concrete is pumped between the boards and the panels, and over the roof. The inside stays clear.',
  },
  {
    id: 'deshutter',
    ...FS.deshutter,
    kicker: 'Station 5',
    title: 'De-shuttering',
    body: 'The boards come off, revealing smooth concrete and clean openings.',
  },
  {
    id: 'joinery',
    ...FS.joinery,
    kicker: 'Station 6',
    title: 'Doors and windows',
    body: 'Doors fitted. Glass set.',
  },
  {
    id: 'spray',
    ...FS.spray,
    kicker: 'Station 7',
    title: 'Spray finish',
    body: 'A precision spray finish, in the same bay.',
  },
  {
    id: 'dispatch',
    ...FS.dispatch,
    kicker: 'Dispatch',
    title: 'Craned onto the truck',
    body: 'A mobile crane lifts the shell by its four hooks onto the trailer. Next stop: your site.',
  },
];

/**
 * On a phone or a tablet held upright the factory is a station at a time,
 * chosen with cards (developer, 2026-10-14: "in mobile who wants to view
 * such a long process?? ... use card options"; Film, `pick`). Each card is
 * a station's number and title; its picture is the bay at that station,
 * captured from the real-time model (public/images/cards; notes R).
 */
export const factoryCards = factorySteps.map((s, i) => ({ src: `/modular/images/cards/factory-${s.id}.webp`, code: String(i + 1).padStart(2, '0'), name: s.title.replace(' – core shell', '') }));

/* ---------- 08 Delivery: on the road ---------- */

/** One shot, one caption. `pose` is the frame a visitor with reduced motion is shown: the truck near, seen from the front and the side. */
export const transitSteps: FilmStep[] = [
  {
    id: 'road',
    at: 0,
    pose: 0.4,
    kicker: 'On the road',
    title: 'On its way to your site.',
    body: 'The finished shell leaves the yard, ready to be lifted into place.',
  },
];

/* ---------- 08 Installation (after delivery) ---------- */

/**
 * The installation film's captions, in the order the client set out on
 * 2026-10-10: the truck arrives with one shell; it is placed on the
 * foundation ("Placed on the foundation" is the client's wording, in place
 * of "Lifted onto the piers"); the rest comes together by itself; the
 * lights come on last. Where each begins is the film's own
 * (film/installTimeline.ts). `shells`: how many the build has.
 */
/**
 * "On site" (client, 2026-10-11: the site preparation and the installation
 * as one continuous film). The first caption is what the separate section
 * "Ready before the shells arrive" said; `plinth`: the build's foundation
 * has L plinths between its footings. `piers`: its deck has posts, or it
 * has steps: the film sets a jack pier under each (client, 2026-10-11), and
 * the caption says so in the words of 3.3.
 */
export function installSteps(shells: number, sample: boolean, plinth = true, piers = false): FilmStep[] {
  const landed = sample ? 'Deck, posts, spandrel, handrail, steps and shades go on.' : 'Your add-ons go on.';
  const addOns = piers ? `${landed} Deck posts and steps stand on jack piers.` : landed;
  return [
    {
      id: 'prep',
      ...IS.prep,
      kicker: 'Site preparation',
      title: 'Ready before the shell arrives.',
      body: plinth
        ? 'While the shell is in the factory, the plot is marked out, plug footings go in and L plinths are laid.'
        : 'While the shell is in the factory, the plot is marked out and a plug footing goes in at every corner.',
    },
    {
      id: 'arrive',
      ...IS.arrive,
      kicker: 'Installation',
      title: 'Delivered to the plot.',
      body: 'The finished shell arrives beside its waiting foundation.',
    },
    {
      id: 'place',
      ...IS.place,
      kicker: 'Placement',
      title: 'Placed on the foundation.',
      body: 'A mobile crane lifts it by its four hooks onto its footings.',
    },
    {
      id: 'assemble',
      ...IS.assemble,
      kicker: 'Assembly',
      title: shells > 1 ? 'The rest follows.' : 'Finished with the add-ons.',
      body: shells > 1 ? `Shell by shell, the building comes together. ${addOns}` : addOns,
    },
    {
      id: 'home',
      ...IS.home,
      kicker: 'Handover',
      title: sample ? 'The house, on its site.' : 'Your house, on its site.',
      body: 'The lights come on as the last piece goes in.',
    },
  ];
}
