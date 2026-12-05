import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import {
  FOUNDATION_HEIGHTS,
  MAX_FLOORS,
  PLOT_LIMITS,
  addOnIds,
  addOnInfo,
  deckDetails,
  deckFinishes,
  finishNote,
  foundationTypes,
  manualKinds,
  presets,
  shellFinishes,
  trimFinishes,
  type DeckSide,
  type ManualAddOn,
  type ManualKind,
  type Turn,
  type UnitSpec,
} from '../../data/build';
import { CELL, check, describe, floorName, totals, type Piece } from '../../build/model';
import { FURN_STYLES, blocks as planner, designOf, useBlocks } from '../../build/block';
import type { ShellType } from '../../data/build';
import DesignThumb from './DesignThumb';
import Safe from './Safe';
import OrderSheet from './OrderSheet';
import { estimate, formatPrice, quantities } from '../../build/price';
import { loadRates, ratesVersion, useRates } from '../../build/rates';
import { build, encode, presetLayout, useBuild } from '../../build/store';
import { pricingNote } from '../../data/pricing';
import { story } from '../../data/site';
import { COMPACT_QUERY } from '../../film/device';
import { createProgress, type PlaceLabel } from '../../film/progress';
import type { AddOnHover, Hover, Orbit, Tool } from '../../three/scenes/BuildScene';
import { requestEnquiry } from '../forms/prefill';
import BuildPlan from './BuildPlan';

const Scene = lazy(() => import('../../three/scenes/BuildScene'));
const HouseWalk = lazy(() => import('./HouseWalk'));

const SIDE_NAMES: { value: DeckSide; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 0, label: 'Street' },
  { value: 1, label: 'Right' },
  { value: 3, label: 'Left' },
  { value: 2, label: 'Back' },
];
const SIDE_WORD = ['street side', 'right side', 'back', 'left side'];
const nameOf = (k: ManualKind) => manualKinds.find((x) => x.id === k)?.name ?? '';
const ACCESS_NOTE = 'The gallery and outer staircase come with the upper floor. They go when the shells they serve go.';

/**
 * A figure that counts to its new value when it changes (client, 2026-10-11: the area and the price "update
 * continuously as the user customizes the house"), over a short moment; at once where motion is reduced.
 */
function useCounted(value: number, still: boolean, ms = 420) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const now = useRef(value);
  useEffect(() => {
    if (still || from.current === value) {
      from.current = now.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = now.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const v = a + (value - a) * (1 - Math.pow(1 - k, 3));
      now.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, still, ms]);
  return shown;
}
const EXTEND_LABEL = ['Extend toward the street', 'Extend right', 'Extend back', 'Extend left'];

