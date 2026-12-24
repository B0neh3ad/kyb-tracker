import * as THREE from "three";
import { V, Parts, taper, type Triple, type Paint, type Fx } from "./kit";
import { sculpt, type Lump } from "./sculpt";

const { PI, sin, cos, sqrt, abs } = Math;
const tau = 2 * PI;
const sides = [-1, 1];
const ink = "#202034";
const ivory = "#fff4d3";
const rose = "#ff9180";

type RingPaint = (row: number, segment: number) => string;
type Section = [y: number, halfWidth: number, halfDepth?: number, z?: number];
type Shape = (
  point: THREE.Vector3,
  angle: number,
  row: number,
) => THREE.Vector3;

function series<T>(length: number, makeItem: (i: number) => T) {
  return Array.from({ length }, (_, i) => makeItem(i));
}

// A ring with one vertex forms a pole.
function skin(rows: THREE.Vector3[][], paint?: RingPaint) {
  const vertices = rows.flat();
  const index: number[] = [];
  const colors: string[] = [];
  let offset = 0;
  for (let i = 0; i < rows.length - 1; i++) {
    const rowSize = rows[i].length;
    const nextSize = rows[i + 1].length;
    for (let j = 0; j < Math.max(rowSize, nextSize); j++) {
      const a = offset + (j % rowSize);
      const b = offset + ((j + 1) % rowSize);
      const c = offset + rowSize + (j % nextSize);
      const d = offset + rowSize + ((j + 1) % nextSize);
      const color = paint?.(i, j);
      if (rowSize > 1) {
        index.push(a, b, c);
        if (color !== undefined) {
          colors.push(color);
        }
      }
      if (nextSize > 1) {
        index.push(b, d, c);
        if (color !== undefined) {
          colors.push(color);
        }
      }
    }
    offset += rowSize;
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(vertices);
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  if (!paint) {
    return geometry;
  }
  // Split only vertices shared by different colours, preserving the smooth normals.
  const painted = new THREE.BufferGeometry();
  const vertexIds = new Map<string, number>();
  const points: THREE.Vector3[] = [];
  const normals: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];
  const normal = V();
  const tint = new THREE.Color();
  for (let i = 0; i < index.length; i++) {
    const source = index[i];
    const color = colors[Math.floor(i / 3)];
    const key = `${source}:${color}`;
    let id = vertexIds.get(key);
    if (id === undefined) {
      id = points.length;
      vertexIds.set(key, id);
      points.push(vertices[source]);
      normal
        .fromBufferAttribute(geometry.attributes.normal, source)
        .toArray(normals, normals.length);
      tint.set(color).toArray(rgb, rgb.length);
    }
    indices.push(id);
  }
  painted.setFromPoints(points).setIndex(indices);
  painted.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  painted.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  return painted;
}

function profile(
  sections: Section[],
  segments: number,
  shape?: Shape,
  paint?: RingPaint,
) {
  return skin(
    sections.map(([y, width, depth = width, z = 0], i) =>
      series(width ? segments : 1, (j) => {
        const angle = (tau * j) / segments;
        const point = V(width * sin(angle), y, z + depth * cos(angle));
        return shape ? shape(point, angle, i) : point;
      }),
    ),
    paint,
  );
}

function oval(segments: number, steps: number, shape?: Shape) {
  return profile(
    series<Section>(steps + 1, (i) => {
      const angle = (PI * i) / steps;
      return [-cos(angle), i === steps ? 0 : sin(angle)];
    }),
    segments,
    shape,
  );
}

// Small inset features need less outline expansion than the character silhouette.
function detail(parts: Parts, amount = 0.18) {
  const part = parts.list.at(-1);
  if (!part) {
    return;
  }
  const hull = part.attributes.hull;
  for (let i = 0; i < hull.array.length; i++) {
    hull.array[i] *= amount;
  }
}

// Cross-sections perpendicular to a curved spine, with optional flattened sides.
function sweep(
  points: Triple[],
  radii: number[],
  segments = 8,
  flat = 1,
  axis: Triple = [0, 0, 1],
  paint?: RingPaint,
) {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => V(...point)));
  let crossAxis = V(...axis);
  return skin(
    radii.map((r, i) => {
      const t = i / (radii.length - 1);
      const centre = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      const perpendicular = tangent.clone().cross(crossAxis).normalize();
      crossAxis = perpendicular.clone().cross(tangent).normalize();
      return series(r ? segments : 1, (j) => {
        const angle = (tau * j) / segments;
        return centre
          .clone()
          .addScaledVector(crossAxis, r * flat * cos(angle))
          .addScaledVector(perpendicular, r * sin(angle));
      });
    }),
    paint,
  );
}

