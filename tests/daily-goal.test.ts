import assert from "node:assert/strict";
import test from "node:test";
import { plannedGoal } from "../lib/daily-goal";
import goals from "../lib/walk-goals.json";
import { routeMeters } from "../lib/walk-routes";
import { day, dayIndex } from "../lib/trip";

test("each goal matches its packed endpoint and advances at KST midnight", () => {
  const midnight = Date.parse("2026-12-24T00:00:00+09:00");
  assert.equal(plannedGoal(dayIndex(midnight - 1))?.destination, "단월");
  assert.equal(plannedGoal(dayIndex(midnight))?.destination, "횡성읍");
  assert.equal(plannedGoal(dayIndex(midnight + day))?.destination, "둔내");
  assert.equal(plannedGoal(dayIndex(midnight + 2 * day))?.destination, "장평");
  assert.equal(plannedGoal(dayIndex(midnight + 3 * day))?.destination, "진부");
  for (const [i, { meters }] of goals.entries()) {
    const goal = plannedGoal(i + 1)!;
    assert.ok(Math.abs(routeMeters(goal)! - meters) < 2);
  }
  assert.equal(plannedGoal(0), null);
  assert.equal(plannedGoal(8)?.destination, "강릉 시내");
  assert.equal(plannedGoal(9)?.destination, "안목해변");
  assert.equal(plannedGoal(10), null);
});
