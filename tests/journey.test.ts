import assert from "node:assert/strict";
import test from "node:test";
import { journeyProgress, plannedKm } from "../lib/journey";
import { dayEnds } from "../lib/walk-routes";

function sample(at: string, meters: number) {
  return {
    id: at,
    at: "2026-12-" + at + "+09:00",
    meters,
    segment: 0,
    lat: 37.5119,
    lng: 127.4226,
  };
}

test("match the scheduled distances at all nine packed day boundaries", () => {
  assert.deepEqual(
    dayEnds.map((m) => Number(plannedKm(m).toFixed(1))),
    [53, 85, 114.6, 143, 161.3, 199.3, 224.2, 254.2, 272.2],
  );
  assert.equal(plannedKm((dayEnds[0] + dayEnds[1]) / 2), 69);
  assert.equal(plannedKm(0).toFixed(1), "33.8");
});

test("day average uses elapsed time since the first KST fix, including stops", () => {
  const points = [
    sample("22T23:59", 1000),
    sample("23T00:01", 1100),
    sample("23T00:31", 1100),
    sample("23T01:01", 4100),
  ];
  const j = journeyProgress([
    ...points,
    { ...sample("23T02:01", 9999), markerOnly: true },
  ])!;
  assert.equal(j.speed, 3);
  assert.equal(j.goal, 32);
  assert.equal(j.recorded, 3);
  assert.equal(j.at, points.at(-1)!.at);
  assert.equal(j.km, journeyProgress(points.slice(0, 2))!.km);
  assert.equal(j.daily, j.km! - 53);
  assert.equal(journeyProgress(points.slice(0, 2))!.speed, null);
});

test("off-route locations, empty paths and identical timestamps never invent progress or speed", () => {
  assert.equal(journeyProgress([]), null);
  assert.equal(journeyProgress([sample("20T12:00", 0)]), null);
  const p = sample("23T13:00", 0);
  const j = journeyProgress([p, { ...p, lat: 37.8, meters: 500 }])!;
  assert.equal(j.km, null);
  assert.equal(j.daily, null);
  assert.equal(j.speed, null);
});

test("reaching the beach completes the entire plan even ahead of schedule", () => {
  const j = journeyProgress([
    { ...sample("29T18:00", 1000), lat: 37.77359, lng: 128.94543 },
  ])!;
  assert.equal(j.km, j.total);
  assert.equal(j.daily, j.goal);
});
