import assert from "node:assert/strict";
import test from "node:test";
import { bearing, headingFor, roadviewRadii } from "../lib/roadview";
import { pathFrom } from "../lib/path";

const base = Date.parse("2026-12-23T12:00:00+09:00");

test("bearing returns clockwise degrees from north", () => {
  const origin = { lat: 37.5, lng: 127.4 };
  assert.equal(Math.round(bearing(origin, { lat: 37.51, lng: 127.4 })!), 0);
  assert.equal(Math.round(bearing(origin, { lat: 37.5, lng: 127.41 })!), 90);
  assert.equal(Math.round(bearing(origin, { lat: 37.49, lng: 127.4 })!), 180);
  assert.equal(Math.round(bearing(origin, { lat: 37.5, lng: 127.39 })!), 270);
  assert.equal(bearing(origin, origin), undefined);
});

test("headingFor follows recent movement, road bends, timeline scrubbing and forecast segments", () => {
  assert.equal(roadviewRadii[0], 50);
  assert.equal(headingFor([]), undefined);

  const straight = pathFrom([
    {
      id: "0",
      at: new Date(base).toISOString(),
      segment: 0,
      lat: 37.5,
      lng: 127.4,
    },
    {
      id: "1",
      at: new Date(base + 60_000).toISOString(),
      segment: 0,
      lat: 37.5,
      lng: 127.405,
    },
  ]);
  assert.equal(Math.round(headingFor(straight)!), 90);

  // Follow the last bend on road-matched segments.
  const bent = [
    straight[0],
    {
      ...straight[1],
      lat: 37.505,
      lng: 127.405,
      meters: 1000,
      via: [{ lat: 37.5, lng: 127.405 }],
    },
  ];
  assert.equal(Math.round(headingFor(bent)!), 0);
  assert.equal(Math.round(headingFor(bent, { time: base + 15_000 })!), 90);
  assert.equal(Math.round(headingFor(bent, { time: base + 45_000 })!), 0);

  // Forecast segment overrides historical heading.
  assert.equal(
    Math.round(
      headingFor(straight, {
        forecastSegment: [
          { lat: 37.5, lng: 127.4 },
          { lat: 37.49, lng: 127.4 },
        ],
      })!,
    ),
    180,
  );
});
