import assert from "node:assert/strict";
import test from "node:test";
import { plannedGoal } from "../lib/daily-goal";
import { dayEnds, routeMeters } from "../lib/walk-routes";
import { dayIndex } from "../lib/trip";

test("each goal matches its packed endpoint and advances at KST midnight", () => {
  const midnight = Date.parse("2026-12-24T00:00:00+09:00");
  assert.equal(plannedGoal(dayIndex(midnight - 1))?.destination, "단월");
  assert.equal(plannedGoal(dayIndex(midnight))?.destination, "서원면");
  for (const [i, end] of dayEnds.entries()) {
    const goal = plannedGoal(i + 1)!;
    assert.ok(Math.abs(routeMeters(goal)! - end) < 2);
  }
  assert.equal(plannedGoal(0), null);
  assert.equal(plannedGoal(9)?.destination, "안목해변");
  assert.equal(plannedGoal(10), null);
});
