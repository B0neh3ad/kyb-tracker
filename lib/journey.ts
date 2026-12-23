import type { PathPoint } from "./path";
import { day, start, trip } from "./trip";
import { dayEnds, routeMeters } from "./walk-routes";

// Kilometres from the itinerary, not the length returned by the router.
// Day 2 is provisional. The packed route only starts partway through it.
const itinerary = [
  ["관악 → 하남", 28],
  ["하남 → 팔당 → 국수", 25],
  ["국수 → 용문 → 단월", 32],
  ["단월 → 청운 → 서원면", 29.6],
  ["서원면 → 횡성읍 → 새말", 28.4],
  ["새말 → 둔내", 18.3],
  ["둔내 → 면온 → 장평", 38],
  ["장평 → 진부", 24.9],
  ["진부 → 대관령 → 어흘리", 30],
  ["어흘리 → 안목해변", 18],
] as const;
const total = itinerary.reduce((sum, [, km]) => sum + km, 0);

// Scale each road segment independently so a longer or shorter routing result
// never changes the planned distance of a completed day.
export function plannedKm(meters: number) {
  let km: number = itinerary[0][1];
  for (const [i, end] of dayEnds.entries()) {
    const length = itinerary[i + 1][1];
    if (meters < end) {
      if (!i) return km + length - (end - meters) / 1000;
      const from = dayEnds[i - 1];
      return km + (length * (meters - from)) / (end - from);
    }
    km += length;
  }
  return total;
}

// Only public, recorded samples enter this calculation. Keep the route data
// on the server when the optional walking forecast is disabled.
export function journeyProgress(points: PathPoint[]) {
  const last = points.findLast((p) => !p.markerOnly);
  if (!last) return null;
  const at = Date.parse(last.at);
  if (!trip(at).open) return null;
  const index = Math.floor((at - start) / day);
  const [leg, goal] = itinerary[index];
  const before = itinerary.slice(0, index).reduce((sum, [, km]) => sum + km, 0);
  const meters = routeMeters(last);
  const km = meters === null ? null : plannedKm(meters);
  const daily = km === null ? null : Math.max(0, Math.min(goal, km - before));

  // The first fix of the KST day excludes the overnight gap. Include stops
  // between reports and never use the change in planned kilometres as speed.
  const first = points.find(
    (p) => !p.markerOnly && Date.parse(p.at) >= start + index * day,
  )!;
  const elapsed = at - Date.parse(first.at);
  const recorded = (last.meters - first.meters) / 1000;
  const speed = elapsed > 0 ? (recorded * 3600000) / elapsed : null;
  return {
    km,
    total,
    daily,
    goal,
    leg,
    speed,
    recorded,
    from: first.at,
    at: last.at,
  };
}

export type Journey = NonNullable<ReturnType<typeof journeyProgress>>;
