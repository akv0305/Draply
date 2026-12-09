// Great-circle distance in kilometres between two {lat,lng} points.
// Returns distance in km. Uses mean Earth radius 6371 km.
export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Max pickup distance (store → rider) for auto-assignment.
// Reads NEXT_PUBLIC_RIDER_MAX_RADIUS_KM; falls back to 5 if missing,
// non-numeric, <= 0 or > 100.
export function getRiderMaxRadiusKm(): number {
  const raw = process.env.NEXT_PUBLIC_RIDER_MAX_RADIUS_KM;
  const n = raw ? Number(raw) : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > 100) return 5;
  return n;
}
