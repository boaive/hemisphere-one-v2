import { RTARIUM_HREF } from '../nav';

/**
 * The solutions, as hemisphere-one.com/solutions and its sub-pages give them (read 2026-12-03), set in this site's
 * voice. Photographs are the old site's own (public/solutions, converted to webp). Modular has its own page; Infra has
 * no published detail yet.
 */
export type Stat = { value: string; label: string };
export type Block = {
  title: string;
  image?: string;
  text?: string;
  points?: { title: string; text?: string }[];
  list?: string[];
  stats?: Stat[];
  specs?: [string, string][];
  /** a side-by-side: Hemisphere One against the conventional way */
  compare?: { us: string; them: string; rows: [string, string, string][] } | { us: string; them: string; lists: [string[], string[]] };
  uses?: { label: string; href: string }[];
};
export type Solution = {
  id: string;
  /** the key figures shown under the solution on the overview */
  facts?: Stat[];
  name: string;
  line: string;
  about: string;
  image: string;
  href: string;
  parts?: string[];
  blocks?: Block[];
};

export const SOLUTIONS: Solution[] = [
  {
    facts: [{ value: '2', label: 'standard shells' }, { value: '300–800', label: 'sq.ft footprints' }, { value: 'G+4', label: 'up to five floors' }, { value: '8', label: 'add-ons' }],
    id: 'modular', name: 'Modular', href: '/modular/', image: '/modular/images/range/kind-mod.webp',
    line: 'Factory-made modular houses.',
    about: 'Insulated precast concrete homes built from two standard shells, made in the factory, carried to site and set on their foundation.',
    parts: ['Two standard shells', 'Up to G+4', 'Eight add-ons'],
  },
  {
    facts: [{ value: '3–9 m', label: 'partition walls cast in a single pour' }, { value: '500 m', label: 'of boundary wall a month' }, { value: '0.30–0.45', label: 'U-value, W/m²·K, external thermal wall' }, { value: '300+', label: 'reuses of the formwork' }],
    id: 'walling', name: 'Walling', href: '/solutions/walling', image: '/solutions/partition-wall.webp',
    line: 'Smart walling for precision, speed and structural reliability.',
    about: 'Monolithic reinforced concrete walls cast in reusable modular formwork, with services cast in: partitions, boundary walls, insulated external walls and retaining walls.',
    parts: ['Partition wall', 'Rapid boundary wall', 'External thermal wall', 'Retainer wall'],
    blocks: [
      {
        title: 'Partition wall', image: '/solutions/walling-interior.webp',
        points: [
          { title: '3–9 m in a single pour', text: 'No lift joints: better structural continuity, and faster on site.' },
          { title: 'Code compliant', text: 'Mullions and bond beams engineered within the wall thickness.' },
          { title: 'Services cast in', text: 'Electrical and plumbing lines cast into the wall: no chasing, no plastering.' },
          { title: 'Fewer trades', text: 'Wall, finish and services in one construction activity, with less site coordination.' },
        ],
        list: ['No plastering', 'High-speed construction'],
      },
      {
        title: 'Rapid boundary wall', image: '/solutions/boundary-wall.webp',
        text: 'Faster delivery, fewer people, fewer stages, and a much lower carbon footprint.',
        specs: [['System stack', 'H1-561 PRO / H1-561 ECO'], ['Formwork', '600 m²'], ['Team', '14 people']],
        list: ['Predictable, repeatable output', 'Monolithic reinforced concrete structure', 'Full RC-grade wall performance', 'Parallel construction process', 'Adaptable foundations: pile, strip or isolated', 'Scales by adding stacks'],
        uses: [{ label: 'H1-561 Series', href: '/h1-561-series' }, { label: 'JET Formwork', href: '/jet-formwork' }],
      },
      {
        title: 'External thermal wall', image: '/solutions/thermal-wall.webp',
        text: 'Thermally insulated exterior walls from the same construction stack: a monolithic reinforced concrete wall with a continuous insulation core, engineered for the high temperatures and solar load of the GCC.',
        specs: [
          ['U-value', '0.30–0.45 W/m²·K, within most UAE, KSA and GCC energy codes for external walls'],
          ['R-value', '2.2–3.3 m²·K/W'],
          ['Wall thickness', '160–200 mm'],
          ['Thermal bridging', 'Minimal, with a continuous insulation core'],
          ['Thermal mass', 'High: steadier indoor temperatures, better energy efficiency'],
        ],
      },
      {
        title: 'Retainer wall', image: '/solutions/retainer-wall.webp',
        compare: {
          us: 'With Hemisphere One', them: 'The usual challenges',
          lists: [
            ['No carpentry, no nailing', 'Gang-formed modular system', '300+ reuses of the formwork', 'Easy forming and reforming', 'SCC-grade concrete with an excellent surface finish', 'Predictable output and timelines'],
            ['Extensive carpentry for the uneven profiles of raft and wall', 'High wastage of shuttering ply: at most 6 uses', 'Laborious nailing and timber support', 'High disposal, loading and transport costs', 'Dependence on ready-mix, with its coordination and delays', 'Productivity lost to reforming and adjustments'],
          ],
        },
      },
    ],
  },
  {
    facts: [{ value: 'Up to 60%', label: 'lighter than conventional precast' }, { value: '3 × 4 m', label: 'panels, up to 3 m high and 4 m long' }, { value: 'Footing or pile', label: 'foundation, to suit the site' }],
    id: 'precast', name: 'Precast', href: '/solutions/precast', image: '/solutions/precast-boundary.webp',
    line: 'A lighter precast boundary wall.',
    about: 'Precast boundary wall panels made on a mobile or site-based setup, on a footing or pile foundation, without fixed moulds or a large factory.',
    parts: ['Precast boundary wall'],
    blocks: [
      {
        title: 'Precast boundary wall', image: '/solutions/precast-panel.webp',
        text: 'Panels cast close to where they stand, light enough to handle simply and free of the limits of a fixed mould.',
        compare: {
          us: 'Hemisphere One', them: 'Conventional precast',
          rows: [
            ['Foundation', 'Adaptable: footing or pile', 'Fixed, conventional'],
            ['Weight', 'A third to 60% lighter', '2.4 t for a 100 mm panel'],
            ['Profile', 'Design freedom', 'Fixed mould liner'],
            ['Sizes', 'Up to 3 m high and 4 m long', 'Limited by the mould'],
            ['Set-up', 'Mobile or site-based', 'A large factory'],
            ['Cost', 'Optimised and competitive', 'Highest in the market'],
          ],
        },
      },
    ],
  },
  {
    facts: [{ value: '50%', label: 'thinner slab' }, { value: '70%', label: 'less concrete' }, { value: '80%', label: 'more tensile and impact strength' }, { value: '20 mm', label: 'typical screed, against 30–50 mm' }],
    id: 'flooring', name: 'Flooring', href: '/solutions/flooring', image: '/solutions/industrial-flooring.webp',
    line: 'Industrial flooring and top screed, reinforced with RTARIUM.',
    about: 'Industrial floors and self-levelling, pumpable top screeds built on RTARIUM basalt reinforcement.',
    parts: ['Industrial flooring', 'Top screed'],
    blocks: [
      {
        title: 'Industrial flooring', image: '/solutions/industrial-flooring.webp',
        stats: [{ value: '−30%', label: 'compression requirement' }, { value: '−50%', label: 'slab thickness' }, { value: '−70%', label: 'concrete' }, { value: '+80%', label: 'tensile and impact strength' }],
        uses: [{ label: 'RTARIUM™', href: RTARIUM_HREF }],
      },
      {
        title: 'Top screed', image: '/solutions/top-screed.webp',
        list: ['Self-levelling', 'Pumpable', 'Fast setting', 'Good bonding', 'Lightweight'],
      },
    ],
  },
  {
    id: 'infra', name: 'Infrastructure', href: '/solutions/infra', image: '/solutions/walling-site.webp',
    line: 'Systems for infrastructure work.',
    about: 'Infrastructure solutions are being prepared. Tell us about your project and our engineers will recommend the right system.',
  },
];

export const solutionAt = (path: string) => SOLUTIONS.find((s) => s.href !== '/modular/' && path.replace(/\/$/, '') === s.href);
