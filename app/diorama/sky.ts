import * as THREE from "three";
import { getMoonIllumination, getMoonPosition, getPosition } from "suncalc";
import type { Geo } from "../../lib/trip";
import { clamp, lerp, smoothstep } from "./projection";
import { light } from "./toon";

export const degree = Math.PI / 180;

type Color = string | [number, number, number];
// Sun altitude in degrees, then the colours of the sky overhead, the horizon,
// the horizon under the sun and below the horizon, the ambient light and the
// sunlight. The sun starts to light the land at sunrise and not before.
const keys = (
  [
    [
      -18,
      "#040a18",
      "#0a1730",
      "#0c1a36",
      "#050b16",
      [0.02, 0.034, 0.072],
      [0, 0, 0],
    ],
    [
      -9,
      "#0a1a38",
      "#1d2d55",
      "#4b4468",
      "#0a1424",
      [0.04, 0.06, 0.12],
      [0, 0, 0],
    ],
    [
      -4,
      "#203a6b",
      "#6a6a98",
      "#e07f58",
      "#1c2a45",
      [0.1, 0.12, 0.21],
      [0, 0, 0],
    ],
    [
      -0.5,
      "#3b649f",
      "#9f95b4",
      "#fb9755",
      "#445271",
      [0.16, 0.164, 0.245],
      [0, 0, 0],
    ],
    [
      0.6,
      "#3f6aa6",
      "#a79bb8",
      "#ff9a55",
      "#4a5877",
      [0.17, 0.17, 0.25],
      [1.5, 0.52, 0.16],
    ],
    [
      5,
      "#5b97cf",
      "#cfd3d8",
      "#ffc58a",
      "#8ea3ad",
      [0.22, 0.24, 0.31],
      [2.2, 1.12, 0.5],
    ],
    [
      15,
      "#2f8ad8",
      "#a5d4ec",
      "#f8dfb8",
      "#9cc3d0",
      [0.24, 0.29, 0.36],
      [2.3, 1.72, 1.12],
    ],
    [
      30,
      "#2a86dc",
      "#a8d8ee",
      "#d3ebee",
      "#a6cbd6",
      [0.27, 0.32, 0.38],
      [2.3, 2, 1.55],
    ],
  ] as [number, ...Color[]][]
).map(([altitude, ...colors]) => ({
  altitude,
  colors: colors.map((c) =>
    typeof c === "string" ? new THREE.Color(c) : new THREE.Color(...c),
  ),
}));

function between(altitude: number) {
  const next = keys.findIndex((key) => key.altitude > altitude);
  const i = next < 0 ? keys.length - 1 : Math.max(1, next);
  const a = keys[i - 1],
    b = keys[i];
  const f = clamp((altitude - a.altitude) / (b.altitude - a.altitude));
  return (index: number, target: THREE.Color) =>
    target.copy(a.colors[index]).lerp(b.colors[index], f);
}

// The upper and the lower colour of the time strip at this sun altitude.
export function stripColors(altitude: number) {
  const pick = between(altitude);
  const color = () => new THREE.Color();
  const glow =
    0.8 * smoothstep(altitude, -13, -3) * (1 - smoothstep(altitude, 5, 16));
  const horizon = pick(1, color());
  return [
    pick(0, color()).lerp(horizon, 0.18).getStyle(),
    horizon.lerp(pick(2, color()), glow).getStyle(),
  ];
}

export type Sky = {
  // Degrees. Azimuth runs clockwise from north.
  sun: number;
  sunAzimuth: number;
  moon: number;
  moonAzimuth: number;
  moonlit: number;
  morning: boolean;
};

export function direction(
  target: THREE.Vector3,
  azimuth: number,
  altitude: number,
) {
  const a = azimuth * degree,
    h = altitude * degree;
  return target.set(
    Math.sin(a) * Math.cos(h),
    Math.sin(h),
    -Math.cos(a) * Math.cos(h),
  );
}

// Puts the real sun and moon of this moment into the lights of the scene.
export function setSky(time: number, { lat, lng }: Geo): Sky {
  const date = new Date(time);
  const sun = getPosition(date, lat, lng),
    moon = getMoonPosition(date, lat, lng),
    { fraction, phase } = getMoonIllumination(date);
  const { altitude } = sun;
  const pick = between(altitude);
  pick(0, light.uZenith.value);
  pick(1, light.uHorizon.value);
  pick(2, light.uGlow.value);
  pick(3, light.uBelow.value);
  pick(4, light.uAmb.value);
  pick(5, light.uSunCol.value);

  // The drawn disc is four degrees wide. Lower it near the horizon so that its
  // edge appears when the edge of the real, much smaller sun does.
  const sink = 2 * (1 - smoothstep(altitude, 0, 14));
  direction(light.uSun.value, sun.azimuth, altitude - sink);
  direction(light.uMoon.value, moon.azimuth, moon.altitude);
  if (altitude < -4)
    direction(light.uKey.value, moon.azimuth, Math.max(moon.altitude, 7));
  else direction(light.uKey.value, sun.azimuth, Math.max(altitude, 5));
  light.uMoonCol.value
    .setRGB(0.3, 0.42, 0.74)
    .multiplyScalar(
      smoothstep(moon.altitude, -1, 12) *
        fraction *
        smoothstep(-altitude, 4, 10),
    );
  light.uNight.value = smoothstep(-altitude, -1, 8);
  light.uPhase.value = phase;
  const morning = sun.azimuth < 180;
  light.uMist.value = morning
    ? smoothstep(altitude, -14, -3) * (1 - smoothstep(altitude, 7, 20))
    : 0.18 * smoothstep(-altitude, -4, 3);
  return {
    sun: altitude,
    sunAzimuth: sun.azimuth,
    moon: moon.altitude,
    moonAzimuth: moon.azimuth,
    moonlit: fraction,
    morning,
  };
}

export const exposure = () => lerp(0.98, 1.55, light.uNight.value);
