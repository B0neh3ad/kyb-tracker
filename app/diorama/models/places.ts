// Map landmarks, in local coordinates with +Z facing the player.
import * as THREE from "three";
import {
  V,
  Parts,
  cyl,
  box,
  rbox,
  taper,
  type Triple,
  type Fx,
  type Paint,
} from "./kit";
import type { Lump } from "./sculpt";

type Pair = [number, number];
type Profile = [radius: number, height: number][];
type Caps = "fan" | "strip" | [start: Triple, end: Triple];
type Deform = (
  x: number,
  y: number,
  z: number,
  angle: number,
  row: number,
) => Triple;

const tau = Math.PI * 2;
const { sin, cos, sqrt, abs, pow } = Math;
const both = [-1, 1];
const gold = "#ffa238";
const cream = "#fff5de";
const ink = "#233f43";

function sequence<T>(count: number, sample: (i: number) => T) {
  return Array.from({ length: count }, (_, i) => sample(i));
}

function circle<T extends Pair | Triple>(
  count: number,
  sample: (angle: number, i: number) => T,
) {
  return sequence(count, (i) => sample((i / count) * tau, i));
}

const rotationYXZ = (x: number, y: number, z: number): THREE.EulerTuple => [
  x,
  y,
  z,
  "YXZ",
];

const sphere = (segments: number, rows: number) =>
  new THREE.SphereGeometry(1, segments, rows);

function surface(points: Triple[], faces: number[]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(points.flat(), 3),
  );
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

// Cross sections run anticlockwise as seen from the far end of the sweep.
function loft(rows: Triple[][], caps: Caps = "fan") {
  const rowSize = rows[0].length;
  const lastRow = (rows.length - 1) * rowSize;
  const faces: number[] = [];
  const points = rows.flat();
  for (let i = 0; i < lastRow; i++) {
    const j = i % rowSize === rowSize - 1 ? i + 1 - rowSize : i + 1;
    faces.push(i, j, i + rowSize, j, j + rowSize, i + rowSize);
  }

  if (Array.isArray(caps)) {
    const center = points.length;
    points.push(...caps);
    for (let i = 0; i < rowSize; i++) {
      const j = (i + 1) % rowSize;
      faces.push(center, j, i, center + 1, lastRow + i, lastRow + j);
    }
    return surface(points, faces);
  }

  // Separate end vertices keep the rims sharp when normals are computed.
  const start = points.length;
  const end = start + rowSize;
  points.push(...rows[0], ...rows[rows.length - 1]);
  if (caps === "strip") {
    // Join opposite edges without cutting across the bend.
    for (let i = 0; i < rowSize / 2 - 1; i++) {
      const j = rowSize - 1 - i;
      faces.push(start + i, start + j, start + i + 1);
      faces.push(start + j, start + j - 1, start + i + 1);
      faces.push(end + i, end + i + 1, end + j);
      faces.push(end + j, end + i + 1, end + j - 1);
    }
  } else {
    for (let i = 1; i < rowSize - 1; i++) {
      faces.push(start, start + i + 1, start + i);
      faces.push(end, end + i, end + i + 1);
    }
  }
  return surface(points, faces);
}

function turned(
  profile: Profile,
  sides = 32,
  deform: Deform = (x, y, z) => [x, y, z],
) {
  return loft(
    profile.map(([r, y], row) =>
      circle(sides, (angle) =>
        deform(r * sin(angle), y, r * cos(angle), angle, row),
      ),
    ),
    [
      deform(0, profile[0][1], 0, 0, 0),
      deform(0, profile[profile.length - 1][1], 0, 0, profile.length - 1),
    ],
  );
}

// Inlaid details need less outline expansion than the silhouette.
function inset(parts: Parts, ...args: Parameters<Parts["add"]>) {
  parts.add(...args);
  softenOutline(parts, () => 0.16);
}

function softenOutline(parts: Parts, weight: (i: number) => number) {
  const last = parts.list.at(-1);
  if (!last) {
    return;
  }
  const { hull } = last.attributes;
  for (let i = 0; i < hull.count; i++) {
    const scale = weight(i);
    hull.setXYZ(
      i,
      scale * hull.getX(i),
      scale * hull.getY(i),
      scale * hull.getZ(i),
    );
  }
}

function slab(
  parts: Parts,
  size: Triple,
  pos: Triple,
  color: Paint,
  bevel = 0.015,
) {
  parts.add(rbox(...size, bevel, 1), color, pos);
}

function plaque(path: Pair[], depth: number, edge: number, steps = 1) {
  const shape = new THREE.Shape(path.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelThickness: edge,
    bevelSize: edge,
    bevelSegments: steps,
  }).translate(0, 0, -depth / 2);
}

export function tower() {
  const parts = new Parts();
  parts.add(
    turned(
      [
        [0.033, 0],
        [0.033, 0.026],
        [0.03, 0.04],
        [0.017, 0.94],
        [0.018, 1],
      ],
      10,
    ),
    "#f4f8f1",
  );

  // The fairing sits over the yaw bearing.
  const fairing: [z: number, radius: number][] = [
    [-0.075, 0.021],
    [-0.068, 0.031],
    [-0.05, 0.034],
    [0.032, 0.032],
    [0.06, 0.025],
    [0.069, 0.019],
  ];
  parts.add(
    loft(
      fairing.map(([z, r]) =>
        circle(8, (angle) => [
          Math.sign(cos(angle)) * pow(abs(cos(angle)), 0.66) * r,
          1 + Math.sign(sin(angle)) * pow(abs(sin(angle)), 0.66) * r,
          z,
        ]),
      ),
    ),
    "#e1efeb",
  );
  parts.add(cyl(0.019, 0.019, 0.009, 8), ink, [0, 1, -0.076], 1, [
    Math.PI / 2,
    0,
    0,
  ]);
  return parts.add(cyl(0.019, 0.019, 0.01, 8), gold, [0, 0.96, 0]);
}

