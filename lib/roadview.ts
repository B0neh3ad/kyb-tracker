import type { PathPoint } from "./path";
import { distance, type Geo } from "./trip";

export const roadviewRadii = [50, 150, 300] as const;

// Bearing in degrees clockwise from north (0 = N, 90 = E, 180 = S, 270 = W),
// matching Kakao Roadview's viewpoint.pan convention.
export function bearing(from: Geo, to: Geo): number | undefined {
  const east = Math.cos(((from.lat + to.lat) * Math.PI) / 360);
  const dy = to.lat - from.lat;
  const dx = (to.lng - from.lng) * east;
  if (Math.hypot(dx, dy) < 1e-7) return undefined;
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

function headingAlongLink(a: PathPoint, b: PathPoint, time: number) {
  const span = Date.parse(b.at) - Date.parse(a.at);
  if (!(span > 0)) return bearing(a, b);
  const vertices: Geo[] = [a, ...(b.via ?? []), b];
  if (vertices.length === 2) return bearing(a, b);
  const ratio = Math.max(0, Math.min(1, (time - Date.parse(a.at)) / span));
  let remaining = (b.meters - a.meters) * ratio;
  for (let i = 1; i < vertices.length; i++) {
    const len = distance(vertices[i - 1], vertices[i]);
    if (len && remaining <= len) return bearing(vertices[i - 1], vertices[i]);
    remaining -= len;
  }
  return bearing(vertices[vertices.length - 2], vertices[vertices.length - 1]);
}

export function headingFor(
  points: PathPoint[],
  options?: {
    time?: number | null;
    forecastSegment?: [Geo, Geo] | null;
  },
): number | undefined {
  if (options?.forecastSegment) {
    const [from, to] = options.forecastSegment;
    return bearing(from, to);
  }
  const route = points.filter((point) => !point.markerOnly);
  if (route.length < 2) return undefined;

  if (options?.time != null) {
    const t = options.time;
    const index = route.findIndex((point) => Date.parse(point.at) >= t);
    if (index === -1) return headingFor(route);
    if (index === 0) return headingAlongLink(route[0], route[1], t);
    if (Date.parse(route[index].at) === t && index + 1 < route.length) {
      return headingAlongLink(route[index], route[index + 1], t);
    }
    return headingAlongLink(route[index - 1], route[index], t);
  }

  const last = route[route.length - 1];
  const candidates: Geo[] = [...route.slice(0, -1), ...(last.via ?? [])];
  for (let i = candidates.length - 1; i >= 0; i--) {
    if (distance(candidates[i], last) >= 5) {
      return bearing(candidates[i], last);
    }
  }
  return bearing(candidates[candidates.length - 1], last);
}
