/**
 * One set per building type for the hero, each a real place at its own
 * hour: the farmhouse in a meadow at sunset, capsule pods at the edge of a
 * wood at blue hour, workforce housing on a site yard in the morning, the
 * institutional block on a paved forecourt by day. Reused on the sub-pages.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type Ref } from 'react';
import type { Group, Material, Mesh, PointLight } from 'three';
import { deckFinishes, shellFinishes, trimFinishes } from '../../data/build';
import type { CameraKey } from '../../film/timeline';
import { clearing } from './atmosphere';
import { Paving } from './env';
import { ease, win } from '../../film/timeline';
import { Pad, padGeometry, type BuildingProps } from './buildings';
import { Refined } from './refined';
import { PrefabBuilding } from './prefab';
import { UNIT_BOX, merge } from './geometry';
import { Pod, podLabelId, type PodTrack } from './pod';
import { POD, POD_DEFAULT, POD_LENGTHS } from './podPlan';
import { Flowers, Fence, Grass, Ground, LAND, TreeLine, Woodland, along, strip, settled, type Eye, type FieldPatch, type LandPalette, type Rect, type TreeSpot } from './landscape';
import type { Look, LookName } from './looks';
import { mat } from './materials';
import { HOME_FOOTPRINT, HOME_LAMP, HOME_LANDING, HOME_STEP_FOOT, ModelHome } from './modelhome';
import { FARM_YAW } from './row';

/** The hero's sets. The workforce set ('work') went with its banner on 2026-11-07. */
export type SetName = 'farm' | 'pods' | 'campus';

export interface SetInfo {
  look: LookName;
  /** Camera at the start and end of the set's time on screen. */
  from: Omit<CameraKey, 'p'>;
  to: Omit<CameraKey, 'p'>;
  shadow: number;
}

export const SETS: Record<SetName, SetInfo> = {
  farm: {
    look: 'sunset',
    from: { pos: [11.2, 2.1, 23.5], look: [0.5, 2.6, 0.6] },
    to: { pos: [8.1, 1.94, 19.7], look: [0.75, 2.46, 0.6] },
    shadow: 26,
  },
  /*
   * The pod (since 2026-11-09 one, in the length chosen; 10 m first) seen
   * from near eye level and near enough to read at its real size (client,
   * 2026-10-11: "too small, like toy houses"): its front with the door, and
   * its head end, glazed round its cut corners, turned a little to the
   * camera as it comes round. The hero puts its target three quarters
   * across (focus), clear of the caption.
   */
  pods: {
    look: 'blueHour',
    from: { pos: [-4.6, 1.85, 22.6], look: [0.5, 1.55, 0] },
    to: { pos: [-9.6, 1.9, 21.0], look: [0.2, 1.5, 0] },
    shadow: 26,
  },
  /*
   * The prefab building (2026-11-07) from its front and its left end, where
   * its galleries and its staircase are; the crane works from behind it.
   */
  campus: {
    look: 'day',
    from: { pos: [-46, 3.4, 70], look: [0, 5, 1] },
    to: { pos: [-36, 2.9, 66], look: [1.5, 4.8, 1] },
    shadow: 46,
  },
};

/**
 * Where each set's camera stands on plan, start to end of its move. Grass
 * and trees keep full detail near it and thin out with distance. A narrow
 * screen only ever pulls the camera farther back along the same line.
 */
const eyeOf = (s: SetInfo): Eye => [0, 0.5, 1].map((u) => [s.from.pos[0] + (s.to.pos[0] - s.from.pos[0]) * u, s.from.pos[2] + (s.to.pos[2] - s.from.pos[2]) * u] as const);
const EYE: Record<SetName, Eye> = { farm: eyeOf(SETS.farm), pods: eyeOf(SETS.pods), campus: eyeOf(SETS.campus) };

