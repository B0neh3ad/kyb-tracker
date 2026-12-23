// This module and the generated geometry are one lazy, content-hashed chunk.
import packed from "./walk-data.json";
import { distance, type Geo } from "./trip";
import type { PathPoint, RoadLink } from "./path";
import {
  forecastAge,
  recentWalk,
  maxTravelMeters,
  reportWindow,
} from "./walk-estimate";

type Vertex = Geo & { meters: number };
type Walk = NonNullable<ReturnType<typeof recentWalk>>;
function decode({ data, blocks, anchors }: (typeof packed)[number]) {
  let cursor = 0,
    x = 0,
    y = 0,
    m = 0;
  function delta() {
    let n = 0,
      shift = 0,
      b;
    do {
      b = data.charCodeAt(cursor++) - 63;
      n |= (b & 31) << shift;
      shift += 5;
    } while (b >= 32);
    return n & 1 ? ~(n >>> 1) : n >>> 1;
  }
  const points: Vertex[] = [];
  while (cursor < data.length) {
    x += delta();
    y += delta();
    m += delta();
    points.push({ lng: x / 1e5, lat: y / 1e5, meters: m / 10 });
  }
  return { points, blocks, anchors: anchors.map((i) => points[i]) };
}
type Route = ReturnType<typeof decode>;
const [main, ...alternatives] = packed.map(decode);
function mix(a: Geo, b: Geo, f: number) {
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}
type Match = { route: Route; index: number; point: Vertex; offset: number };
function nearest(route: Route, p: Geo, limit: number) {
  const { points, blocks } = route;
  const north = 111195,
    east = north * Math.cos((p.lat * Math.PI) / 180);
  let best: Match | null = null;
  for (let block = 0; block < blocks.length; block++) {
    const [left, low, right, high] = blocks[block];
    if (
      (left / 1e5 - p.lng) * east > limit ||
      (p.lng - right / 1e5) * east > limit ||
      (low / 1e5 - p.lat) * north > limit ||
      (p.lat - high / 1e5) * north > limit
    )
      continue;
    const end = Math.min(points.length - 1, block * 32 + 32);
    for (let i = block * 32; i < end; i++) {
      const a = points[i],
        b = points[i + 1];
      const x = (p.lng - a.lng) * east,
        y = (p.lat - a.lat) * north;
      const dx = (b.lng - a.lng) * east,
        dy = (b.lat - a.lat) * north;
      const f = Math.min(
        1,
        Math.max(0, (x * dx + y * dy) / (dx * dx + dy * dy || 1)),
      );
      const offset = Math.hypot(x - dx * f, y - dy * f);
      if (offset > limit) continue;
      limit = offset;
      best = {
        route,
        index: i,
        offset,
        point: {
          ...mix(a, b, f),
          meters: a.meters + (b.meters - a.meters) * f,
        },
      };
    }
  }
  return best;
}
// Match measured endpoints independently of the optional live forecast.
// Continue from an already matched endpoint only when the next road shares it.
const roadRadius = 100;
const roads = [main, ...alternatives];
export function roadBetween(
  a: Geo,
  b: Geo,
  anchor?: Geo,
): RoadLink | undefined {
  const direct = distance(a, b);
  let best: { start: Match; end: Match; score: number } | undefined;
  for (const route of roads) {
    const start = nearest(route, a, roadRadius);
    if (!start || (anchor && distance(anchor, start.point) > 1)) continue;
    const end = nearest(route, b, roadRadius);
    if (!end) continue;
    const along = Math.abs(end.point.meters - start.point.meters);
    const offset = start.offset + end.offset;
    // At a hairpin or crossing, nearby positions can project kilometres apart.
    if (along > direct * 3 + roadRadius) continue;
    const score = offset + Math.abs(along - direct) * 0.1;
    if (!best || score < best.score) best = { start, end, score };
  }
  if (!best) return;
  const { start, end } = best;
  const reverse = start.point.meters > end.point.meters;
  const [first, last] = reverse ? [end, start] : [start, end];
  const middle = first.route.points.slice(first.index + 1, last.index + 1);
  if (reverse) middle.reverse();
  const coord = ({ lat, lng }: Geo): Geo => ({ lat, lng });
  const from = anchor ?? coord(start.point);
  const to = coord(end.point);
  const via: Geo[] = [];
  for (const v of middle) {
    if (distance(via.at(-1) ?? from, v) && distance(v, to)) via.push(coord(v));
  }
  return { start: from, end: to, via };
}

