import { dayIndex, stamp, trip } from "./trip";
import type { Journey } from "./journey";

export const departure = "서울대 정문";

// Kilometres from the itinerary, not the length returned by the router.
// Day 2 is provisional. The packed route only starts partway through it.
export const itinerary = [
  [`${departure} → 하남`, 28],
  ["하남 → 팔당 → 국수", 25],
  ["국수 → 용문 → 단월", 32],
  ["단월 → 청운 → 횡성읍", 35.8],
  ["횡성읍 → 새말 → 둔내", 31.6],
  ["둔내 → 면온", 14.7],
  ["면온 → 장평", 11.8],
  ["장평 → 진부", 18.7],
  ["진부 → 횡계", 16.9],
  ["횡계 → 대관령 정상(일출) → 안목해변", 31.2],
] as const;
export const total = itinerary.reduce((sum, [, km]) => sum + km, 0);

// Advance with the viewer's server-synchronised clock even if the track API
// returns "unchanged". Outside the trip, retain the last dated result.
export function dailyPlan(journey: Journey, now: number) {
  const recorded = Date.parse(journey.at);
  const current = trip(now).open;
  const time = current ? now : recorded;
  const index = dayIndex(time);
  const waiting = index !== dayIndex(recorded);
  const [leg, planned] = itinerary[index];
  return {
    label: trip(time).label,
    leg,
    date: current ? "오늘" : stamp(recorded).slice(0, 5),
    waiting,
    daily: waiting ? 0 : journey.daily,
    goal: waiting ? planned : journey.goal,
  };
}
