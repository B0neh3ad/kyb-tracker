import assert from "node:assert/strict";
import test from "node:test";
import { approachFor } from "../lib/approach";
import { distance } from "../lib/trip";

const first = {
  at: "2026-12-22T04:33:15.284Z",
  lat: 37.540468,
  lng: 127.254237,
};

test("the estimated walk connects the main gate, Misa and the first report", () => {
  const path = approachFor(first)!;
  assert.ok(distance(path[0], { lat: 37.466353, lng: 126.948403 }) < 30);
  assert.ok(path.some((p) => distance(p, { lat: 37.563, lng: 127.199 }) < 30));
  assert.ok(distance(path.at(-1)!, first) < 35);
  assert.ok(Math.abs(path.at(-1)!.meters - 35253) < 100);
});

test("a hidden, moved or replaced first report cannot extend the walk", () => {
  assert.equal(approachFor(), null);
  assert.equal(approachFor({ ...first, markerOnly: true }), null);
  assert.equal(approachFor({ ...first, lng: 127.26 }), null);
  assert.equal(approachFor({ ...first, at: "2026-12-22T05:00:00Z" }), null);
});