/**
 * A warm lamp: one point light per set, so the light count never changes
 * between sets. `getOn` 0–1: brought up by the scene, for a house that is
 * put together in view; its light and its fitting are dark until then.
 */
function Lamp({ at, intensity, color = '#ffc98a', distance = 9, getOn }: { at: [number, number, number]; intensity: number; color?: string; distance?: number; getOn?: () => number }) {
  const light = useRef<PointLight>(null);
  const bulb = useRef<Mesh>(null);
  const glow = useMemo(() => (getOn ? mat.lamp.clone() : null), [getOn]);
  useEffect(() => () => glow?.dispose(), [glow]);
  useFrame(() => {
    if (!getOn || !glow) return;
    const v = getOn();
    if (light.current) light.current.intensity = intensity * v;
    glow.emissiveIntensity = mat.lamp.emissiveIntensity * v;
    if (bulb.current) bulb.current.visible = v > 0.004;
  });
  return (
    <group position={at}>
      <pointLight ref={light} intensity={getOn ? 0 : intensity} color={color} distance={distance} decay={2} />
      {intensity > 0 && (
        <mesh ref={bulb} material={glow ?? mat.lamp} visible={!getOn}>
          <boxGeometry args={[0.12, 0.18, 0.08]} />
        </mesh>
      )}
    </group>
  );
}

/** The path's stones and the backfill are land: copies of the kit's materials that keep inside a clearing (atmosphere.ts). */
const landMats = new Map<string, Material>();
function landMat(name: 'paving' | 'gravel') {
  let m = landMats.get(name);
  if (!m) landMats.set(name, (m = clearing(mat[name].clone())));
  return m;
}

/** Flat stepping stones along a polyline, as one mesh. */
function Stones({ pts, every = 0.85, size = 0.62 }: { pts: [number, number][]; every?: number; size?: number }) {
  const geo = useMemo(() => {
    const stones = [];
    let i = 0;
    for (let s = 0; s < pts.length - 1; s++) {
      const [x0, z0] = pts[s];
      const [x1, z1] = pts[s + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / every));
      for (let k = 0; k < n; k++, i++) {
        const g = padGeometry(size * (0.9 + ((i * 37) % 10) / 40), size * 0.72, 0.18, 0.07).clone();
        g.rotateY((s * 7 + k) * 0.7);
        g.translate(x0 + ((x1 - x0) * k) / n, 0, z0 + ((z1 - z0) * k) / n);
        stones.push(g);
      }
    }
    return merge(stones);
  }, [pts, every, size]);
  useLayoutEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={landMat('paving')} receiveShadow />;
}

/** Gravel patches where footing pits were backfilled, as one mesh. */
function Pits({ at, size = 1.5 }: { at: [number, number][]; size?: number }) {
  const geo = useMemo(
    () =>
      merge(
        at.map(([x, z]) => {
          const g = padGeometry(size, size, 0.22, 0.05).clone();
          g.translate(x, -0.012, z);
          return g;
        }),
      ),
    [at, size],
  );
  useLayoutEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={landMat('gravel')} receiveShadow />;
}

/* ------------------------------------------------------------------ */
/* Farmhouse at sunset                                                 */
/* ------------------------------------------------------------------ */

/*
 * The house is the client's single-shell model (modelhome.tsx, notes H8),
 * in the hero only. Finishes are ours: the client left the colours open.
 */
const HOME_FINISH = { shell: shellFinishes[1].hex, deck: deckFinishes[2].hex, trim: trimFinishes[0].hex };

