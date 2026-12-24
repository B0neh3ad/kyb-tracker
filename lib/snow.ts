import { z } from "zod";
import { relief, snowGrid } from "./relief";

const { columns, rows } = snowGrid;
const site = z.object({
  elevation: z.number(),
  current: z.object({ time: z.number(), snow_depth: z.number().nullable() }),
});

export function parseSnow(raw: unknown, now: number) {
  const sites = z
    .array(site)
    .length(columns * rows)
    .parse(raw);
  const at = Math.min(...sites.map((s) => s.current.time)) * 1000;
  if (now - at > 12 * 3600_000 || at > now + 60_000) throw Error("Stale snow");
  if (sites.every((s) => s.current.snow_depth === null))
    throw Error("Missing snow depth");
  return {
    at,
    // Centimetres of lying snow and metres above the sea, row by row.
    depth: sites.map((s) => Math.round((s.current.snow_depth ?? 0) * 100)),
    elevation: sites.map((s) => Math.round(s.elevation)),
  };
}
export type Snow = ReturnType<typeof parseSnow>;

async function request() {
  const sites = Array.from({ length: columns * rows }, (_, i) => ({
    lat:
      relief.north -
      ((Math.floor(i / columns) + 0.5) / rows) * (relief.north - relief.south),
    lng:
      relief.west +
      (((i % columns) + 0.5) / columns) * (relief.east - relief.west),
  }));
  const query = new URLSearchParams({
    latitude: sites.map((s) => s.lat.toFixed(3)).join(","),
    longitude: sites.map((s) => s.lng.toFixed(3)).join(","),
    current: "snow_depth",
    timeformat: "unixtime",
  });
  const response = await fetch(
    "https://api.open-meteo.com/v1/forecast?" + query,
    { next: { revalidate: 3 * 3600 }, signal: AbortSignal.timeout(8000) },
  );
  if (!response.ok) throw Error("Snow request failed");
  return parseSnow(await response.json(), Date.now());
}

// Visitors who come at the same time share one request, and after a failure
// the provider gets a minute of rest.
let pending: Promise<Snow | null> | undefined;
let restUntil = 0;

export async function snowDepth() {
  if (Date.now() < restUntil) return null;
  return (pending ??= request()
    .catch(() => {
      restUntil = Date.now() + 60_000;
      return null;
    })
    .finally(() => (pending = undefined)));
}
