import type { PathPoint } from "./path";
import { day, start, trip } from "./trip";
import { dayEnds, planWalk, routeMeters } from "./walk-routes";
import { itinerary, total } from "./itinerary";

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

  // Share only the forecast parameters. The speed display doesn't need
  // the route geometry, even when the map overlay is switched off.
  const plan = planWalk(points);
  return {
    km,
    total,
    daily,
    goal,
    leg,
    forecast: plan
      ? { at: plan.walk.at, speed: plan.walk.speed, limit: plan.limit }
      : null,
    at: last.at,
  };
}

export type Journey = NonNullable<ReturnType<typeof journeyProgress>>;
