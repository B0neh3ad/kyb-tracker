import { distance, Geo } from "./trip";

export type Sample = Geo & { id: string; at: string; segment: number };
export type PathPoint = Sample & { meters: number };
// 9 km/h plus the combined rounding error of two 100 m grid cells.
export function walkLimit(gapMs: number) {
  return (gapMs / 1000) * 2.5 + 150;
}
export function linkMeters(a: Sample, b: Sample) {
  const gap = Date.parse(b.at) - Date.parse(a.at);
  if (a.segment !== b.segment || !(gap > 0)) return null;
  const d = distance(a, b);
  return d <= walkLimit(gap) ? d : null;
}

// Keep DB segment IDs as hard sharing boundaries. Derived breaks can disappear
// when the owner removes an erroneous intermediate report.
export function pathFrom(samples: Sample[]): PathPoint[] {
  let meters = 0,
    segment = 0;
  return samples.map((p, i) => {
    if (i) {
      const step = linkMeters(samples[i - 1], p);
      if (step === null) segment++;
      else meters += step;
    }
    return { ...p, meters, segment };
  });
}

export function positionAt(points: PathPoint[], time: number) {
  let lo = 0,
    hi = points.length;
  while (lo < hi) {
    const middle = (lo + hi) >>> 1;
    if (Date.parse(points[middle].at) < time) lo = middle + 1;
    else hi = middle;
  }
  const a = points[lo - 1],
    b = points[lo];
  if (b && Date.parse(b.at) === time) return { ...b, estimated: false };
  if (!a || !b || linkMeters(a, b) === null) return null;
  const ratio =
    (time - Date.parse(a.at)) / (Date.parse(b.at) - Date.parse(a.at));
  return {
    lat: a.lat + (b.lat - a.lat) * ratio,
    lng: a.lng + (b.lng - a.lng) * ratio,
    meters: Math.round(a.meters + (b.meters - a.meters) * ratio),
    estimated: true,
  };
}
