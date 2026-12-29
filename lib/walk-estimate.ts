import type { PathPoint } from "./path";
import { walkEnd } from "./itinerary";
import { day, distance, trip } from "./trip";

const minute = 60_000;
const hour = 60 * minute;
const kst = 9 * hour;
const wake = 10,
  sleep = 23;
const maxSpeed = 6;
export const reportWindow = 15 * minute;
const normalWindow = 30 * minute;
const sparseWindow = 90 * minute;
const minSparseSpeed = 1.2;
const minSample = 30_000;
const targetSample = 3 * minute;
// A rolling 24 hours includes at most one day's worth of walking.
export const maxTravelMeters = (sleep - wake) * maxSpeed * 1000;

export function walkingHours(now: number) {
  const localHour = new Date(now + kst).getUTCHours();
  return (
    localHour >= wake && localHour < sleep && trip(now).open && now < walkEnd
  );
}

// A long gap can include breaks. Blend its average with the median of
// three recent walking intervals, never carrying a speed through a stop.
function sparseSpeed(points: PathPoint[], index: number, measured: number) {
  let end = points[index];
  const since = Date.parse(end.at) - hour;
  const speeds: number[] = [];
  for (let i = index - 1; i >= 0; i--) {
    const p = points[i];
    if (p.markerOnly) continue;
    const t = Date.parse(p.at);
    const elapsed = Date.parse(end.at) - t;
    if (
      end.bridge ||
      p.segment !== end.segment ||
      t < since ||
      !walkingHours(t) ||
      elapsed <= 0 ||
      elapsed > normalWindow
    )
      break;
    const meters = end.via?.length ? end.meters - p.meters : distance(p, end);
    const speed = (meters * 3600) / elapsed;
    if (!Number.isFinite(speed) || speed < minSparseSpeed) break;
    if (elapsed >= targetSample) {
      if (speed > maxSpeed) break;
      speeds.push(speed);
      if (speeds.length === 3) {
        speeds.sort((a, b) => a - b);
        return (measured + speeds[1]) / 2;
      }
    }
    end = p;
  }
  return measured;
}

// Public reports are rounded to a ~100 m grid. Measure net progress over
// several minutes to damp grid jumps, limiting the lookback on turns.
export function recentWalk(points: PathPoint[]) {
  const last = points.at(-1);
  if (!last || last.markerOnly) return null;
  const at = Date.parse(last.at);
  if (!walkingHours(at)) return null;

  let start = last;
  let startIndex = points.length - 1;
  let hasBends = false;
  for (let i = points.length - 2; i >= 0; i--) {
    const p = points[i];
    if (p.markerOnly) continue;
    const t = Date.parse(p.at);
    const from = Date.parse(start.at);
    // A one-cell jump just after a gap can look faster than walking.
    // Prefer the fresh pair unless it is too short or dominated by rounding.
    const span = at - from;
    const displacement = distance(start, last);
    const roundedJump =
      span < minute &&
      displacement <= 150 &&
      displacement * 3600 > span * maxSpeed;
    const window =
      span < minSample || roundedJump ? sparseWindow : reportWindow;
    if (
      start.bridge ||
      p.segment !== last.segment ||
      !walkingHours(t) ||
      t >= from ||
      at - t > window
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
    if (start.via?.length) hasBends = true;
    start = p;
    startIndex = i;
    if (at - t >= targetSample) break;
  }
  const elapsed = at - Date.parse(start.at);
  // The recorded cumulative distance already includes matched road bends.
  // Keep net displacement for raw grid samples to avoid counting GPS jitter.
  const meters = hasBends ? last.meters - start.meters : distance(start, last);
  if (elapsed < minSample || meters < 30) return null;
  const kmh = (meters * 3600) / elapsed;
  if (!Number.isFinite(kmh) || kmh < 0.6 || kmh > 10) return null;
  // Do not restart a forecast from a long near-stationary gap.
  const plausible = kmh >= minSparseSpeed && kmh <= maxSpeed;
  if (elapsed > normalWindow && !plausible) return null;
  const speed =
    elapsed > reportWindow && plausible
      ? sparseSpeed(points, startIndex, kmh)
      : Math.min(maxSpeed, kmh);
  return {
    last,
    at,
    speed,
    latPerMs: ((last.lat - start.lat) / elapsed) * (speed / kmh),
    lngPerMs: ((last.lng - start.lng) / elapsed) * (speed / kmh),
  };
}

export function forecastAge(walk: { at: number } | null, now: number) {
  if (!walk || !walkingHours(now)) return null;
  const age = now - walk.at;
  if (age < 0 || age >= day) return null;
  // Both endpoints are in walking hours. Within 24 hours a date change
  // therefore spans exactly one night, which counts for expiry, not travel.
  const overnight =
    Math.floor((now + kst) / day) !== Math.floor((walk.at + kst) / day);
  return overnight ? age - (day - (sleep - wake) * hour) : age;
}

export function currentSpeed(
  forecast: { at: number; speed: number; limit: number } | null,
  now: number,
) {
  const age = forecastAge(forecast, now);
  if (
    !forecast ||
    age === null ||
    (age * forecast.speed) / 3600 >= forecast.limit
  )
    return null;
  return forecast.speed;
}
