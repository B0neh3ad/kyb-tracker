import * as THREE from "three";
import type { Triple } from "./kit";

// Melts rounded shapes into one smooth skin, like clay.
export type Lump = {
  p: Triple;
  // Radius of a ball, or the three radii of an ellipsoid.
  r?: number | Triple;
  // A limb from p to here, with radius r2 at this end.
  to?: Triple;
  r2?: number;
  // A rounded box with these full sizes.
  box?: Triple;
  round?: number;
  rot?: Triple;
  color?: string;
  // How softly it joins its neighbours.
  melt?: number;
  // Carve it away instead.
  cut?: boolean;
};
// Every shape gets the same fields in the same order, which keeps the inner
// loops fast.
type Solid = {
  p: Triple;
  radii: Triple;
  to: Triple | null;
  end: number;
  box: Triple | null;
  round: number;
  turn: number[];
  melt: number;
  cut: boolean;
  tint: THREE.Color;
};

// Signed distance to one shape, negative inside.
function distance(s: Solid, x: number, y: number, z: number) {
  const { p, to, box, radii } = s;
  const a = x - p[0],
    b = y - p[1],
    c = z - p[2];
  if (to) {
    const u = to[0] - p[0],
      v = to[1] - p[1],
      w = to[2] - p[2];
    const along = (a * u + b * v + c * w) / (u * u + v * v + w * w || 1);
    const t = Math.max(0, Math.min(1, along));
    return (
      length(a - u * t, b - v * t, c - w * t) -
      (radii[0] + (s.end - radii[0]) * t)
    );
  }
  const m = s.turn;
  const i = m[0] * a + m[3] * b + m[6] * c,
    j = m[1] * a + m[4] * b + m[7] * c,
    k = m[2] * a + m[5] * b + m[8] * c;
  if (box) {
    const dx = Math.abs(i) - box[0] / 2 + s.round,
      dy = Math.abs(j) - box[1] / 2 + s.round,
      dz = Math.abs(k) - box[2] / 2 + s.round;
    return (
      length(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) +
      Math.min(Math.max(dx, dy, dz), 0) -
      s.round
    );
  }
  const [rx, ry, rz] = radii;
  const q = length(i / rx, j / ry, k / rz),
    g = length(i / (rx * rx), j / (ry * ry), k / (rz * rz));
  return g < 1e-9 ? -Math.min(rx, ry, rz) : (q * (q - 1)) / g;
}
function length(x: number, y: number, z: number) {
  return Math.sqrt(x * x + y * y + z * z);
}

function field(shapes: Solid[], x: number, y: number, z: number) {
  let d = 1e9;
  for (const s of shapes) {
    const e = distance(s, x, y, z),
      k = s.melt || 1e-6;
    if (s.cut) {
      const h = Math.max(k - Math.abs(d + e), 0) / k;
      d = Math.max(d, -e) + (h * h * k) / 4;
    } else {
      const h = Math.max(k - Math.abs(d - e), 0) / k;
      d = Math.min(d, e) - (h * h * k) / 4;
    }
  }
  return d;
}

const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [
  i & 1,
  (i >> 1) & 1,
  i >> 2,
]);
const edges = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];
// Cells are visited in blocks of this many along each axis.
const block = 4;

