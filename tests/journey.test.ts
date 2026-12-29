import assert from "node:assert/strict";
import test from "node:test";
import { dailyPlan, itinerary } from "../lib/itinerary";
import { start, day, end } from "../lib/trip";
import { journeyProgress, plannedKm } from "../lib/journey";
import goals from "../lib/walk-goals.json";
import { currentSpeed } from "../lib/walk-estimate";
import { planWalk, project, routeMeters } from "../lib/walk-routes";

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

test("match the scheduled distances at all eight packed day boundaries", () => {
  assert.deepEqual(
    goals.map(({ meters }) => Number(plannedKm(meters).toFixed(1))),
    [53, 85, 120.8, 148.1, 176.7, 195.4, 213.0, 245.5],
  );
  assert.equal(plannedKm((goals[0].meters + goals[1].meters) / 2), 69);
  assert.equal(plannedKm(0).toFixed(1), "33.8");
});

test("Dec 24 follows the direct road to Hoengseong and Dec 25 starts there", () => {
  const start = { ...sample("24T10:00", 0), ...goals[1] };
  const gonggeun = {
    ...sample("24T16:00", 24945),
    lat: 37.52654,
    lng: 127.90302,
  };
  const town = { ...sample("24T20:00", 35717), ...goals[2] };
  const midway = journeyProgress([start, gonggeun])!;
  assert.equal(midway.leg, "단월 → 청운 → 횡성읍");
  assert.equal(midway.daily?.toFixed(1), "25.0");
  assert.equal((midway.goal - midway.daily!).toFixed(1), "10.8");
  // The old waypoint at Seowon township office is outside the new corridor.
  assert.equal(routeMeters({ lat: 37.48688, lng: 127.85053 }), null);
  const arrival = journeyProgress([start, gonggeun, town])!;
  assert.equal(arrival.daily, arrival.goal);
  assert.equal(arrival.goal.toFixed(1), "35.8");
  assert.equal(arrival.total.toFixed(1), "245.5");
  const next = { ...town, at: sample("25T10:00", 35717).at };
  // The former Saemal junction is more than 2 km south of the direct road.
  assert.equal(routeMeters({ lat: 37.44642, lng: 128.07738 }), null);
  const crossing = { ...sample("25T14:00", 45000), lat: 37.488, lng: 128.073 };
  const passing = journeyProgress([town, next, crossing])!;
  assert.equal(passing.leg, "횡성읍 → 둔내");
  assert.ok(passing.daily! > 8 && passing.daily! < 10);
  const finish = { ...sample("25T20:00", 62978), ...goals[3] };
  const following = journeyProgress([town, next, crossing, finish])!;
  assert.equal(following.goal.toFixed(1), "27.3");
  assert.equal(following.daily, following.goal);
  assert.equal(following.km!.toFixed(1), "148.1");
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
  // This walk already reached the day goal before the overnight break.
  assert.equal(currentSpeed(j.forecast, at + 22 * hour), null);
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
  const j = journeyProgress([{ ...sample("28T18:00", 1000), ...goals[7] }])!;
  assert.equal(j.km, j.total);
  assert.equal(j.daily, j.goal);
});

test("advance the plan at each KST midnight without a new track response", () => {
  for (let i = 1; i < itinerary.length - 1; i++) {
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
  assert.equal(dailyPlan(old, end - day - 1).label, "DAY 9");
  assert.equal(dailyPlan(old, end - day).label, "DAY 10");
  const late = journeyProgress([{ ...sample("30T10:00", 0), ...goals[7] }])!;
  assert.equal(late.km, late.total);
  const final = dailyPlan(late, end - 1);
  assert.equal(final.label, "DAY 10");
  assert.equal(final.date, "오늘");
  assert.equal(final.waiting, false);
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

test("Hoenggye ends Dec 28 and the sunrise walk counts toward Dec 29 before forecasts resume", () => {
  const jinbu = { ...sample("28T10:00", 0), ...goals[5] };
  const town = { ...sample("28T16:00", 0), ...goals[6] };
  const arrival = journeyProgress([jinbu, town])!;
  assert.equal(arrival.leg, "진부 → 횡계");
  assert.equal(arrival.goal.toFixed(1), "17.6");
  assert.equal(arrival.daily, arrival.goal);
  const next = { ...town, at: sample("29T05:30", 0).at };
  const summit = {
    ...sample("29T07:30", 186100),
    lat: 37.68472,
    lng: 128.75773,
  };
  const morning = journeyProgress([town, next, summit])!;
  assert.equal(morning.goal.toFixed(1), "32.5");
  assert.ok(Math.abs(morning.daily! - 5.1) < 0.1);
  assert.equal(morning.forecast, null);
  const finish = { ...sample("29T17:00", 0), ...goals[7] };
  const done = journeyProgress([town, next, summit, finish])!;
  assert.equal(done.daily, done.goal);
  assert.equal(done.km!.toFixed(1), "245.5");
  assert.equal(done.km, done.total);
  const event = dailyPlan(done, end - day);
  assert.equal(event.leg, "입수");
  assert.equal(event.daily, null);
  assert.equal(event.goal, null);
  assert.equal(event.waiting, false);
  const swim = { ...sample("30T08:30", 0), lat: 37.80986, lng: 128.9012 };
  const last = journeyProgress([finish, swim])!;
  assert.equal(last.daily, null);
  assert.equal(last.km, last.total);
  assert.equal(last.forecast, null);
  assert.equal(dailyPlan(last, end).date, "12.30");
});

test("Hoenggye stops the speed card and the pin at the same instant", () => {
  const points = [
    { ...sample("28T15:58:30", 0), lat: 37.67326, lng: 128.704076 },
    { ...sample("28T16:00", 100), lat: 37.67326, lng: 128.70521 },
  ];
  const journey = journeyProgress(points)!;
  const plan = planWalk(points)!;
  const at = plan.walk.at + Math.ceil((plan.limit * 3600) / plan.walk.speed);
  assert.equal(currentSpeed(journey.forecast, at - 1), plan.walk.speed);
  assert.equal(project(plan, at - 1)?.stopped, false);
  assert.equal(currentSpeed(journey.forecast, at), null);
  assert.equal(project(plan, at)?.atGoal, true);
  assert.ok(journey.daily! < journey.goal);
});

test("confirmed beach arrival completes the day and the trip without moving the public pin", () => {
  const start = { ...sample("29T05:30", 0), ...goals[6] };
  const coast = { lat: 37.81079, lng: 128.90002 };
  const before = { ...sample("29T17:56:59", 32000), ...coast };
  const finish = { ...sample("29T17:57", 32100), ...coast };
  const earlier = journeyProgress([start, before])!;
  assert.ok(earlier.km! < earlier.total);
  assert.ok(earlier.daily! < earlier.goal);
  const points = [start, finish];
  const original = structuredClone(points);
  for (const track of [
    points,
    [...points, { ...sample("29T19:00", 33900), lat: 37.75 }],
  ]) {
    const done = journeyProgress(track)!;
    assert.equal(done.km, done.total);
    assert.equal(done.goal, earlier.goal);
    assert.equal(done.daily, done.goal);
    assert.equal(done.forecast, null);
  }
  assert.deepEqual(points, original);
  const swim = journeyProgress([...points, sample("30T08:01", 34000)])!;
  assert.equal(swim.km, swim.total);
  assert.equal(swim.daily, null);
  assert.equal(swim.forecast, null);
});
