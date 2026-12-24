import {
  forecastInterval,
  previousOutlook,
  retryDelay,
} from "../../../lib/outlook";
import { routeWeather, type RouteWeather } from "../../../lib/route-weather";

// Share pending requests and failures within this server instance. A failed
// refresh must never change the timestamp of the most recent good forecast.
let cached: { until: number; data: Promise<RouteWeather | null> } | undefined;
let lastGood: RouteWeather | undefined;

export async function GET() {
  const now = Date.now();
  if (!cached || now >= cached.until) {
    const entry = {
      until: now - (now % forecastInterval) + forecastInterval,
      data: routeWeather(now).catch(() => {
        // Start the cooldown once, when the upstream request fails.
        entry.until = Date.now() + retryDelay;
        return null;
      }),
    };
    cached = entry;
  }
  const entry = cached;
  const data = await entry.data;
  const time = Date.now();
  if (data) {
    if (cached === entry) lastGood = data;
    const ttl = Math.max(0, Math.floor((entry.until - time) / 1000));
    return Response.json(data, {
      headers: { "Cache-Control": `public, max-age=${ttl}, s-maxage=${ttl}` },
    });
  }

  const seconds = Math.max(0, Math.ceil((entry.until - time) / 1000));
  const fallback = previousOutlook(lastGood, time);
  const headers = {
    "Cache-Control": "no-store",
    "Retry-After": String(seconds),
  };
  if (fallback) return Response.json({ ...fallback, stale: true }, { headers });
  return Response.json(
    { error: "예보를 불러오지 못했어요." },
    { status: 503, headers },
  );
}