// Blending the original normals back in keeps the larger contours visible.
function soften(geometry: THREE.BufferGeometry, amount: number) {
  if (!geometry.index) {
    return geometry;
  }
  const position = geometry.attributes.position;
  const sum = series(position.count, () => V());
  const weight = new Float32Array(position.count);
  const ids = geometry.index.array;
  for (let i = 0; i < ids.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const from = ids[i + j];
      const to = ids[i + ((j + 1) % 3)];
      sum[from].add(V().fromBufferAttribute(position, to));
      weight[from]++;
    }
  }
  for (let i = 0; i < position.count; i++) {
    const point = V()
      .fromBufferAttribute(position, i)
      .lerp(sum[i].divideScalar(weight[i]), amount);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  const originalNormals = geometry.attributes.normal.clone();
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  for (let i = 0; i < position.count; i++) {
    const normal = V()
      .fromBufferAttribute(normals, i)
      .lerp(V().fromBufferAttribute(originalNormals, i), 0.43)
      .normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geometry;
}

const bead = oval(9, 5);
const dot = oval(6, 3);

function livestockEye(
  parts: Parts,
  side: number,
  x: number,
  y: number,
  z: number,
  size: number,
  sleepy: boolean,
) {
  const rotation: Triple = [0, side * 0.5, -side * (sleepy ? 0.25 : 0.12)];
  const eye = sleepy
    ? oval(12, 6, (point) => {
        if (point.y > 0) {
          point.y = 0.5 * point.y + 0.125 * point.y * point.y;
        }
        return point;
      })
    : bead;
  parts.add(
    eye,
    ink,
    [side * x, y, z],
    [size, size * (sleepy ? 0.98 : 1.18), size * 0.59],
    rotation,
    { gloss: 0.32 },
  );
  detail(parts);
  const glint: Triple = [
    side * x + (0.25 * side - 0.22) * size,
    y + (sleepy ? 0.17 : 0.3) * size,
    z + (0.51 + side * 0.11) * size,
  ];
  parts.add(dot, "#ffffff", glint, size * 0.28, rotation, { glow: 0.25 });
  detail(parts, 0);
}

function ear(
  parts: Parts,
  side: number,
  base: Triple,
  length: number,
  width: number,
  color: string,
  inside: string,
) {
  const [x, y, z] = base;
  const earShape = sweep(
    [
      [x, y, z],
      [x + length * 0.55, y + 0.007, z],
      [x + length, y - 0.044, z + 0.012],
    ],
    [0, width * 0.8, width, width * 0.84, width * 0.55, 0],
    8,
    0.49,
    [0, 0, 1],
    (i, j) => (i > 0 && i < 4 && (j === 0 || j === 7) ? inside : color),
  );
  parts.add(earShape, null, [0, 0, 0], [side, 1, 1]);
}

export const cow = () => {
  const parts = new Parts();
  const hide = "#ce7737";
  const dark = "#633330";
  const clay: Lump[] = [
    { p: [0, 0.439, 0], r: [0.24, 0.229, 0.397] },
    { p: [0, 0.46, -0.208], r: [0.234, 0.242, 0.208], melt: 0.092 },
    { p: [0, 0.465, 0.217], r: [0.221, 0.246, 0.197], melt: 0.11 },
    {
      p: [0, 0.49, 0.264],
      to: [0, 0.645, 0.425],
      r: 0.172,
      r2: 0.135,
      melt: 0.1,
    },
  ];
  for (const side of sides) {
    for (const frontBack of sides) {
      const x = side * 0.13;
      const z = frontBack * 0.249;
      clay.push({
        p: [x, 0.365, z],
        to: [x, 0.065, z],
        r: frontBack > 0 ? 0.085 : 0.103,
        r2: 0.05,
        melt: 0.075,
      });
      parts.add(
        profile(
          [
            [0, 0],
            [0, 0.042, 0.05],
            [0.021, 0.065, 0.076],
            [0.073, 0.066, 0.071],
            [0.087, 0.058],
            [0.087, 0],
          ],
          8,
        ),
        dark,
        [x, 0, z + 0.005],
      );
      detail(parts, 0.6);
    }
  }
  parts.add(soften(sculpt(clay, { cell: 0.062 }), 0.23), hide);
  parts.add(
    profile(
      [
        [0.451, 0],
        [0.473, 0.093, 0.107],
        [0.525, 0.145, 0.147],
        [0.6, 0.179, 0.163],
        [0.673, 0.187, 0.163],
        [0.737, 0.163, 0.144],
        [0.785, 0.111, 0.104],
        [0.806, 0],
      ],
      16,
    ),
    "#dd8540",
    [0, 0, 0.453],
  );
  parts.add(oval(16, 8), "#ffbe8f", [0, 0.546, 0.604], [0.154, 0.098, 0.108]);
  for (const side of sides) {
    ear(parts, side, [0.131, 0.692, 0.436], 0.14, 0.051, hide, "#ec9573");
    parts.add(
      sweep(
        [
          [0.09, 0.733, 0.425],
          [0.144, 0.804, 0.425],
          [0.151, 0.859, 0.45],
          [0.144, 0.886, 0.481],
        ],
        [0, 0.043, 0.041, 0.037, 0.031, 0.022, 0.013, 0],
        8,
      ),
      ivory,
      [0, 0, 0],
      [side, 1, 1],
    );
    detail(parts, 0.65);
    livestockEye(parts, side, 0.102, 0.67, 0.585, 0.031, true);
    parts.add(
      oval(7, 4),
      dark,
      [side * 0.058, 0.566, 0.699],
      [0.017, 0.022, 0.009],
      [-0.19, side * 0.34, side * 0.36],
    );
    detail(parts);
  }
  parts.add(
    sweep(
      [
        [-0.05, 0.526, 0.702],
        [-0.022, 0.51, 0.704],
        [0.022, 0.51, 0.704],
        [0.05, 0.526, 0.702],
      ],
      [0, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0],
      5,
    ),
    dark,
  );
  detail(parts, 0);

  // A high nape and low throat follow the slope of the neck.
  parts.add(
    profile(
      [
        [-0.028, 0],
        [-0.028, 0.196],
        [-0.017, 0.21],
        [0.018, 0.21],
        [0.026, 0.197],
        [0.026, 0],
      ],
      24,
      (point, angle, i) => {
        if (i > 0 && i < 5) {
          point.multiplyScalar(1 + 0.078 * cos(angle));
        }
        return point;
      },
    ),
    "#c53634",
    [0, 0.575, 0.314],
    1,
    [0.874, 0, 0],
  );
  detail(parts, 0.33);
  parts.add(
    profile(
      [
        [0.327, 0],
        [0.327, 0.047],
        [0.345, 0.054],
        [0.37, 0.043],
        [0.411, 0.037],
        [0.43, 0],
      ],
      10,
    ),
    gold,
    [0, 0, 0.462],
    1,
    undefined,
    { gloss: 0.56 },
  );
  detail(parts, 0.48);
  parts.add(dot, dark, [0, 0.32, 0.462], 0.019);
  detail(parts, 0.27);

  // The tip of the tail swings furthest.
  const swing: Fx = {
    sway: (_x, y) => 0.088 * Math.max(0, (0.62 - y) / 0.44) ** 2,
  };
  parts.add(
    sweep(
      [
        [0, 0.61, -0.33],
        [0.02, 0.561, -0.445],
        [0.038, 0.36, -0.477],
        [0.078, 0.233, -0.479],
      ],
      [0, 0.032, 0.027, 0.024, 0.021, 0.019, 0.018, 0.017, 0],
      6,
      1,
      [1, 0, 0],
    ),
    hide,
    undefined,
    1,
    undefined,
    swing,
  );
  parts.add(
    sweep(
      [
        [0.047, 0.322, -0.477],
        [0.077, 0.233, -0.478],
        [0.13, 0.156, -0.47],
      ],
      [0, 0.034, 0.043, 0.03, 0],
      8,
    ),
    dark,
    undefined,
    1,
    undefined,
    swing,
  );
  return parts;
};

// Spread the curls around a sphere, then let neighbouring centres push apart.
function woolCentres() {
  const count = 25;
  const axes = series(count, (i) => {
    const y = 1 - (2 * i + 1) / count;
    const r = sqrt(1 - y * y);
    const angle = 2.4 * i + 0.92;
    return V(r * sin(angle), y, r * cos(angle));
  });
  for (let step = 0; step < 28; step++) {
    const moves = axes.map((axis) =>
      axes.reduce((offset, other) => {
        if (axis === other) {
          return offset;
        }
        return offset.addScaledVector(
          axis.clone().sub(other),
          0.018 / axis.distanceToSquared(other) ** 2,
        );
      }, V()),
    );
    axes.forEach((axis, i) => axis.add(moves[i]).normalize());
  }
  const tilt = new THREE.Euler(0.43, 0.32, 0.36);
  return axes.map((axis) => axis.applyEuler(tilt));
}

// Three curls meet at each corner of a spherical Voronoi cell.
function woolCells(sites: THREE.Vector3[]) {
  const cells = sites.map((): THREE.Vector3[] => []);
  for (let i = 0; i < sites.length; i++) {
    for (let j = i + 1; j < sites.length; j++) {
      for (let k = j + 1; k < sites.length; k++) {
        const a = sites[i];
        const b = sites[j];
        const c = sites[k];
        const pole = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        if (pole.dot(a) < 0) {
          pole.negate();
        }
        const plane = pole.dot(a);
        if (sites.some((site) => site.dot(pole) > plane + 1e-7)) {
          continue;
        }
        for (const index of [i, j, k]) {
          cells[index].push(pole);
        }
      }
    }
  }
  return cells;
}

function fleece(wool: string) {
  const axes = woolCentres();
  const sites = axes.map((axis, i) =>
    axis.clone().multiplyScalar(1 + 0.018 * sin(1.55 * i)),
  );
  const points: THREE.Vector3[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const seam = new Map<string, number>();
  const tint = new THREE.Color();
  function vertex(point: THREE.Vector3, normal: THREE.Vector3, shade: number) {
    normal.normalize().toArray(normals, normals.length);
    tint.set(wool).multiplyScalar(shade).toArray(colors, colors.length);
    points.push(point);
    return points.length - 1;
  }

  woolCells(sites).forEach((cell, i) => {
    const axis = axes[i];
    const u = cell[0].clone().cross(axis).normalize();
    const v = axis.clone().cross(u);
    const azimuth = (point: THREE.Vector3) =>
      Math.atan2(point.dot(v), point.dot(u));
    cell.sort((corner, other) => azimuth(corner) - azimuth(other));
    const rim = cell.flatMap((corner, j) => [
      corner,
      corner
        .clone()
        .add(cell[(j + 1) % cell.length])
        .normalize(),
    ]);
    const height = sites[i].length();
    const centre = vertex(
      axis.clone().multiplyScalar(1 + 2.12 * (height - 1)),
      axis.clone().add(V(0, 0.6, 0)),
      1,
    );
    let last: number[] | undefined;
    for (const t of [0.27, 0.5, 0.67, 0.79, 0.905, 1]) {
      const ring = rim.map((edge) => {
        // Both sides of a crease use the same vertex and the same radial normal.
        if (t === 1) {
          const key = edge.toArray().join(",");
          const shared = seam.get(key);
          if (shared !== undefined) {
            return shared;
          }
          const r = 1.028 - 2.12 * (1 - edge.dot(sites[i]));
          const id = vertex(
            edge.clone().multiplyScalar(r),
            edge.clone().add(V(0, 0.16, 0)),
            0.84,
          );
          seam.set(key, id);
          return id;
        }
        // Keep the centre round and let only the outer rings conform to the cell.
        const angle = axis.angleTo(edge);
        const arc = angle * t + (0.38 - angle) * t * (1 - t * t) * 0.69;
        const side = edge
          .clone()
          .addScaledVector(axis, -edge.dot(axis))
          .normalize();
        const along = (angle: number) =>
          axis
            .clone()
            .multiplyScalar(cos(angle))
            .addScaledVector(side, sin(angle));
        const radius = 1 - 2.12 * (1 - cos(arc) * height) + 0.028 * t ** 7;
        const normal = along(arc + 0.83 * t ** 1.52 * (1 - t ** 11));
        normal.y += 0.6 - 0.44 * t * t;
        const shadow =
          0.16 * t ** 3 + 0.5 * Math.max(0, -side.y) * t * t * (1 - t ** 7);
        return vertex(along(arc).multiplyScalar(radius), normal, 1 - shadow);
      });
      ring.forEach((current, j) => {
        const k = (j + 1) % ring.length;
        const next = ring[k];
        if (last) {
          indices.push(last[j], current, next, last[j], next, last[k]);
        } else {
          indices.push(centre, current, next);
        }
      });
      last = ring;
    }
  });
  const geometry = new THREE.BufferGeometry()
    .setFromPoints(points)
    .setIndex(indices);
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

export const sheep = () => {
  const parts = new Parts();
  const wool = "#fff9e9";
  const face = "#534455";
  const centre = V(0, 0.385, 0.002);
  parts.add(fleece(wool), null, centre.toArray(), [0.322, 0.37, 0.35]);
  // Expand the ink silhouette outwards without pinching the creases.
  const { position, hull } = parts.list[0].attributes;
  for (let i = 0; i < hull.count; i++) {
    const normal = V()
      .fromBufferAttribute(position, i)
      .sub(centre)
      .setLength(0.75);
    hull.setXYZ(i, normal.x, normal.y, normal.z);
  }
  parts.add(
    oval(20, 8, (point, angle) => {
      const r = 1 + 0.061 * cos(5 * angle + 0.5) * (1 - point.y * point.y);
      point.x *= r;
      point.z *= r;
      return point;
    }),
    "#fffdf1",
    [0, 0.425, -0.32],
    [0.085, 0.0724, 0.081],
    [1.45, 0, 0.18],
  );
  detail(parts, 0.36);
  for (const side of sides) {
    for (const frontBack of sides) {
      parts.add(
        profile(
          [
            [0, 0],
            [0, 0.031, 0.033, 0.009],
            [0.024, 0.052, 0.061, 0.006],
            [0.063, 0.052, 0.058, 0.006],
            [0.097, 0.052],
            [0.195, 0.069],
            [0.27, 0],
          ],
          8,
          undefined,
          (i) => (i < 3 ? "#362d41" : face),
        ),
        null,
        [side * 0.102, 0, 0.136 * frontBack - 0.014],
      );
      detail(parts, 0.61);
    }
  }
  parts.add(
    profile(
      [
        [0.325, 0],
        [0.34, 0.073, 0.08, 0.026],
        [0.39, 0.114, 0.116, 0.024],
        [0.464, 0.147, 0.129, 0.01],
        [0.535, 0.155, 0.126],
        [0.591, 0.129, 0.11],
        [0.63, 0.08],
        [0.64, 0],
      ],
      16,
    ),
    face,
    [0, 0, 0.36],
  );
  for (const side of sides) {
    ear(parts, side, [0.096, 0.524, 0.374], 0.162, 0.053, face, rose);
    livestockEye(parts, side, 0.077, 0.477, 0.464, 0.031, false);
    parts.add(
      oval(8, 4),
      rose,
      [side * 0.087, 0.426, 0.46],
      [0.026, 0.014, 0.013],
      [0.16, side * 0.67, 0],
    );
    detail(parts, 0);
  }
  for (const side of sides) {
    parts.add(
      sweep(
        [
          [0, 0.412, 0.499],
          [0.009, 0.389, 0.497],
          [0.026, 0.385, 0.494],
          [0.041, 0.397, 0.494],
        ],
        [0, 0.006, 0.006, 0.006, 0.005, 0],
        5,
        1,
        [0, 0, 1],
      ),
      "#2b1d30",
      [0, 0, 0],
      [side, 1, 1],
    );
    detail(parts, 0);
  }
  parts.add(
    oval(9, 5, (point) => {
      point.x *= 1 + 0.35 * point.y;
      return point;
    }),
    "#f79485",
    [0, 0.419, 0.499],
    [0.027, 0.017, 0.014],
  );
  detail(parts);

  // Three little curls across the forehead.
  const fringe: Triple[] = [
    [-0.181, 0, 0.591],
    [-0.178, 0.025, 0.592],
    [-0.165, 0.05, 0.594],
    [-0.143, 0.066, 0.599],
    [-0.116, 0.073, 0.602],
    [-0.097, 0.072, 0.605],
    [-0.082, 0.065, 0.612],
    [-0.074, 0.061, 0.619],
    [-0.066, 0.065, 0.625],
    [-0.053, 0.079, 0.634],
    [-0.033, 0.093, 0.639],
    [-0.008, 0.1, 0.643],
    [0.018, 0.098, 0.642],
    [0.042, 0.089, 0.636],
    [0.059, 0.073, 0.626],
    [0.069, 0.061, 0.616],
    [0.076, 0.059, 0.609],
    [0.087, 0.066, 0.602],
    [0.104, 0.071, 0.598],
    [0.129, 0.069, 0.593],
    [0.151, 0.055, 0.59],
    [0.167, 0.034, 0.586],
    [0.174, 0, 0.585],
  ];
  const curls = skin(
    fringe.map(([x, r, y]) =>
      series(r ? 18 : 1, (j) => {
        const angle = (tau * j) / 18;
        return V(
          x,
          y + 0.008 - r * sin(angle),
          0.368 + 0.016 * cos(17 * x) + 1.16 * r * cos(angle),
        );
      }),
    ),
  );
  parts.add(curls, wool);
  detail(parts, 0.72);
  return parts;
};

function knitCap(parts: Parts) {
  const orange = "#ff7a28";
  const cuff = "#ffa048";
  const panels = 10;
  parts.add(
    profile(
      [
        [0.924, 0],
        [0.935, 0.247],
        [0.986, 0.262],
        [1.037, 0.252],
        [1.09, 0.222],
        [1.133, 0.172],
        [1.157, 0.111],
        [1.168, 0.062],
        [1.17, 0],
      ],
      panels * 6,
      (point, angle, i) => {
        const t = (point.y - 0.94) / 0.23;
        const rib = i > 1 && i < 8 ? 0.004 * cos(panels * angle) : 0;
        point.x += rib * sin(angle) - 0.048 * t * t;
        point.z += rib * cos(angle) - 0.038 * t * t;
        point.y += 0.074 * point.x;
        return point;
      },
      (i, j) => (j % 6 === 3 && i >= 2 && i < 7 ? "#cb5321" : orange),
    ),
    null,
  );
  detail(parts, 0.78);

  // Rolled cuff of the hat.
  parts.add(
    profile(
      [
        [0.901, 0],
        [0.901, 0.256],
        [0.908, 0.277],
        [0.924, 0.292],
        [0.952, 0.298],
        [0.976, 0.295],
        [0.998, 0.284],
        [1.005, 0.262],
        [1.003, 0],
      ],
      36,
      (point) => {
        point.y += 0.073 * point.x + 0.047 * point.z;
        return point;
      },
    ),
    cuff,
  );
  detail(parts, 0.45);

  // Pom-pom.
  parts.add(
    sculpt(
      [
        { p: [-0.061, 1.189, -0.041], r: 0.078 },
        { p: [-0.109, 1.207, -0.025], r: 0.057, melt: 0.018 },
        { p: [-0.042, 1.228, -0.051], r: 0.06, melt: 0.018 },
        { p: [-0.002, 1.201, -0.029], r: 0.054, melt: 0.018 },
      ],
      { cell: 0.019 },
    ),
    "#ff9538",
  );
}

function scarf(parts: Parts) {
  const red = "#ec3739";
  parts.add(
    profile(
      [
        [0.541, 0],
        [0.545, 0.245],
        [0.559, 0.274],
        [0.591, 0.287],
        [0.62, 0.282],
        [0.654, 0.271],
        [0.674, 0.253],
        [0.682, 0.22],
        [0.68, 0],
      ],
      32,
      (point, angle) => {
        point.y += 0.023 * sin(angle + 0.54) - 0.009 * cos(2 * angle);
        point.z *= 1.04;
        return point;
      },
    ),
    red,
  );
  detail(parts, 0.73);

  // Striped ends draped over the belly.
  for (const [y, angle] of [
    [0.357, 0.768],
    [0.241, 0.378],
  ]) {
    const end = 0.63 - y;
    const sections = [
      0,
      0.009,
      0.029,
      0.053,
      0.068,
      0.082,
      0.102,
      0.15,
      end * 0.68,
      end * 0.88,
      end,
      end + 0.024,
    ];
    const folds = sections.map((t, i) => {
      const width =
        i === sections.length - 1 ? 0 : ([0, 0.046, 0.061][i] ?? 0.064);
      const r = sqrt(Math.max(0.056, 0.373 ** 2 - (y + t - 0.3) ** 2));
      const angleAtHeight = angle + (0.49 - angle) * (t / end) ** 2;
      return series(width ? 16 : 1, (j) => {
        const angle = (tau * j) / 16;
        const dx = width * sin(angle);
        const dz = r + 0.54 * width * cos(angle);
        return V(dx, y + t - 0.16 * dx, dz).applyAxisAngle(
          V(0, 1, 0),
          angleAtHeight,
        );
      });
    });
    parts.add(
      skin(folds, (i) => (i === 3 || i === 5 ? "#ffd478" : red)),
      null,
    );
    detail(parts, 0.24);
  }
  parts.add(
    profile(
      [
        [-0.075, 0],
        [-0.069, 0.037, 0.034],
        [-0.051, 0.064, 0.053],
        [-0.026, 0.081, 0.068],
        [0.014, 0.086, 0.067],
        [0.047, 0.076, 0.061],
        [0.071, 0.047, 0.041],
        [0.078, 0],
      ],
      20,
      (point, angle) => {
        point.z += 0.002 * sin(4 * angle + point.y * 35);
        return point;
      },
    ),
    "#ff4841",
    [0.146, 0.603, 0.249],
    1,
    [0, 0.45, -0.32],
  );
  detail(parts, 0.52);
}

export const snowman = () => {
  const parts = new Parts();
  const snow = "#fffefa";
  const wood = "#834427";
  parts.add(
    profile(
      [
        [0, 0],
        [0, 0.188],
        [0.018, 0.241],
        [0.065, 0.296],
        [0.13, 0.338],
        [0.197, 0.365],
        [0.276, 0.372],
        [0.352, 0.365],
        [0.431, 0.34],
        [0.505, 0.304],
        [0.566, 0.257],
        [0.616, 0.203],
        [0.66, 0],
      ],
      32,
      (point, angle) => {
        const r =
          1 +
          0.014 * sin(3 * angle + point.y * 5) +
          0.008 * cos(5 * angle - point.y * 6);
        point.x = point.x * r + 0.012 * sin(point.y * 5);
        point.z *= r;
        return point;
      },
    ),
    snow,
  );
  parts.add(
    profile(
      [
        [0.578, 0],
        [0.618, 0.149],
        [0.668, 0.216],
        [0.729, 0.256],
        [0.789, 0.273],
        [0.846, 0.274],
        [0.9, 0.266],
        [0.96, 0.244],
        [1.049, 0.15],
        [1.078, 0],
      ],
      32,
      (point) => {
        point.z += 0.01;
        point.x += 0.015 * (0.95 - point.y);
        return point;
      },
    ),
    snow,
  );
  knitCap(parts);
  scarf(parts);
  for (const side of sides) {
    const branch = (path: Triple[], radii: number[], steps: number) => {
      parts.add(
        taper(
          path.map(([x, y, z]) => [
            side * x,
            y + (side < 0 ? 0.09 : -0.04) * (x - 0.32) * 3,
            z,
          ]),
          radii,
          steps,
          7,
        ),
        wood,
      );
      detail(parts, 0.69);
    };
    branch(
      [
        [0.281, 0.383, 0],
        [0.436, 0.479, 0.014],
        [0.52, 0.583, 0.026],
        [0.571, 0.717, 0.031],
      ],
      [0.031, 0.025, 0.022, 0.018],
      10,
    );
    branch(
      [
        [0.517, 0.58, 0.025],
        [0.574, 0.606, 0.03],
        [0.642, 0.68, 0.046],
      ],
      [0.021, 0.016],
      5,
    );
    branch(
      [
        [0.499, 0.561, 0.021],
        [0.471, 0.647, 0.048],
      ],
      [0.019, 0.014],
      3,
    );
    parts.add(
      oval(12, 7),
      ink,
      [side * 0.103 + 0.002, 0.842, 0.258],
      [0.034, 0.04, 0.022],
      [0, side * 0.39, 0],
      { gloss: 0.45 },
    );
    detail(parts);
    parts.add(
      bead,
      snow,
      [side * 0.103 - 0.004, 0.856, 0.278 + 0.003 * side],
      0.009,
    );
    detail(parts, 0);
    parts.add(
      oval(12, 5),
      rose,
      [side * 0.156 + 0.003, 0.777, 0.228],
      [0.046, 0.024, 0.012],
      [0.14, 0.62 * side, 0],
    );
    detail(parts, 0);
  }
  parts.add(
    sweep(
      [
        [0.004, 0.795, 0.243],
        [0, 0.794, 0.365],
        [-0.02, 0.813, 0.472],
      ],
      [0, 0.048, 0.05, 0.046, 0.041, 0.034, 0.027, 0.02, 0.013, 0],
      14,
      1,
      [0, 1, 0],
    ),
    "#ff8520",
  );
  detail(parts, 0.53);
  parts.add(
    taper(
      series(7, (i) => {
        const t = (i - 3) / 3;
        return [
          0.004 + 0.091 * t,
          0.711 + 0.037 * t * t,
          0.256 - 0.004 * t * t,
        ];
      }),
      [0.011, 0.012, 0.011],
      12,
      7,
    ),
    ink,
  );
  detail(parts, 0.08);
  for (const [y, z] of [
    [0.46, 0.322],
    [0.313, 0.371],
    [0.153, 0.349],
  ]) {
    parts.add(
      oval(12, 7, (point, angle) => {
        point.x *= 1 + 0.055 * sin(angle * 3 + y * 11);
        return point;
      }),
      ink,
      [0.011, y, z],
      [0.033, 0.034, 0.023],
      [(0.29 - y) * 2.9, 0, 0],
      { gloss: 0.35 },
    );
    detail(parts, 0.22);
  }
  return parts;
};

const sea = "#1689d1";
const sky = "#4cbdee";
const jade = "#29c7bf";
const mint = "#8ef4ce";
const deep = "#1360ac";
const honey = "#ffb12f";
const gold = "#ffdc64";
const cream = "#ffe6a1";

function dragonBack(curve: THREE.CatmullRomCurve3) {
  const body = new Parts();
  // The belly stays underneath the spine through each arch.
  const length = curve.getLength();
  const reach = 1.75 / length;
  const frame = (t: number) => {
    const centre = curve.getPointAt(t);
    const tangent = curve
      .getPointAt(Math.min(1, t + reach))
      .sub(curve.getPointAt(Math.max(0, t - reach)))
      .normalize();
    const side = tangent
      .clone()
      .cross(V(0, -1, 0))
      .normalize();
    const up = tangent.clone().cross(side);
    const r =
      1.25 * Math.min(1, 0.12 + t * 2.6) * (1 - 0.22 * Math.max(0, t - 0.7));
    return { centre, tangent, up, side, r };
  };
  // The blue scales have scalloped edges along a straight belly seam.
  const count = 79;
  const segments = 48;
  const scales = [
    [sky, sea],
    [sea, deep],
    [deep, sea],
  ];
  const rings = [
    [curve.getPointAt(0).addScaledVector(curve.getTangentAt(0), -0.12)],
  ];
  for (let i = 0; i < count; i++) {
    for (const phase of [0, 0.87]) {
      rings.push(
        series(segments, (j) => {
          const angle = (tau * j) / segments;
          const distanceFromBelly = Math.min(j, segments - j);
          const progress = (i + phase) / count;
          const scallop =
            distanceFromBelly <= 9
              ? 0
              : 0.38 * abs(sin(((distanceFromBelly - 9) * PI) / 5));
          const t =
            progress -
            (Math.min(1, progress * 14, (1 - progress) * 18) * scallop) / count;
          const { centre, up, side, r } = frame(t);
          const radius = r * (phase ? 1 : 0.986);
          return centre
            .addScaledVector(up, -cos(angle) * radius)
            .addScaledVector(side, sin(angle) * radius);
        }),
      );
    }
  }
  const last = frame(1);
  rings.push([last.centre.clone().addScaledVector(last.tangent, 0.55)]);
  body.add(
    skin(rings, (i, j) => {
      const distanceFromBelly = Math.min(j, segments - 1 - j);
      const band = Math.floor((distanceFromBelly - 9) / 5);
      if (distanceFromBelly < 8) {
        return i % 2 ? cream : "#e7af60";
      }
      if (distanceFromBelly === 8) {
        return "#86e6eb";
      }
      return scales[band][((i - 1) >> 1) & 1];
    }),
    null,
  );

  // Each fold of the crest leans towards the tail.
  const heights = [1.26, 1.5, 1.69, 1.65, 1.51, 1.35, 1.26];
  const crest: THREE.Vector3[][] = [];
  const steps = 40 * heights.length;
  for (let i = 0; i < steps; i++) {
    const t = 0.023 + ((0.977 - 4.27 / length) * i) / (steps - 1);
    const { centre, tangent, up, side, r } = frame(t);
    // At the bottom of a tight bend, a tall crest would double back on itself.
    const bend =
      frame(t + 0.01)
        .tangent.sub(frame(t - 0.01).tangent)
        .dot(up) /
      (length * 0.02);
    const height = Math.max(
      0.92,
      Math.min(heights[i % heights.length], 0.83 / Math.max(0.01, r * bend)),
    );
    const fade = Math.min(1, i / 5, (steps - 1 - i) / 5);
    crest.push(
      series(fade ? 8 : 1, (j) => {
        const angle = (tau * j) / 8;
        const rise = (1 + cos(angle)) / 2;
        return centre
          .clone()
          .addScaledVector(up, r * (0.82 + fade * rise * (height - 0.82)))
          .addScaledVector(side, -0.15 * r * fade * sin(angle) * (1.3 - rise))
          .addScaledVector(tangent, -0.17 * r * fade * rise * (height - 1.04));
      }),
    );
  }
  body.add(
    skin(crest, (_i, j) => {
      if (j === 0 || j === 7) {
        return gold;
      }
      if (j === 1 || j === 6) {
        return honey;
      }
      return "#e87724";
    }),
    null,
  );
  detail(body, 0.74);

  for (let i = 0; i < 4; i++) {
    const t = 1 - (1.24 + i * 0.847) / length;
    const scale = 1 - i * 0.053;
    const { centre, tangent, side, up, r } = frame(t);
    const path = [
      [0.66, 0.15],
      [1.151, -0.036],
      [1.45, -0.68],
      [1.709, -1.296],
    ].map(([y, z]) =>
      centre
        .clone()
        .addScaledVector(up, y * r * scale)
        .addScaledVector(tangent, z)
        .toArray(),
    );
    body.add(
      sweep(
        path,
        [0, 0.274, 0.4, 0.42, 0.38, 0.291, 0.158, 0.073, 0],
        10,
        1.05,
        side.toArray(),
      ),
      i < 2 ? mint : jade,
    );
    detail(body, 0.62);
  }
  // Fan out from the small end of the spine.
  const tail = frame(0.035);
  for (const side of [-1, 0, 1]) {
    const path = [
      [0, 0, 0],
      [-0.83, 0.42, 0.353],
      [-1.61, 0.97, 0.896],
      [-2.41, 1.42, 1.12],
    ];
    const spine = path.map(([along, height, spread]) =>
      tail.centre
        .clone()
        .addScaledVector(tail.tangent, along)
        .addScaledVector(tail.side, side * spread)
        .addScaledVector(tail.up, height * (side ? 0.99 : 1.27))
        .toArray(),
    );
    body.add(
      sweep(
        spine,
        [0, 0.215, 0.323, 0.435, 0.525, 0.52, 0.43, 0.31, 0.16, 0],
        10,
        0.73,
        tail.side.toArray(),
      ),
      side ? jade : gold,
    );
  }
  return body.mesh(0.055);
}

function dragonSmile(parts: Parts) {
  // Lift the corners of both jaw and lining along the same arc.
  const bend = (point: THREE.Vector3) => {
    point.y += 0.42 * point.x * point.x + 0.29 * Math.max(0, 1.48 - point.z);
    return point;
  };
  parts.add(
    profile(
      [
        [-1.19, 0, 0, 1.38],
        [-1.15, 0.48, 0.49, 1.37],
        [-1.08, 0.727, 0.78, 1.39],
        [-0.993, 0.846, 0.936, 1.36],
        [-0.911, 0.862, 0.95, 1.36],
        [-0.864, 0.817, 0.895, 1.36],
        [-0.86, 0, 0, 1.36],
      ],
      28,
      bend,
    ),
    cream,
  );
  parts.add(
    profile(
      [
        [-1.032, 0, 0, 1.39],
        [-0.928, 0.757, 0.837, 1.41],
        [-0.836, 0.823, 0.896, 1.41],
        [-0.704, 0.835, 0.9, 1.404],
        [-0.528, 0.87, 0.948, 1.386],
        [-0.37, 0.85, 0.91, 1.395],
        [-0.28, 0, 0, 1.38],
      ],
      32,
      bend,
    ),
    "#66263a",
  );
  detail(parts, 0.19);
  parts.add(
    oval(18, 8),
    "#ff7075",
    [0, -0.804, 2.182],
    [0.395, 0.118, 0.161],
    [-0.22, 0, 0],
  );
  detail(parts, 0.1);
  for (const side of sides) {
    parts.add(
      profile(
        [
          [-0.716, 0],
          [-0.681, 0.066],
          [-0.583, 0.115],
          [-0.437, 0.137],
          [-0.347, 0],
        ],
        12,
      ),
      ivory,
      [side * 0.526, 0, 2.133],
      [1, 1, 0.91],
      [0, 0, -side * 0.13],
    );
    detail(parts, 0.26);
  }
}

function dragonEyes(parts: Parts, side: number) {
  const rotation: Triple = [0, 0.38 * side, 0];
  const x = 0.722 * side;
  // One continuous eyelid and sclera, with a deeper rim at the top.
  const eye = profile(
    [
      [-0.301, 0],
      [-0.249, 0.271],
      [-0.164, 0.393],
      [-0.063, 0.454],
      [0.022, 0.475],
      [0.103, 0.458],
      [0.14, 0.442],
      [0.172, 0.417],
      [0.216, 0.368],
      [0.263, 0.298],
      [0.3, 0.217],
      [0.318, 0.12],
      [0.325, 0],
    ],
    28,
    (point, angle, i) => {
      const top = -cos(angle);
      const t = Math.max(0, 1 - abs(i - 6) / 5);
      point.y += 0.07 * top * t;
      point.z *= 1.089;
      return point;
    },
    (i) => (i < 6 ? "#143a59" : "#fff8db"),
  );
  eye.rotateX(PI / 2);
  parts.add(eye, null, [x, 0.515, 1.061], 1, rotation);
  detail(parts, 0.3);
  parts.add(
    oval(24, 14),
    "#122440",
    [0.75 * side, 0.512, 1.305],
    [0.297, 0.342, 0.148],
    [0.13, side * 0.26, 0],
    { gloss: 0.46 },
  );
  detail(parts, 0.12);
  parts.add(
    oval(12, 7),
    "#ffffff",
    [0.75 * side - 0.081, 0.64, 1.429 + side * 0.023],
    0.084,
    undefined,
    { glow: 0.24 },
  );
  detail(parts, 0);
  parts.add(
    bead,
    "#90e8ff",
    [0.75 * side + 0.078, 0.405, 1.439 - side * 0.023],
    0.039,
  );
  detail(parts, 0);
  const brow: Triple[] = [
    [0.182, 0.88, 0.736],
    [0.5, 1.042, 0.772],
    [0.889, 1.062, 0.71],
    [1.242, 0.939, 0.52],
    [1.457, 1.061, 0.383],
  ];
  parts.add(
    sweep(
      brow,
      [0, 0.125, 0.149, 0.145, 0.144, 0.135, 0.13, 0.096, 0.07, 0.042, 0],
      12,
      1.15,
    ),
    gold,
    [0, 0, 0],
    [side, 1, 1],
  );
  detail(parts, 0.7);
}

type CrownLock = [...Triple, ...Triple, width: number, color: string];
type NeckLock = [...Triple, width: number, color: string];

function dragonCrown(parts: Parts, side: number) {
  const mirror: Triple = [side, 1, 1];
  const hornPaint: Paint = (_x, y) => (y > 1.94 ? gold : honey);
  const horn = (points: Triple[], radii: number[], steps: number) => {
    parts.add(taper(points, radii, steps, 9), hornPaint, [0, 0, 0], mirror);
    detail(parts, 0.74);
  };
  horn(
    [
      [0.571, 0.88, 0.06],
      [0.816, 1.364, -0.138],
      [0.886, 1.81, -0.458],
      [0.8, 2.214, -0.635],
      [0.943, 2.571, -0.852],
    ],
    [0.202, 0.165, 0.131, 0.087, 0.025],
    15,
  );
  horn(
    [
      [0.854, 1.58, -0.303],
      [1.212, 1.791, -0.35],
      [1.411, 2.134, -0.381],
    ],
    [0.124, 0.092, 0.023],
    9,
  );
  horn(
    [
      [0.832, 2.061, -0.573],
      [0.68, 2.163, -0.381],
      [0.604, 2.385, -0.253],
    ],
    [0.092, 0.069, 0.02],
    7,
  );
  parts.add(
    sweep(
      [
        [1, 0.407, 0.004],
        [1.48, 0.525, -0.09],
        [1.923, 0.933, -0.394],
      ],
      [0, 0.193, 0.286, 0.315, 0.274, 0.217, 0.148, 0.081, 0],
      12,
      0.49,
      [0, 0, 1],
      (i, j) => (i >= 1 && i <= 5 && (j === 0 || j === 11) ? "#ff976a" : sea),
    ),
    null,
    [0, 0, 0],
    mirror,
  );
  const locks: CrownLock[] = [
    [0.22, 0.976, 0.436, 0.11, 0.687, -1.244, 0.335, mint],
    [0.63, 0.802, 0, 0.46, 0.648, -1.71, 0.396, jade],
    [1.02, 0.4, -0.172, 0.726, 0.415, -1.625, 0.426, sea],
    [1.062, 0.015, 0.355, 0.866, 0.12, -1.352, 0.45, jade],
    [1.015, -0.18, 0.46, 0.782, -0.478, -1.13, 0.408, mint],
    [0.906, -0.493, 0.246, 0.481, -0.714, -1.104, 0.37, jade],
  ];
  for (const [x, y, z, dx, dy, dz, width, color] of locks) {
    const points: Triple[] = [
      [x, y, z],
      [x + 0.53 * dx, y + dy * 0.55, z + dz * 0.37],
      [x + 0.747 * dx, y + dy * 0.76 - 0.098, z + dz * 0.728],
      [x + dx, y + dy + 0.14, z + dz],
    ];
    parts.add(
      sweep(
        points,
        [0, 0.69, 0.96, 1, 0.91, 0.72, 0.47, 0.27, 0].map((k) => k * width),
        10,
        0.83,
        [1, 0, 0],
      ),
      color,
      [0, 0, 0],
      mirror,
    );
    detail(parts, 0.68);
  }
}

function dragonHead() {
  const parts = new Parts();
  const skull: Lump[] = [
    { p: [0, 0.024, 0], r: [1.376, 1.247, 1.298], color: sea },
    { p: [0, 0.096, 1.138], r: [0.601, 0.563, 0.921], melt: 0.309, color: sky },
  ];
  for (const side of sides) {
    skull.push(
      {
        p: [side * 0.806, -0.198, 0.727],
        r: [0.593, 0.632, 0.687],
        melt: 0.264,
        color: sky,
      },
      {
        p: [side * 0.353, -0.104, 1.794],
        r: [0.635, 0.507, 0.689],
        melt: 0.327,
        color: "#60d5eb",
      },
    );
  }
  parts.add(sculpt(skull, { cell: 0.119, soft: 0.153 }), null);
  dragonSmile(parts);
  for (const side of sides) {
    dragonEyes(parts, side);
    dragonCrown(parts, side);
    parts.add(
      oval(16, 8),
      rose,
      [side * 1.093, -0.084, 1.294],
      [0.183, 0.089, 0.054],
      [0, side * 0.61, 0.08 * side],
    );
    detail(parts, 0);

    const nostril = profile(
      [
        [-0.102, 0],
        [-0.066, 0.174],
        [0, 0.194],
        [0.045, 0.173],
        [0.061, 0.137],
        [0.046, 0.107],
        [0.012, 0.095],
        [0.003, 0],
      ],
      16,
      undefined,
      (i) => (i < 4 ? "#72dfed" : "#143958"),
    );
    parts.add(
      nostril,
      null,
      [side * 0.396, 0.047, 2.447],
      [1, 1, 0.796],
      [1.116, 0, side * 0.24],
    );
    detail(parts, 0.2);
    parts.add(
      taper(
        [
          [0.639, -0.198, 2.149],
          [1.17, -0.05, 2.435],
          [1.854, 0.133, 2.52],
          [2.515, -0.281, 2.253],
          [2.93, -0.321, 1.869],
          [3.03, 0.051, 1.562],
          [2.869, 0.218, 1.498],
        ],
        [0.111, 0.084, 0.066, 0.051, 0.035, 0.014],
        32,
        8,
      ),
      gold,
      [0, 0, 0],
      [side, 1, 1],
      undefined,
      { sway: (x) => 0.22 * Math.max(0, (abs(x) - 0.81) / 2.2) ** 1.7 },
    );
    detail(parts, 0.74);
  }
  // Swept central locks cover the rotating joint.
  const locks: NeckLock[] = [
    [0.46, 0.8, -0.75, 0.454, jade],
    [0.84, 0.39, -0.65, 0.419, sea],
    [0.668, -0.069, -0.808, 0.439, jade],
  ];
  for (const side of sides) {
    for (const [x, y, z, width, color] of locks) {
      const points: Triple[] = [
        [x, y, z + 0.24],
        [x, y + 0.112, z - 0.37],
        [x * 1.09, y - 0.096, z - 0.772],
        [x * 1.23, y - 0.539, z - 1.148],
      ];
      parts.add(
        sweep(
          points,
          [0, 0.68, 0.96, 1, 0.91, 0.724, 0.396, 0.194, 0].map(
            (r) => r * width,
          ),
          10,
          1.07,
          [1, 0, 0],
        ),
        color,
        [0, 0, 0],
        [side, 1, 1],
      );
      detail(parts, 0.68);
    }
  }
  parts.add(
    sweep(
      [
        [0, 0.71, -0.24],
        [0, 1.131, -0.879],
        [0, 0.921, -1.532],
        [0, 0.46, -2.152],
      ],
      [0, 0.231, 0.328, 0.419, 0.424, 0.385, 0.282, 0.177, 0.086, 0],
      12,
      0.961,
      [1, 0, 0],
    ),
    mint,
  );
  // Glowing pearl below the jaw.
  parts.add(oval(22, 14), "#ffd361", [0, -1.755, 2.421], 0.352, undefined, {
    gloss: 1,
    glow: 0.86,
  });
  parts.add(oval(12, 6), "#fff9ca", [-0.126, -1.61, 2.699], 0.081, undefined, {
    glow: 1,
  });
  detail(parts, 0);
  return parts.mesh(0.055);
}

// The dragon follows the Yongmunsan ridge to its head at Yongdu-ri. The caller
// can breathe at the yield.
export function* dragon(
  ground: (x: number, z: number) => number,
  ridge: readonly [x: number, z: number][],
) {
  const line = new THREE.CatmullRomCurve3(ridge.map(([x, z]) => V(x, 0, z)));
  const spine = series(90, (i) => {
    const t = i / 89;
    const point = line.getPointAt(t);
    const arch = sin(t * PI * 7 - 0.6) * 3.3 * Math.min(1, t * 2.2 + 0.25);
    point.y =
      ground(point.x, point.z) * 0.6 - 0.9 + arch + Math.max(0, t - 0.86) * 32;
    return point;
  });
  // Approach the pivot from below to leave room for a full quarter-turn either way.
  const neckStart = spine.length - 11;
  const base = spine[neckStart];
  const tip = spine[spine.length - 1];
  const approach = tip.clone().sub(base).setY(0).normalize();
  approach.add(V(0, 0, 0.74)).normalize();
  const shoulder = base
    .clone()
    .lerp(tip, 0.9)
    .setY(THREE.MathUtils.lerp(base.y, tip.y, 0.39));
  const throat = tip
    .clone()
    .addScaledVector(approach, -1.17)
    .setY(tip.y - 2.64);
  const neck = new THREE.CubicBezierCurve3(base, shoulder, throat, tip);
  for (let i = 1; i < 10; i++) {
    spine[neckStart + i] = neck.getPoint(i / 10);
  }
  const curve = new THREE.CatmullRomCurve3(spine);

  const head = dragonHead();
  const end = curve.getPointAt(1);
  head.position.copy(end);
  yield;
  const group = new THREE.Group();
  group.add(dragonBack(curve), head);
  return { group, head, end };
}
