import type { RouteWeather } from "./route-weather";

export const forecastInterval = 30 * 60_000;
export const retryDelay = 60_000;
const hour = 3600_000;

// A saved summary describes the original range, so keep its original labels.
// Drop completed walking windows and never extend the two hours on retries.
export function previousOutlook(data: RouteWeather | undefined, now: number) {
  if (!data || now - data.at >= 2 * hour) return null;
  const rows = data.rows.filter((row) => row.last + hour > now);
  if (!rows.some((row) => row.weather)) return null;
  return { at: data.at, rows };
}