// Distance on the planned route, independent of heading and forecast settings.
export function routeMeters(p: Geo) {
  return nearest(main, p, 2000)?.point.meters ?? null;
}
export const dayEnds = packed[0].dayEnds!;

function ahead(w: Walk, a: Geo, b: Geo) {
  const cos = Math.cos((a.lat * Math.PI) / 180);
  return (
    w.latPerMs * (b.lat - a.lat) + w.lngPerMs * (b.lng - a.lng) * cos * cos >= 0
  );
}
function aligned(w: Walk, hit: Match) {
  const { route, point } = hit;
  let i = hit.index + 1;
  while (
    i < route.points.length - 1 &&
    route.points[i].meters < point.meters + 180
  )
    i++;
  return ahead(w, point, route.points[i]);
}
export type Plan = {
  kind: "route" | "alternative" | "waypoint";
  walk: Walk;
  line: Vertex[];
  limit: number;
};
function follow(walk: Walk, hit: Match, kind: Plan["kind"]): Plan | null {
  const line = [hit.point],
    start = hit.point.meters;
  for (let i = hit.index + 1; i < hit.route.points.length; i++) {
    const v = hit.route.points[i];
    if (v.meters > line.at(-1)!.meters) line.push(v);
    if (v.meters >= start + maxTravelMeters) break;
  }
  const limit = line.at(-1)!.meters - start;
  if (limit <= 0) return null;
  // Approach the road from the rounded public point without an instant jump.
  if (hit.offset > 0)
    line.unshift({ ...walk.last, meters: start - hit.offset });
  return { kind, walk, line, limit: limit + hit.offset };
}

// Evaluate only when the report list changes. Recover the 100/250 m hysteresis
// from recent reports so a reload and a live update give the same result.
export function planWalk(
  points: PathPoint[],
  w = recentWalk(points),
): Plan | null {
  if (!w) return null;
  const hit = nearest(main, w.last, 2000);
  if (!hit) return null;
  let passed = hit.point.meters;
  let detached: boolean | undefined =
    hit.offset > 250 ? true : hit.offset <= 100 ? false : undefined;
  if (detached === false) return follow(w, hit, "route");
  for (let i = points.length - 2; i >= 0; i--) {
    const p = points[i];
    if (p.markerOnly) continue;
    if (w.at - Date.parse(p.at) >= reportWindow || p.segment !== w.last.segment)
      break;
    const prev = nearest(main, p, 250);
    if (!prev) detached ??= true;
    else if (prev.offset <= 100) {
      detached ??= false;
      passed = Math.max(passed, prev.point.meters);
    }
    if (p.bridge) break;
  }
  if (!detached && aligned(w, hit)) return follow(w, hit, "route");
  let alt: Match | null = null;
  for (const route of alternatives) {
    const candidate = nearest(route, w.last, alt?.offset ?? 100);
    if (candidate && aligned(w, candidate)) alt = candidate;
  }
  if (alt) return follow(w, alt, "alternative");
  let target: Vertex | undefined,
    length = Infinity;
  const east = 111195 * Math.cos((w.last.lat * Math.PI) / 180);
  for (const p of main.anchors) {
    if (p.meters <= passed + 50 || !ahead(w, w.last, p)) continue;
    const meters = Math.hypot(
      (p.lng - w.last.lng) * east,
      (p.lat - w.last.lat) * 111195,
    );
    if (meters > 0 && meters < length) {
      target = p;
      length = meters;
    }
  }
  if (!target) return null;
  return {
    kind: "waypoint",
    walk: w,
    limit: Math.min(500, length),
    line: [
      { ...w.last, meters: 0 },
      { ...target, meters: length },
    ],
  };
}

// Time is absolute: background tabs, skipped frames and reloads do not accumulate drift.
export function project(plan: Plan, now: number) {
  const { line, limit, kind, walk } = plan;
  const elapsed = forecastAge(walk, now);
  if (!elapsed) return null;
  const travel = (elapsed * walk.speed) / 3600;
  const at = line[0].meters + Math.min(travel, limit);
  let lo = 1,
    hi = line.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (line[mid].meters < at) lo = mid + 1;
    else hi = mid;
  }
  const a = line[lo - 1],
    b = line[lo];
  const point = mix(a, b, Math.min(1, (at - a.meters) / (b.meters - a.meters)));
  return {
    ...point,
    kind,
    speed: walk.speed,
    west: b.lng < a.lng,
    stopped: travel >= limit,
    index: lo,
  };
}