export function rotor() {
  const parts = new Parts();
  type Station = [
    span: number,
    halfChord: number,
    sweep: number,
    pitch: number,
  ];
  const foil: Station[] = [
    [0.012, 0.01, 0, 0.82],
    [0.061, 0.021, -0.003, 0.64],
    [0.129, 0.027, -0.006, 0.4],
    [0.22, 0.025, -0.005, 0.25],
    [0.355, 0.017, 0.004, 0.13],
    [0.448, 0.01, 0.011, 0.07],
    [0.48, 0.003, 0.018, 0.04],
  ];

  const blade = loft(
    foil.map(([y, halfChord, x, twist]) =>
      circle(7, (angle) => {
        const u = halfChord * sin(angle);
        const v =
          halfChord *
          (0.32 * cos(angle) * (1 - 0.42 * sin(angle)) +
            0.09 * cos(angle) ** 2);
        return [
          x + u * cos(twist) - v * sin(twist),
          y,
          u * sin(twist) + v * cos(twist),
        ];
      }),
    ),
  );
  for (let i = 0; i < 3; i++) {
    parts.add(blade, "#fffefa", [0, 0, 0], 1, [0, 0, (i * tau) / 3]);
  }
  return parts.add(
    turned(
      [
        [0.032, -0.018],
        [0.035, -0.006],
        [0.035, 0.015],
        [0.029, 0.033],
        [0.017, 0.046],
        [0.006, 0.05],
      ],
      11,
    ),
    "#ff892f",
    [0, 0, 0],
    1,
    [Math.PI / 2, 0, 0],
    { gloss: 0.4 },
  );
}

export function gate() {
  const parts = new Parts();
  slab(parts, [2.7, 0.073, 0.52], [0, 0.0365, 0], "#90a5a8", 0.018);
  slab(parts, [2.58, 0.064, 0.424], [0, 0.101, 0], "#e6e6dc");
  const arch: Pair[] = [
    [-1.167, 0.116],
    [-0.42, 1.812],
    [0.294, 0.116],
    [0.148, 0.116],
    [-0.42, 1.506],
    [-1.021, 0.116],
  ];
  const upright: Pair[] = [
    [0.552, 0.115],
    [0.688, 0.115],
    [0.688, 0.65],
    [1.105, 0.65],
    [1.105, 0.79],
    [0.688, 0.79],
    [0.688, 1.13],
    [1.105, 1.13],
    [1.105, 1.27],
    [0.688, 1.27],
    [0.688, 1.84],
    [0.552, 1.84],
  ];
  const steel: Paint = (_x, _y, _z, _nx, _ny, nz) => {
    if (abs(nz) > 0.98) {
      return "#a9c8cd";
    }
    if (abs(nz) > 0.2) {
      return "#dbefec";
    }
    return "#55808f";
  };
  for (const contour of [arch, upright]) {
    parts.add(
      plaque(contour, 0.134, 0.014, 2),
      steel,
      undefined,
      1,
      undefined,
      {
        gloss: 0.32,
      },
    );
  }
  for (const x of [-1.09, 0.22, 0.62]) {
    slab(parts, [0.237, 0.036, 0.265], [x, 0.146, 0], "#516c75", 0.008);
    for (const side of both) {
      for (const t of both) {
        inset(parts, cyl(0.012, 0.015, 0.014, 6), "#c0d4d4", [
          x + side * 0.086,
          0.168,
          t * 0.105,
        ]);
      }
    }
  }
  for (const x of [-0.81, -0.05, 0.934]) {
    for (const side of both) {
      parts.add(cyl(0.045, 0.053, 0.029, 12), ink, [x, 0.144, side * 0.144]);
      inset(
        parts,
        turned(
          [
            [0.041, 0],
            [0.041, 0.009],
            [0.028, 0.022],
          ],
          12,
        ),
        "#ffb845",
        [x, 0.157, side * 0.144],
        1,
        undefined,
        { glow: 1 },
      );
    }
  }
  return parts;
}

export function flag(color: THREE.ColorRepresentation) {
  const parts = new Parts();
  parts.add(
    turned(
      [
        [0.022, 0],
        [0.022, 0.066],
        [0.016, 0.097],
        [0.014, 1.305],
      ],
      10,
    ),
    "#885235",
  );
  parts.add(
    sphere(10, 6),
    gold,
    [0, 1.32, 0],
    [0.035, 0.036, 0.026],
    undefined,
    {
      gloss: 0.55,
    },
  );
  for (const y of [0.87, 1.265]) {
    parts.add(cyl(0.021, 0.021, 0.04, 10), cream, [0, y, 0]);
  }

  const sway = (x: number) => 0.105 * x ** 2;
  const points: Triple[] = [];
  const faces: number[] = [];
  const checks: boolean[] = [];
  const columns = [
    0,
    0.0555,
    0.111,
    0.1665,
    ...sequence(14, (i) => 0.222 + (0.778 * i) / 13),
  ];

  // The checks share the cloth normals so their edges look smooth.
  columns.forEach((t) => {
    const x = 0.006 + 0.605 * t;
    const halfHeight = 0.2 * (1 - t) + 0.009;
    for (const side of both) {
      for (let j = 0; j <= 5; j++) {
        const v = j * 0.4 - 1;
        const y = 1.07 + 0.041 * sin(tau * t) - 0.033 * t + halfHeight * v;
        const z = 0.018 * sin(1.42 * tau * t + v * 0.51) + 0.007 * side;
        points.push([x, y, z]);
      }
    }
  });

  function patch(a: number, b: number, c: number, d: number, white = false) {
    faces.push(a, b, c, b, d, c);
    checks.push(white, white);
  }
  for (let i = 0; i < columns.length; i++) {
    const base = 12 * i;
    const last = i === columns.length - 1;
    for (let j = 0; j < 5; j++) {
      const vertex = base + j;
      const white = i < 4 && (Math.floor(i / 2) + j) % 2 === 0;
      if (!last) {
        patch(vertex, vertex + 1, vertex + 12, vertex + 13, white);
        patch(vertex + 6, vertex + 18, vertex + 7, vertex + 19, white);
      }
      if (i === 0) {
        patch(vertex, vertex + 6, vertex + 1, vertex + 7, white);
      }
      if (last) {
        patch(vertex, vertex + 1, vertex + 6, vertex + 7);
      }
    }
    if (!last) {
      patch(base, base + 12, base + 6, base + 18, i < 2);
      patch(base + 5, base + 11, base + 17, base + 23, i < 2);
    }
  }

  const cloth = surface(points, faces).toNonIndexed();
  const flagColor = new THREE.Color(color).toArray();
  const checkColor = new THREE.Color(cream).toArray();
  const colors = checks.flatMap((white) => {
    const rgb = white ? checkColor : flagColor;
    return [...rgb, ...rgb, ...rgb];
  });
  cloth.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  parts.add(cloth, null, undefined, 1, undefined, { sway });

  const stones = [
    {
      p: [-0.028, 0.029 + 0.01, 0],
      r: [0.044, 0.039, 0.027],
      color: "#79908d",
    },
    { p: [0.05, 0.025 + 0.01, 0], r: [0.05, 0.034, 0.027], color: "#c2beb0" },
    { p: [0.006, 0.066 + 0.01, 0], r: [0.033, 0.037, 0.027], color: "#9caca6" },
  ] satisfies Lump[];
  for (const stone of stones) {
    parts.add(sphere(8, 5), stone.color, stone.p, stone.r);
  }
  return parts;
}

