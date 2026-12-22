import { distance, Geo } from "./trip";

export type Sample = Geo & { id: string; at: string; segment: number };
export type PathPoint = Sample & {
  meters: number;
  bridge?: boolean;
  report?: boolean;
  markerOnly?: boolean;
};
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
export function pathFrom(
  samples: Sample[],
  bridges?: ReadonlySet<number>,
): PathPoint[] {
  let meters = 0,
    segment = 0;
  return samples.map((p, i) => {
    if (i) {
      const previous = samples[i - 1];
      const bridge = bridges?.has(i);
      const step = linkMeters(
        previous,
        bridge ? { ...p, segment: previous.segment } : p,
      );
      if (step === null) segment++;
      else {
        meters += step;
        if (bridge && step > 0) return { ...p, meters, segment, bridge: true };
      }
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
  if (points[lo] && Date.parse(points[lo].at) === time) {
    while (points[lo + 1] && Date.parse(points[lo + 1].at) === time) lo++;
    return { ...points[lo], estimated: false };
  }
  let left = lo - 1;
  while (points[left]?.markerOnly) left--;
  while (points[lo]?.markerOnly) lo++;
  const a = points[left],
    b = points[lo];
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

// GPX previews only. File boundaries can be bridged, explicit pauses within
// a recording cannot. Keep the first recording in overlapping time ranges.
export function joinWalks(walks: Sample[][]) {
  const ordered = walks
    .filter((w) => w.length)
    .sort(
      (a, b) =>
        Date.parse(a[0].at) - Date.parse(b[0].at) ||
        Date.parse(b.at(-1)!.at) - Date.parse(a.at(-1)!.at),
    );
  const samples: Sample[] = [];
  const boundaries = new Set<number>();
  let segment = 0,
    overlap = false;
  for (const walk of ordered) {
    const previous = samples.at(-1);
    const cutoff = previous ? Date.parse(previous.at) : -Infinity;
    const start = walk.findIndex((p) => Date.parse(p.at) > cutoff);
    if (Date.parse(walk[0].at) < cutoff) overlap = true;
    if (start < 0) continue;
    if (previous && (!start || walk[start].segment === walk[start - 1].segment))
      boundaries.add(samples.length);
    for (let i = start; i < walk.length; i++) {
      const p = walk[i];
      if (i > 0 && p.segment !== walk[i - 1].segment) segment++;
      samples.push({ ...p, id: String(samples.length), segment });
    }
  }
  const points = pathFrom(samples, boundaries);
  let separated = 0,
    bridges = 0;
  for (const i of boundaries) {
    const p = points[i],
      prev = points[i - 1];
    if (p.segment !== prev.segment) separated++;
    else if (p.bridge) bridges++;
  }
  return { points, separated, bridges, overlap };
}