const FARM_FLAT = 46;
const FARM_HILLS = 18;
const FARM_FIELDS: FieldPatch[] = [
  { x: -70, z: -95, w: 120, d: 60, angle: 0.12, colors: ['#b39a4f', '#a58e48', '#9a8a4a'], strip: 7 },
  { x: 60, z: -110, w: 110, d: 56, angle: -0.08, colors: ['#7d8040', '#86884a'], strip: 9 },
  { x: -140, z: -40, w: 70, d: 90, angle: 0.3, colors: ['#8a6f4a', '#7d6443'], strip: 5 },
  { x: 110, z: -40, w: 70, d: 60, angle: -0.2, colors: ['#a99652', '#b5a05a'], strip: 8 },
];
const FARM_HEDGE_TREES: TreeSpot[] = along(
  [
    [-130, -64, -10, -50, 16],
    [0, -82, 115, -80, 16],
    [-126, -127, -14, -112, 12],
    [-176, -2, -104, -86, 10],
  ],
  [0.45, 0.85],
  77,
);
const FARM_TREES: TreeSpot[] = [
  { x: -3.5, z: -15, s: 0.95, variant: 1 },
  { x: 7, z: -13, s: 1.05, variant: 2 },
  { x: 15, z: -6, s: 0.9, variant: 0 },
  { x: 24, z: -16, s: 1.15, variant: 1 },
  { x: 31, z: 1, s: 0.85, variant: 2 },
  { x: 12, z: -28, s: 1.2, variant: 0 },
  { x: 40, z: -22, s: 1.1, variant: 2 },
  { x: -10, z: -42, s: 1.0, variant: 1 },
];
const FARM_SHRUBS: TreeSpot[] = [
  { x: -6.8, z: 1.6, s: 0.22, variant: 0 },
  { x: -6.2, z: -2.4, s: 0.26, variant: 1 },
  { x: 6.6, z: 2.4, s: 0.2, variant: 2 },
  { x: 5.9, z: -3.1, s: 0.24, variant: 0 },
];
// Tree lines behind and right of the house only: the sun's side of the horizon stays clean.
const FARM_LINES: [number, number, number, number, number][] = [
  [-60, -260, 300, -240, 90],
  [260, -120, 360, 160, 42],
  [60, -420, 380, -380, 50],
];
// One woodland for the set: the trees by the house, the hedgerows and the shrubs at the deck.
const FARM_WOOD: TreeSpot[] = [...settled(FARM_TREES), ...FARM_HEDGE_TREES, ...settled(FARM_SHRUBS)];
/*
 * The house stands a little turned towards the low sun (client, 2026-10-07;
 * FARM_YAW, row.ts), so its steps point out into the meadow and the path
 * has to come round to them. Everything that belongs to the house turns
 * with it.
 */
const YAW_COS = Math.cos(FARM_YAW);
const YAW_SIN = Math.sin(FARM_YAW);
/** A point on the house's own plan, as it lies in the set. */
const turned = (x: number, z: number): [number, number] => [x * YAW_COS + z * YAW_SIN, -x * YAW_SIN + z * YAW_COS];

/** Stepping stones from the foot of the steps, out and round to where the camera stands. */
const FARM_PATH: [number, number][] = [
  turned(HOME_STEP_FOOT[0], HOME_STEP_FOOT[1] + 0.5),
  turned(HOME_STEP_FOOT[0] + 0.1, HOME_STEP_FOOT[1] + 2.4),
  [0.9, 8.4],
  [1.6, 10.6],
  [3.0, 12.6],
  [4.9, 14.5],
  [6.9, 16.4],
  [8.6, 18.6],
  [10.2, 21.4],
];
// The meadow runs up to the walls, as the lawn does in the client's model, and stands back from the path.
const FARM_EXCLUDE: Rect[] = [
  { x0: HOME_FOOTPRINT.x0 - 0.45, z0: HOME_FOOTPRINT.z0 - 0.45, x1: HOME_FOOTPRINT.x1 + 0.45, z1: HOME_FOOTPRINT.z1 + 0.3, turn: FARM_YAW },
  { x0: HOME_LANDING.x0 - 0.3, z0: HOME_LANDING.z0, x1: HOME_LANDING.x1 + 0.3, z1: HOME_LANDING.z1 + 0.35, turn: FARM_YAW },
  ...strip(FARM_PATH, 1.15),
];
/** Backfilled pits round the four footings. */
const FARM_PITS: [number, number][] = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [sx * (HOME_FOOTPRINT.x1 - 0.28), sz * (HOME_FOOTPRINT.z1 - 0.28)] as [number, number]));

