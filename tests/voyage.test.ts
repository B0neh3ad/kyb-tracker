import assert from "node:assert/strict";
import test from "node:test";
import { start, day, end } from "../lib/trip";
import type { PathPoint } from "../lib/path";
import goals from "../lib/walk-goals.json";
import { kmAt, reachedAt, stopAt, timetable, voyageOf } from "../lib/voyage";

const hour = 3600_000;
const time = (at: string) => Date.parse("2026-12-" + at + "+09:00");
function report(at: string, { lat, lng }: { lat: number; lng: number }) {
  const p: PathPoint = { id: at, at: new Date(time(at)).toISOString() } as any;
  return { ...p, lat, lng, segment: 0, meters: 0 };
}

test("nothing to show without a public report", () => {
  assert.equal(voyageOf([]), null);
  const marker = { ...report("24T12:00", goals[2]), markerOnly: true };
  assert.equal(voyageOf([marker]), null);
});

test("wait at the last report, then follow the itinerary day by day", () => {
  const v = voyageOf([report("23T18:00", goals[1])])!;
  assert.deepEqual(
    v.stops.map((s) => s.day),
    [3, 4, 5, 6, 7, 8, 9],
  );
  const now = time("23T20:00");
  const t = timetable(v, now);
  assert.equal(t.from, time("23T18:00"));
  assert.equal(kmAt(t, now), 0);
  assert.equal(kmAt(t, time("24T10:00")), 0);
  assert.equal(stopAt(t, time("24T03:00")), 16 * hour);
  assert.ok(kmAt(t, time("24T10:30")) > 2);
  // Each destination is reached on its own day, never before it.
  for (const stop of v.stops) {
    const knot = t.knots.find((k) => Math.abs(k.km - stop.km) < 1e-6)!;
    const date = start + stop.day * day;
    assert.ok(knot.at > date && knot.at < date + day, String(stop.day));
  }
  assert.ok(t.to < end);
});

test("a place is reached at the first moment the turtle gets that far", () => {
  const v = voyageOf([report("23T18:00", goals[1])])!;
  const t = timetable(v, time("23T20:00"));
  for (const km of [5, 40.5, v.stops[0].km, v.summit!, v.stops.at(-1)!.km]) {
    const at = reachedAt(t, km);
    assert.ok(Math.abs(kmAt(t, at) - km) < 1e-6, String(km));
    assert.ok(kmAt(t, at - 60_000) < km, String(km));
  }
  assert.equal(reachedAt(t, 0), t.from);
  assert.equal(reachedAt(t, v.stops.at(-1)!.km + 1), t.to);
});

test("watch sunrise on the pass, stop in town and reach the beach the next morning", () => {
  const v = voyageOf([report("28T18:00", goals[6])])!;
  const t = timetable(v, time("28T21:00"));
  assert.ok(Math.abs(kmAt(t, time("29T07:38")) - v.summit!) < 1e-6);
  assert.ok(kmAt(t, time("29T05:00")) === 0);
  assert.ok(kmAt(t, time("29T09:00")) > v.summit!);
  const city = v.stops.at(-2)!;
  assert.equal(kmAt(t, time("29T20:00")), city.km);
  assert.equal(kmAt(t, time("30T07:00")), city.km);
  assert.ok(t.to > time("30T07:00") && t.to < time("30T12:00"));
  // Too late for the sunrise: carry on from here at once.
  const late = timetable(v, time("29T09:30"));
  assert.ok(kmAt(late, time("29T11:00")) > 0);
  assert.ok(late.to < end);
});

test("sleep when the day's walk does not fit before bedtime", () => {
  const v = voyageOf([report("24T21:00", goals[1])])!;
  const t = timetable(v, time("24T21:30"));
  assert.equal(stopAt(t, time("25T04:00")), 11 * hour);
  assert.ok(kmAt(t, time("24T23:30")) > 6);
  assert.ok(kmAt(t, time("25T12:00")) > kmAt(t, time("24T23:30")));
});

test("hops inside one grid cell are a stop, not a walk", () => {
  const a = { lat: 37.5, lng: 127.4 },
    b = { lat: 37.5009, lng: 127.4 },
    c = { lat: 37.51, lng: 127.4 };
  const v = voyageOf(
    [
      report("23T12:00", a),
      report("23T12:20", b),
      report("23T12:40", a),
      report("23T13:00", b),
      report("23T13:20", c),
    ],
    true,
  )!;
  assert.deepEqual(
    v.recorded.map((k) =>
      new Date(k.at + 9 * hour).toISOString().slice(11, 16),
    ),
    ["12:00", "13:00", "13:20"],
  );
  const t = timetable(v, time("23T20:00"));
  assert.equal(stopAt(t, time("23T12:30")), hour);
  // A finished trip stops at the last report. Nothing is planned after it.
  assert.equal(t.to, time("23T13:20"));
  assert.equal(v.stops.length, 0);
  assert.equal(kmAt(t, t.to + day), v.line.at(-1)!.km);
});

test("a night without reports does not slide the turtle along", () => {
  const v = voyageOf(
    [
      report("23T22:00", { lat: 37.5, lng: 127.4 }),
      report("24T10:30", { lat: 37.52, lng: 127.4 }),
    ],
    true,
  )!;
  const t = timetable(v, end);
  assert.equal(kmAt(t, time("24T09:00")), 0);
  assert.ok(stopAt(t, time("24T03:00")) > 11 * hour);
  assert.ok(kmAt(t, time("24T10:15")) > 1);
});

test("a detour still joins the planned road", () => {
  const v = voyageOf([report("24T12:00", { lat: 37.45, lng: 127.8 })])!;
  const t = timetable(v, time("24T12:05"));
  assert.ok(v.stops.length >= 6);
  let last = -1;
  for (const { km } of v.line) {
    assert.ok(km > last);
    last = km;
  }
  assert.ok(Math.abs(last - v.stops.at(-1)!.km) < 0.1);
  assert.ok(t.knots.every((k, i) => !i || k.at > t.knots[i - 1].at));
});
