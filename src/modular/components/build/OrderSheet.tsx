/**
 * Phase 8: order and shipping. The house in brief, what it costs line by line, and the road from the plant (Point A)
 * to the visitor's site (Point B) with its trailers, days and cost; then the request to ship, or a printed summary.
 */
import { useEffect, useMemo, useState } from 'react';
import { describe, floorName, totals } from '../../build/model';
import { formatPrice, type Estimate } from '../../build/price';
import { fitout, haul, roadKm } from '../../build/shipping';
import { designOf, useBlocks } from '../../build/block';
import type { BuildState } from '../../build/store';
import { PLACES, shipping } from '../../data/shipping';
import DesignThumb from './DesignThumb';

const GST = 0.18;   // CONFIRM: shown as "plus GST" only; not added to the total

/** the plant, the site and the other places as dots, on a plain longitude / latitude frame of India */
function RouteMap({ to }: { to: { name: string; lat: number; lon: number } | null }) {
  const W = 300, H = 330, lon0 = 68, lon1 = 97.5, lat0 = 6.5, lat1 = 36;
  const p = (lat: number, lon: number): [number, number] => [((lon - lon0) / (lon1 - lon0)) * W, ((lat1 - lat) / (lat1 - lat0)) * H];
  const a = p(shipping.plant.lat, shipping.plant.lon), b = to ? p(to.lat, to.lon) : null;
  // the route bows a little to one side, like a road rather than a ruler
  const mid = b ? [(a[0] + b[0]) / 2 - (b[1] - a[1]) * 0.18, (a[1] + b[1]) / 2 + (b[0] - a[0]) * 0.18] : null;
  return (
    <svg className="osh__map" viewBox={`-14 -14 ${W + 28} ${H + 28}`} role="img" aria-label={to ? `Route from ${shipping.plant.place} to ${to.name}` : 'The plant on the map'}>
      <rect x={-14} y={-14} width={W + 28} height={H + 28} rx={14} className="osh__mapbg" />
      {PLACES.map((c) => { const [x, y] = p(c.lat, c.lon); return <circle key={c.name} cx={x} cy={y} r={2.4} className="osh__dot" />; })}
      {b && mid && <path d={`M${a[0]},${a[1]} Q${mid[0]},${mid[1]} ${b[0]},${b[1]}`} className="osh__road" />}
      <g transform={`translate(${a[0]},${a[1]})`}><circle r={11} className="osh__pin osh__pin--a" /><text y={4.5}>A</text><text className="osh__city" x={-16} y={4.5}>{shipping.plant.place.split(',')[0]}</text></g>
      {b && to && <g transform={`translate(${b[0]},${b[1]})`}><circle r={11} className="osh__pin osh__pin--b" /><text y={4.5}>B</text><text className="osh__city osh__city--b" x={16} y={4.5}>{to.name}</text></g>}
    </svg>
  );
}

