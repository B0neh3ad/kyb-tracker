import assert from "node:assert/strict";
import test from "node:test";
import { dailyPlan, itinerary } from "../lib/itinerary";
import { start, day, end } from "../lib/trip";
import { journeyProgress, plannedKm } from "../lib/journey";
import goals from "../lib/walk-goals.json";
import { currentSpeed } from "../lib/walk-estimate";
import { originalEnds, planWalk, project } from "../lib/walk-routes";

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
    originalEnds.map((m) => Number(plannedKm(m).toFixed(1))),
    [53, 85, 114.6, 143, 161.3, 199.3, 224.2, 254.2, 272.2],
  );
  assert.equal(plannedKm((originalEnds[0] + originalEnds[1]) / 2), 69);
  assert.equal(plannedKm(0).toFixed(1), "33.8");
});

test("Dec 24 continues past Seowon to Hoengseong, then Dec 25 ends at Saemal", () => {
  const start = { ...sample("24T08:00", 0), ...goals[1] };
  const seowon = {
    ...sample("24T14:00", 26000),
    lat: 37.48688,
    lng: 127.85053,
  };
  const town = { ...sample("24T20:00", 48500), ...goals[2] };
  const midway = journeyProgress([start, seowon])!;
  assert.equal(midway.km, 114.6);
  assert.ok(midway.daily! < midway.goal);
  const arrival = journeyProgress([start, seowon, town])!;
  assert.equal(arrival.daily, arrival.goal);
  assert.equal(arrival.goal.toFixed(1), "48.2");
  assert.equal(arrival.total.toFixed(1), "272.2");
  const next = { ...town, at: sample("25T10:00", 48500).at };
  const finish = { ...sample("25T13:00", 60300), ...goals[3] };
  const following = journeyProgress([town, next, finish])!;
  assert.equal(following.goal.toFixed(1), "9.8");
  assert.equal(following.daily, following.goal);
  assert.equal(following.km, 143);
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
  assert.equal(j.goal, 85 - j.km!);
  assert.equal(j.daily, 0);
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

test("advance the plan at each KST midnight without a new track response", () => {
  for (let i = 1; i < itinerary.length; i++) {
    const midnight = start + i * day;
    const j = journeyProgress([
      { ...sample("23T12:00", 0), at: new Date(midnight - 1).toISOString() },
    ])!;
    const before = dailyPlan(j, midnight - 1);
    assert.equal(before.label, "DAY " + i);
    assert.equal(before.waiting, false);
    for (const time of [midnight, midnight + 10 * 3600000]) {
      assert.deepEqual(dailyPlan(j, time), {
        label: "DAY " + (i + 1),
        leg: itinerary[i][0],
        date: "오늘",
        waiting: true,
        daily: 0,
        goal: itinerary[i][1],
      });
    }
  }
  const old = journeyProgress([sample("23T21:00", 0)])!;
  assert.equal(dailyPlan(old, end - 1).label, "DAY 10");
  assert.equal(dailyPlan(old, end).date, "12.23");
  assert.equal(dailyPlan(old, end).waiting, false);
});

test("start at the first matched public point of the day even before reaching yesterday's goal", () => {
  const previous = sample("23T22:00", 0);
  const marker = { ...sample("24T09:30", 0), markerOnly: true };
  const detached = { ...sample("24T09:40", 0), lat: 37.8 };
  const first = { ...sample("24T10:54", 100), lng: 127.42 };
  const last = sample("24T11:10", 420);
  const points = [previous, marker, detached, first];
  const initial = journeyProgress(points)!;
  assert.equal(initial.daily, 0);
  assert.equal(initial.goal, plannedKm(goals[2].meters) - initial.km!);
  const j = journeyProgress([...points, last])!;
  assert.ok(j.km! < 85 && j.daily! > 0);
  assert.equal(j.daily, j.km! - initial.km!);
  assert.equal(j.goal, initial.goal);
  assert.equal(j.km, journeyProgress([last])!.km);
  const today = dailyPlan(j, Date.parse(last.at));
  assert.equal(today.waiting, false);
  assert.equal(today.daily, j.daily);
  assert.equal(today.label, "DAY 4");
  assert.equal(
    journeyProgress([
      ...points,
      last,
      { ...first, at: sample("24T11:30", 500).at, lng: 127.419 },
    ])!.daily,
    0,
  );
});

test("a sparse road interval supplies the same speed to the card and the moving pin", () => {
  const points = [
    { ...sample("24T11:10", 0), lng: 127.39 },
    { ...sample("24T11:51", 3053), via: [{ lat: 37.51, lng: 127.405 }] },
  ];
  const now = Date.parse(points[1].at) + 60000;
  const speed = currentSpeed(journeyProgress(points)!.forecast, now);
  assert.equal(speed?.toFixed(1), "4.5");
  assert.equal(project(planWalk(points)!, now)?.speed, speed);
});
