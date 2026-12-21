import test from "node:test";
import assert from "node:assert/strict";
import { walkLimit, pathFrom, positionAt, linkMeters } from "../lib/path";
const point = (seconds: number, lat: number, segment = 1) => ({
  id: String(seconds),
  lat,
  lng: 127,
  segment,
  at: new Date(seconds * 1000).toISOString(),
});
test("Time interpolation uses elapsed time and does not add reports", () => {
  const points = pathFrom([
    point(0, 37),
    point(240, 37.004),
    point(600, 37.009),
  ]);
  const between = positionAt(points, 60000)!;
  assert(between.estimated);
  assert(Math.abs(between.lat - 37.001) < 1e-9);
  assert.equal(between.meters, 111);
  assert.equal(positionAt(points, 240000)?.estimated, false);
  assert.equal(positionAt(points, -1), null);
  assert.equal(positionAt(points, 600001), null);
  assert.equal(points.length, 3);
});
test("An isolated report adds no distance. Removing it reconnects feasible endpoints only", () => {
  const a = point(0, 37),
    b = point(300, 37.02),
    c = point(600, 37.006);
  const route = pathFrom([a, b, c]);
  assert.deepEqual(
    route.map((x) => x.segment),
    [0, 1, 2],
  );
  assert.equal(route.at(-1)?.meters, 0);
  assert.equal(positionAt(route, 90000), null);
  assert.equal(positionAt(route, 300000)?.estimated, false);
  const clean = pathFrom([a, c]);
  assert.equal(clean[1].meters, 667);
  assert(positionAt(clean, 300000)?.estimated);
  assert.equal(linkMeters(a, point(600, 37.006, 2)), null);
});

test("Long gaps use the same speed check, keeping explicit sharing boundaries", () => {
  const a = point(0, 37);
  for (const seconds of [901, 1200, 1800, 3600, 7200, 14400]) {
    const meters = Math.floor(walkLimit(seconds * 1000));
    const atLimit = point(seconds, 37 + meters / 111200);
    const tooFast = point(seconds, 37 + (meters + 1) / 111200);
    assert.equal(linkMeters(a, atLimit), meters);
    assert.equal(linkMeters(a, tooFast), null);
    assert.equal(linkMeters(a, { ...atLimit, segment: 2 }), null);
    assert(positionAt(pathFrom([a, atLimit]), seconds * 500)?.estimated);
    assert.equal(positionAt(pathFrom([a, tooFast]), seconds * 500), null);
  }
  assert.equal(walkLimit(3600000), 9150);
  assert.equal(walkLimit(7200000), 18150);
  assert.equal(linkMeters(a, a), null);
  assert.equal(linkMeters(a, point(-60, 37.005)), null);
});
