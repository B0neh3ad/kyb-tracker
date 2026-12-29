import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../app/api/outlook/route";
import { forecastStops, routeWeather } from "../lib/route-weather";
import { end, start, stamp } from "../lib/trip";

const hour = 3600_000;
const morning = Date.parse("2026-12-29T00:00:00+09:00");
const beachDay = morning + 24 * hour;
function site(at: number) {
  return {
    hourly: {
      time: Array.from({ length: 24 }, (_, i) => (at + i * hour) / 1000),
      temperature_2m: Array<number | null>(24).fill(2),
      apparent_temperature: Array(24).fill(-4),
      wind_gusts_10m: Array(24).fill(7),
      weather_code: Array(24).fill(1),
    },
  };
}

test("forecast follows remaining KST walking windows, splitting sunrise, descent and coast", () => {
  assert.deepEqual(forecastStops(start - 1), []);
  assert.deepEqual(forecastStops(end), []);
  assert.equal(forecastStops(beachDay)[0].first, beachDay + 7 * hour);
  assert.deepEqual(forecastStops(beachDay + 12 * hour), []);
  assert.deepEqual(
    forecastStops(morning - 72 * hour).map((r) => r.place),
    [
      "장평",
      "진부",
      "횡계",
      "대관령 정상",
      "어흘리",
      "사근진해변",
      "사근진해변",
    ],
  );
  assert.equal(forecastStops(morning - 5 * hour)[0].place, "횡계");
  assert.deepEqual(forecastStops(morning - 1), forecastStops(morning));
  assert.deepEqual(
    forecastStops(morning).map((r) => [
      r.place,
      stamp(r.first, true),
      stamp(r.last, true),
    ]),
    [
      ["대관령 정상", "05:00", "09:00"],
      ["어흘리", "10:00", "13:00"],
      ["사근진해변", "14:00", "19:00"],
      ["사근진해변", "07:00", "11:00"],
    ],
  );
  assert.equal(forecastStops(morning + 10 * hour)[0].place, "어흘리");
  assert.deepEqual(forecastStops(morning + 20 * hour), forecastStops(beachDay));
});

test("one request aggregates each stop without leaking elapsed or off-window extremes", async (t) => {
  const sites = [site(morning), site(morning), site(morning), site(beachDay)];
  const h = sites[0].hourly;
  h.weather_code[5] = 95;
  h.weather_code[7] = 71;
  h.temperature_2m[6] = -10.7;
  h.apparent_temperature[8] = -18.2;
  h.wind_gusts_10m[9] = 11.9;
  h.wind_gusts_10m[10] = 22;
  sites[1].hourly.temperature_2m[12] = null;
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json(sites),
  );
  const { rows } = await routeWeather(morning + 6.5 * hour);
  assert.equal(mock.mock.callCount(), 1);
  const params = new URL(String(mock.mock.calls[0].arguments[0])).searchParams;
  assert.equal(params.get("latitude")?.split(",").length, 4);
  assert.equal(params.get("wind_speed_unit"), "ms");
  assert.equal(params.get("timezone"), "Asia/Seoul");
  assert.deepEqual(rows[0].weather, {
    sky: "눈",
    low: -11,
    high: 2,
    feels: -18,
    gust: 12,
  });
  assert.equal(rows[1].weather, null);
  assert.equal(rows[2].weather?.sky, "맑음");
  assert.equal(rows[3].weather?.sky, "맑음");
  assert.equal(params.get("forecast_days"), "2");
});

test("single-location responses work, stale times and missing locations fail closed", async (t) => {
  const one = site(beachDay);
  t.mock.method(globalThis, "fetch", async () => Response.json(one));
  const now = beachDay + 8 * hour;
  assert.equal((await routeWeather(now)).rows[0].place, "사근진해변");
  await assert.rejects(routeWeather(morning));
  one.hourly.time[9] -= 86400;
  await assert.rejects(routeWeather(now));
});

test("the shared forecast expires at KST midnight even when the same stops remain", async (t) => {
  let now = morning - 5000;
  t.mock.method(Date, "now", () => now);
  const request = t.mock.method(globalThis, "fetch", async () => {
    const pass = site(morning);
    pass.hourly.weather_code[6] = now < morning ? 1 : 71;
    return Response.json([pass, site(morning), site(morning), site(beachDay)]);
  });
  const before = await GET();
  assert.match(before.headers.get("Cache-Control")!, /max-age=5,/);
  assert.equal((await before.json()).rows[0].weather.sky, "맑음");
  now = morning;
  const after = await (await GET()).json();
  assert.equal(after.at, morning);
  assert.equal(after.rows[0].weather.sky, "눈");
  assert.equal(request.mock.callCount(), 2);
});

test("an outage keeps the original timestamp, drops finished stops and recovers", async (t) => {
  const at = morning + 9.5 * hour;
  let now = at;
  t.mock.method(Date, "now", () => now);
  let online = true;
  const request = t.mock.method(globalThis, "fetch", async () => {
    if (!online) throw Error("network down");
    return Response.json(
      forecastStops(now).map((s) =>
        site(s.first >= beachDay ? beachDay : morning),
      ),
    );
  });
  assert.equal((await (await GET()).json()).rows.length, 4);
  online = false;
  now += hour / 2;
  const group = await Promise.all(Array.from({ length: 20 }, () => GET()));
  assert.equal(request.mock.callCount(), 2);
  for (const r of group) {
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("Retry-After"), "60");
    assert.equal(r.headers.get("Cache-Control"), "no-store");
    const data = await r.json();
    assert.equal(data.at, at);
    assert.equal(data.stale, true);
    assert.deepEqual(
      data.rows.map((row: { place: string }) => row.place),
      ["어흘리", "사근진해변", "사근진해변"],
    );
  }
  now += 59_000;
  assert.equal((await GET()).headers.get("Retry-After"), "1");
  assert.equal(request.mock.callCount(), 2);
  now += 1000;
  assert.equal((await (await GET()).json()).at, at);
  assert.equal(request.mock.callCount(), 3);
  online = true;
  now += 60_000;
  const recovered = await (await GET()).json();
  assert.equal(recovered.at, now);
  assert.equal(recovered.stale, undefined);
  assert.equal(request.mock.callCount(), 4);
});

test("a saved forecast stops being usable two hours after the actual success", async (t) => {
  const at = morning + 11 * hour;
  let now = at;
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async () =>
    now === at
      ? Response.json([site(morning), site(morning), site(beachDay)])
      : Response.json({}),
  );
  assert.equal((await GET()).status, 200);
  now += 2 * hour - 1000;
  assert.equal((await (await GET()).json()).at, at);
  now += 1000;
  assert.equal((await GET()).status, 503);
});

test("an unavailable forecast is cached once, concurrent retries share one refresh", async (t) => {
  let now = beachDay + 8 * hour;
  t.mock.method(Date, "now", () => now);
  let offline = true;
  const mock = t.mock.method(globalThis, "fetch", async () =>
    offline
      ? new Response(null, { status: 503 })
      : Response.json(site(beachDay)),
  );
  const failure = await GET();
  assert.equal(failure.status, 503);
  assert.equal(failure.headers.get("Cache-Control"), "no-store");
  assert.equal(failure.headers.get("Retry-After"), "60");
  offline = false;
  now += 59_999;
  assert.equal((await GET()).status, 503);
  assert.equal(mock.mock.callCount(), 1);
  now += 1;
  const [a, b] = await Promise.all([GET(), GET()]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(mock.mock.callCount(), 2);
  now += hour / 2;
  await GET();
  assert.equal(mock.mock.callCount(), 3);
});