// The petals form a single scalloped cup around the stamens.
function blossom(
  parts: Parts,
  pos: Triple,
  r: number,
  rotation: THREE.EulerTuple,
  fx?: Fx,
) {
  const petals = loft(
    [
      [0.63, -0.22],
      [1, 0.065],
      [0.84, 0.25],
    ].map(([radius, z]) =>
      circle(25, (angle, i) => {
        const scale = [0.55, 0.906, 1, 1, 0.906][i % 5];
        return [
          radius * scale * cos(angle),
          radius * scale * sin(angle),
          z * scale,
        ];
      }),
    ),
    [
      [0, 0, -0.33],
      [0, 0, 0.12],
    ],
  );
  parts.add(petals, "#fffafa", pos, r, rotation, fx);
  inset(
    parts,
    sphere(6, 3).scale(0.31, 0.31, 0.205).translate(0, 0, 0.246),
    "#ff8293",
    pos,
    r,
    rotation,
    fx,
  );
}

function leaf(
  parts: Parts,
  pos: Triple,
  size: number,
  rotation: THREE.EulerTuple,
  fx?: Fx,
) {
  const edge: Pair[] = [
    [0, -1],
    [0.43, -0.397],
    [0.691, 0.075],
    [0.683, 0.44],
    [0.48, 0.66],
    [0.22, 0.65],
    [0, 0.33],
    [-0.22, 0.65],
    [-0.48, 0.66],
    [-0.683, 0.44],
    [-0.691, 0.075],
    [-0.43, -0.397],
  ];
  const points = edge.map<Triple>(([x, y]) => [
    x,
    y,
    -0.145 * abs(x) - 0.08 * y * y,
  ]);
  points.push([0, 0, -0.253], [0, 0, 0.14]);
  const faces: number[] = [];
  const count = edge.length;
  for (let i = 0; i < count; i++) {
    faces.push(i, (i + 1) % count, count + 1, (i + 1) % count, i, count);
  }
  parts.add(surface(points, faces), "#65b755", pos, size, rotation, fx);
}

export function flower() {
  const parts = new Parts();
  const fx: Fx = { sway: (_, y) => 0.095 * y * y };
  const stem = (points: Triple[], r: number) => {
    const path = points.map((point) => V(...point));
    const rows = path.map((point, i) => {
      const direction = (path[i + 1] ?? point)
        .clone()
        .sub(path[i - 1] ?? point)
        .normalize();
      if (i === 0 && point.y === 0) {
        direction.set(0, 1, 0);
      }
      const rotation = new THREE.Quaternion().setFromUnitVectors(
        V(0, 1, 0),
        direction,
      );
      return circle(4, (angle) =>
        V(sin(angle) * r, 0, cos(angle) * r)
          .applyQuaternion(rotation)
          .add(point)
          .toArray(),
      );
    });
    parts.add(loft(rows), "#c25551", undefined, 1, undefined, fx);
  };
  stem(
    [
      [0, 0, 0],
      [-0.017, 0.26, 0],
      [0.007, 0.48, 0.006],
      [0, 0.65, 0],
      [-0.02, 0.78, 0],
    ],
    0.017,
  );

  type Bloom = [
    x: number,
    y: number,
    z: number,
    r: number,
    tilt: number,
    yaw: number,
  ];
  const blooms: Bloom[] = [
    [-0.018, 0.793, 0.025, 0.106, -0.57, 0.08],
    [0.127, 0.702, 0.057, 0.093, -0.28, 1.19],
    [-0.118, 0.658, 0.078, 0.096, -0.24, -0.96],
    [0.025, 0.611, 0.135, 0.097, -0.16, 0.29],
    [-0.1, 0.731, -0.11, 0.099, -0.55, -2.24],
    [0.052, 0.659, -0.137, 0.104, -0.24, 2.9],
  ];
  blooms.forEach(([x, y, z, r, tilt, yaw], i) => {
    if (i > 0) {
      stem(
        [
          [0, 0.48, 0],
          [x * 0.76, y - 0.09, z * 0.76],
          [x, y, z],
        ],
        0.01,
      );
    }
    blossom(parts, [x, y, z], r, rotationYXZ(tilt, yaw, i * 1.26), fx);
  });
  for (const [x, y, z, yaw] of [
    [0.088, 0.298, 0.028, -0.35],
    [-0.077, 0.41, 0.043, 0.52],
    [0.025, 0.485, -0.095, 1.39],
  ]) {
    stem(
      [
        [y < 0.33 ? -0.015 : 0, y - 0.055, 0],
        [x, y, z],
      ],
      0.01,
    );
    leaf(
      parts,
      [x, y, z],
      0.126,
      rotationYXZ(-0.39, yaw, Math.sign(x) * 1.21),
      fx,
    );
  }
  return parts;
}

function coffeeSteam(
  parts: Parts,
  x: number,
  y: number,
  z: number,
  height: number,
  width: number,
) {
  const points = [
    [0, 0],
    [0.6, 0.31],
    [-0.115, 0.695],
    [0.24, 1],
  ].map(([u, v]) => [x - u * width, y + height * v, z + 0.18 * u * width]);
  parts.add(
    taper(
      points,
      [0.008, width * 0.32, width * 0.47, width * 0.48, 0.011],
      12,
      8,
    ),
    "#fff9ec",
    undefined,
    1,
    undefined,
    { sway: (_, vertexY) => 0.037 * ((vertexY - y) / height) ** 2 },
  );
}

function heart(
  parts: Parts,
  color: Paint,
  width: number,
  center: Triple,
  project: (x: number, y: number, offset: number) => Triple,
) {
  // Wrap the emblem around the vessel so even its point sits flush.
  const outline = circle(36, (angle) => [
    sin(angle) ** 3 + 0.047 * sin(angle),
    (13 * cos(angle) -
      5 * cos(2 * angle) -
      2 * cos(3 * angle) -
      cos(4 * angle)) /
      16,
  ]).reverse();
  const rings: [scale: number, offset: number][] = [
    [0.95, -0.009],
    [1, 0.002],
    [0.95, 0.009],
    [0.68, 0.01],
    [0.24, 0.011],
  ];
  const rows = rings.map(([r, offset]) =>
    outline.map(([x, y]) => project(x * width * r, y * width * r, offset)),
  );
  const badge = loft(rows, [project(0, 0, -0.01), project(0, 0, 0.011)]);

  // Derive face normals from the glaze, including at the heart's two cusps.
  for (let i = 2 * outline.length; i < rows.length * outline.length; i++) {
    const [x, y] = outline[i % outline.length];
    const factor = width * rings[Math.floor(i / outline.length)][0];
    const sample = (u: number, v: number) =>
      V(...project(x * factor + u, y * factor + v, 0.01));
    const du = sample(0.001, 0).sub(sample(-0.001, 0));
    const dv = sample(0, 0.001).sub(sample(0, -0.001));
    const normal = du.cross(dv).normalize();
    badge.attributes.normal.setXYZ(i, normal.x, normal.y, normal.z);
  }
  inset(parts, badge, color, center);
}

