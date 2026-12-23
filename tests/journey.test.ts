import assert from "node:assert/strict";
import test from "node:test";
import { journeyProgress, plannedKm } from "../lib/journey";
import { currentSpeed } from "../lib/walk-estimate";
import { dayEnds, planWalk, project } from "../lib/walk-routes";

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

test("use the live forecast speed even when earlier reports make the daily average different", () => {
  const points = [
    sample("23T10:00", 0),
    { ...sample("23T11:58:30", 1000), lng: 127.4226 - 0.001134 },
    sample("23T12:00", 1100),
  ];
  const j = journeyProgress(points)!;
  const at = Date.parse(j.at);
  const hour = 3600000;
  assert.equal(j.goal, 32);
  assert.equal(j.daily, j.km! - 53);
  assert.equal(currentSpeed(j.forecast, at + 1000), 4);
  assert.equal(
    currentSpeed(j.forecast, at + 1000),
    project(planWalk(points)!, at + 1000)?.speed,
  );
  assert.equal(currentSpeed(j.forecast, at + 11 * hour), null);
  assert.equal(currentSpeed(j.forecast, at + 22 * hour), 4);
  assert.equal(currentSpeed(j.forecast, at + 24 * hour), null);
  assert.equal(journeyProgress([points[2]])!.forecast, null);
  const pinned = journeyProgress([
    ...points,
    { ...sample("23T12:01", 9999), markerOnly: true },
  ])!;
  assert.equal(pinned.at, j.at);
  assert.equal(pinned.km, j.km);
  assert.equal(pinned.forecast, null);
});

test("stop showing speed at the same limit as the forecast pin", () => {
  const points = [
    { ...sample("23T11:58:30", 0), lat: 37.516, lng: 127.4226 - 0.001134 },
    { ...sample("23T12:00", 100), lat: 37.516 },
  ];
  const j = journeyProgress(points)!;
  const at = Date.parse(j.at);
  assert.equal(j.forecast?.limit, 500);
  assert.equal(currentSpeed(j.forecast, at + 90000), 4);
  assert.equal(currentSpeed(j.forecast, at + 450000), null);
});

test("off-route locations, empty paths and identical timestamps never invent progress or speed", () => {
  assert.equal(journeyProgress([]), null);
  assert.equal(journeyProgress([sample("20T12:00", 0)]), null);
  const p = sample("23T13:00", 0);
  const j = journeyProgress([p, { ...p, lat: 37.8, meters: 500 }])!;
  assert.equal(j.km, null);
  assert.equal(j.daily, null);
  assert.equal(j.forecast, null);
});

test("reaching the beach completes the entire plan even ahead of schedule", () => {
  const j = journeyProgress([
    { ...sample("29T18:00", 1000), lat: 37.77359, lng: 128.94543 },
  ])!;
  assert.equal(j.km, j.total);
  assert.equal(j.daily, j.goal);
});