/** Section 5: pick a shell, place it, stack it, finish it. */
export default function Configurator() {
  const state = useBuild((s) => s);
  const { units, addOns } = state;
  const t = useMemo(() => totals(units), [units]);
  // The published price list from the admin panel, or the site's own until it arrives (build/rates.ts).
  const rates = useRates();
  useEffect(loadRates, []);
  // The indicative price of what stands on the plot, counted from the laid-out pieces (build/price.ts).
  const price = useMemo(
    () => estimate({ units, addOns, deckSide: state.deckSide, manual: state.addOnMode === 'manual' ? state.manual : null, foundation: state.foundation, plot: state.plot }, rates),
    [units, addOns, state.deckSide, state.addOnMode, state.manual, state.foundation, state.plot, rates],
  );

  const [tool, setTool] = useState<Tool>('A');
  const [addOnTool, setAddOnTool] = useState<ManualKind | null>(null);
  const [turn, setTurn] = useState<Turn>(0);
  const [selected, setSelected] = useState<number | null>(null);
  /** A selected add-on, or the gallery and staircase that come with an upper floor. */
  const [piece, setPiece] = useState<Piece | null>(null);
  const [floor, setFloor] = useState(0);
  const [walking, setWalking] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const designs = useBlocks((s) => s);
  const [status, setStatus] = useState('Choose a shell, then click the plot to place it. R rotates.');
  const [top, setTop] = useState(false);
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [compact, setCompact] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const root = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const progress = useMemo(createProgress, []);
  /** The configurator over the whole screen (desktop, 2026-10-15: "add full screen option to customize well in desktop version"). */
  const [full, setFull] = useState(false);
  const orbit = useRef<Orbit>({ az: 0.62, el: 0.56, top: false, zoom: 1 }).current;
  const drag = useRef<{ x: number; y: number; id: number; moved: boolean } | null>(null);
  const handles = useRef(new Map<string, HTMLElement>());

  /* Environment and proximity */
  useEffect(() => {
    setHydrated(true);
    const mqC = window.matchMedia(COMPACT_QUERY);
    const mqR = window.matchMedia('(prefers-reduced-motion: reduce)');
    const still = new URLSearchParams(window.location.search).has('still');
    const sync = () => {
      setCompact(mqC.matches);
      setReduced(still || mqR.matches);
    };
    sync();
    mqC.addEventListener('change', sync);
    mqR.addEventListener('change', sync);
    const el = view.current;
    if (!el) return;
    const ioNear = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '80% 0px' });
    const ioVis = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 });
    ioNear.observe(el);
    ioVis.observe(el);
    return () => {
      mqC.removeEventListener('change', sync);
      mqR.removeEventListener('change', sync);
      ioNear.disconnect();
      ioVis.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!near) setReady(false);
  }, [near]);

  // Keep the selection and the plan's floor valid as the build changes.
  useEffect(() => {
    if (selected !== null && !units.some((u) => u.id === selected)) setSelected(null);
    if (piece && !units.some((u) => u.id === piece.u)) setPiece(null);
    const floors = Math.max(1, t.floors);
    if (floor > floors - 1) setFloor(floors - 1);
  }, [units, selected, piece, floor, t.floors]);

  const repaint = () => progress.invalidate?.();

  /* DOM placed from 3D: plot handles and the selection pill. */
  const place = useCallback<PlaceLabel>((id, x, y, opacity) => {
    const el = handles.current.get(id);
    if (!el) return;
    if (opacity <= 0.01) {
      if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
      return;
    }
    el.style.visibility = 'visible';
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  }, []);
  const handleRef = (id: string) => (el: HTMLElement | null) => {
    if (el) handles.current.set(id, el);
    else handles.current.delete(id);
  };

  /* ---------- Actions ---------- */

  const say = (msg: string) => setStatus(msg);

  const pick = useCallback((spec: UnitSpec) => {
    const r = build.place(spec);
    if (r.ok) {
      say(`Shell ${spec.t} placed · ${floorName(spec.y)}.${spec.y > 0 ? ' A gallery and an outer staircase reach its door.' : ''} Select it to rotate or remove it.`);
      setFloor(spec.y);
    } else say(r.why);
  }, []);

  /** one of the visitor's shell designs onto a floor: the ground takes the assembler's suggestion, an upper floor the first spot that stands on a shell */
  const addTo = (t: ShellType, y: number) => {
    if (y === 0) {
      const r = build.add(t, turn);
      if (r.ok) { say(`Your Shell ${t} design placed · Ground. Select it to rotate or move it.`); setFloor(0); } else say(r.why);
      return;
    }
    const s = build.get();
    for (const r of [turn, ((turn + 1) % 4) as Turn, ((turn + 2) % 4) as Turn, ((turn + 3) % 4) as Turn])
      for (let z = 0; z < s.plot.z; z++) for (let x = 0; x < s.plot.x; x++) {
        const spec: UnitSpec = { t, x, z, y, r };
        if (check(s.units, spec, undefined, s.plot).ok) { pick(spec); return; }
      }
    say(`There is no room for a Shell ${t} on ${floorName(y)}: an upper floor stands on shells below it.`);
  };

  const select = useCallback((id: number | null) => {
    setSelected(id);
    setPiece(null);
    if (id === null) return;
    const u = build.get().units.find((x) => x.id === id);
    if (u) {
      say(`Shell ${u.t} selected · ${floorName(u.y)}. Rotate it, remove it, or press Escape.`);
      setFloor(u.y);
    }
  }, []);

  const selectPiece = useCallback((p: Piece | null) => {
    setPiece(p);
    setSelected(null);
    if (!p) return;
    if (p.k === 'access') return say(ACCESS_NOTE);
    say(`${nameOf(p.k)} selected${p.s !== undefined ? ` · ${SIDE_WORD[p.s]}` : ''}. Remove it, or press Escape.`);
  }, []);

  const onHover = useCallback((h: Hover | null) => {
    if (h && !h.ok && h.why) setStatus(h.why);
    else if (h?.ok) setStatus(`Shell ${h.spec.t} · ${floorName(h.spec.y)} — click to place. R rotates it.`);
  }, []);

  const onAddOnHover = useCallback((h: AddOnHover | null) => {
    if (!h) return;
    const name = manualKinds.find((k) => k.id === h.m.k)?.name ?? '';
    if (!h.ok) setStatus(h.why ?? 'Not here.');
    else setStatus(`${name}${h.m.s !== undefined ? ` · ${SIDE_WORD[h.m.s]}` : ''} — click to ${h.placed ? 'remove' : 'place'}.`);
  }, []);

  const onAddOn = useCallback((m: ManualAddOn) => {
    const placed = build.toggleManual(m);
    const name = manualKinds.find((k) => k.id === m.k)?.name ?? '';
    say(`${name} ${placed ? 'placed' : 'removed'}${m.s !== undefined ? ` on the ${SIDE_WORD[m.s]}` : ''}.`);
  }, []);

  const rotate = () => {
    if (selected !== null) {
      const r = build.rotate(selected);
      say(r.ok ? 'Rotated 90°.' : r.why);
    } else {
      setTurn((v) => ((v + 1) % 4) as Turn);
      say('The next shell is rotated 90°. Its glazed front is marked on the plan.');
      repaint();
    }
  };

  const remove = () => {
    if (selected === null && piece) {
      if (piece.k === 'access') return say(ACCESS_NOTE);
      const r = build.removeManual(piece.s === undefined ? { k: piece.k, u: piece.u } : { k: piece.k, u: piece.u, s: piece.s });
      if (!r.ok) return say(r.why);
      say(`${nameOf(piece.k)} removed${piece.k === 'deck' ? ', with any steps on it' : ''}. Add-ons are now placed by hand.`);
      return setPiece(null);
    }
    if (selected === null) return say('Select a shell or an add-on first.');
    const r = build.remove(selected);
    if (r.ok) {
      setSelected(null);
      say('Removed.');
    } else say(r.why);
  };

  const undo = () => {
    if (!build.canUndo()) return say('Nothing to undo.');
    build.undo();
    setSelected(null);
    setPiece(null);
    say('Undone.');
  };

  const addAuto = () => {
    const r = build.add(tool ?? 'A', turn);
    if (r.ok) {
      const u = build.get().units.find((x) => x.id === r.id);
      say(`Shell ${u?.t} added · ${floorName(u?.y ?? 0)}.`);
      if (u) setFloor(u.y);
    } else say(r.why);
  };

  const choose = (next: Tool) => {
    setTool(next);
    setAddOnTool(null);
    if (next) {
      setSelected(null);
      setPiece(null);
    }
    say(next ? `Shell ${next} ready. Point at the plot, a wall or a roof. R rotates it.` : 'Click a shell or an add-on to select it.');
  };

  const chooseAddOn = (k: ManualKind | null) => {
    setAddOnTool(k);
    if (k) {
      setTool(null);
      setSelected(null);
      setPiece(null);
      build.setAddOnMode('manual');
      say(`${manualKinds.find((x) => x.id === k)?.name}: ${manualKinds.find((x) => x.id === k)?.hint}`);
    } else say('Add-on placing finished.');
  };

  const extend = (side: Turn, delta: 1 | -1) => {
    const r = build.resizePlot(side, delta);
    say(r.ok ? `Plot ${delta > 0 ? 'extended' : 'reduced'}: ${build.get().plot.x * CELL} m × ${build.get().plot.z * CELL} m.` : r.why);
    repaint();
  };

  const toggleTop = () => {
    orbit.top = !orbit.top;
    setTop(orbit.top);
    repaint();
  };

  const loadPreset = (id: string) => {
    build.loadPreset(id);
    setSelected(null);
    setPiece(null);
    setAddOnTool(null);
    setFloor(0);
    say(`${presets.find((p) => p.id === id)?.name} loaded. Change anything.`);
  };

  /** the enquiry, prefilled; the order sheet hands its own message (the house, the cost, the route) */
  const quote = (order?: unknown) => {
    const s = build.get();
    const names = s.addOnMode === 'manual' ? [...new Set(s.manual.map((m) => manualKinds.find((k) => k.id === m.k)?.name))] : s.addOns.map((a) => addOnInfo[a].name);
    const shell = shellFinishes.find((f) => f.id === s.shell)?.name;
    const deck = deckFinishes.find((f) => f.id === s.deck)?.name;
    const trim = trimFinishes.find((f) => f.id === s.trim)?.name;
    const foundation = `${FOUNDATION_HEIGHTS[s.foundation.h]} mm above ground, ${foundationTypes.find((f) => f.id === s.foundation.type)?.name.toLowerCase()}`;
    const link = `${window.location.origin}${story}?build=${encode(s)}#configure`;
    // The counts go with the enquiry, so the admin panel can price a quote from exactly this build.
    const counted = quantities({ units: s.units, addOns: s.addOns, deckSide: s.deckSide, manual: s.addOnMode === 'manual' ? s.manual : null, foundation: s.foundation, plot: s.plot });
    requestEnquiry({
      category: 'Modular Home',
      build: s.units.length ? { link, quantities: counted, total: price.total, pricingVersion: ratesVersion() } : undefined,
      message: typeof order === 'string' ? `${order}\n\n${link}`
        : s.units.length
        ? `My configuration: ${describe(s.units)}.\nPlot: ${s.plot.x * CELL} m × ${s.plot.z * CELL} m.\nFoundation: ${foundation}.\nAdd-ons: ${names.length ? names.join(', ') : 'none'}.\nFinish (indicative): ${shell} shell, ${deck} deck, ${trim} trim.\nEstimate shown (indicative, excl. GST): ${formatPrice(price.total)}.\n${link}\n\nSite location: `
        : 'I would like to discuss a modular home.\n\nSite location: ',
    });
  };

  const copyLink = async () => {
    const url = `${window.location.origin}${story}?build=${encode(build.get())}#configure`;
    try {
      await navigator.clipboard.writeText(url);
      say('Link copied. Anyone with it opens this exact build.');
    } catch {
      say(url);
    }
  };

  /* ---------- Keyboard ---------- */

  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === 'z') {
      e.preventDefault();
      undo();
    } else if (k === 'r') rotate();
    else if (k === 'delete' || k === 'backspace') {
      if (selected !== null || piece) {
        e.preventDefault();
        remove();
      }
    } else if (k === '1') choose('A');
    else if (k === '2') choose('B');
    else if (k === 'escape') {
      if (addOnTool) chooseAddOn(null);
      else if (selected !== null || piece) {
        setSelected(null);
        setPiece(null);
      } else choose(null);
    } else if (k === 't') toggleTop();
  };

  /* ---------- Orbit by dragging, zoom with the wheel ---------- */

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    d.x = e.clientX;
    d.y = e.clientY;
    if (orbit.top) {
      orbit.top = false;
      setTop(false);
    }
    orbit.az -= dx * 0.008;
    if (e.pointerType !== 'touch') orbit.el = Math.min(1.3, Math.max(0.16, orbit.el + dy * 0.005));
    repaint();
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  const zoom = (dir: 1 | -1) => {
    orbit.zoom = Math.min(1.8, Math.max(0.55, orbit.zoom * (dir > 0 ? 1 / 1.18 : 1.18)));
    repaint();
  };

  /*
   * Full screen (not on a compact layout): the configurator, its view, its
   * figures and its panel, over the whole screen; by the browser's own full
   * screen where it has one, over the page where it has not (build.css,
   * .cfg.is-full). Escape, or the button again, brings it back.
   */
  const native = useRef(false);
  const toggleFull = () => {
    const el = root.current;
    if (!el) return;
    if (full) {
      if (native.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      native.current = false;
      setFull(false);
      return;
    }
    setFull(true);
    const asked = typeof el.requestFullscreen === 'function' ? el.requestFullscreen({ navigationUI: 'hide' }) : null;
    asked
      ?.then(() => {
        native.current = true;
      })
      .catch(() => {});
  };
  useEffect(() => {
    const left = () => {
      if (!document.fullscreenElement && native.current) {
        native.current = false;
        setFull(false);
      }
    };
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && full && !native.current) setFull(false);
    };
    document.addEventListener('fullscreenchange', left);
    window.addEventListener('keydown', esc);
    document.documentElement.classList.toggle('is-cfg-full', full);
    repaint();
    return () => {
      document.removeEventListener('fullscreenchange', left);
      window.removeEventListener('keydown', esc);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);
  // A compact layout has no full screen: leaving desktop's layout leaves it.
  useEffect(() => {
    if (compact && full) toggleFull();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);

  const mount = hydrated && near;
  const floors = Math.max(1, t.floors);
  const sqftShown = useCounted(t.sqft, reduced);
  const priceShown = useCounted(price.total, reduced);
  const manualMode = state.addOnMode === 'manual';
  const placedCount = (k: ManualKind) => state.manual.filter((m) => m.k === k).length;

  /* What stands on the plot, in words, for the summary under the view. */
  const chosen = manualMode
    ? [
        ...manualKinds.filter((k) => placedCount(k.id)).map((k) => (placedCount(k.id) > 1 ? `${k.name} × ${placedCount(k.id)}` : k.name)),
        ...(placedCount('deck') ? deckDetails.filter((id) => addOns.includes(id)).map((id) => addOnInfo[id].name) : []),
      ]
    : addOnIds.filter((id) => addOns.includes(id) && (!addOnInfo[id].needs || addOns.includes(addOnInfo[id].needs))).map((id) => addOnInfo[id].name);
  const finishes = [
    ['Shell', shellFinishes.find((f) => f.id === state.shell)],
    ['Deck', deckFinishes.find((f) => f.id === state.deck)],
    ['Trim', trimFinishes.find((f) => f.id === state.trim)],
  ] as const;

  /**
   * A compact layout: the presets as small cards under the view, each with
   * its area and its estimated price, laid out and counted as choosing it
   * would lay it out (store, presetLayout; 2026-10-15: "we show them
   * available options below the workspace ... a small card showing price
   * and square feet alone").
   */
  const presetCards = useMemo(
    () =>
      compact
        ? presets.map((p) => {
            const l = presetLayout(p.id, state);
            const units = l?.units ?? [];
            const e = estimate({ units, addOns: p.addOns, deckSide: p.deckSide, manual: null, foundation: state.foundation, plot: l?.plot ?? state.plot }, rates);
            return { id: p.id, name: p.name, sqft: totals(units).sqft, price: e.total };
          })
        : [],
    [compact, state, rates],
  );

  /**
   * A group of the panel. On desktop as it was. On a compact layout folded
   * shut, with its name and what it is set to on the fold and a chevron that
   * says it opens (2026-10-15: "it works more like a drop down. only
   * enlarges when the user wants it ... the user should know it can be
   * enlarged").
   */
  const group = (name: string, value: ReactNode, head: ReactNode, body: ReactNode, extra = '') =>
    compact ? (
      <details className={`cfg__group cfg__fold${extra}`}>
        <summary>
          <span className="cfg__fold-name">{name}</span>
          <span className="cfg__fold-value">{value}</span>
        </summary>
        <div className="cfg__fold-body">{body}</div>
      </details>
    ) : (
      <section className={`cfg__group${extra}`}>
        {head}
        {body}
      </section>
    );

  /* The build in figures, in parts: on desktop all under the two figures, on a compact layout folded under them. */
  const sumFacts = (
    <dl className="sum__facts">
      <div>
        <dt>Shells</dt>
        <dd>{t.count ? `${t.a} A · ${t.b} B` : '—'}</dd>
      </div>
      <div>
        <dt>Floors</dt>
        <dd>{t.floors ? (t.floors === 1 ? 'G' : `G+${t.floors - 1}`) : '—'}</dd>
      </div>
      <div>
        <dt>Footprint</dt>
        <dd>{t.count ? `${t.width} × ${t.depth} m` : '—'}</dd>
      </div>
      <div>
        <dt>Plot</dt>
        <dd>
          {state.plot.x * CELL} × {state.plot.z * CELL} m
        </dd>
      </div>
      <div>
        <dt>Foundation</dt>
        <dd>
          {FOUNDATION_HEIGHTS[state.foundation.h]} mm <small>{state.foundation.type === 'plinth' ? 'with L plinth' : 'footings'}</small>
        </dd>
      </div>
      <div>
        <dt>Finish</dt>
        <dd className="sum__finish">
          {finishes.map(([name, f]) => (
            <span key={name} title={`${name}: ${f?.name}`}>
              <i style={{ background: f?.hex }} aria-hidden="true" />
              <span className="sr-only">{name}: </span>
              {f?.name}
            </span>
          ))}
        </dd>
      </div>
    </dl>
  );
  const sumAddOns = (
    <div className="sum__addons">
      <p className="sum__label">Add-ons</p>
      {chosen.length || t.floors > 1 ? (
        <ul>
          {chosen.map((name) => (
            <li key={name}>{name}</li>
          ))}
          {t.floors > 1 && <li className="is-given">Gallery and outer staircase</li>}
        </ul>
      ) : (
        <p className="sum__none">None chosen</p>
      )}
    </div>
  );
  const sumBill = price.total > 0 && (
    <details className="sum__bill">
      <summary>
        <span className="sum__label">Price breakdown</span>
        <span className="sum__bill-total">{formatPrice(price.total)}</span>
      </summary>
      <table>
        <tbody>
          {price.lines.map((l) => (
            <tr key={l.id}>
              <th scope="row">{l.label}</th>
              <td>{l.detail}</td>
              <td>{formatPrice(Math.round(l.amount / 100) * 100)}</td>
            </tr>
          ))}
          <tr className="sum__bill-finish">
            <th scope="row">Finishes</th>
            <td>Shell, deck and trim colours</td>
            <td>Included</td>
          </tr>
        </tbody>
      </table>
      <p className="sum__bill-note">{pricingNote}</p>
    </details>
  );
  const floorTabs = (
    <div className="floors" role="tablist" aria-label="Floor shown on the plan">
      {Array.from({ length: Math.max(floors, 1) }, (_, i) => (
        <button key={i} type="button" role="tab" aria-selected={floor === i} className={`floor${floor === i ? ' is-on' : ''}`} onClick={() => setFloor(i)}>
          {i === 0 ? 'G' : i}
        </button>
      ))}
    </div>
  );

  return (
    <div className={`cfg${full ? ' is-full' : ''}`} ref={root}>
      {ordering && <OrderSheet state={state} price={price} onClose={() => setOrdering(false)} onRequest={(m) => { setOrdering(false); quote(m); }} />}
      {walking && (
        <Safe what="walk-through" className="hwalk" onClose={() => setWalking(false)}>
          <Suspense fallback={<div className="hwalk hwalk--wait"><p className="blk__loading3d" role="status"><span className="blk__spin" aria-hidden="true" />Building your house in 3D. This can take a few seconds…</p></div>}>
            <HouseWalk state={state} onClose={() => setWalking(false)} />
          </Suspense>
        </Safe>
      )}
      <div className="cfg__main">
        <div
          className={`cfg__viewport${addOnTool ? ' is-placing' : ''}`}
          ref={view}
          tabIndex={0}
          role="application"
          aria-label="Configurator view. Keys: 1 Shell A, 2 Shell B, R rotate, Delete remove the selected shell or add-on, Ctrl+Z undo, T top view, Escape select."
          onKeyDown={onKey}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <div className={`cfg__stage${ready ? ' is-ready' : ''}`}>
            {mount && (
              <Suspense fallback={null}>
                <Scene
                  progress={progress}
                  place={place}
                  compact={compact}
                  active={visible}
                  reduced={reduced}
                  onReady={() => setReady(true)}
                  tool={tool}
                  addOnTool={addOnTool}
                  turn={turn}
                  selected={selected}
                  piece={piece}
                  orbit={orbit}
                  onHover={onHover}
                  onAddOnHover={onAddOnHover}
                  onPick={pick}
                  onSelect={select}
                  onSelectPiece={selectPiece}
                  onAddOn={onAddOn}
                />
              </Suspense>
            )}
            <div className="cfg__handles">
              {([0, 1, 2, 3] as Turn[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  ref={handleRef(`extend-${s}`)}
                  className={`cfg__extend cfg__extend--${s}`}
                  style={{ visibility: 'hidden' }}
                  onClick={() => extend(s, 1)}
                  aria-label={EXTEND_LABEL[s]}
                  title={EXTEND_LABEL[s]}
                >
                  <span aria-hidden="true">+</span>
                </button>
              ))}
              <div className="cfg__pill" ref={handleRef('selection')} style={{ visibility: 'hidden' }}>
                {selected !== null && (
                  <button type="button" onClick={rotate}>
                    <span aria-hidden="true">↻</span> Rotate
                  </button>
                )}
                <button type="button" onClick={remove}>
                  Remove{selected === null && piece && piece.k !== 'access' ? ` ${nameOf(piece.k).toLowerCase()}` : ''}
                </button>
              </div>
            </div>
          </div>

          <div className="cfg__toolbar" role="toolbar" aria-label="Build tools">
            <div className="seg" role="radiogroup" aria-label="Shell to place">
              {(['A', 'B'] as const).map((s) =>
                // A compact layout: the tools on one row, without running off it (2026-10-15): the shell's letter, its plan beside it.
                compact ? (
                  <button key={s} type="button" role="radio" aria-checked={tool === s} aria-label={`Shell ${s}`} className={`seg__btn${tool === s ? ' is-on' : ''}`} onClick={() => choose(s)}>
                    <span className={`shell-icon shell-icon--${s}${turn % 2 && s === 'A' ? ' is-turned' : ''}`} aria-hidden="true" />
                    {s}
                  </button>
                ) : (
                  <button key={s} type="button" role="radio" aria-checked={tool === s} className={`seg__btn${tool === s ? ' is-on' : ''}`} onClick={() => choose(s)}>
                    <span className={`shell-icon shell-icon--${s}${turn % 2 && s === 'A' ? ' is-turned' : ''}`} aria-hidden="true" />
                    Shell {s}
                    <small>{s === 'A' ? '6 × 3 m' : '3 × 3 m'}</small>
                  </button>
                ),
              )}
              <button type="button" role="radio" aria-checked={tool === null && !addOnTool} className={`seg__btn${tool === null && !addOnTool ? ' is-on' : ''}`} onClick={() => choose(null)}>
                Select
              </button>
            </div>
            {compact ? (
              <div className="cfg__acts">
                <button type="button" className="tool tool--rotate tool--icon" onClick={rotate} aria-label={`Rotate${selected === null && tool ? ' the next shell' : ''} 90°`}>
                  <span aria-hidden="true">↻</span>
                </button>
                <button type="button" className="tool tool--icon" onClick={remove} disabled={selected === null && (!piece || piece.k === 'access')} aria-label="Remove the selected shell or add-on">
                  <span aria-hidden="true">✕</span>
                </button>
                <button type="button" className="tool tool--icon" onClick={undo} aria-label="Undo">
                  <span aria-hidden="true">↶</span>
                </button>
              </div>
            ) : (
              <div className="cfg__acts">
                <button type="button" className="tool tool--rotate" onClick={rotate} title="Rotate 90° (R)">
                  <span aria-hidden="true">↻</span> Rotate{selected === null && tool ? ' next' : ''}
                </button>
                <button type="button" className="tool" onClick={addAuto} title="Add beside the house">
                  + Add
                </button>
                <button type="button" className="tool" onClick={remove} disabled={selected === null && (!piece || piece.k === 'access')} title="Remove the selected shell or add-on (Delete)">
                  Remove
                </button>
                <button type="button" className="tool" onClick={undo} title="Undo (Ctrl+Z)">
                  Undo
                </button>
              </div>
            )}
            {addOnTool && (
              <button type="button" className="cfg__placing" onClick={() => chooseAddOn(null)}>
                Placing: {manualKinds.find((k) => k.id === addOnTool)?.name} <span aria-hidden="true">✕</span>
              </button>
            )}
          </div>

          <div className="cfg__view">
            <button type="button" onClick={() => zoom(1)} aria-label="Zoom in">
              +
            </button>
            <button type="button" onClick={() => zoom(-1)} aria-label="Zoom out">
              −
            </button>
            <button type="button" onClick={toggleTop} aria-pressed={top}>
              {top ? '3D view' : 'Top view'}
            </button>
            <button type="button" className="cfg__walk" onClick={() => setWalking(true)} disabled={!units.length} title={units.length ? 'Walk through the house, shell by shell' : 'Place a shell first'}>
              Walk through
            </button>
            {!compact && (
              <button type="button" className="cfg__full" onClick={toggleFull} aria-pressed={full}>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d={full ? 'M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4' : 'M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4'} />
                </svg>
                {full ? 'Exit full screen' : 'Full screen'}
              </button>
            )}
          </div>
          <p className="cfg__status" role="status" aria-live="polite">
            {status}
          </p>
        </div>

        {/* A compact layout: the presets as cards under the view, each with its area and its estimated price. */}
        {compact && (
          <section className="cfg__presets" aria-label="Start from">
            <p className="cfg__presets-h">Start from</p>
            <ul className="cfg__presets-row">
              {presetCards.map((c) => (
                <li key={c.id}>
                  <button type="button" className={`preset${state.preset === c.id ? ' is-on' : ''}`} aria-pressed={state.preset === c.id} onClick={() => loadPreset(c.id)}>
                    <span className="preset__name">{c.name}</span>
                    <span className="preset__sqft">{c.sqft} sq.ft.</span>
                    <span className="preset__price">{formatPrice(c.price)}</span>
                  </button>
                </li>
              ))}
              <li>
                <button type="button" className="preset preset--clear" onClick={() => (build.clear(), setSelected(null), setPiece(null), say('Plot cleared.'))}>
                  <span className="preset__name">Clear the plot</span>
                  <span className="preset__sqft">Start from nothing</span>
                </button>
              </li>
            </ul>
          </section>
        )}

        {/* The build in figures, by itself under the view (developer, 2026-10-10): it used to be the last thing the panel scrolled to. A compact layout has the two figures, and the rest folded under them. */}
        <section className={`sum${compact ? ' sum--compact' : ''}`} aria-label="Your build in figures">
          <p className="sr-only" aria-live="polite">{t.count ? `Your build: ${t.sqft} square feet, estimated ${formatPrice(price.total)}.` : ""}</p>
          <div className="sum__head">
            <div className="sum__area">
              <p className="sum__label">Your build</p>
              <p className="sum__value">
                {Math.round(sqftShown)} <small>sq.ft.</small>
              </p>
              <p className="sum__sub">{t.count ? `${t.sqm} m² · nominal area` : 'Nothing on the plot yet'}</p>
            </div>
            <div className="sum__price">
              <p className="sum__label">Estimated price</p>
              <p className="sum__value">{price.total ? formatPrice(priceShown) : '—'}</p>
              <p className="sum__sub">{price.total ? `${formatPrice(price.perSqft)} a sq.ft. · excl. GST · indicative` : 'Place a shell to see an estimate'}</p>
            </div>
          </div>
          {compact ? (
            <details className="cfg__fold sum__more">
              <summary>
                <span className="cfg__fold-name">In figures</span>
                <span className="cfg__fold-value">{t.count ? `${t.a} A · ${t.b} B · ${t.floors === 1 ? 'G' : `G+${t.floors - 1}`}` : 'Shells, floors, plot'}</span>
              </summary>
              <div className="cfg__fold-body">
                {sumFacts}
                {sumAddOns}
                {sumBill}
              </div>
            </details>
          ) : (
            <>
              {sumFacts}
              {sumAddOns}
              {sumBill}
            </>
          )}
        </section>
      </div>

      <aside className="cfg__panel" aria-label="Configuration">
        {!compact && (
          <section className="cfg__group">
            <h3 className="cfg__h">Start from</h3>
            <div className="chips chips--pair">
              {presets.map((p) => (
                <button key={p.id} type="button" className={`chip${state.preset === p.id ? ' is-on' : ''}`} onClick={() => loadPreset(p.id)}>
                  {p.name}
                  <small>{p.note}</small>
                </button>
              ))}
              <button type="button" className="chip chip--quiet" onClick={() => (build.clear(), setSelected(null), setPiece(null), say('Plot cleared.'))}>
                Clear the plot
              </button>
            </div>
          </section>
        )}

        {group(
          'Your designs',
          'From the planner above',
          <h3 className="cfg__h">Your designs <span className="cfg__tag">From the planner</span></h3>,
          <>
            <ul className="dsg">
              {(['A', 'B'] as ShellType[]).map((k) => (
                <li key={k} className="dsg__card">
                  <DesignThumb t={k} b={designOf(designs, k)} />
                  <div className="dsg__body">
                    <p className="dsg__name">Shell {k} <small>{k === 'A' ? '6 × 3 m' : '3 × 3 m'}</small></p>
                    <div className="dsg__inside" role="radiogroup" aria-label={`Inside every Shell ${k}`}>
                      <span>Inside</span>
                      {([['ready', 'Ready-made'], ['mine', 'My design'], ['none', 'Empty']] as const).map(([id, name]) => {
                        const on = id === 'none' ? !designs[k].use : designs[k].use && (designs[k].inside ?? 'mine') === id;
                        return <button key={id} type="button" role="radio" aria-checked={on} className={on ? 'is-on' : ''} onClick={() => planner.setInside(k, id)}>{name}</button>;
                      })}
                    </div>
                    <div className="dsg__add" role="group" aria-label={`Add a Shell ${k} to`}>
                      <span>Add to</span>
                      {Array.from({ length: Math.min(t.floors + (units.length ? 1 : 0), MAX_FLOORS) || 1 }, (_, y) => (
                        <button key={y} type="button" onClick={() => addTo(k, y)}>{y === 0 ? 'Ground' : `Floor ${y}`}</button>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
              <li className="dsg__card dsg__card--house">
                <DesignThumb t="H" b={designs.H} />
                <div className="dsg__body">
                  <p className="dsg__name">House <small>{designs.H.L ?? 9} × {designs.H.D ?? 6} m</small></p>
                  <p className="dsg__note">A single-block design. The house here is built from 3 m shells, so use your Shell A and Shell B designs to assemble it.</p>
                  <a className="dsg__link" href="#block">Open the planner</a>
                </div>
              </li>
            </ul>
            <div className="dsg__style" role="radiogroup" aria-label="Furniture style through the house">
              <span className="t-label">Interior style</span>
              <button type="button" role="radio" aria-checked={!designs.style} className={!designs.style ? 'is-on' : ''} onClick={() => planner.setStyle(undefined)}>As designed</button>
              {FURN_STYLES.map((f) => (
                <button key={f.id} type="button" role="radio" aria-checked={designs.style === f.id} className={designs.style === f.id ? 'is-on' : ''} onClick={() => planner.setStyle(f.id)}>
                  <i style={{ background: `linear-gradient(135deg, ${f.wood} 50%, ${f.fabric} 50%)` }} aria-hidden="true" />{f.name}
                </button>
              ))}
            </div>
            <button type="button" className="dsg__walk" onClick={() => setWalking(true)} disabled={!units.length}>{units.length ? 'Walk through the house' : 'Place a shell to walk through'}</button>
            <p className="cfg__note">“My design” uses your plan from the planner above; every shell of that type takes the change. Upper floors stand on the shells below. Colours outside are under Finish; a deck is under Add-ons.</p>
          </>,
        )}

        {group(
          'Plot',
          `${state.plot.x * CELL} m × ${state.plot.z * CELL} m`,
          <h3 className="cfg__h">
            Plot <span className="cfg__tag">{state.plot.x * CELL} m × {state.plot.z * CELL} m</span>
          </h3>,
          <>
            <div className="steppers">
              <div className="stepper">
                <span className="t-label">Width</span>
                <button type="button" onClick={() => extend(1, -1)} disabled={state.plot.x <= PLOT_LIMITS.min.x} aria-label="Narrower">
                  −
                </button>
                <b>{state.plot.x * CELL} m</b>
                <button type="button" onClick={() => extend(1, 1)} disabled={state.plot.x >= PLOT_LIMITS.max.x} aria-label="Wider">
                  +
                </button>
              </div>
              <div className="stepper">
                <span className="t-label">Depth</span>
                <button type="button" onClick={() => extend(2, -1)} disabled={state.plot.z <= PLOT_LIMITS.min.z} aria-label="Shallower">
                  −
                </button>
                <b>{state.plot.z * CELL} m</b>
                <button type="button" onClick={() => extend(2, 1)} disabled={state.plot.z >= PLOT_LIMITS.max.z} aria-label="Deeper">
                  +
                </button>
              </div>
            </div>
            <p className="cfg__note">Or use the + handles on any edge to extend the plot.</p>
          </>,
        )}

        {/* The ground comes before what stands on it: the plot, then how high the house sits above it (developer, 2026-10-10). */}
        {group(
          'Foundation',
          `${FOUNDATION_HEIGHTS[state.foundation.h]} mm · ${foundationTypes.find((f) => f.id === state.foundation.type)?.name.toLowerCase() ?? ''}`,
          <h3 className="cfg__h">
            Foundation <span className="cfg__tag">Illustrative</span>
          </h3>,
          <>
            <div className="sides" role="radiogroup" aria-label="Height above ground">
              <span className="t-label">Height</span>
              {FOUNDATION_HEIGHTS.map((h, i) => (
                <button key={h} type="button" role="radio" aria-checked={state.foundation.h === i} className={`side${state.foundation.h === i ? ' is-on' : ''}`} onClick={() => build.setFoundation({ h: i as 0 | 1 | 2 })}>
                  {h} mm
                </button>
              ))}
            </div>
            <div className="sides" role="radiogroup" aria-label="Foundation type">
              <span className="t-label">Type</span>
              {foundationTypes.map((f) => (
                <button key={f.id} type="button" role="radio" aria-checked={state.foundation.type === f.id} className={`side${state.foundation.type === f.id ? ' is-on' : ''}`} onClick={() => build.setFoundation({ type: f.id })} title={f.hint}>
                  {f.name}
                </button>
              ))}
            </div>
            <p className="cfg__note">Precast footings at every corner, set to suit the site. Joined shells share footings and plinths.</p>
          </>,
        )}

        {group(
          'Add-ons',
          manualMode ? `${state.manual.length} placed by hand` : chosen.length ? `${chosen.length} chosen` : 'None chosen',
          <h3 className="cfg__h">Add-ons</h3>,
          <>
            <div className="seg seg--panel" role="radiogroup" aria-label="How add-ons are placed">
              <button type="button" role="radio" aria-checked={!manualMode} className={`seg__btn${!manualMode ? ' is-on' : ''}`} onClick={() => (build.setAddOnMode('auto'), chooseAddOn(null))}>
                Automatic
              </button>
              <button type="button" role="radio" aria-checked={manualMode} className={`seg__btn${manualMode ? ' is-on' : ''}`} onClick={() => build.setAddOnMode('manual')}>
                Place by hand
              </button>
            </div>
            {!manualMode ? (
              <>
                <ul className="toggles">
                  {addOnIds.map((id) => {
                    const on = addOns.includes(id);
                    return (
                      <li key={id}>
                        <button type="button" className={`toggle${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => build.toggleAddOn(id)}>
                          <span className="toggle__box" aria-hidden="true" />
                          <span className="toggle__name">{addOnInfo[id].name}</span>
                          <span className="toggle__hint">{addOnInfo[id].hint}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {addOns.includes('deck') && (
                  <div className="sides" role="radiogroup" aria-label="Deck side">
                    <span className="t-label">Deck side</span>
                    {SIDE_NAMES.map((s) => (
                      <button key={String(s.value)} type="button" role="radio" aria-checked={state.deckSide === s.value} className={`side${state.deckSide === s.value ? ' is-on' : ''}`} onClick={() => build.setDeckSide(s.value)}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="cfg__note">Pick an add-on and click where it goes. To remove one, choose Select, click it and press Remove.</p>
                <ul className="palette">
                  {manualKinds.map((k) => (
                    <li key={k.id}>
                      <button type="button" className={`palette__btn${addOnTool === k.id ? ' is-on' : ''}`} aria-pressed={addOnTool === k.id} onClick={() => chooseAddOn(addOnTool === k.id ? null : k.id)}>
                        <span className="palette__name">{k.name}</span>
                        <span className="palette__count">{placedCount(k.id) || ''}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <ul className="toggles toggles--row">
                  {deckDetails.map((id) => {
                    const on = addOns.includes(id);
                    return (
                      <li key={id}>
                        <button type="button" className={`toggle${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => build.toggleAddOn(id)}>
                          <span className="toggle__box" aria-hidden="true" />
                          <span className="toggle__name">{addOnInfo[id].name}</span>
                          <span className="toggle__hint">On every deck you place.</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {state.manual.length > 0 && (
                  <button type="button" className="link cfg__share" onClick={() => (build.clearManual(), say('Placed add-ons cleared.'))}>
                    Clear placed add-ons
                  </button>
                )}
              </>
            )}
          </>,
        )}

        {group(
          'Finish',
          finishes.map(([, f]) => f?.name).join(' · '),
          <h3 className="cfg__h">
            Finish <span className="cfg__tag">Indicative</span>
          </h3>,
          <>
            {(
              [
                ['Shell', shellFinishes, state.shell, build.setShell],
                ['Deck', deckFinishes, state.deck, build.setDeck],
                ['Trim', trimFinishes, state.trim, build.setTrim],
              ] as const
            ).map(([name, list, current, set]) => (
              <div key={name} className="swatches" role="radiogroup" aria-label={`${name} finish`}>
                <span className="t-label">{name}</span>
                {list.map((f) => (
                  <button key={f.id} type="button" role="radio" aria-checked={current === f.id} className={`swatch${current === f.id ? ' is-on' : ''}`} style={{ background: f.hex }} title={f.name} aria-label={f.name} onClick={() => set(f.id)} />
                ))}
                <span className="swatches__name">{list.find((f) => f.id === current)?.name}</span>
              </div>
            ))}
            <p className="cfg__note">{finishNote}</p>
          </>,
        )}

        {group(
          'Your house, plan',
          t.count ? `${t.count} ${t.count === 1 ? 'shell' : 'shells'} · ${t.floors === 1 ? 'G' : `G+${t.floors - 1}`}` : 'Nothing placed yet',
          <div className="cfg__sheet-head">
            <h3 className="cfg__h">Your house</h3>
            {floorTabs}
          </div>,
          <>
            {compact && floorTabs}
            <BuildPlan units={units} addOns={addOns} deckSide={state.deckSide} manual={manualMode ? state.manual : null} plot={state.plot} floor={floor} selected={selected} onSelect={select} />
            <p className="cfg__note">Each shell has one door, shown on the plan. It moves to a free wall when shells are joined.</p>
            <p className="cfg__note">
              Areas are the brief&rsquo;s nominal figures: Shell A 200 sq.ft., Shell B 100 sq.ft. Up to {MAX_FLOORS} floors.
            </p>
          </>,
          ' cfg__group--sheet',
        )}

        <div className="cfg__cta">
          <button type="button" className="btn" onClick={() => setOrdering(true)} disabled={!units.length}>
            Order and ship
          </button>
          <a className="btn btn--ghost" href="/#enquire-modular" onClick={quote}>
            Request a quote
          </a>
          <a className="btn btn--ghost btn--down" href="#your-house">
            See it alone
          </a>
          <button type="button" className="link cfg__share" onClick={copyLink}>
            Copy a link to this build
          </button>
        </div>
      </aside>
    </div>
  );
}
