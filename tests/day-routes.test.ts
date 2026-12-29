import test from "node:test";
import assert from "node:assert/strict";
import { dayRoutes } from "../lib/day-routes";
import { day, distance, start } from "../lib/trip";
import goals from "../lib/walk-goals.json";
import { roadSection } from "../lib/walk-routes";

function sample(i: number, meters = 0) {
  return {
    ...goals[i - 1],
    at: new Date(start + i * day + meters).toISOString(),
    id: String(i),
    segment: 0,
    meters,
  };
}

test("only the original public start enables the estimated Misa approach", () => {
  const first = {
    ...sample(1),
    lat: 37.540468,
    lng: 127.254237,
    at: "2026-12-22T04:33:15.284Z",
  };
  const { days } = dayRoutes([first], 1);
  assert.equal(days[0].estimated, true);
  assert.equal(days[1].estimated, true);
  assert.deepEqual(days[0].recorded[0].at(-1), days[1].recorded[0][0]);
  assert.equal(days[1].recorded[0].at(-1), first);
  const hidden = dayRoutes([{ ...first, markerOnly: true }], 1);
  assert.equal(hidden.last, undefined);
  assert.deepEqual(hidden.days[0].recorded, []);
  assert.equal(hidden.days[1].estimated, false);
});

test("KST midnight splits the track, keeping bends and skipping marker-only points and breaks", () => {
  const a = sample(2),
    b = sample(3),
    c = { ...sample(3, 50), bridge: true },
    d = { ...sample(3, 100), segment: 1 };
  const via = { lat: 37.5, lng: 127.8 };
  const points = [
    a,
    { ...b, via: [via] },
    c,
    d,
    { ...sample(4), markerOnly: true },
  ];
  const { days, last } = dayRoutes(points, 3);
  assert.equal(last, d);
  assert.deepEqual(days[2].recorded, [[a]]);
  assert.deepEqual(days[3].recorded, [[a, via, points[1]], [c], [d]]);
  assert.deepEqual(days[3].planned, []);
});

test("clip today's plan at the latest report and keep future days, without joining the overnight gap", () => {
  const full = dayRoutes([], 5).days;
  for (const [i, g] of goals.entries())
    assert.equal(distance(full[i + 1].planned.at(-1)!, g), 0);
  assert.ok(distance(full[4].planned.at(-1)!, full[5].planned[0]) > 100);
  const track = full[5].planned;
  const i = Math.floor(track.length / 2);
  const latest = { ...sample(5), ...track[i] };
  const { days } = dayRoutes([latest], 5);
  assert.ok(days[5].planned.length < track.length);
  assert.ok(distance(days[5].planned[0], latest) < 2);
  assert.deepEqual(days[6].planned, full[6].planned);
  assert.deepEqual(dayRoutes([latest], 6).days[5].planned, []);
  const mid = roadSection(goals[4].meters - 10, goals[4].meters);
  assert.ok(Math.abs(distance(mid[0], goals[4]) - 10) <= 1);
});

test("Dec 28 and 29 meet at Hoenggye rotary before the sunrise climb", () => {
  const { days } = dayRoutes([], 7);
  const rotary = { lat: 37.67251, lng: 128.70797 };
  const arrival = days[7].planned.at(-1)!;
  assert.ok(distance(arrival, rotary) < 10);
  assert.equal(distance(arrival, days[8].planned[0]), 0);
  const summit = { lat: 37.68472, lng: 128.75773 };
  assert.ok(days[8].planned.some((point) => distance(point, summit) < 10));
});

test("the walking map ends at Sageunjin and skips swim-day reports", () => {
  const { days } = dayRoutes([], 8);
  assert.equal(days.length, 9);
  const sageunjin = days[8].planned.at(-1)!;
  assert.ok(distance(sageunjin, { lat: 37.81221, lng: 128.8985 }) < 20);
  const finish = sample(8);
  const swim = { ...sample(9), lat: 37.812, lng: 128.898 };
  const after = dayRoutes([finish, swim], 9);
  assert.deepEqual(after.days[8].recorded, [[finish]]);
  assert.deepEqual(after.days[8].planned, []);
});

test("the confirmed finish leaves no planned tail on the recorded beach walk", () => {
  const beach = { ...sample(8), lat: 37.81079, lng: 128.90002 };
  const arrival = { ...beach, at: "2026-12-29T17:57:00+09:00" };
  assert.ok(dayRoutes([beach], 8).days[8].planned.length > 0);
  const { days, last } = dayRoutes([arrival], 8);
  assert.equal(last, arrival);
  assert.deepEqual(days[8].recorded, [[arrival]]);
  assert.deepEqual(days[8].planned, []);
});
