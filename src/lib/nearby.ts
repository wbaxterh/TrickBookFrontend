import type { MapPin } from './api/spots';

export type Point = { latitude: number; longitude: number };
export const radiusMiles = 25;
const rad = Math.PI / 180;
// Only the outward-rounded map viewport goes to the public map endpoint.
export function nearbyBounds({ latitude, longitude }: Point) {
  const delta = radiusMiles / 69;
  const lat = Math.abs(latitude) + delta;
  const span = lat >= 90 ? 180 : Math.min(180, delta / Math.cos(lat * rad));
  const min = Math.floor(10 * (longitude - span)) / 10;
  const max = Math.ceil(10 * (longitude + span)) / 10;
  return {
    minLat: Math.max(-90, Math.floor(10 * (latitude - delta)) / 10),
    maxLat: Math.min(90, Math.ceil(10 * (latitude + delta)) / 10),
    minLng: max - min >= 360 ? -180 : min < -180 ? min + 360 : min,
    maxLng: max - min >= 360 ? 180 : max > 180 ? max - 360 : max,
  };
}
export function distanceMiles(center: Point, pin: Point) {
  const a =
    Math.sin(((pin.latitude - center.latitude) * rad) / 2) ** 2 +
    Math.cos(center.latitude * rad) *
      Math.cos(pin.latitude * rad) *
      Math.sin(((pin.longitude - center.longitude) * rad) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(Math.min(1, a)));
}
export function nearbyPicks(pins: MapPin[], center: Point, sports: string[]) {
  const seen = new Set<string>();
  return pins
    .flatMap((pin) => {
      if (
        !pin._id ||
        !pin.name ||
        !pin.imageURL?.startsWith('https://') ||
        !Number.isFinite(pin.latitude) ||
        !Number.isFinite(pin.longitude) ||
        Math.abs(pin.latitude) > 90 ||
        Math.abs(pin.longitude) > 180
      )
        return [];
      const miles = distanceMiles(center, pin);
      if (miles > radiusMiles) return [];
      const match = pin.sportTypes?.some((s) => sports.includes(s));
      const rating = Number.isFinite(pin.rating) ? Math.max(0, Math.min(5, pin.rating ?? 0)) : 0;
      const score =
        (match ? 12 : 0) + (pin.category === 'park' ? 3 : 0) + rating * 1.5 - miles * 0.6;
      return [{ ...pin, imageURL: pin.imageURL, miles, score }];
    })
    .sort((a, b) => b.score - a.score || a.miles - b.miles)
    .filter((p) => {
      if (seen.has(p.imageURL)) return false;
      seen.add(p.imageURL);
      return true;
    })
    .slice(0, 12);
}
