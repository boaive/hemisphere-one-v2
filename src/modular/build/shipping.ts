/** The order's sums beyond the estimate: the interiors from the planner's designs, and the road from the plant to the site. */
import { shipping } from '../data/shipping';
import type { Unit } from './model';
import { designOf, gridOf, isOuter, type BlocksState } from './block';

/** straight-line kilometres between two places */
export function crowKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const roadKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.round(crowKm(a, b) * shipping.roadFactor);

export interface Haul { km: number; trailers: number; extraKm: number; cost: number; days: number }
export function haul(units: readonly Unit[], km: number): Haul {
  const A = units.filter((u) => u.t === 'A').length, B = units.length - A;
  const trailers = Math.ceil(A / shipping.perTrailer.A) + Math.ceil(B / shipping.perTrailer.B);
  const extraKm = Math.max(0, km - shipping.includedKm);
  return { km, trailers, extraKm, cost: Math.round((trailers * extraKm * shipping.perKm) / 1000) * 1000, days: Math.max(1, Math.ceil(km / shipping.kmPerDay)) };
}

export interface Fitout { partitions: number; doors: number; cost: number; shells: number }
/** the planner's partitions and inside doors, once for every shell that uses its type's design */
export function fitout(units: readonly Unit[], blocks: BlocksState): Fitout {
  let partitions = 0, doors = 0, shells = 0;
  for (const u of units) {
    const b = designOf(blocks, u.t); if (!b.walls.length) continue;
    shells++; partitions += b.walls.length * gridOf(u.t, b).step;
    doors += b.doors.filter((k) => !isOuter(k, u.t, b)).length;
  }
  return { partitions, doors, shells, cost: Math.round((partitions * shipping.partition + doors * shipping.innerDoor) / 1000) * 1000 };
}