/** land: a ref to the group that holds everything but the house, for the scene to hide until it is wanted. house: the house's own. */
export function FarmSet({ getA, getLit, look, land, house }: Omit<BuildingProps, 'x'> & { land?: Ref<Group>; house?: Ref<Group> }) {
  const palette = LAND.gold;
  return (
    <group>
      <group ref={land}>
        <Landscape
          palette={palette}
          flat={FARM_FLAT}
          hills={FARM_HILLS}
          seed={4}
          trees={FARM_WOOD}
          lines={FARM_LINES}
          fields={FARM_FIELDS}
          grass={{ center: [5, 13], radius: [27, 17], count: 10000, exclude: FARM_EXCLUDE, height: 0.62, flowers: true }}
          eye={EYE.farm}
        />
        <Fence
          pts={[
            [36, 20],
            [44, -6],
            [40, -34],
          ]}
          flat={FARM_FLAT}
          hills={FARM_HILLS}
        />
        <Stones pts={FARM_PATH} />
        <group rotation-y={FARM_YAW}>
          <Pits at={FARM_PITS} />
        </group>
      </group>
      <group rotation-y={FARM_YAW} ref={house}>
        <ModelHome getA={getA} getLit={getLit} look={look} shellHex={HOME_FINISH.shell} deckHex={HOME_FINISH.deck} trimHex={HOME_FINISH.trim} />
        {/* A soft porch light: the door and its sidelights stay readable under it. It comes on with the windows. */}
        <Lamp at={HOME_LAMP} intensity={(look.lamps ?? 0) * 0.55} distance={6} getOn={getLit} />
      </group>
    </group>
  );
}

/**
 * The farmhouse set's house alone, with its porch light, turned as it
 * stands there: no meadow, no path, nothing of its land is built. For the
 * phone's hero (HeroMobileScene), where it stands on the polished floor.
 */
