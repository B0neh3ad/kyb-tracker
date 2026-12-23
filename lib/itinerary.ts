export const departure = "서울대 정문";

// Kilometres from the itinerary, not the length returned by the router.
// Day 2 is provisional. The packed route only starts partway through it.
export const itinerary = [
  [`${departure} → 하남`, 28],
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
export const total = itinerary.reduce((sum, [, km]) => sum + km, 0);