export default function OrderSheet({ state, price, onClose, onRequest }: {
  state: BuildState; price: Estimate; onClose: () => void; onRequest: (message: string) => void;
}) {
  const blocks = useBlocks((s) => s);
  const { units } = state;
  const t = useMemo(() => totals(units), [units]);
  const [place, setPlace] = useState('');
  const [ownKm, setOwnKm] = useState('');
  const [site, setSite] = useState('');
  const to = PLACES.find((c) => c.name === place) ?? null;
  const km = place === 'other' ? Math.max(0, Math.round(Number(ownKm) || 0)) : to ? roadKm(shipping.plant, to) : 0;
  const road = useMemo(() => haul(units, km), [units, km]);
  const fit = useMemo(() => fitout(units, blocks), [units, blocks]);
  const known = place !== '' && (place !== 'other' || km > 0);
  const total = price.total + fit.cost + (known ? road.cost : 0);
  const used = (['A', 'B'] as const).filter((k) => units.some((u) => u.t === k) && designOf(blocks, k).walls.length > 0);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    addEventListener('keydown', k); const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', k); document.body.style.overflow = o; };
  }, [onClose]);

  const dest = place === 'other' ? `${site || 'my site'} (about ${km} km by road)` : to ? `${to.name}, ${to.state} (about ${km} km by road)` : '';
  const lines = [
    ...price.lines.map((l) => [l.label, l.detail, l.amount] as const),
    ...(fit.cost ? [['Interiors from your designs', `${fit.partitions.toFixed(1)} m of partition${fit.doors ? `, ${fit.doors} inside ${fit.doors === 1 ? 'door' : 'doors'}` : ''}`, fit.cost] as const] : []),
    ...(known && road.cost ? [['Transport beyond 100 km', `${road.trailers} ${road.trailers === 1 ? 'trailer' : 'trailers'} × ${road.extraKm} km`, road.cost] as const] : []),
  ];
  const message = () => [
    `I would like to order and ship this house: ${describe(units)}.`,
    used.length ? `Interiors: ${used.map((k) => `every Shell ${k} with ${blocks[k].inside === 'ready' ? 'the ready-made pod interior' : 'my own design'}`).join('; ')}${blocks.style ? `, furniture in ${blocks.style}` : ''}.` : '',
    '', 'Cost shown (indicative, excl. GST):', ...lines.map(([l, d, a]) => `- ${l} (${d}): ${formatPrice(a)}`), `Total: ${formatPrice(total)}`,
    '', `Ship from: ${shipping.plant.place} (Point A)`, `Ship to: ${dest || '(to be confirmed)'} (Point B)`,
    known ? `${road.trailers} ${road.trailers === 1 ? 'trailer' : 'trailers'}, about ${road.days} ${road.days === 1 ? 'day' : 'days'} on the road.` : '',
    site && place !== 'other' ? `Site: ${site}` : '',
  ].filter((x, i, all) => x !== '' || all[i - 1] !== '').join('\n');

  const print = () => {
    const w = window.open('', '_blank', 'width=900,height=1100'); if (!w) return;
    const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
    w.document.write(`<!doctype html><title>Your Hemisphere One house</title><style>body{font:14px/1.5 system-ui,sans-serif;margin:32px;color:#1b2328}h1{font-size:22px}table{border-collapse:collapse;width:100%}td{padding:6px 4px;border-bottom:1px solid #ddd}td:last-child{text-align:right;white-space:nowrap}tfoot td{font-weight:700;border-bottom:0}.n{color:#666;font-size:12px}</style>
<h1>Your Hemisphere One house</h1><p>${esc(describe(units))} · ${t.sqft} sq.ft. · ${t.floors === 1 ? 'single floor' : `${t.floors} floors`}</p>
<table>${lines.map(([l, d, a]) => `<tr><td>${esc(l)}<br><span class="n">${esc(d)}</span></td><td>${formatPrice(a)}</td></tr>`).join('')}<tfoot><tr><td>Total (indicative, excl. GST)</td><td>${formatPrice(total)}</td></tr></tfoot></table>
<p><b>Point A:</b> ${esc(shipping.plant.place)}<br><b>Point B:</b> ${esc(dest || 'to be confirmed')}${known ? `<br>${road.trailers} trailer(s), about ${road.days} day(s) on the road` : ''}</p>
<p class="n">Indicative figures for a first look. Hemisphere One confirms the price, the route and the date with you.</p>`);
    w.document.close(); w.focus(); w.print();
  };

  return (
    <div className="osh" role="dialog" aria-modal="true" aria-label="Order and ship your house" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="osh__sheet">
        <header className="osh__head">
          <div><p className="osh__eyebrow">Order and shipping</p><h2>Your house, ready to ship</h2></div>
          <button className="osh__x" onClick={onClose} aria-label="Close">×</button>
        </header>
        <div className="osh__grid">
          <section className="osh__col">
            <h3>The house</h3>
            <dl className="osh__facts">
              <div><dt>Area</dt><dd>{t.sqft} sq.ft.</dd></div>
              <div><dt>Shells</dt><dd>{[t.a && `${t.a} × Shell A`, t.b && `${t.b} × Shell B`].filter(Boolean).join(', ')}</dd></div>
              <div><dt>Floors</dt><dd>{Array.from({ length: t.floors }, (_, i) => floorName(i)).join(', ')}</dd></div>
            </dl>
            {used.length > 0 && (
              <div className="osh__designs">
                {used.map((k) => <figure key={k}><DesignThumb t={k} b={designOf(blocks, k)} /><figcaption>Inside every Shell {k}</figcaption></figure>)}
              </div>
            )}
            <h3>The cost</h3>
            <table className="osh__cost">
              <tbody>
                {lines.map(([l, d, a]) => <tr key={l}><td>{l}<small>{d}</small></td><td>{formatPrice(a)}</td></tr>)}
              </tbody>
              <tfoot><tr><td>Total<small>Indicative, plus GST ({Math.round(GST * 100)}%)</small></td><td>{formatPrice(total)}</td></tr></tfoot>
            </table>
          </section>
          <section className="osh__col">
            <h3>Shipping</h3>
            <div className="osh__route">
              <RouteMap to={place === 'other' ? null : to} />
              <div className="osh__ends">
                <p><span className="osh__tag osh__tag--a">A</span><b>{shipping.plant.name}</b><small>{shipping.plant.place}</small></p>
                <label className="osh__field">
                  <span><span className="osh__tag osh__tag--b">B</span>Your site</span>
                  <select value={place} onChange={(e) => setPlace(e.target.value)}>
                    <option value="">Choose the nearest city…</option>
                    {PLACES.map((c) => <option key={c.name} value={c.name}>{c.name}, {c.state}</option>)}
                    <option value="other">Somewhere else (enter the distance)</option>
                  </select>
                </label>
                {place === 'other' && (
                  <label className="osh__field"><span>Road distance from {shipping.plant.place.split(',')[0]}</span><input type="number" min={0} inputMode="numeric" placeholder="km" value={ownKm} onChange={(e) => setOwnKm(e.target.value)} /></label>
                )}
                <label className="osh__field"><span>Site address or PIN code <small>(optional)</small></span><input type="text" value={site} onChange={(e) => setSite(e.target.value)} placeholder="Village, town, PIN" autoComplete="postal-code" /></label>
              </div>
            </div>
            {known ? (
              <dl className="osh__haul">
                <div><dt>Road</dt><dd>~{road.km} km</dd></div>
                <div><dt>Trailers</dt><dd>{road.trailers}</dd></div>
                <div><dt>On the road</dt><dd>~{road.days} {road.days === 1 ? 'day' : 'days'}</dd></div>
                <div><dt>Transport</dt><dd>{road.cost ? formatPrice(road.cost) : 'Included'}</dd></div>
              </dl>
            ) : <p className="osh__note">Choose where the house goes to see the route, the trailers and the transport cost.</p>}
            <p className="osh__note">Each Shell A travels on its own trailer, Shell Bs two to a trailer, as over-width loads with an escort. The first {shipping.includedKm} km are in the delivery line.</p>
          </section>
        </div>
        <footer className="osh__foot">
          <p className="osh__total"><span>Total</span><b>{formatPrice(total)}</b><small>Indicative · plus GST</small></p>
          <button className="osh__print" onClick={print}>Print or save as PDF</button>
          <button className="osh__go" onClick={() => onRequest(message())} disabled={!units.length}>Request shipping</button>
        </footer>
      </div>
    </div>
  );
}
