/**
 * Order and shipping (Phase 8): from the plant (Point A) to the visitor's site (Point B).
 *
 * CONFIRM: every figure here is a placeholder for Hemisphere One to set. None was supplied (asked 2026-12-03: transport per km,
 * interior rates). They are kept apart from data/pricing.ts on purpose: that list has to match the admin panel's published
 * price list key for key (build/rates.ts), and these are not in it yet.
 */
export const shipping = {
  /** Point A. The plant's location was not given; the Mumbai office stands in for it. */
  plant: { name: 'Hemisphere One plant', place: 'Mumbai, Maharashtra', lat: 19.12, lon: 72.85 },
  /** The delivery line in the estimate already covers this many road kilometres. */
  includedKm: 100,
  /** A trailer and its over-width escort, a road kilometre beyond the included distance, loaded one way. */
  perKm: 95,
  /** Road distance against the straight line between two places. */
  roadFactor: 1.25,
  /** Shells to a trailer: a Shell A fills one; two Shell Bs share one. */
  perTrailer: { A: 1, B: 2 },
  /** An over-width load keeps to about this much road a day. */
  kmPerDay: 320,
  /** Interior fit-out of the planner's designs: a metre of partition, an inside door. */
  partition: 2_800,
  innerDoor: 14_000,
} as const;

/** Places to ship to, for the distance and the map (latitude, longitude). */
export const PLACES: { name: string; state: string; lat: number; lon: number }[] = [
  { name: 'Mumbai', state: 'Maharashtra', lat: 19.08, lon: 72.88 },
  { name: 'Thane', state: 'Maharashtra', lat: 19.22, lon: 72.98 },
  { name: 'Pune', state: 'Maharashtra', lat: 18.52, lon: 73.86 },
  { name: 'Nashik', state: 'Maharashtra', lat: 20.0, lon: 73.79 },
  { name: 'Aurangabad', state: 'Maharashtra', lat: 19.88, lon: 75.34 },
  { name: 'Kolhapur', state: 'Maharashtra', lat: 16.7, lon: 74.24 },
  { name: 'Nagpur', state: 'Maharashtra', lat: 21.15, lon: 79.09 },
  { name: 'Panaji', state: 'Goa', lat: 15.49, lon: 73.83 },
  { name: 'Surat', state: 'Gujarat', lat: 21.17, lon: 72.83 },
  { name: 'Vadodara', state: 'Gujarat', lat: 22.31, lon: 73.18 },
  { name: 'Ahmedabad', state: 'Gujarat', lat: 23.02, lon: 72.57 },
  { name: 'Rajkot', state: 'Gujarat', lat: 22.3, lon: 70.8 },
  { name: 'Indore', state: 'Madhya Pradesh', lat: 22.72, lon: 75.86 },
  { name: 'Bhopal', state: 'Madhya Pradesh', lat: 23.26, lon: 77.41 },
  { name: 'Jaipur', state: 'Rajasthan', lat: 26.91, lon: 75.79 },
  { name: 'Udaipur', state: 'Rajasthan', lat: 24.59, lon: 73.71 },
  { name: 'Delhi', state: 'Delhi', lat: 28.61, lon: 77.21 },
  { name: 'Chandigarh', state: 'Chandigarh', lat: 30.73, lon: 76.78 },
  { name: 'Lucknow', state: 'Uttar Pradesh', lat: 26.85, lon: 80.95 },
  { name: 'Patna', state: 'Bihar', lat: 25.59, lon: 85.14 },
  { name: 'Kolkata', state: 'West Bengal', lat: 22.57, lon: 88.36 },
  { name: 'Guwahati', state: 'Assam', lat: 26.14, lon: 91.74 },
  { name: 'Bhubaneswar', state: 'Odisha', lat: 20.3, lon: 85.82 },
  { name: 'Raipur', state: 'Chhattisgarh', lat: 21.25, lon: 81.63 },
  { name: 'Hyderabad', state: 'Telangana', lat: 17.39, lon: 78.49 },
  { name: 'Visakhapatnam', state: 'Andhra Pradesh', lat: 17.69, lon: 83.22 },
  { name: 'Bengaluru', state: 'Karnataka', lat: 12.97, lon: 77.59 },
  { name: 'Mangaluru', state: 'Karnataka', lat: 12.91, lon: 74.86 },
  { name: 'Chennai', state: 'Tamil Nadu', lat: 13.08, lon: 80.27 },
  { name: 'Coimbatore', state: 'Tamil Nadu', lat: 11.02, lon: 76.96 },
  { name: 'Madurai', state: 'Tamil Nadu', lat: 9.93, lon: 78.12 },
  { name: 'Kochi', state: 'Kerala', lat: 9.93, lon: 76.27 },
  { name: 'Thiruvananthapuram', state: 'Kerala', lat: 8.52, lon: 76.94 },
];
