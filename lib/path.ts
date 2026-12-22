import { distance, Geo } from "./trip";

export type Sample = Geo & { id: string; at: string; segment: number };
export type PathPoint = Sample & {
  meters: number;
  bridge?: boolean;
  report?: boolean;
  markerOnly?: boolean;
};
export function linkMeters(a: Sample, b: Sample) {
  return Date.parse(b.at) > Date.parse(a.at) ? distance(a, b) : null;
}

// Segment changes indicate estimated links between GPS recordings. Keep the
// boundary for GPX export/import, but include the link in distance and time.
export function pathFrom(samples: Sample[]): PathPoint[] {
  let meters = 0,
    segment = 0;
  return samples.map((p, i) => {
    const prev = samples[i - 1];
    if (prev) {
      const step = linkMeters(prev, p);
      meters += step ?? 0;
      if (prev.segment !== p.segment || step === null) {
        segment++;
        if (step) return { ...p, meters, segment, bridge: true };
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

// Keep the first recording in overlapping time ranges.
export function joinWalks(walks: Sample[][]) {
  const ordered = walks
    .filter((w) => w.length)
    .sort(
      (a, b) =>
        Date.parse(a[0].at) - Date.parse(b[0].at) ||
        Date.parse(b.at(-1)!.at) - Date.parse(a.at(-1)!.at),
    );
  const samples: Sample[] = [];
  let segment = 0,
    overlap = false;
  for (const walk of ordered) {
    const previous = samples.at(-1);
    const cutoff = previous ? Date.parse(previous.at) : -Infinity;
    const start = walk.findIndex((p) => Date.parse(p.at) > cutoff);
    if (Date.parse(walk[0].at) < cutoff) overlap = true;
    if (start < 0) continue;
    if (previous) segment++;
    for (let i = start; i < walk.length; i++) {
      const p = walk[i];
      if (i > 0 && p.segment !== walk[i - 1].segment) segment++;
      samples.push({ ...p, id: String(samples.length), segment });
    }
  }
  const points = pathFrom(samples);
  return { points, bridges: points.filter((p) => p.bridge).length, overlap };
}