// cell: size of the mesh. soft: width of the blend where two colours meet.
export function sculpt(
  lumps: Lump[],
  { cell = 0.02, soft = 0.01 }: { cell?: number; soft?: number } = {},
) {
  const shapes = lumps.map((s): Solid => {
    const r = s.r ?? 0;
    const radii: Triple = Array.isArray(r) ? r : [r, r, r];
    const rotation = new THREE.Matrix4().makeRotationFromEuler(
      new THREE.Euler(...(s.rot ?? [0, 0, 0])),
    );
    return {
      p: s.p,
      radii,
      to: s.to ?? null,
      end: s.r2 ?? radii[0],
      box: s.box ?? null,
      round: s.round ?? 0.03,
      turn: new THREE.Matrix3().setFromMatrix4(rotation).transpose().elements,
      melt: s.melt ?? 0.05,
      cut: s.cut ?? false,
      tint: new THREE.Color(s.color ?? "#ffffff"),
    };
  });
  const low = [1e9, 1e9, 1e9],
    high = [-1e9, -1e9, -1e9];
  function include(p: Triple, r: number) {
    for (let i = 0; i < 3; i++) {
      low[i] = Math.min(low[i], p[i] - r - cell * 2.5);
      high[i] = Math.max(high[i], p[i] + r + cell * 2.5);
    }
  }
  for (const s of shapes) {
    if (s.cut) continue;
    if (s.to) {
      include(s.p, s.radii[0]);
      include(s.to, s.end);
    } else
      include(s.p, s.box ? Math.hypot(...s.box) / 2 : Math.max(...s.radii));
  }
  const [nx, ny, nz] = low.map((v, i) => Math.ceil((high[i] - v) / cell) + 1);

  // Most of the box is far from the skin. Test each block at its centre first,
  // and inside the others look only at the shapes that can reach them.
  const bx = Math.ceil(nx / block),
    by = Math.ceil(ny / block),
    bz = Math.ceil(nz / block);
  // Ellipsoid distances are approximate, hence the margin.
  const spread = cell * (block / 2 + 2) * Math.sqrt(3) * 1.6;
  const melt = 2 * Math.max(...shapes.map((s) => s.melt));
  const near: (Solid[] | undefined)[] = [];
  const values = new Float32Array(nx * ny * nz);
  for (let kb = 0; kb < bz; kb++)
    for (let jb = 0; jb < by; jb++)
      for (let ib = 0; ib < bx; ib++) {
        const x = low[0] + (ib * block + (block - 1) / 2) * cell,
          y = low[1] + (jb * block + (block - 1) / 2) * cell,
          z = low[2] + (kb * block + (block - 1) / 2) * cell;
        const away = shapes.map((s) => distance(s, x, y, z));
        let closest = Infinity;
        shapes.forEach((s, i) => {
          if (!s.cut) closest = Math.min(closest, away[i]);
        });
        const middle = field(shapes, x, y, z);
        const far = Math.abs(middle) > spread + melt;
        const reachable = far
          ? undefined
          : shapes.filter((s, i) =>
              s.cut
                ? away[i] < 2 * spread + melt
                : away[i] < closest + 2 * spread + melt,
            );
        near.push(reachable);
        for (let k = kb * block; k < Math.min(nz, (kb + 1) * block); k++)
          for (let j = jb * block; j < Math.min(ny, (jb + 1) * block); j++)
            for (let i = ib * block; i < Math.min(nx, (ib + 1) * block); i++)
              values[i + nx * (j + ny * k)] = reachable
                ? field(
                    reachable,
                    low[0] + i * cell,
                    low[1] + j * cell,
                    low[2] + k * cell,
                  )
                : middle;
      }
  const around = (i: number, j: number, k: number) =>
    near[
      Math.floor(i / block) +
        bx * (Math.floor(j / block) + by * Math.floor(k / block))
    ] ?? shapes;

  // One vertex per cell that the skin passes through, joined by quads.
  const vertex = new Int32Array(values.length).fill(-1);
  const position: number[] = [],
    index: number[] = [],
    local: Solid[][] = [];
  const offsets = corners.map(([a, b, c]) => a + nx * (b + ny * c));
  const f = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const at = i + nx * (j + ny * k);
        let inside = 0;
        for (let q = 0; q < 8; q++) {
          f[q] = values[at + offsets[q]];
          if (f[q] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let x = 0,
          y = 0,
          z = 0,
          count = 0;
        for (const [a, b] of edges) {
          if (f[a] < 0 === f[b] < 0) continue;
          const t = f[a] / (f[a] - f[b]),
            from = corners[a],
            to = corners[b];
          x += from[0] + (to[0] - from[0]) * t;
          y += from[1] + (to[1] - from[1]) * t;
          z += from[2] + (to[2] - from[2]) * t;
          count++;
        }
        vertex[at] = position.length / 3;
        position.push(
          low[0] + (i + x / count) * cell,
          low[1] + (j + y / count) * cell,
          low[2] + (k + z / count) * cell,
        );
        local.push(around(i, j, k));
      }
  function quad(a: number, b: number, c: number, d: number, flip: boolean) {
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  }
  const row = nx,
    slice = nx * ny;
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const at = i + nx * (j + ny * k);
        const solid = values[at] < 0;
        if (solid !== values[at + 1] < 0)
          quad(
            vertex[at - row - slice],
            vertex[at - slice],
            vertex[at],
            vertex[at - row],
            !solid,
          );
        if (solid !== values[at + row] < 0)
          quad(
            vertex[at - 1 - slice],
            vertex[at - 1],
            vertex[at],
            vertex[at - slice],
            !solid,
          );
        if (solid !== values[at + slice] < 0)
          quad(
            vertex[at - 1 - row],
            vertex[at - row],
            vertex[at],
            vertex[at - 1],
            !solid,
          );
      }

  // Pull the vertices onto the true surface, then read normals and colours.
  const normal = new Float32Array(position.length),
    color = new Float32Array(position.length);
  const e = cell * 0.2;
  local.forEach((shapes, i) => {
    let x = position[i * 3],
      y = position[i * 3 + 1],
      z = position[i * 3 + 2];
    let a = 0,
      b = 0,
      c = 0;
    for (let pass = 0; pass < 3; pass++) {
      a = field(shapes, x + e, y, z) - field(shapes, x - e, y, z);
      b = field(shapes, x, y + e, z) - field(shapes, x, y - e, z);
      c = field(shapes, x, y, z + e) - field(shapes, x, y, z - e);
      const l = length(a, b, c) || 1;
      a /= l;
      b /= l;
      c /= l;
      if (pass === 2) break;
      const d = Math.max(-cell, Math.min(cell, field(shapes, x, y, z))) * 0.8;
      x -= a * d;
      y -= b * d;
      z -= c * d;
    }
    position[i * 3] = x;
    position[i * 3 + 1] = y;
    position[i * 3 + 2] = z;
    normal.set([a, b, c], i * 3);
    let closest = Infinity;
    const solid = shapes.filter((s) => !s.cut);
    const away = solid.map((s) => {
      const d = distance(s, x, y, z);
      closest = Math.min(closest, d);
      return d;
    });
    let total = 0;
    solid.forEach(({ tint }, q) => {
      const share = Math.exp((closest - away[q]) / soft);
      total += share;
      color[i * 3] += tint.r * share;
      color[i * 3 + 1] += tint.g * share;
      color[i * 3 + 2] += tint.b * share;
    });
    for (let q = 0; q < 3; q++) color[i * 3 + q] /= total;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.BufferAttribute(color, 3));
  g.setIndex(index);
  return g;
}
