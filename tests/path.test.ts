import test from "node:test";
import assert from "node:assert/strict";
import {
  joinWalks,
  walkLimit,
  pathFrom,
  positionAt,
  linkMeters,
} from "../lib/path";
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

test("GPX previews order workouts by time, bridge viable gaps and keep track breaks", () => {
  const first = [point(0, 37), point(60, 37.001)];
  const second = [
    point(1200, 37.02),
    point(1260, 37.021),
    point(1320, 37.022, 2),
  ];
  const result = joinWalks([second, first]);
  assert.deepEqual(
    result.points.map((p) => p.lat),
    [37, 37.001, 37.02, 37.021, 37.022],
  );
  assert.equal(result.bridges, 1);
  assert.equal(result.points[2].bridge, true);
  assert.equal(result.points[4].meters, result.points[3].meters);
  assert.notEqual(result.points[4].segment, result.points[3].segment);
  assert.equal(result.points.at(-1)?.at, second[2].at);
  const impossible = joinWalks([first, [point(120, 37.2), point(180, 37.201)]]);
  assert.equal(impossible.separated, 1);
  assert.equal(impossible.bridges, 0);
  assert.equal(impossible.points.at(-1)?.meters, 222);
});
test("Overlapping GPX recordings never double-count time or reorder the latest point", () => {
  const one = [point(0, 37), point(60, 37.001), point(120, 37.002)];
  const two = [point(60, 37.001), point(120, 37.002), point(180, 37.003)];
  const result = joinWalks([two, one, one]);
  assert.equal(result.overlap, true);
  assert.equal(result.points.length, 4);
  assert.equal(result.points.at(-1)?.meters, 333);
  assert.equal(result.points.at(-1)?.at, two[2].at);
  assert.equal(joinWalks([]).points.length, 0);
});

test("Overlaid GPS reports remain selectable without distorting GPX interpolation", () => {
  const [a, b, c] = pathFrom([
    point(0, 37),
    point(120, 37.002),
    point(240, 37.004),
  ]);
  const mark = {
    ...point(60, 37.09),
    report: true,
    markerOnly: true,
    meters: 0,
  };
  const tied = { ...mark, at: b.at };
  const points = [a, mark, b, tied, c];
  assert.equal(positionAt(points, 60000)?.lat, mark.lat);
  assert.equal(positionAt(points, 120000)?.lat, tied.lat);
  for (const time of [30000, 90000, 150000])
    assert.deepEqual(positionAt(points, time), positionAt([a, b, c], time));
});