export function mug() {
  const parts = new Parts();
  const glaze = "#fff9ec";
  const jade = "#138363";
  parts.add(
    turned(
      [
        [0.335, 0],
        [0.36, 0.008],
        [0.37, 0.025],
        [0.55, 0.035],
        [0.694, 0.078],
        [0.747, 0.114],
        [0.754, 0.135],
        [0.749, 0.148],
        [0.73, 0.155],
        [0.687, 0.141],
        [0.58, 0.102],
        [0.49, 0.084],
        [0.34, 0.076],
      ],
      44,
    ),
    glaze,
  );
  inset(
    parts,
    new THREE.TorusGeometry(0.745, 0.016, 6, 48),
    jade,
    [0, 0.131, 0],
    1,
    [Math.PI / 2, 0, 0],
  );

  const body: Profile = [
    [0.238, 0.073],
    [0.27, 0.078],
    [0.285, 0.092],
    [0.291, 0.122],
    [0.345, 0.153],
    [0.398, 0.218],
    [0.439, 0.307],
    [0.464, 0.416],
    [0.47, 0.571],
    [0.473, 0.623],
    [0.468, 0.642],
    [0.452, 0.65],
    [0.436, 0.645],
    [0.428, 0.631],
    [0.42, 0.554],
    [0.37, 0.275],
    [0.25, 0.151],
  ];
  parts.add(turned(body, 48), glaze, undefined, 1, undefined, { gloss: 0.24 });

  // Flare the handle into the outside wall, ending inside the ceramic.
  const grip = new THREE.CatmullRomCurve3([
    V(0.445, 0.526, 0),
    V(0.529, 0.55, 0),
    V(0.64, 0.552, 0),
    V(0.706, 0.488, 0),
    V(0.707, 0.399, 0),
    V(0.646, 0.31, 0),
    V(0.535, 0.25, 0),
    V(0.366, 0.255, 0),
  ]);
  const segments = 22;

  const handle = sequence(segments + 1, (i) => {
    const t = i / segments;
    const point = grip.getPointAt(t);
    const direction = grip.getTangentAt(t);
    const r = 0.058 + 0.024 * (Math.exp(-17 * t) + Math.exp(-16 * (1 - t)));
    return circle(12, (angle) => {
      const rise = r * cos(angle);
      let x = point.x - direction.y * rise;
      if (i === 0) {
        x = 0.445;
      }
      if (i === segments) {
        x = 0.366 - 0.68 * rise;
      }
      return [x, point.y + direction.x * rise, 1.13 * r * sin(angle)];
    });
  });
  parts.add(loft(handle), glaze, undefined, 1, undefined, { gloss: 0.2 });
  heart(parts, jade, 0.154, [0, 0.391, 0], (x, y, offset) => {
    const height = y + 0.391;
    const i = body.findIndex(([, level]) => level >= height);
    const [lowerRadius, lowerY] = body[i - 1];
    const [upperRadius, upperY] = body[i];
    const r =
      lowerRadius +
      ((upperRadius - lowerRadius) * (height - lowerY)) / (upperY - lowerY);
    return [x, y, sqrt(r ** 2 - x * x) + offset];
  });
  parts.add(
    turned(
      [
        [0.42, 0.57],
        [0.43, 0.612],
        [0.397, 0.614],
        [0.37, 0.611],
        [0.32, 0.608],
      ],
      48,
    ),
    (x, _y, z) => (Math.hypot(x, z) > 0.393 ? "#db8943" : "#994823"),
    undefined,
    1,
    undefined,
    { gloss: 0.85 },
  );
  for (const [width, z] of [
    [0.224, 0.009],
    [0.149, -0.023],
    [0.113, -0.034],
  ]) {
    heart(
      parts,
      width === 0.149 ? "#c47537" : cream,
      width,
      [0, 0.609 + (0.224 - width) * 0.1, z],
      (x, y, offset) => [x, offset, -y],
    );
  }

  // Teaspoon rests along the near rim.
  const metal = "#7396a4";
  inset(
    parts,
    turned(
      [
        [0.37, -0.03],
        [0.7, -0.023],
        [0.96, -0.009],
        [1, 0.007],
        [0.87, 0.015],
        [0.57, 0.004],
        [0.31, 0],
      ],
      18,
    ),
    metal,
    [-0.245, 0.153, 0.551],
    [0.121, 1, 0.079],
    [0, -0.21, -0.12],
    { gloss: 0.84 },
  );
  inset(
    parts,
    taper(
      [
        [-0.162, 0.144, 0.565],
        [0.05, 0.124, 0.588],
        [0.245, 0.14, 0.584],
        [0.406, 0.175, 0.552],
      ],
      [0.019, 0.016, 0.021, 0.037],
      12,
      8,
    ),
    metal,
    undefined,
    1,
    undefined,
    { gloss: 0.8 },
  );
  for (const [x, z, r] of [
    [0.282, -0.1, 0.024],
    [0.305, -0.029, 0.014],
    [-0.273, 0.109, 0.016],
  ]) {
    inset(parts, sphere(8, 5), cream, [x, 0.608, z], [r, 0.005, r]);
  }
  coffeeSteam(parts, -0.122, 0.61, -0.25, 0.269, 0.068);
  return parts;
}

function dough(sides: number) {
  const profile: Profile = [
    [0.64, -0.531],
    [0.84, -0.48],
    [0.977, -0.314],
    [1, -0.14],
    [0.986, 0.05],
    [0.934, 0.277],
    [0.824, 0.433],
    [0.67, 0.556],
    [0.474, 0.627],
    [0.28, 0.659],
    [0.175, 0.642],
    [0.099, 0.602],
    [0.047, 0.594],
  ];
  return turned(profile, sides, (x, y, z, angle) => {
    const fold =
      0.024 *
      cos(6 * angle + 2.1 * y) *
      Math.max(0, y + 0.28) *
      Math.min(1, Math.hypot(x, z) * 2.8);
    return [x * (1 + fold), y - fold, z * (1 + fold)];
  });
}

