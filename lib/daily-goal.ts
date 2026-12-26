import { itinerary } from "./itinerary";
import { day, dayIndex, distance, start, trip, type Geo } from "./trip";
import type { PathPoint } from "./path";
import goals from "./walk-goals.json";

export type DailyGoal = Geo & { index: number; destination: string };

// The packed walking itinerary starts on DAY 2. Leave unmapped days blank.
export function plannedGoal(index: number): DailyGoal | null {
  const point = goals[index - 1];
  if (!point || !itinerary[index]) return null;
  return {
    ...point,
    index,
    destination: itinerary[index][0].split(" → ").at(-1)!,
  };
}

const hour = 3_600_000;
const restMinutes = 45;
const goalRadiusMeters = 400;
const movementRadiusMeters = 150;

export function restingNearGoal(points: readonly PathPoint[], now: number) {
  const localHour = new Date(now + 9 * hour).getUTCHours();
  if (!trip(now).open || (localHour < 23 && localHour >= 6)) return false;

  // Before dawn the most relevant goal is the previous day's destination.
  const index = dayIndex(now) - (localHour < 6 ? 1 : 0);
  const goal = plannedGoal(index);
  const last = points.at(-1);
  if (!goal || !last || distance(last, goal) > goalRadiusMeters) return false;

  const evening = start + index * day + 18 * hour;
  let stationarySince = Date.parse(last.at);
  if (stationarySince < evening || stationarySince > now) return false;
  for (let i = points.length - 2; i >= 0; i--) {
    const point = points[i];
    const at = Date.parse(point.at);
    if (at < evening || distance(point, last) > movementRadiusMeters) break;
    stationarySince = at;
  }
  return now - stationarySince >= restMinutes * 60_000;
}
