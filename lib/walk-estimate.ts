import type { PathPoint } from "./path";
import { distance, trip } from "./trip";

const minute = 60_000;
const maxAge = 15 * minute;

export function walkingHours(now: number) {
  const hour = new Date(now + 9 * 60 * minute).getUTCHours();
  return hour >= 10 && hour < 23 && trip(now).open;
}

// Public reports are rounded to a ~100 m grid. Measure net progress over
// several minutes to damp grid jumps, limiting the lookback on turns.
export function recentWalk(points: PathPoint[]) {
  const last = points.at(-1);
  if (!last || last.markerOnly) return null;
  const at = Date.parse(last.at);
  if (!walkingHours(at)) return null;

  let start = last;
  for (let i = points.length - 2; i >= 0; i--) {
    const p = points[i];
    if (p.markerOnly) continue;
    const t = Date.parse(p.at);
    if (
      start.bridge ||
      p.segment !== last.segment ||
      !walkingHours(t) ||
      t >= Date.parse(start.at) ||
      at - t > maxAge
    )
      break;
    // Stop averaging at an abrupt turn. Otherwise the previous heading
    // could send the marker backwards after a reversal.
    if (start === last) {
      if (distance(p, last) === 0) return null;
    } else {
      const east = Math.cos((last.lat * Math.PI) / 180);
      const alignment =
        (last.lat - start.lat) * (start.lat - p.lat) +
        (last.lng - start.lng) * (start.lng - p.lng) * east * east;
      if (alignment <= 0) break;
    }
    start = p;
    if (at - t >= 3 * minute) break;
  }
  const elapsed = at - Date.parse(start.at);
  const meters = distance(start, last);
  if (elapsed < 30_000 || meters < 30) return null;
  const kmh = (meters * 3600) / elapsed;
  if (!Number.isFinite(kmh) || kmh < 0.6 || kmh > 10) return null;
  const speed = Math.min(6, kmh);
  return {
    last,
    at,
    speed,
    latPerMs: ((last.lat - start.lat) / elapsed) * (speed / kmh),
    lngPerMs: ((last.lng - start.lng) / elapsed) * (speed / kmh),
  };
}

export function forecastAge(walk: ReturnType<typeof recentWalk>, now: number) {
  if (!walk || !walkingHours(now)) return null;
  const age = now - walk.at;
  return age >= 0 && age < maxAge ? age : null;
}
