import assert from "node:assert/strict";
import test from "node:test";
import { pathFrom } from "../lib/path";
import { distance } from "../lib/trip";
import goals from "../lib/walk-goals.json";
import {
  planWalk,
  project,
  roadAhead,
  roadBetween,
  routeMeters,
} from "../lib/walk-routes";

const noon = Date.parse("2026-12-23T12:00:00+09:00");
// Synthetic eastbound reports at 4 km/h near a bend on the packed route.
function pair(lng = 127.4226, lat = 37.5119, at = noon, dir = 1) {
  return pathFrom(
    [-1, 0].map((i) => ({
      id: String(i),
      at: new Date(at + i * 90000).toISOString(),
      segment: 0,
      lng: lng + dir * i * 0.001134,
      lat,
    })),
  );
}
test("turn along the road without teleporting from the reported position", () => {
  const points = pair(),
    before = structuredClone(points);
  const plan = planWalk(points)!;
  assert.equal(plan.kind, "route");
  const start = points[1];
  assert.equal(project(plan, noon), null);
  assert.equal(distance(start, project(plan, noon + 1000)!), 1);
  const later = project(plan, noon + 111000)!;
  assert.equal(later.speed, 4);
  assert.ok(later.index > 1 && later.lat < start.lat - 0.0008);
  assert.deepEqual(project(plan, noon + 111000), later);
  assert.deepEqual(points, before);
  assert.ok(project(plan, noon + 900000));
  assert.equal(project(plan, noon - 1), null);
});
test("use a matching offline alternative before heading toward an anchor", () => {
  const plan = planWalk(pair(127.28652, 37.53211))!;
  assert.equal(plan.kind, "alternative");
  assert.ok(project(plan, noon + 120000)!.index > 1);
});
test("off route, choose an upcoming anchor and stop at 500 metres", () => {
  const points = pair(127.4226, 37.516);
  const plan = planWalk(points)!;
  assert.equal(plan.kind, "waypoint");
  assert.ok(plan.line[1].lng > points[1].lng);
  const early = project(plan, noon + 90000)!;
  assert.equal(distance(early, points[1]), 100);
  assert.equal(early.stopped, false);
  const capped = project(plan, noon + 600000)!;
  assert.equal(distance(capped, points[1]), 500);
  assert.equal(capped.stopped, true);
  assert.deepEqual(capped, project(plan, noon + 3600000));
  assert.equal(planWalk(pair(127.4226, 37.516, noon, -1)), null);
  assert.equal(planWalk(pair(127.42, 37.7)), null);
  assert.equal(planWalk(pair())!.kind, "route");
});
test("stop at the destination and never predict after bedtime", () => {
  const plan = planWalk(pair(128.94543, 37.7732))!;
  const last = project(plan, noon + 120000)!;
  assert.equal(last.stopped, true);
  assert.equal(distance(last, { lat: 37.77359, lng: 128.94543 }), 0);
  assert.equal(planWalk(pair(128.94543, 37.77359)), null);
  const night = Date.parse("2026-12-23T23:00:00+09:00");
  const late = planWalk(pair(undefined, undefined, night - 60000))!;
  assert.ok(project(late, night - 1));
  assert.equal(project(late, night), null);
});

test("remember departure across the 100–250 m band until the route is rejoined", () => {
  const near = pair(127.4226, 37.515);
  const returning = structuredClone(near);
  returning[0].lat = 37.516;
  // Same latest point, but only the second history had left the corridor.
  assert.equal(planWalk(near)?.kind, "route");
  assert.equal(planWalk(returning)?.kind, "waypoint");
  returning.push({
    ...returning[1],
    id: "1",
    lat: 37.5135,
    at: new Date(noon + 120000).toISOString(),
  });
  assert.equal(planWalk(returning)?.kind, "route");
});

test("continue along the road beyond 1.5 km, resume in the morning and expire", () => {
  const plan = planWalk(pair())!;
  const hour = 3600000;
  const later = project(plan, noon + hour)!;
  assert.equal(later.stopped, false);
  assert.ok(distance(later, plan.walk.last) > 1500);
  const before = project(plan, noon + 11 * hour - 1)!;
  const morning = project(plan, noon + 22 * hour)!;
  assert.equal(before.stopped, false);
  assert.equal(distance(before, morning), 0);
  assert.equal(project(plan, noon + 24 * hour - 1)?.stopped, false);
  assert.equal(project(plan, noon + 24 * hour), null);
});

test("the direct forecast continues east through Yuhyeon to Gonggeun", () => {
  const at = Date.parse("2026-12-24T14:00:00+09:00");
  const plan = planWalk(pair(127.81278, 37.5268, at))!;
  assert.equal(plan.kind, "route");
  const later = project(plan, at + 2 * 3600000)!;
  assert.ok(distance(later, { lat: 37.52654, lng: 127.90302 }) < 500);
});

test("the Dec 25 walking forecast follows Gyeonggang-ro east of Hoengseong", () => {
  const at = Date.parse("2026-12-25T15:00:00+09:00");
  const plan = planWalk(pair(128.073, 37.488, at))!;
  assert.equal(plan.kind, "route");
  const next = project(plan, at + 30 * 60_000)!;
  assert.ok(next.lng > 128.085 && next.lat > 37.49);
  assert.equal(next.stopped, false);
});

test("the Dec 26 walk starts on its own road and goes directly to Jangpyeong", () => {
  const previous = goals[3],
    target = goals[4];
  const road = roadAhead({ lat: 37.496, lng: 128.242 });
  const start = roadAhead(previous).find(
    (p) => p.meters === previous.meters && distance(p, previous) > 1000,
  )!;
  assert.equal(routeMeters(start), previous.meters);
  assert.equal(routeMeters(road[0]), previous.meters);
  const beyond = road.find((p) => p.meters > start.meters + 200)!;
  assert.equal(routeMeters(beyond), beyond.meters);
  assert.equal(roadBetween(previous, start), undefined);
  const leg = road.filter((p) => p.meters <= target.meters);
  assert.ok(leg.every((p) => distance(p, previous) > 450));
  assert.equal(distance(leg.at(-1)!, target), 0);
  assert.ok(Math.abs(target.meters - start.meters - 28631) < 50);
  const at = Date.parse("2026-12-26T13:00:00+09:00");
  const plan = planWalk(pair(128.242, 37.496, at))!;
  assert.equal(plan.kind, "route");
  assert.ok(project(plan, at + 600000)!.lat > 37.496);
});

test("an off-route approach from the west heads toward the Hoenggye day goal", () => {
  const at = Date.parse("2026-12-28T16:00:00+09:00");
  const plan = planWalk(pair(128.699, 37.673, at))!;
  assert.equal(plan.kind, "waypoint");
  assert.equal(distance(plan.line[1], goals[6]), 0);
  assert.equal(plan.limit, 500);
});
