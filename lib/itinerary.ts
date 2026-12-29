import { day, dayIndex, stamp, start, trip } from "./trip";
import type { Journey } from "./journey";

export const departure = "서울대 정문";
export const destination = "사근진해변";

// Kilometres from the itinerary, not the length returned by the router.
// Day 2 is provisional. The packed route only starts partway through it.
export const walks = [
  [`${departure} → 하남`, 28],
  ["하남 → 팔당 → 국수", 25],
  ["국수 → 용문 → 단월", 32],
  ["단월 → 청운 → 횡성읍", 35.8],
  ["횡성읍 → 둔내", 27.3],
  ["둔내 → 장평", 28.6],
  ["장평 → 진부", 18.7],
  ["진부 → 횡계", 17.6],
  [`횡계 → 대관령 정상(일출) → ${destination}`, 32.5],
] as const;
// The last calendar day has an event but no walking leg.
export const itinerary = [...walks, ["입수", null]] as const;
// The 17:57 KST report was confirmed as the finish at Sageunjin.
// The public point is about 208 m from the planned pin on the same beach.
export const walkEnd = Date.parse("2026-12-29T17:57:00+09:00");
export const passDay = dayIndex(Date.parse("2026-12-29T00:00:00+09:00"));
export const planEnd = start + itinerary.length * day;
export const total = walks.reduce((sum, [, km]) => sum + km, 0);

// Advance with the viewer's server-synchronised clock even if the track API
// returns "unchanged". Outside the trip, retain the last dated result.
export function dailyPlan(journey: Journey, now: number) {
  const recorded = Date.parse(journey.at);
  const current = trip(now).open && now < planEnd;
  const time = current ? now : Math.min(recorded, planEnd - 1);
  const index = dayIndex(time);
  const [leg, planned] = itinerary[index];
  const waiting = planned !== null && current && index !== dayIndex(recorded);
  return {
    label: trip(time).label,
    leg,
    date: current ? "오늘" : stamp(time).slice(0, 5),
    waiting,
    daily: planned === null ? null : waiting ? 0 : journey.daily,
    goal: planned === null ? null : waiting ? planned : journey.goal,
  };
}