function bittenBun(parts: Parts) {
  // The scalloped bite exposes the crumb and bean paste.
  const profile: [radius: number, depth: number][] = [
    [0.15, -0.989],
    [0.36, -0.93],
    [0.56, -0.83],
    [0.73, -0.68],
    [0.865, -0.5],
    [0.96, -0.28],
    [1, -0.04],
    [0.987, 0.16],
    [0.935, 0.35],
    [0.842, 0.532],
    [0.754, 0.657],
    [0.688, 0.718],
    [0.635, 0.685],
    [0.57, 0.557],
    [0.49, 0.492],
    [0.437, 0.463],
    [0.4, 0.471],
    [0.354, 0.481],
    [0.255, 0.51],
    [0.118, 0.518],
  ];
  const orient = (x: number, y: number, depth: number): Triple => {
    const height = y * 0.793 + depth * 0.609;
    const t = depth * 0.793 - y * 0.609;
    return [
      (x * 0.905 + t * 0.425) * 0.379,
      0.748 + height * 0.253,
      (t * 0.905 - x * 0.425) * 0.357 - 0.051,
    ];
  };
  const sides = 42;
  const geometry = loft(
    profile.map(([r, z], i) =>
      circle(sides, (angle) => {
        const scallop =
          (0.056 * sin(angle * 6) + 0.03 * cos(angle * 3)) *
          Math.max(0, 1 - abs(12 - i) / 6);
        const x = (r + scallop) * cos(angle);
        const y = (r + scallop) * sin(angle);
        const depth = z - scallop;
        return orient(x, y, depth);
      }),
    ),
  );
  const colors: number[] = [];

  // The last two rings belong to the separately shaded end caps.
  [...profile.keys(), 0, profile.length - 1].forEach((i) => {
    let paint = cream;
    if (i >= 16) {
      paint = "#60212b";
    } else if (i >= 12) {
      paint = "#f4d9a9";
    }
    const color = new THREE.Color(paint);
    for (let j = 0; j < sides; j++) {
      colors.push(...color.toArray());
    }
  });
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  parts.add(geometry, null);
  softenOutline(parts, (i) => (i >= 11 * sides ? 0.14 : 1));
  for (const [x, y, r] of [
    [-0.147, 0.033, 0.041],
    [0.082, -0.17, 0.033],
    [0.161, 0.095, 0.027],
  ]) {
    inset(
      parts,
      sphere(8, 5),
      "#86383e",
      orient(x, y, 0.46),
      [r, 0.69 * r, r],
      undefined,
      { gloss: 0.08 },
    );
  }
}

export function bun() {
  const parts = new Parts();
  parts.add(
    turned(
      [
        [0.654, 0],
        [0.707, 0.012],
        [0.723, 0.037],
        [0.72, 0.277],
        [0.704, 0.312],
        [0.663, 0.302],
        [0.646, 0.225],
      ],
      36,
    ),
    "#bd7837",
  );
  for (let i = 0; i < 32; i++) {
    const angle = (tau * i) / 32;
    inset(
      parts,
      box(0.137, 0.218, 0.026),
      i % 3 === 0 ? "#edb768" : "#e6a758",
      [0.715 * sin(angle), 0.155, 0.715 * cos(angle)],
      1,
      [0, angle, 0],
    );
  }
  for (const y of [0, 0.226]) {
    inset(
      parts,
      turned(
        [
          [0.707, 0],
          [0.745, 0.006],
          [0.759, 0.024],
          [0.759, 0.061],
          [0.751, 0.08],
          [0.733, 0.087],
          [0.681, 0.087],
          [0.662, 0.077],
          [0.659, 0.034],
        ],
        40,
      ),
      "#cc8239",
      [0, y, 0],
    );
    for (let i = 0; i < 28; i++) {
      const twist = i % 2 ? 1 : -1;
      const reed = sequence(3, (j) => {
        const angle = (tau * (i + j * 0.5)) / 28;
        const height = y + 0.044 + twist * 0.019 * (j - 1);
        return [
          [-0.019, 0.751],
          [0.019, 0.751],
          [0.019, 0.763],
          [-0.019, 0.763],
        ].map<Triple>(([dy, r]) => [
          r * sin(angle),
          height + dy,
          r * cos(angle),
        ]);
      });
      inset(parts, loft(reed), i % 2 ? "#f7bd69" : "#e2a04c");
    }
  }
  parts.add(
    turned(
      [
        [0.43, 0.21],
        [0.627, 0.274],
        [0.68, 0.339],
        [0.665, 0.357],
        [0.62, 0.34],
        [0.54, 0.29],
        [0.49, 0.273],
      ],
      60,
      (x, y, z, angle, row) => [
        x,
        y + (row > 1 && row < 5 ? 0.026 * sin(12 * angle) : 0),
        z,
      ],
    ),
    "#fff0c7",
  );
  const sides = 28;
  const bread = dough(sides);
  for (const [x, z, scale] of [
    [0.302, 0.19, 0.327],
    [-0.302, 0.188, 0.335],
    [0, -0.325, 0.345],
  ]) {
    parts.add(
      bread,
      "#fff4de",
      [x, 0.448, z],
      [scale, scale, scale * 0.98],
      [0.142, 0, -x * 0.16],
    );
    softenOutline(parts, (i) => (i >= 9 * sides ? 0.2 : 1));
  }
  bittenBun(parts);

  // Two steam curls rise from the basket.
  for (const [x, z, height, width] of [
    [-0.468, 0.094, 0.531, 0.066],
    [0.485, 0.127, 0.414, 0.06],
  ]) {
    const puff = turned(
      [
        [0.16, 0],
        [0.2, 0.17],
        [0.38, 0.295],
        [0.51, 0.394],
        [0.56, 0.465],
        [0.68, 0.538],
        [0.71, 0.62],
        [0.74, 0.7],
        [1, 0.797],
        [0.96, 0.87],
        [0.69, 0.953],
        [0.32, 0.99],
        [0.15, 1],
      ],
      12,
      (u, y, v) => [
        x + u * width + 0.046 * sin(8.46 * y - 1.35),
        0.527 + y * height,
        z + v * width,
      ],
    );
    parts.add(puff, "#fffdf5", undefined, 1, undefined, {
      sway: (_, y) => 0.17 * (y - 0.53) ** 2,
    });
    softenOutline(parts, () => 0.61);
  }
  return parts;
}

