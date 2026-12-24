import { z } from "zod";
import type { Geo } from "./trip";

const day = z.union([z.literal(0), z.literal(1)]);
const forecast = z.object({
  current: z.object({
    time: z.number(),
    temperature_2m: z.number(),
    apparent_temperature: z.number(),
    weather_code: z.number(),
    is_day: day,
  }),
  hourly: z.object({
    time: z.array(z.number()),
    temperature_2m: z.array(z.number()),
    weather_code: z.array(z.number()),
    is_day: z.array(day),
  }),
});

// WMO weather interpretation codes returned by Open-Meteo.
export function condition(code: number, isDay: number) {
  switch (code) {
    case 0:
    case 1:
      return isDay ? "맑음" : "맑은 밤";
    case 2:
      return isDay ? "구름 조금" : "구름 낀 밤";
    case 3:
      return "흐림";
    case 45:
    case 48:
      return "안개";
    case 51:
    case 53:
    case 55:
      return "이슬비";
    case 56:
    case 57:
    case 66:
    case 67:
      return "어는 비";
    case 61:
    case 63:
    case 65:
      return "비";
    case 80:
    case 81:
    case 82:
      return "소나기";
    case 71:
    case 73:
    case 75:
    case 77:
    case 85:
    case 86:
      return "눈";
    case 95:
      return "뇌우";
    case 96:
    case 99:
      return "우박";
    default:
      throw Error("Unknown weather code");
  }
}

export function parseWeather(raw: unknown, now: number) {
  const { current, hourly } = forecast.parse(raw);
  const at = current.time * 1000;
  if (now - at > 30 * 60_000 || at > now + 60_000) throw Error("Stale weather");
  // The cached response can straddle the hour, so include one spare hour.
  const hours = hourly.time.flatMap((time, i) => {
    if (time * 1000 <= now) return [];
    if (hourly.temperature_2m[i] == null || hourly.is_day[i] == null)
      throw Error("Incomplete weather");
    return [
      {
        at: time * 1000,
        temperature: Math.round(hourly.temperature_2m[i]),
        sky: condition(hourly.weather_code[i], hourly.is_day[i]),
      } as const,
    ];
  });
  const hour = 3600_000;
  if (
    hours.length < 3 ||
    hours.some((h, i) => h.at !== (Math.floor(now / hour) + i + 1) * hour)
  )
    throw Error("Missing forecast hours");
  return {
    at,
    temperature: Math.round(current.temperature_2m),
    feels: Math.round(current.apparent_temperature),
    sky: condition(current.weather_code, current.is_day),
    hours,
  } as const;
}
export type Weather = ReturnType<typeof parseWeather>;

export async function weatherAt({ lat, lng }: Geo) {
  const query = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lng.toFixed(2),
    current: "temperature_2m,apparent_temperature,weather_code,is_day",
    hourly: "temperature_2m,weather_code,is_day",
    forecast_hours: "5",
    timeformat: "unixtime",
  });
  try {
    const response = await fetch(
      "https://api.open-meteo.com/v1/forecast?" + query,
      {
        next: { revalidate: 600 },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) return null;
    return parseWeather(await response.json(), Date.now());
  } catch {
    return null;
  }
}
