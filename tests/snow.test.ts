import assert from "node:assert/strict";
import test from "node:test";
import { relief, snowGrid } from "../lib/relief";
import { parseSnow, snowDepth } from "../lib/snow";

const count = snowGrid.columns * snowGrid.rows;
const now = Date.parse("2026-12-24T16:00:00+09:00");
function sites(depth: (i: number) => number | null) {
  return Array.from({ length: count }, (_, i) => ({
    elevation: i + 0.4,
    current: { time: now / 1000 - 900, snow_depth: depth(i) },
  }));
}

test("snow depth is whole centimetres and one gap does not hide the rest", () => {
  const snow = parseSnow(
    sites((i) => (i === 3 ? null : i === 5 ? 0.426 : 0.01)),
    now,
  );
  assert.equal(snow.depth.length, count);
  assert.deepEqual(snow.depth.slice(2, 6), [1, 0, 1, 43]);
  assert.equal(snow.elevation[7], 7);
});

test("missing or old data is no answer, not bare ground", () => {
  assert.throws(() =>
    parseSnow(
      sites(() => null),
      now,
    ),
  );
  assert.throws(() => parseSnow(sites(() => 0.1).slice(1), now));
  assert.throws(() =>
    parseSnow(
      sites(() => 0.1),
      now + 13 * 3600_000,
    ),
  );
  assert.throws(() => parseSnow({ error: true, reason: "limit" }, now));
});

test("ask for the fixed grid only and survive a failed request", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => {
    throw Error("offline");
  });
  // Two visitors at once share a request, and the next one does not repeat it.
  assert.deepEqual(await Promise.all([snowDepth(), snowDepth()]), [null, null]);
  assert.equal(await snowDepth(), null);
  assert.equal(mock.mock.callCount(), 1);
  const url = new URL(String(mock.mock.calls[0].arguments[0]));
  const lat = url.searchParams.get("latitude")!.split(",").map(Number);
  const lng = url.searchParams.get("longitude")!.split(",").map(Number);
  assert.equal(lat.length, count);
  assert.equal(lng.length, count);
  assert.ok(lat[0] > lat.at(-1)! && lng[0] < lng[1]);
  assert.ok(Math.max(...lat) < relief.north && Math.min(...lat) > relief.south);
  assert.ok(Math.max(...lng) < relief.east && Math.min(...lng) > relief.west);
});