export function lighthouse(color: Paint) {
  const parts = new Parts();
  const white = "#fff8e5";
  const slate = "#274653";
  parts.add(
    turned([
      [0.314, 0],
      [0.335, 0.017],
      [0.337, 0.044],
      [0.321, 0.059],
      [0.297, 0.064],
      [0.28, 0.098],
      [0.265, 0.117],
      [0.19, 0.12],
    ]),
    "#b0bdb5",
  );
  parts.add(
    turned([
      [0.25, 0.103],
      [0.256, 0.13],
      [0.243, 0.155],
      [0.23, 0.206],
      [0.208, 0.347],
      [0.163, 0.788],
      [0.15, 0.932],
      [0.16, 0.995],
      [0.187, 1.02],
      [0.14, 1.032],
    ]),
    color,
  );
  parts.add(
    turned([
      [0.155, 0.969],
      [0.17, 0.994],
      [0.215, 1.02],
      [0.224, 1.037],
      [0.224, 1.053],
      [0.21, 1.063],
    ]),
    white,
  );
  parts.add(
    turned(
      [
        [0.217, 1.033],
        [0.23, 1.036],
        [0.23, 1.05],
        [0.218, 1.051],
      ],
      24,
    ),
    slate,
  );

  // Arched door and its painted surround lean with the tower wall.
  const arch: Pair[] = [
    [-0.067, 0],
    [0.067, 0],
    ...sequence<Pair>(11, (i) => [
      0.067 * cos((i * Math.PI) / 10),
      0.143 + 0.067 * sin((i * Math.PI) / 10),
    ]),
  ];
  const doorway: [scale: number, z: number, color: string][] = [
    [1.23, 0.231, white],
    [1, 0.25, slate],
  ];
  for (const [scale, z, paint] of doorway) {
    inset(
      parts,
      plaque(arch, 0.036, 0.006),
      paint,
      [0, 0.12, z],
      scale,
      [-0.151, 0, 0],
    );
  }
  parts.add(sphere(8, 5), gold, [0.039, 0.21, 0.26], 0.013);
  slab(parts, [0.204, 0.038, 0.09], [0, 0.096, 0.278], "#e6e0cb", 0.009);

  const windowLayers: [offset: number, radius: number, color: string][] = [
    [-0.005, 0.048, slate],
    [0.005, 0.033, "#ffb552"],
  ];
  const light = { glow: 0.94, gloss: 0.32 };
  for (const [y, r, offset] of [
    [0.507, 0.192, 0],
    [0.762, 0.166, Math.PI / 4],
  ]) {
    for (let i = 0; i < 4; i++) {
      const angle = (i * tau) / 4 + offset;
      for (const [depth, radius, paint] of windowLayers) {
        inset(
          parts,
          cyl(radius, radius, 0.024, 12),
          paint,
          [(r + depth) * sin(angle), y, (r + depth) * cos(angle)],
          1,
          rotationYXZ(Math.PI / 2, angle, 0),
          depth > 0 ? light : {},
        );
      }
    }
  }
  for (let i = 0; i < 12; i++) {
    const angle = (i * tau) / 12;
    inset(parts, cyl(0.009, 0.009, 0.09, 6), slate, [
      0.207 * sin(angle),
      1.101,
      0.207 * cos(angle),
    ]);
  }
  parts.add(
    new THREE.TorusGeometry(0.207, 0.011, 6, 28),
    slate,
    [0, 1.144, 0],
    1,
    [Math.PI / 2, 0, 0],
  );

  const isLens = (y: number) => y > 1.12 && y < 1.22;
  inset(
    parts,
    turned(
      [
        [0.115, 1.056],
        [0.116, 1.102],
        [0.116, 1.127],
        [0.116, 1.212],
        [0.116, 1.239],
        [0.116, 1.258],
      ],
      16,
    ),
    (_, y) => (isLens(y) ? "#ffcd58" : "#72b9c2"),
    undefined,
    1,
    undefined,
    { glow: (_, y) => (isLens(y) ? 1 : 0.08), gloss: 0.63 },
  );
  for (let i = 0; i < 8; i++) {
    const angle = ((i + 0.5) * tau) / 8;
    inset(parts, cyl(0.012, 0.013, 0.21, 6), slate, [
      0.121 * sin(angle),
      1.163,
      0.121 * cos(angle),
    ]);
  }
  parts.add(
    turned(
      [
        [0.119, 1.243],
        [0.162, 1.251],
        [0.169, 1.269],
        [0.161, 1.281],
      ],
      24,
    ),
    slate,
  );
  parts.add(
    turned(
      [
        [0.155, 1.272],
        [0.146, 1.3],
        [0.126, 1.335],
        [0.093, 1.365],
        [0.051, 1.386],
        [0.022, 1.394],
      ],
      24,
    ),
    color,
  );
  parts.add(
    turned(
      [
        [0.03, 1.38],
        [0.026, 1.41],
        [0.036, 1.428],
        [0.03, 1.448],
        [0.014, 1.46],
      ],
      10,
    ),
    gold,
  );
  return parts;
}

// Fold each layer along the spine. The loose leaf curls at its far corner.
function pageY(u: number, lifted = false, z = 0) {
  const roll = 0.058 * sin(Math.PI * u);
  const lift = lifted ? 0.099 * u ** 3 * ((0.62 - z) / 1.24) ** 2 : 0;
  return (
    0.121 +
    0.135 * u +
    roll +
    0.036 * (1 - Math.exp(-u * 12)) +
    lift -
    0.046 * u * u
  );
}

