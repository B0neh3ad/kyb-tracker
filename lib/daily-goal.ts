import { itinerary } from "./itinerary";
import type { Geo } from "./trip";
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
