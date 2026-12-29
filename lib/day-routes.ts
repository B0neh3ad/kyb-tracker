import { approachFor } from "./approach";
import { walkEnd, walks } from "./itinerary";
import type { PathPoint } from "./path";
import { dayIndex, distance, type Geo } from "./trip";
import goals from "./walk-goals.json";
import { roadSection, routeMeters } from "./walk-routes";

export type DayRoute = {
  recorded: Geo[][];
  planned: Geo[];
  estimated: boolean;
};

export function dayRoutes(points: PathPoint[], today: number) {
  const days: DayRoute[] = walks.map(() => ({
    recorded: [],
    planned: [],
    estimated: false,
  }));
  const approach = approachFor(points[0]);
  if (approach) {
    // The estimated approach has no timestamps. Split at the Misa stop.
    const misa = { lat: 37.563, lng: 127.199 };
    const split = approach.reduce(
      (best, p, i) =>
        distance(p, misa) < distance(approach[best], misa) ? i : best,
      0,
    );
    days[0].recorded.push(approach.slice(0, split + 1));
    days[1].recorded.push(approach.slice(split));
    days[0].estimated = days[1].estimated = true;
  }
  let last: PathPoint | undefined;
  let latestDay = -1;
  for (const p of points) {
    if (p.markerOnly) continue;
    const index = dayIndex(Date.parse(p.at));
    if (!days[index]) continue;
    const lines = days[index].recorded;
    const split = last && (p.bridge || p.segment !== last.segment);
    if (!lines.length || split) lines.push(last && !split ? [last] : []);
    const line = lines.at(-1)!;
    if (last && !split && p.via) line.push(...p.via);
    line.push(p);
    last = p;
    latestDay = index;
  }
  if (last && Date.parse(last.at) >= walkEnd) return { days, last };
  const progress = last && routeMeters(last);
  for (let i = 1; i < days.length; i++) {
    const route = days[i];
    if (route.recorded.length && (i < latestDay || i < today)) continue;
    const start = goals[i - 2]?.meters ?? 0;
    route.planned = roadSection(
      i === latestDay && progress != null ? Math.max(start, progress) : start,
      goals[i - 1].meters,
    );
  }
  return { days, last };
}
