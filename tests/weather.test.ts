import assert from "node:assert/strict";
import test from "node:test";
import { parseWeather, weatherAt } from "../lib/weather";

const hour = Date.parse("2026-12-23T23:00:00+09:00") / 1000;
function sample() {
  return {
    current: {
      time: hour + 2700,
      temperature_2m: -3.2,
      apparent_temperature: -7.1,
      weather_code: 71,
      is_day: 0,
    },
    hourly: {
      time: Array.from({ length: 5 }, (_, i) => hour + i * 3600),
      temperature_2m: [-3, -3, -4, -4, -3],
      weather_code: [71, 67, 61, 0, 2],
      is_day: [0, 0, 0, 0, 0],
    },
  };
}

test("weather crosses midnight and skips elapsed hours in cached forecasts", () => {
  const now = (hour + 3599) * 1000;
  const w = parseWeather(sample(), now);
  assert.equal(w.sky, "눈");
  assert.equal(w.temperature, -3);
  assert.equal(w.feels, -7);
  assert.deepEqual(
    w.hours.map((h) => h.sky),
    ["어는 비", "비", "맑은 밤", "구름 낀 밤"],
  );
  const next = parseWeather(sample(), now + 1000);
  assert.deepEqual(next.hours, w.hours.slice(1));
});

test("stale, incomplete and unknown weather must not look like clear skies", () => {
  const data = sample();
  const now = data.current.time * 1000;
  assert.throws(() => parseWeather(data, now + 31 * 60000));
  assert.throws(() =>
    parseWeather(
      { ...data, current: { ...data.current, temperature_2m: null } },
      now,
    ),
  );
  data.hourly.weather_code[1] = 100;
  assert.throws(() => parseWeather(data, now));
  data.hourly.weather_code[1] = 71;
  data.hourly.time.splice(1, 1);
  assert.throws(() => parseWeather(data, now));
});

test("provider requests round the public coordinates and fail independently of the map", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async () => {
    throw Error("offline");
  });
  const point = { lat: 37.51234, lng: 127.55555 };
  assert.equal(await weatherAt(point), null);
  const [url, options] = request.mock.calls[0].arguments;
  const params = new URL(String(url)).searchParams;
  assert.equal(params.get("latitude"), "37.51");
  assert.equal(params.get("longitude"), "127.56");
  assert.equal(options?.next?.revalidate, 600);
});
