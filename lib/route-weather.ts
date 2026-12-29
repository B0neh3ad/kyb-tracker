import { z } from "zod";
import { plannedGoal } from "./daily-goal";
import { itinerary, passDay, walks } from "./itinerary";
import { day, dayIndex, start, trip } from "./trip";
import { condition } from "./weather";

const hour = 3600_000;

// Representative walking hours in Korea, not predicted arrival times.
// Separate the sunrise climb, descent and Sageunjin from the next morning at the coast.
export function forecastStops(now: number) {
  if (!trip(now).open) return [];
  return itinerary.flatMap((_, index) => {
    if (index < dayIndex(now)) return [];
    const swim = index === walks.length;
    const goal = plannedGoal(swim ? index - 1 : index);
    if (!goal) return [];
    const midnight = start + index * day;
    const windows =
      index === passDay
        ? [
            {
              place: "대관령 정상",
              lat: 37.6847,
              lng: 128.7577,
              from: 5,
              to: 9,
            },
            { place: "어흘리", lat: 37.7095, lng: 128.781, from: 10, to: 13 },
            { place: goal.destination, ...goal, from: 14, to: 19 },
          ]
        : swim
          ? [{ place: goal.destination, ...goal, from: 7, to: 11 }]
          : [{ place: goal.destination, ...goal, from: 10, to: 19 }];
    return windows.flatMap(({ place, lat, lng, from, to }) => {
      const first = Math.max(
        midnight + from * hour,
        Math.floor(now / hour) * hour,
      );
      const last = midnight + to * hour;
      return first > last ? [] : [{ place, lat, lng, first, last }];
    });
  });
}

const values = z.array(z.number().nullable());
const fields = z.object({
  time: z.array(z.number()),
  temperature_2m: values,
  apparent_temperature: values,
  weather_code: values,
  wind_gusts_10m: values,
});

// Show the condition most relevant to a walker, even if it lasts just one hour.
const priority = [
  "맑음",
  "구름 조금",
  "흐림",
  "안개",
  "이슬비",
  "비",
  "소나기",
  "눈",
  "어는 비",
  "우박",
  "뇌우",
];
type Stop = ReturnType<typeof forecastStops>[number];
function summarize(raw: unknown, { first, last }: Stop) {
  const h = fields.parse(raw);
  const offset = h.time.indexOf(first / 1000);
  const hours = Array.from({ length: (last - first) / hour + 1 }, (_, i) => {
    const j = offset + i;
    const temp = h.temperature_2m[j],
      feels = h.apparent_temperature[j],
      gust = h.wind_gusts_10m[j],
      code = h.weather_code[j];
    if (
      h.time[j] !== (first + i * hour) / 1000 ||
      temp == null ||
      feels == null ||
      gust == null ||
      code == null
    )
      throw Error("Missing forecast hour");
    return { temp, feels, gust, sky: condition(code, 1) } as const;
  });
  const worst = hours.reduce((a, b) =>
    priority.indexOf(b.sky) > priority.indexOf(a.sky) ? b : a,
  );
  return {
    sky: worst.sky,
    low: Math.round(Math.min(...hours.map((h) => h.temp))),
    high: Math.round(Math.max(...hours.map((h) => h.temp))),
    feels: Math.round(Math.min(...hours.map((h) => h.feels))),
    gust: Math.round(Math.max(...hours.map((h) => h.gust))),
  } as const;
}

export async function routeWeather(now: number) {
  const stops = forecastStops(now);
  if (!stops.length) return { at: now, rows: [] };
  const query = new URLSearchParams({
    latitude: stops.map((s) => s.lat.toFixed(4)).join(","),
    longitude: stops.map((s) => s.lng.toFixed(4)).join(","),
    hourly: "temperature_2m,apparent_temperature,weather_code,wind_gusts_10m",
    wind_speed_unit: "ms",
    timezone: "Asia/Seoul",
    timeformat: "unixtime",
    forecast_days: String(itinerary.length - dayIndex(now)),
  });
  const response = await fetch(
    "https://api.open-meteo.com/v1/forecast?" + query,
    {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!response.ok) throw Error("Weather unavailable");
  const raw: unknown = await response.json();
  const sites = Array.isArray(raw) ? raw : [raw];
  if (sites.length !== stops.length) throw Error("Missing forecast location");
  const rows = stops.map(({ place, first, last }, i) => {
    let weather = null;
    try {
      weather = summarize(sites[i]?.hourly, stops[i]);
    } catch {
      // A gap in one location must not hide the others or look like clear skies.
    }
    return { place, first, last, weather };
  });
  if (!rows.some((r) => r.weather)) throw Error("Incomplete forecast");
  return { at: now, rows };
}

export type RouteWeather = Awaited<ReturnType<typeof routeWeather>>;
