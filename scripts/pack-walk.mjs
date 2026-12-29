// Offline only. Input: one saved walking result per day (22.json … 30.json).
// Keep only route geometry. No tracker samples, POI details or credentials.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const source = process.argv[2];
if (!source) throw Error("Usage: node scripts/pack-walk.mjs <directory>");
const approach = process.argv[3] === "--approach";
const days = Array.from(
  { length: approach ? 2 : 9 },
  (_, i) =>
    JSON.parse(
      readFileSync(join(source, (approach ? 21 : 22) + i + ".json"), "utf8"),
    ).routes,
);
const east = 88000,
  north = 111195;
function distance(a, b) {
  return Math.hypot(
    (a.x - b.x) * north * Math.cos(((a.y + b.y) * Math.PI) / 360),
    (a.y - b.y) * north,
  );
}
function deviation(p, a, b) {
  const x = (p.x - a.x) * east,
    y = (p.y - a.y) * north,
    dx = (b.x - a.x) * east,
    dy = (b.y - a.y) * north;
  const f = Math.max(
    0,
    Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(x - f * dx, y - f * dy);
}
// Simplify between mandatory stops, preserving the original distance along bends.
function simplify(points, i, j, out) {
  let max = 3,
    split;
  for (let k = i + 1; k < j; k++) {
    const d = deviation(points[k], points[i], points[j]);
    if (d > max) {
      max = d;
      split = k;
    }
  }
  if (split) {
    simplify(points, i, split, out);
    simplify(points, split, j, out);
  } else out.push(points[j]);
}
// Printable 5-bit varints for E5 coordinate deltas and decimetres.
function encode(value) {
  let n = value < 0 ? -2 * value - 1 : 2 * value,
    s = "";
  while (n >= 32) {
    s += String.fromCharCode(95 + (n % 32));
    n = Math.floor(n / 32);
  }
  return s + String.fromCharCode(63 + n);
}
// Keep the planned destinations available without loading the route chunk.
const goals = [];
function goal({ x, y, m }) {
  return { lat: +y.toFixed(5), lng: +x.toFixed(5), meters: +m.toFixed(1) };
}
function pack(routes, primary) {
  const p = [],
    stops = [];
  for (const route of routes) {
    let first = true;
    for (const leg of route.legs) {
      for (const step of leg.steps) {
        if (!step.path) continue;
        for (const pair of step.path.trim().split(/\s+/)) {
          const [x, y] = pair.split(",").map(Number);
          assert(x > (approach ? 126 : 127) && x < 130 && y > 37 && y < 39);
          const last = p.at(-1);
          const gap = last ? distance(last, { x, y }) : 0;
          // A new departure can differ from yesterday's destination. Keep
          // both road endpoints at the same mileage, with no connecting line.
          const restart = first && last && gap > 100;
          if (restart) stops.push(p.length);
          first = false;
          if (last && gap < 0.1) continue;
          p.push({ x, y, m: (last?.m ?? 0) + (restart ? 0 : gap) });
        }
      }
      stops.push(p.length - 1);
    }
    if (primary) goals.push(goal(p.at(-1)));
  }
  assert(p.length > 1);
  // Pin the intermediate landmarks used in the replay to the nearest route vertex.
  if (primary) {
    for (const [x, y] of [
      [127.2816, 37.529],
      [127.29512, 37.52245],
      [127.30987, 37.55479],
      [127.329015, 37.54602],
      [127.3727, 37.52597],
      [127.44322, 37.51392],
      [127.47389, 37.50616],
      [127.4919, 37.49284],
      [127.54687, 37.46877],
    ]) {
      let best = 0;
      for (let i = 1; i < p.length; i++)
        if (distance(p[i], { x, y }) < distance(p[best], { x, y })) best = i;
      stops.push(best);
    }
  }
  const kept = [p[0]],
    anchors = [];
  let prev = 0;
  for (const end of [...new Set(stops)].sort((a, b) => a - b)) {
    // Add intermediate forward targets through sparsely named rural stretches.
    if (primary && p[prev].x >= 127.59) {
      const pieces = Math.ceil((p[end].m - p[prev].m) / 5000);
      const first = prev;
      for (let j = 1; j < pieces; j++) {
        const at = p[first].m + ((p[end].m - p[first].m) * j) / pieces;
        let i = prev + 1;
        while (i < end && p[i].m < at) i++;
        if (i >= end) break;
        simplify(p, prev, i, kept);
        anchors.push(kept.length - 1);
        prev = i;
      }
    }
    simplify(p, prev, end, kept);
    anchors.push(kept.length - 1);
    prev = end;
  }
  const data = [],
    blocks = [];
  let x = 0,
    y = 0,
    m = 0;
  for (const point of kept) {
    const nx = Math.round(point.x * 1e5),
      ny = Math.round(point.y * 1e5),
      nm = Math.round(point.m * 10);
    data.push(encode(nx - x) + encode(ny - y) + encode(nm - m));
    x = nx;
    y = ny;
    m = nm;
  }
  // Bounding boxes overlap by one vertex, so every segment belongs to a block.
  for (let i = 0; i < kept.length - 1; i += 32) {
    const slice = kept.slice(i, i + 33);
    const xs = slice.map((p) => Math.round(p.x * 1e5)),
      ys = slice.map((p) => Math.round(p.y * 1e5));
    blocks.push([
      Math.min(...xs),
      Math.min(...ys),
      Math.max(...xs),
      Math.max(...ys),
    ]);
  }
  return {
    data: data.join(""),
    blocks,
    anchors: primary ? anchors : [],
  };
}
const recommended = days.map((routes) =>
  routes.find((r) => r.summary.option === "reco"),
);
if (approach) {
  const { data } = pack(recommended, false);
  writeFileSync(
    new URL("../lib/approach.json", import.meta.url),
    JSON.stringify(data) + "\n",
  );
  process.exit(0);
}
// Reject the previous split at Seowon before replacing the packed files.
assert.equal(recommended[2].legs.at(-1).steps.at(-1).turnDesc, "횡성읍");
// Reject the old Saemal detour, even if it was merged into a single day.
assert.equal(recommended[3].legs.length, 1);
assert.equal(recommended[3].legs[0].steps.at(-1).turnDesc, "둔내면사무소");
// Dec 26 goes straight to Jangpyeong without an intermediate via point.
assert.equal(recommended[4].legs.length, 1);
const terminal = "장평시외버스터미널";
assert.equal(recommended[4].legs[0].steps.at(-1).turnDesc, terminal);
assert.equal(recommended[5].legs[0].steps[0].turnDesc, terminal);
assert.equal(recommended[5].legs.at(-1).steps.at(-1).turnDesc, "진부면사무소");
// Use the village stop as the day boundary, before the sunrise climb.
const hoenggye = "횡계로터리";
assert.equal(recommended[6].legs.at(-1).steps.at(-1).turnDesc, hoenggye);
assert.equal(recommended[7].legs[0].steps[0].turnDesc, hoenggye);
assert.equal(recommended[7].legs[0].steps.at(-1).turnDesc, "대관령정상");
const city = "강릉 중앙시장";
assert.equal(recommended[7].legs.at(-1).steps.at(-1).turnDesc, city);
assert.equal(recommended[8].legs[0].steps[0].turnDesc, city);
assert.equal(
  recommended[8].legs.at(-1).steps.at(-1).turnDesc,
  "안목해변정류장",
);
const main = pack(recommended, true);
const alternatives = days.flatMap((routes) =>
  routes
    .filter((r) => r.summary.option !== "reco")
    .map((route) => pack([route], false)),
);
writeFileSync(
  new URL("../lib/walk-goals.json", import.meta.url),
  JSON.stringify(goals) + "\n",
);
const json = JSON.stringify([main, ...alternatives]);
writeFileSync(new URL("../lib/walk-data.json", import.meta.url), json + "\n");
console.log(
  main.anchors.length,
  "anchors,",
  alternatives.length,
  "alternatives,",
  json.length,
  "bytes before compression",
);