export function book() {
  const parts = new Parts();
  const pageX = (u: number, z: number, lifted: boolean) =>
    u * (0.92 - (lifted ? 0.029 * u ** 4 * (0.61 - z) : 0));
  for (const side of both) {
    const mirror: Triple = [side, 1, 1];
    function layer(
      color: Paint,
      width: number,
      halfDepth: number,
      top: (u: number) => number,
      bottom: (u: number) => number,
      cover = false,
    ) {
      const rows = sequence<Triple[]>(19, (i) => {
        const u = i / 18;
        const x = width * u;
        const low = bottom(u);
        const high = top(u);
        return [
          [x, low, -halfDepth],
          [x, high, -halfDepth],
          [x, high, halfDepth],
          [x, low, halfDepth],
        ];
      });
      const geometry = loft(rows).toNonIndexed();
      geometry.computeVertexNormals();
      if (cover) {
        parts.add(geometry, color, undefined, mirror);
      } else {
        inset(parts, geometry, color, undefined, mirror);
      }
    }
    layer(
      "#b94138",
      0.965,
      0.655,
      (u) => 0.053 + 0.113 * u,
      (u) => 0.113 * u,
      true,
    );
    for (let j = 0; j < 3; j++) {
      const layerHeight = (u: number, t: number) =>
        0.045 + 0.105 * u + ((pageY(u) - 0.045 - 0.105 * u) * t) / 3;
      layer(
        ["#efd4a7", "#dbc190", "#fffae6"][j],
        0.912 + j * 0.004,
        0.605 + j * 0.002,
        (u) => layerHeight(u, j + 1),
        (u) => layerHeight(u, j) - 0.004,
      );
    }
    if (side === 1) {
      const loosePage = sequence(17, (i) => {
        const u = i / 16;
        const edge = sequence(7, (j) => -0.608 + (j * 0.608) / 3);
        const row = (z: number, dy: number): Triple => [
          pageX(u, z, true),
          pageY(u, true, z) + dy,
          z,
        ];
        return [
          ...edge.map((z) => row(z, 0.012)),
          ...edge.reverse().map((z) => row(z, -0.006)),
        ];
      });
      parts.add(loft(loosePage, "strip"), "#fffcee");
    }
    for (let j = 0; j < 8; j++) {
      const z = -0.468 + j * 0.129;
      const start = j === 0 ? 0.216 : 0.143;
      const end = [0.754, 0.804, 0.747, 0.69, 0.797, 0.562, 0.803, 0.654][j];
      const strip = sequence(9, (i) => {
        const u = start + ((end - start) * i) / 8;
        const corners = [
          [-0.004, -0.014],
          [0.005, -0.014],
          [0.005, 0.014],
          [-0.004, 0.014],
        ];
        return corners.map<Triple>(([dy, dz]) => [
          pageX(u, z + dz, side > 0),
          pageY(u, side > 0, z + dz) + dy + (side > 0 ? 0.012 : 0),
          z + dz,
        ]);
      });
      inset(parts, loft(strip), "#8e7866", undefined, mirror);
    }
  }

  const ribbon: [y: number, z: number, slope: number][] = [
    [0.146, -0.61, 0],
    [0.146, 0.33, 0],
    [0.146, 0.585, 0],
    [0.132, 0.625, 0.58],
    [0.08, 0.67, 1.04],
    [0.021, 0.734, 1.04],
  ];

  const bookmark = loft(
    ribbon.map(([y, z, slope], i) => {
      const edge = (j: number, thick: number): Triple => {
        const x = j * 0.026;
        const sag = i < 4 ? 0.011 * abs(j) : 0;
        return [
          x,
          y + (thick + sag) * cos(slope),
          z + (thick + sag) * sin(slope),
        ];
      };
      return [
        ...sequence(5, (j) => edge(j - 2, -0.011)),
        ...sequence(5, (j) => edge(2 - j, 0.011)),
      ];
    }),
    "strip",
  );
  parts.add(bookmark, "#20977c");

  const sprig: Triple[] = [
    [-0.687, 0.284, 0.473],
    [-0.532, 0.286, 0.313],
    [-0.379, 0.267, 0.057],
    [-0.342, 0.263, -0.103],
  ];
  parts.add(taper(sprig, [0.015, 0.011], 9, 6), "#758e41");
  inset(
    parts,
    taper(
      [
        [-0.432, 0.277, 0.172],
        [-0.527, 0.289, 0.108],
      ],
      [0.011, 0.008],
      3,
      5,
    ),
    "#758e41",
  );
  leaf(parts, [-0.533, 0.291, 0.08], 0.151, [-1.54, -0.07, 2.29]);
  blossom(parts, [-0.345, 0.293, -0.105], 0.152, [-1.48, 0, 0.12]);
  return parts;
}

