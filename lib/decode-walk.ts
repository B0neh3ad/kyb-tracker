import type { Geo } from "./trip";
export function decodeWalk(data: string) {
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
  const points: (Geo & { meters: number })[] = [];
  while (cursor < data.length) {
    x += delta();
    y += delta();
    m += delta();
    points.push({ lng: x / 1e5, lat: y / 1e5, meters: m / 10 });
  }
  return points;
}