export function HouseAlone({ getLit, look, house }: { getLit?: () => number; look: Look; house?: Ref<Group> }) {
  return (
    <group rotation-y={FARM_YAW} ref={house}>
      <ModelHome getA={whole} getLit={getLit} look={look} shellHex={HOME_FINISH.shell} deckHex={HOME_FINISH.deck} trimHex={HOME_FINISH.trim} />
      <Lamp at={HOME_LAMP} intensity={(look.lamps ?? 0) * 0.55} distance={6} getOn={getLit} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* The opening card: the other two of the three kinds of building      */
/* ------------------------------------------------------------------ */

/** A building drawn finished: on the opening card each of the three is moved as one, never put together. */
const whole = () => 1;

/**
 * The capsule home and the prefab block that stand behind the house while
 * the opening card is up, each drawn whole. The scene brings each up out of
 * the floor on load and takes it back down as the page scrolls on
 * (HeroScene, `raise`). Where each stands is the row's (row.ts), for the
 * screen it is seen on (rowfit.ts): the scene sets the two groups in place
 * when that is known and again when the screen changes, so neither is built
 * twice. `capsule`, `prefab`: refs to those two groups.
 */
export function Lineup({
  getCapsuleLit,
  getPrefabLit,
  look,
  hold,
  capsule,
  prefab,
  podLength,
  bays,
}: {
  /** 0–1: each one's lights, on once it stands. */
  getCapsuleLit?: () => number;
  getPrefabLit?: () => number;
  look: Look;
  hold?: Ref<Group>;
  capsule: Ref<Group>;
  prefab: Ref<Group>;
  /** The pod's length on the card, in metres (kit/row.ts). */
  podLength: number;
  bays: number;
}) {
  return (
    <group ref={hold}>
      <group ref={capsule}>
        <Pod length={podLength} getLit={getCapsuleLit} look={look} />
      </group>
      {/* The prefab building, whole, `bays` panels long (prefabPlan.ts, PREFAB_ROW_BAYS). */}
      <group ref={prefab}>
        <PrefabBuilding getA={whole} getLit={getPrefabLit} look={look} bays={bays} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Shared landscape                                                    */
/* ------------------------------------------------------------------ */

function Landscape({
  palette,
  flat,
  hills,
  seed,
  trees,
  lines,
  fields,
  grass,
  eye,
}: {
  palette: LandPalette;
  flat: number;
  hills: number;
  seed: number;
  trees: TreeSpot[];
  lines: [number, number, number, number, number][];
  fields?: FieldPatch[];
  grass?: { center: [number, number]; radius: [number, number]; count: number; exclude: Rect[]; height?: number; flowers?: boolean };
  eye: Eye;
}) {
  return (
    <>
      <Ground palette={palette} flat={flat} hills={hills} seed={seed} fields={fields} />
      <Woodland spots={trees} palette={palette} flat={flat} hills={hills} eye={eye} />
      <TreeLine lines={lines} palette={palette} flat={flat} hills={hills} seed={seed + 30} />
      {grass && (
        <>
          <Grass palette={palette} center={grass.center} radius={grass.radius} count={grass.count} exclude={grass.exclude} height={grass.height} flat={flat} hills={hills} seed={seed + 7} eye={eye} />
          {grass.flowers && <Flowers palette={palette} center={grass.center} radius={grass.radius} count={Math.round(grass.count / 30)} exclude={grass.exclude} flat={flat} hills={hills} seed={seed + 9} />}
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Capsule pods at blue hour                                           */
/* ------------------------------------------------------------------ */

// A low wood edge well behind the pod: silhouettes against the twilight, below the headline.
const POD_TREES: TreeSpot[] = along(
  [
    [-60, -34, 60, -40, 26],
    [-40, -52, 70, -58, 18],
  ],
  [0.6, 0.95],
  41,
);
const POD_LINES: [number, number, number, number, number][] = [
  [-300, -150, 300, -210, 110],
  [-340, -40, -260, 180, 40],
];
/** The dimension line runs along the ground in front of the steps. */
const POD_DIM_Z = POD.W / 2 + 1.55;

/**
 * The pod's land at blue hour: the meadow and the wood edge, a gravel bed
 * under the pod, kept back from where its longest length stands. `land`: a
 * ref to it, for a scene to grow it from under the pod (the POD page). Its
 * gravel keeps inside a clearing, as all land does (atmosphere.ts).
 */
export function PodLand({ land }: { land?: Ref<Group> }) {
  const half = POD_LENGTHS[POD_LENGTHS.length - 1] / 2;
  return (
    <group ref={land}>
      <Landscape
        palette={LAND.dusk}
        flat={40}
        hills={22}
        seed={12}
        trees={POD_TREES}
        lines={POD_LINES}
        grass={{ center: [2, 12], radius: [32, 17], count: 6500, exclude: [{ x0: -half - 1.6, z0: -POD.W / 2 - 1.2, x1: half + 1.6, z1: POD_DIM_Z + 0.9 }], height: 0.5 }}
        eye={EYE.pods}
      />
      <Pad w={2 * half + 2.6} d={POD.W + 3.4} r={0.35} y={-0.02} z={0.5} material={landMat('gravel')} thickness={0.06} />
    </group>
  );
}

/**
 * The hero's second banner (developer, 2026-11-09: one pod, the other two
 * lengths to choose, 10 m first): the pod on its land at blue hour, set
 * down on its feet as the set arrives, its lights on once it stands, its
 * length drawn on the ground in front of it. It follows the visitor's
 * choice of length (film/podChoice.ts). The pod is in the refined
 * finishes, as the house is on the opening card (developer, 2026-11-09:
 * "use the same level of detailing texture, render method"); its land is
 * not. `track`: where the scene reads its length (its camera, podReach).
 */
export function PodSet({ getA, label, getShow, look, track: given }: Omit<BuildingProps, 'x'> & { track?: PodTrack }) {
  const dim = useRef<Group>(null);
  const own = useMemo<PodTrack>(() => ({ length: POD_DEFAULT, settled: POD_DEFAULT }), []);
  const track = given ?? own;
  const drop = useMemo(() => () => win(getA(), 0, 0.85, ease.linear), [getA]);
  const lit = useMemo(() => () => win(getA(), 0.86, 0.97, ease.inOut), [getA]);
  useFrame(() => {
    const d = win(getA(), 0.8, 1, ease.out);
    if (dim.current) dim.current.scale.set(Math.max(0.0001, d * track.length), 1, 1);
    const still = Math.abs(track.length - track.settled) < 0.01 ? 1 : 0;
    const show = d * still * (getShow?.() ?? 1);
    if (label) for (const l of POD_LENGTHS) label(podLabelId(l), 0, 0.02, POD_DIM_Z, l === Math.round(track.settled) ? show : 0);
  });
  return (
    <group>
      <PodLand />
      <Refined.Provider value>
        <Pod follow look={look} getDrop={drop} getLit={lit} track={track} lamp={(look.lamps ?? 0) * 1.6} />
      </Refined.Provider>
      {/* Only ever seen at blue hour, a dark picture: the dimension line takes the dark ground's accent. */}
      <group ref={dim} position={[0, 0.05, POD_DIM_Z]}>
        <mesh geometry={UNIT_BOX} material={mat.accentInk} scale={[1, 0.025, 0.025]} />
        <mesh geometry={UNIT_BOX} material={mat.accentInk} scale={[0.0025, 0.025, 0.36]} position-x={-0.5} />
        <mesh geometry={UNIT_BOX} material={mat.accentInk} scale={[0.0025, 0.025, 0.36]} position-x={0.5} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Institutional, by day                                               */
/* ------------------------------------------------------------------ */

const CAMPUS_TREES: TreeSpot[] = [
  // Beside the building's right end only: a row in front hid its facade, and on the left they stood behind the caption (2026-11-07).
  ...[34, 42].map((x, i) => ({ x, z: 15, s: 0.95, variant: i % 3 })),
  { x: 34, z: -12, s: 1.25, variant: 2 },
  { x: -8, z: -24, s: 1.3, variant: 0 },
  { x: 14, z: -26, s: 1.2, variant: 1 },
];
const CAMPUS_LINES: [number, number, number, number, number][] = [
  [-360, -200, 340, -240, 110],
  [-380, -80, -320, 220, 40],
  [320, -120, 400, 200, 40],
];

/**
 * The prefab building by day, on its paving (developer, 2026-11-07: the G+2
 * precast-panel building replaces the institutional block and the G+1 one).
 * `crane`: it goes up as `getA` runs, each wall panel lifted into place by
 * the mobile crane (the hero's third banner); without it, as it is given
 * (the FAB page: whole).
 */
export function CampusSet({ getA, look, crane = true }: Omit<BuildingProps, 'x'> & { crane?: boolean }) {
  const palette = LAND.day;
  return (
    <group>
      <Landscape
        palette={palette}
        flat={60}
        hills={34}
        seed={33}
        trees={CAMPUS_TREES}
        lines={CAMPUS_LINES}
        eye={EYE.campus}
      />
      <Paving w={52} d={28} tile={2} y={0.012} material={mat.paving} line="#3b3e43" lineOpacity={0.09} />
      <group position-y={0.02}>
        <PrefabBuilding getA={getA} look={look} bays={3} crane={crane} />
      </group>
      <Lamp at={[0, 3, 7]} intensity={0} />
    </group>
  );
}
