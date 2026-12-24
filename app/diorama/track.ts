import type { Geo } from "../../lib/trip";
import type { Spot } from "../../lib/voyage";
import { clamp, lerp, toScene } from "./projection";

// The walking line in scene units, looked up by distance.
export class Track {
  readonly vertices: (Spot & { x: number; z: number })[];
  readonly length: number;

  constructor(line: Spot[]) {
    this.vertices = line.map((p) => ({ ...p, ...toScene(p) }));
    this.length = line.at(-1)!.km;
  }

  private exact(km: number) {
    let low = 0,
      high = this.vertices.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >>> 1;
      if (this.vertices[middle].km <= km) low = middle;
      else high = middle;
    }
    const a = this.vertices[low],
      b = this.vertices[high];
    const f = clamp((km - a.km) / (b.km - a.km || 1));
    return {
      x: lerp(a.x, b.x, f),
      z: lerp(a.z, b.z, f),
      lat: lerp(a.lat, b.lat, f),
      lng: lerp(a.lng, b.lng, f),
    };
  }

  // Reports sit on a 100 m grid. Average a short stretch to hide the zigzag.
  at(km: number) {
    const reach = clamp(Math.min(km, this.length - km), 0.02, 0.5);
    const sum = { x: 0, z: 0, lat: 0, lng: 0 };
    for (const step of [-1, -0.5, 0, 0.5, 1]) {
      const p = this.exact(km + step * reach);
      sum.x += p.x / 5;
      sum.z += p.z / 5;
      sum.lat += p.lat / 5;
      sum.lng += p.lng / 5;
    }
    return sum;
  }

  // Where the road comes closest to a place, and how far away it is there.
  near(place: Geo) {
    const { x, z } = toScene(place);
    let km = 0,
      away = Infinity;
    for (let i = 1; i < this.vertices.length; i++) {
      const a = this.vertices[i - 1],
        b = this.vertices[i];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const f = clamp(
        ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1),
      );
      const d = Math.hypot(a.x + dx * f - x, a.z + dz * f - z);
      if (d < away) [away, km] = [d, lerp(a.km, b.km, f)];
    }
    return { km, away };
  }

  // Yaw of a model that faces south (+z) when it is not turned.
  heading(km: number) {
    const a = this.exact(km - 1),
      b = this.exact(km + 1);
    return Math.atan2(b.x - a.x, b.z - a.z);
  }
}
