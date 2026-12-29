import type { PathPoint } from "./path";
import { day, dayIndex, start, trip } from "./trip";
import goals from "./walk-goals.json";
import { planWalk, routeMeters } from "./walk-routes";
import { itinerary, total, walkEnd, walks } from "./itinerary";

// Scale each packed day to the distance shown in the itinerary.
export function plannedKm(meters: number) {
  let km: number = walks[0][1];
  for (const [i, { meters: end }] of goals.entries()) {
    const length = walks[i + 1][1];
    if (meters < end) {
      if (!i) return km + length - (end - meters) / 1000;
      const from = goals[i - 1].meters;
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
  const index = Math.min(dayIndex(at), itinerary.length - 1);
  const [leg, planned] = itinerary[index];
  if (planned === null) {
    // A report on the swim day must not undo the previous day's finish.
    const finish = points.findLast(
      (p) => !p.markerOnly && Date.parse(p.at) < walkEnd,
    );
    const meters = routeMeters(finish ?? last);
    return {
      km: meters === null ? null : plannedKm(meters),
      total,
      daily: null,
      goal: 0,
      leg,
      forecast: null,
      at: last.at,
    };
  }
  // Use the exact flag position, not the rounded distance in the schedule.
  const destination = goals[index - 1];
  const target = destination ? plannedKm(destination.meters) : planned;
  const meters = routeMeters(last);
  const km = meters === null ? null : plannedKm(meters);

  // Keep the scheduled destination, but start from today's first public
  // position on the route, even if yesterday ended short of its goal.
  let goal: number = planned;
  let daily = null;
  if (km !== null) {
    const midnight = start + index * day;
    for (const point of points) {
      if (point.markerOnly || Date.parse(point.at) < midnight) continue;
      const first = point === last ? meters : routeMeters(point);
      if (first === null) continue;
      const from = plannedKm(first);
      goal = Math.max(0, target - from);
      daily = Math.max(0, Math.min(goal, km - from));
      break;
    }
  }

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
