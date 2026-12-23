import assert from "node:assert/strict";
import test from "node:test";
import { pathFrom } from "../lib/path";
import { forecastAge, recentWalk, walkingHours } from "../lib/walk-estimate";

const kst = (time: string) => Date.parse(`2026-12-22T${time}+09:00`);
const noon = kst("12:00");
const point = (seconds: number, meters: number, base = noon) => ({
  at: new Date(base + seconds * 1000).toISOString(),
  lat: 37 + meters / 111200,
  lng: 127,
  segment: 0,
  id: String(seconds),
});
const pair = (base = noon) =>
  pathFrom([point(-100, -100, base), point(0, 0, base)]);

test("measure speed and forecast age without editing recorded positions", () => {
  const points = pathFrom([point(-210, -210), point(-110, -110), point(0, 0)]);
  const original = structuredClone(points);
  const walk = recentWalk(points);
  assert.equal(walk?.speed, 3.6);
  assert.equal(forecastAge(walk, noon + 85000), 85000);
  assert.equal(forecastAge(walk, noon + 1000), 1000);
  assert.deepEqual(points, original);
});
test("Korean sleeping hours, end of trip and morning reset", () => {
  assert.equal(walkingHours(kst("22:59:59")), true);
  assert.equal(walkingHours(kst("23:00")), false);
  assert.equal(walkingHours(kst("00:00")), false);
  assert.equal(walkingHours(kst("07:00")), false);
  assert.equal(walkingHours(kst("09:59:59")), false);
  assert.equal(walkingHours(kst("10:00")), true);
  assert.equal(walkingHours(Date.parse("2026-12-31T12:00:00+09:00")), false);
  assert.equal(forecastAge(recentWalk(pair(kst("22:59"))), kst("23:00")), null);
  assert.equal(recentWalk(pair(kst("10:01"))), null);
  assert.ok(forecastAge(recentWalk(pair(kst("10:02"))), kst("10:03")));
});
test("ignore stale, future, same time, same cell, implausible and interrupted reports", () => {
  const walk = recentWalk(pair());
  assert.ok(forecastAge(walk, noon + 899999));
  for (const age of [-1, 86400000, 86400001])
    assert.equal(forecastAge(walk, noon + age), null);
  for (const route of [
    [],
    [point(0, 0)],
    [point(-1000, -100), point(0, 0)],
    [point(0, -100), point(0, 0)],
    [point(-200, -100), point(-100, 0), point(0, 0)],
    [point(-60, -1500), point(0, 0)],
    [point(-100, -100), { ...point(0, 0), segment: 2 }],
  ])
    assert.equal(recentWalk(pathFrom(route)), null);
  const points = pair();
  points[1].markerOnly = true;
  assert.equal(recentWalk(points), null);
});
test("grid jumps are capped, new reports replace the previous heading", () => {
  const points = pathFrom([point(-60, -140), point(0, 0)]);
  const walk = recentWalk(points);
  assert.equal(walk?.speed, 6);
  assert.equal(forecastAge(walk, noon), 0);
  const turned = recentWalk(pathFrom([point(0, 0), point(180, -180)]));
  assert.ok(turned && turned.latPerMs < 0);
});

test("a turn uses the latest direction, excluding the incoming leg and marker-only pins", () => {
  const turned = pathFrom([point(-190, -200), point(-90, 0), point(0, -100)]);
  const walk = recentWalk(turned);
  assert.ok(walk && walk.latPerMs < 0);
  const pin = { ...point(-50, 500), markerOnly: true, meters: 0 };
  const mixed = recentWalk([turned[1], pin, turned[2]]);
  assert.deepEqual(mixed, walk);
});

test("expire after 24 wall-clock hours but exclude the KST night from movement", () => {
  const walk = recentWalk(pair());
  const hour = 3600000;
  assert.equal(forecastAge(walk, noon + 15 * 60000), 15 * 60000);
  assert.equal(forecastAge(walk, noon + 11 * hour - 1), 11 * hour - 1);
  assert.equal(forecastAge(walk, noon + 11 * hour), null);
  assert.equal(forecastAge(walk, noon + 22 * hour - 1), null);
  assert.equal(forecastAge(walk, noon + 22 * hour), 11 * hour);
  assert.equal(forecastAge(walk, noon + 24 * hour - 1), 13 * hour - 1);
  assert.equal(forecastAge(walk, noon + 24 * hour), null);
});
test("a 24-hour horizon does not extend the speed sample or the trip", () => {
  assert.equal(recentWalk(pathFrom([point(-901, -901), point(0, 0)])), null);
  const last = Date.parse("2026-12-30T15:00:00+09:00");
  assert.equal(forecastAge(recentWalk(pair(last)), last + 20 * 3600000), null);
});
