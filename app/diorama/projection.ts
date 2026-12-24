import { relief } from "../../lib/relief";
import type { Geo } from "../../lib/trip";

// One scene unit is a kilometre on the ground: x points east, z south, y up.
// The textures were cut from Web Mercator tiles, so positions use it too.
const across = (lng: number) => (lng + 180) / 360;
const down = (lat: number) =>
  (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
const left = across(relief.west),
  right = across(relief.east),
  top = down(relief.north),
  bottom = down(relief.south);

export const width = 202.85;
export const depth = width * ((bottom - top) / (right - left));
// Heights are stretched so that mountains read from a distance.
export const stretch = 2.7;

// From 0 to 1, starting at the north-west corner.
export function toTexture({ lat, lng }: Geo) {
  return {
    u: (across(lng) - left) / (right - left),
    v: (down(lat) - top) / (bottom - top),
  };
}

export function toScene(p: Geo) {
  const { u, v } = toTexture(p);
  return { x: (u - 0.5) * width, z: (v - 0.5) * depth };
}

export const clamp = (x: number, low = 0, high = 1) =>
  Math.min(high, Math.max(low, x));
export const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
export function smoothstep(x: number, low: number, high: number) {
  const f = clamp((x - low) / (high - low));
  return f * f * (3 - 2 * f);
}
// The short way round from one angle to another.
export const turn = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

// The same landscape for every visitor, so nothing uses Math.random.
export function random(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}