export function hanok() {
  const parts = new Parts();
  const wood = "#904527";
  const honey = "#bb6835";
  const dark = "#643324";
  const plaster = "#ffedc9";
  const tile = "#3b5264";
  const cap = "#536f81";
  slab(parts, [1.62, 0.127, 0.986], [0, 0.0635, 0], "#b2aca1", 0.023);
  slab(parts, [1.65, 0.052, 1.012], [0, 0.136, 0], "#e0d6bf");
  slab(parts, [0.597, 0.083, 0.185], [0, 0.0415, 0.564], "#c7c0b2");
  slab(parts, [0.498, 0.063, 0.127], [0, 0.11, 0.523], "#f2dfbd");
  parts.add(box(1.236, 0.474, 0.672), plaster, [0, 0.388, -0.053]);
  for (let i = 0; i < 3; i++) {
    parts.add(box(1.362, 0.047, 0.067), honey, [0, 0.18, 0.311 + i * 0.069]);
  }

  function lattice(
    x: number,
    z: number,
    frameWidth: number,
    y: number,
    frameHeight: number,
    angle: number,
    columns: number,
  ) {
    function panel(
      size: Triple,
      [u, v, offset]: Triple,
      paint: Paint,
      glow = 0,
    ) {
      const position: Triple = [
        x + u * cos(angle) + offset * sin(angle),
        y + v,
        z + offset * cos(angle) - u * sin(angle),
      ];
      inset(parts, box(...size), paint, position, 1, [0, angle, 0], { glow });
    }

    panel(
      [frameWidth + 0.024, frameHeight + 0.026, 0.033],
      [0, 0, 0.007],
      dark,
    );
    panel([frameWidth, frameHeight, 0.02], [0, 0, 0.021], "#ffb759", 0.82);
    for (let i = 1; i < columns; i++) {
      if (i !== columns / 2) {
        const u = frameWidth * (i / columns - 0.5);
        panel([0.012, frameHeight, 0.014], [u, 0, 0.034], honey);
      }
    }
    for (const side of both) {
      panel(
        [frameWidth, 0.014, 0.012],
        [0, side * frameHeight * 0.194, 0.033],
        honey,
      );
    }
    panel([0.02, frameHeight + 0.016, 0.018], [0, 0, 0.04], wood);
    if (angle === 0) {
      for (const side of both) {
        panel([0.021, 0.042, 0.016], [0.027 * side, -0.074, 0.04], dark);
      }
    }
  }
  for (const side of both) {
    const z = side * 0.35 - 0.053;
    for (const x of [-0.618, -0.206, 0.206, 0.618]) {
      parts.add(cyl(0.032, 0.039, 0.435, 8), wood, [x, 0.398, z]);
      parts.add(cyl(0.047, 0.051, 0.057, 6), "#d7c3a8", [x, 0.189, z]);
      parts.add(box(0.103, 0.069, 0.11), honey, [x, 0.549, z]);
    }
    parts.add(box(1.412, 0.067, 0.096), dark, [0, 0.601, z]);
    parts.add(box(1.302, 0.041, 0.072), wood, [0, 0.207, z]);
    for (const x of [-0.412, 0, 0.412]) {
      if (side > 0) {
        lattice(x, z - 0.01, 0.307, 0.374, 0.261, 0, 4);
      } else {
        lattice(x, z + 0.01, 0.307, 0.418, 0.173, Math.PI, 4);
      }
    }
    lattice(0.618 * side, -0.053, 0.331, 0.406, 0.189, (side * Math.PI) / 2, 4);
    parts.add(box(0.081, 0.059, 0.829), wood, [0.618 * side, 0.583, -0.053]);
    for (let i = -5; i <= 5; i++) {
      parts.add(
        cyl(0.023, 0.023, 0.326, 6),
        honey,
        [i * 0.126, 0.564 + 0.028 * (i / 5) ** 4, 0.468 * side],
        1,
        [side * 1.445, 0, 0],
      );
    }
  }

  // Each course fans out from the ridge to the upturned corners.
  const roofY = (u: number, t: number) =>
    0.635 + 0.39 * (1 - t) ** 2 + 0.105 * u ** 4 * (0.44 + 0.56 * t);
  const roofX = (t: number) => 0.557 + 0.34 * t;
  const section = (t: number, z: number, dy: number) =>
    sequence<Triple>(13, (i) => {
      const u = i / 6 - 1;
      return [u * roofX(t), roofY(u, t) + dy, z];
    });

  const roof = sequence(13, (i) => {
    const t = abs(i - 6) / 6;
    const z = ((i - 6) * 0.67) / 6;
    return [...section(t, z, -0.058), ...section(t, z, 0).reverse()];
  });
  parts.add(loft(roof, "strip"), tile);
  for (const side of both) {
    for (let j = -7; j <= 7; j++) {
      const u = j / 8;
      const rows = sequence(7, (i) => {
        const t = i / 6;
        return circle(6, (angle) => [
          u * roofX(t) + 0.029 * cos(angle),
          roofY(u, t) + 0.026 * sin(angle),
          0.684 * t,
        ]);
      });
      parts.add(loft(rows), j % 2 ? "#4b667d" : cap, undefined, [1, 1, side]);
    }
    const border = sequence(15, (i) => {
      const u = i / 7 - 1;
      return circle(8, (angle) => [
        u * 0.89,
        roofY(u, 1) - 0.041 + 0.029 * cos(angle),
        0.659 + 0.029 * sin(angle),
      ]);
    });
    parts.add(loft(border), "#2b404e", undefined, [1, 1, side]);
  }

  // Short hipped side roofs leave a small plaster gable beneath the ridge.
  const hipY = (v: number, t: number) => roofY(1, t) - 0.065 * (1 - v * v) * t;
  const sideRoof = sequence(6, (i) => {
    const t = 0.25 + 0.15 * i;
    const edge = sequence<Triple>(9, (j) => [
      roofX(t),
      hipY(j / 4 - 1, t),
      0.67 * t * (j / 4 - 1),
    ]);
    return [
      ...edge,
      ...edge.reverse().map<Triple>(([x, y, z]) => [x, y - 0.057, z]),
    ];
  });

  const gable: Pair[] = [
    [-0.19, 0.592],
    [-0.19, 0.786],
    [0, 0.997],
    [0.19, 0.786],
    [0.19, 0.592],
  ];
  parts.add(plaque(gable, 1.129, 0.005), plaster, undefined, 1, [
    0,
    Math.PI / 2,
    0,
  ]);
  for (const side of both) {
    const scale: Triple = [side, 1, 1];
    parts.add(loft(sideRoof, "strip"), tile, undefined, scale);
    for (let j = -2; j <= 2; j++) {
      const v = j / 3;
      const rows = sequence(6, (i) => {
        const t = 0.25 + 0.15 * i;
        return circle(6, (angle) => [
          roofX(t) + 0.007,
          hipY(v, t) + 0.026 * cos(angle),
          0.67 * v * t + 0.025 * sin(angle),
        ]);
      });
      parts.add(loft(rows), cap, undefined, scale);
    }
    parts.add(box(0.132, 0.041, 0.266), dark, [0.599 * side, 0.827, 0]);
    parts.add(box(0.049, 0.105, 0.031), wood, [0.573 * side, 0.9, 0]);
  }

  const ridge = sequence(11, (i) => {
    const u = i / 5 - 1;
    return circle(8, (angle) => [
      u * 0.616,
      1.047 + 0.051 * u ** 4 + 0.064 * cos(angle),
      0.075 * sin(angle),
    ]);
  });
  parts.add(loft(ridge), "#293f50");
  for (const side of both) {
    parts.add(cyl(0.081, 0.081, 0.065, 12), cap, [side * 0.616, 1.098, 0], 1, [
      0,
      0,
      Math.PI / 2,
    ]);
    inset(
      parts,
      cyl(0.053, 0.053, 0.016, 12),
      tile,
      [side * 0.649, 1.098, 0],
      1,
      [0, 0, Math.PI / 2],
    );
    inset(
      parts,
      cyl(0.026, 0.026, 0.014, 8),
      "#a4b2ac",
      [side * 0.66, 1.098, 0],
      1,
      [0, 0, Math.PI / 2],
    );
    for (const t of both) {
      const hip = sequence<Triple>(9, (i) => [
        side * roofX(i / 8),
        roofY(1, i / 8) + 0.012,
        (t * 0.673 * i) / 8,
      ]);
      parts.add(taper(hip, [0.044, 0.041, 0.049], 7, 7), "#304556");
    }
  }
  for (const [x, z, scale] of [
    [0.626, 0.412, 1],
    [0.452, 0.43, 0.73],
  ]) {
    parts.add(
      turned(
        [
          [0.052, 0],
          [0.084, 0.038],
          [0.093, 0.093],
          [0.08, 0.14],
          [0.055, 0.161],
          [0.058, 0.177],
        ],
        12,
      ),
      "#7f4129",
      [x, 0.2, z],
      scale,
      undefined,
      { gloss: 0.52 },
    );
    parts.add(
      turned(
        [
          [0.067, 0.17],
          [0.068, 0.19],
          [0.039, 0.208],
          [0.013, 0.212],
        ],
        12,
      ),
      dark,
      [x, 0.2, z],
      scale,
    );
  }
  return parts;
}
