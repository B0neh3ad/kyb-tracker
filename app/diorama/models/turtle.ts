import * as THREE from "three";
import {
  V,
  Parts,
  small,
  ring,
  taper,
  type Triple,
  type Paint,
  type Fx,
} from "./kit";
import { sculpt, type Lump } from "./sculpt";

const { sin, cos, PI, sqrt, max, min } = Math;
const tau = 2 * PI;
const { lerp: mix, smoothstep } = THREE.MathUtils;
const soleSamples = 30;
const slopeScale = 50;
const mint = "#89dfb1";
const jade: Paint = "#143f35";
const cream = "#ffefbc";

type Pair = [number, number];
type ColorRow = [...Pair, color: string];
type Vertex = [...Triple, color?: string];

// Each end cap is a fan centered on the average of its ring.
function loft<Row>(
  sides: number,
  rows: Row[],
  sample: (row: Row, angle: number, index: number) => Vertex,
) {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new THREE.Color();
  for (let i = 0; i < rows.length; i++) {
    for (let j = 0; j < sides; j++) {
      const [x, y, z, tint] = sample(rows[i], (tau * j) / sides, j);
      positions.push(x, y, z);
      if (tint) color.set(tint).toArray(colors, colors.length);
      if (i === 0) continue;
      const previous = (i - 1) * sides + j;
      const next = (i - 1) * sides + ((j + 1) % sides);
      indices.push(
        previous,
        next,
        previous + sides,
        next,
        next + sides,
        previous + sides,
      );
    }
  }
  const lastRing = sides * (rows.length - 1);
  const firstCap = lastRing + sides;
  for (const start of [0, lastRing]) {
    const center = V();
    for (let j = start; j < start + sides; j++) {
      center.add(V().fromArray(positions, j * 3));
    }
    positions.push(...center.divideScalar(sides).toArray());
    if (colors.length) colors.push(...colors.slice(start * 3, start * 3 + 3));
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    indices.push(firstCap, j, i, firstCap + 1, lastRing + i, lastRing + j);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  if (colors.length) {
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Keep the expanded silhouette smooth across grooves and recessed edges.
function smoothHull(parts: Parts, centerY: number, centerZ: number, depth = 1) {
  const shape = parts.list.at(-1);
  if (!shape) return;
  const { position, hull } = shape.attributes;
  const normal = V();
  for (let i = 0; i < position.count; i++) {
    normal.fromBufferAttribute(position, i);
    normal.y -= centerY;
    normal.z = (normal.z - centerZ) * depth;
    normal.normalize();
    hull.setXYZ(i, normal.x, normal.y, normal.z);
  }
}

const rimAspect = 0.94;
const rimSlope = 0.09;

function carapace() {
  const parts = new Parts();
  const deep = "#164b40";
  const lip = "#68c990";
  const dome = (r: number): Pair => [
    250 * sin(1.36 * r),
    79 + 194 * cos(1.36 * r),
  ];
  const shellPoint = (
    angle: number,
    r: number,
    depth: number,
    color: string,
  ): Vertex => [
    sin(angle) * r * (1 - (0.05 * cos(angle) * r) / 270),
    166 + cos(angle) * r * rimAspect,
    -depth - 23 + rimSlope * r * cos(angle),
    color,
  ];
  const profile: ColorRow[] = [
    [115, 10, deep],
    [225, 25, deep],
    [267, 38, "#378966"],
    [283, 49, "#4ead78"],
    [292, 65, lip],
    [294, 81, lip],
    [292, 106, lip],
    [282, 127, "#58b381"],
    [267, 138, "#429269"],
    [256, 138, deep],
    ...Array.from({ length: 10 }, (_, i): ColorRow => [
      ...dome(1 - i / 10),
      deep,
    ]),
  ];
  parts.add(
    loft(48, profile, ([r, z, color], angle) => shellPoint(angle, r, z, color)),
    null,
  );

  smoothHull(parts, 166, -80);

  // Round the plates in a flat disk before lifting their bevels onto the dome.
  const polar = (angle: number, r: number): Pair => [
    r * sin(angle),
    r * cos(angle),
  ];
  function interpolate(from: Pair, to: Pair, t: number): Pair {
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  }
  function edgePoint(from: Pair, to: Pair, t: number, onRim: boolean): Pair {
    const point = interpolate(from, to, t);
    if (!onRim) return point;
    const length = Math.hypot(...point);
    return [point[0] / length, point[1] / length];
  }
  const hex = Array.from({ length: 6 }, (_, i) => polar((i * PI) / 3, 0.39));
  function plate(corners: Pair[], center: Pair, tint: string, arc = false) {
    const edge: Pair[] = [];
    const count = corners.length;
    corners.forEach((corner, i) => {
      const next = corners[(i + 1) % count];
      const previous = corners[(i + count - 1) % count];
      const bend = arc && i === 1;
      const incoming = edgePoint(corner, previous, 0.09, arc && i === 2);
      const outgoing = edgePoint(corner, next, 0.09, bend);
      const before = interpolate(incoming, corner, 0.5);
      const after = interpolate(corner, outgoing, 0.5);
      edge.push(incoming, interpolate(before, after, 0.5), outgoing);
      const steps = bend ? 9 : 3;
      for (let j = 1; j < steps; j++) {
        edge.push(edgePoint(corner, next, j / steps, bend));
      }
    });
    const rings: ColorRow[] = [
      [0.015, -9, deep],
      [0.039, 6, deep],
      [0.081, 13, tint],
      [0.15, 17, tint],
      [0.26, 19, tint],
      [0.51, 22, tint],
      [0.77, 24, tint],
    ];
    parts.add(
      loft(edge.length, rings, ([t, height, color], _, j) => {
        const [x, y] = interpolate(edge[j], center, t);
        const r = Math.hypot(x, y);
        const [radius, z] = dome(r);
        const angle = 1.36 * r;
        return shellPoint(
          Math.atan2(x, y),
          radius + sin(angle) * height,
          z + cos(angle) * height,
          color,
        );
      }),
      null,
    );
    smoothHull(parts, 166, -55, 1.5);
  }
  plate(hex, [0, 0], "#39966d");
  const greens = ["#308363", "#266f56", "#308363"];
  hex.forEach((corner, i) => {
    const startAngle = (i * PI) / 3;
    const endAngle = ((i + 1) * PI) / 3;
    plate(
      [corner, polar(startAngle, 1), polar(endAngle, 1), hex[(i + 1) % 6]],
      polar((startAngle + endAngle) / 2, 0.64),
      greens[i % 3],
      true,
    );
  });
  return parts;
}

function trunk() {
  const parts = new Parts();
  const rows: ColorRow[] = [
    [-152, 80, mint],
    [-126, 147, mint],
    [-85, 189, mint],
    [-38, 213, mint],
    [10, 220, mint],
    [55, 214, mint],
    [92, 201, mint],
    [125, 180, mint],
    [132, 175, cream],
    [151, 158, cream],
    [178, 128, cream],
    [197, 90, cream],
    [209, 45, cream],
  ];
  parts.add(
    loft(36, rows, ([z, r, color], angle) => [
      -r * sin(angle) * (1 - 0.095 * cos(angle)),
      110 + 1.065 * r * cos(angle),
      z,
      color,
    ]),
    null,
  );
  parts.add(
    new THREE.SphereGeometry(1, 20, 12),
    mint,
    [0, 345, 36],
    [130, 105, 126],
  );

  return parts;
}

function headParts() {
  const parts = new Parts();
  // Low, broad cheeks and angle short muzzle beneath the spectacles.
  const profile: [y: number, width: number, depth: number, shift: number][] = [
    [-181, 55, 54, 23],
    [-174, 109, 101, 24],
    [-158, 160, 144, 23],
    [-137, 197, 171, 21],
    [-110, 228, 192, 17],
    [-84, 247, 203, 12],
    [-57, 256, 209, 7],
    [-27, 258, 212, 2],
    [6, 255, 211, 0],
    [42, 248, 207, 0],
    [73, 238, 200, 0],
    [111, 215, 181, 0],
    [152, 173, 145, 0],
    [183, 110, 88, 0],
    [195, 52, 48, 0],
  ];
  parts.add(
    loft(48, profile, ([y, width, depth, shift], angle) => {
      const x = width * sin(angle);
      const front = max(0, cos(angle));
      const muzzle = 19 * Math.exp(-((y + 88) ** 2 / 2450 + (x * x) / 6300));
      const cheek =
        10 *
        Math.exp(-((y + 70) ** 2 / 2300 + (Math.abs(x) - 160) ** 2 / 2200));
      return [
        x,
        y,
        shift +
          depth * cos(angle) +
          front * (34 * sin(angle) ** 2 + muzzle + cheek),
      ];
    }),
    "#9fe9b9",
  );

  // Scalloped hairline around the nape.
  const fringe: Pair[] = [
    [0, -38],
    [0.035, -3],
    [0.12, 7],
    [0.28, 12],
    [0.56, 12],
    [0.86, 3],
    [1, -22],
  ];
  parts.add(
    loft(108, fringe, ([t, radialOffset], angle) => {
      const wave = cos(12 * angle + 0.45 * sin(3 * angle));
      const hairline =
        15 +
        49 * cos(angle) +
        (17 + 6 * cos(5 * angle)) * (1 - Math.pow(0.5 + 0.5 * wave, 0.52));
      const y = hairline + (144 - hairline) * t;
      const sweptAngle = angle - 0.2 * (1 - t) ** 2;
      const inset = 0.0018 * max(y, 0) ** 2 - radialOffset - 5 * wave;
      return [
        (258 - inset) * sin(sweptAngle),
        y,
        (216 - inset) * cos(sweptAngle) +
          max(0, cos(sweptAngle)) * sin(sweptAngle) ** 2 * 32,
      ];
    }),
    "#194738",
  );
  smoothHull(parts, -130, 0);
  return parts;
}

function glasses() {
  const eyeGloss: Fx = { gloss: 0.32 };
  const face = new Parts();
  const eyes = new Parts();
  const closed = new Parts();
  for (const side of [-1, 1]) {
    face.add(ring(80, 12), jade, [side * 94, -4, 220], 1, [0, side * 0.31, 0]);
    face.add(
      taper(
        [
          [side * 173, 0, 193],
          [side * 216, 14, 131],
          [side * 250, 22, 70],
          [side * 261, 24, 0],
          [side * 247, 42, -72],
        ],
        [10, 8, 8],
        14,
      ),
      jade,
    );
    face.add(
      small,
      "#ff9682",
      [side * 165, -94, 179],
      [45, 25, 12],
      [0.24, side * 0.66, 0],
    );
    eyes.add(
      new THREE.SphereGeometry(1, 16, 12),
      jade,
      [side * 91, 0, 0],
      [23, 26, 14],
      [0, side * 0.28, 0],
      eyeGloss,
    );
    eyes.add(small, "#fffcef", [side * 91 + 6, 9, 12], 6.6);
    closed.add(
      taper(
        [
          [side * 62, 0, 218],
          [side * 90, -10, 214],
          [side * 119, 0, 205],
        ],
        [5.5, 7, 5.5],
        7,
      ),
      jade,
    );
  }
  face.add(
    taper(
      [
        [-19, -2, 245],
        [0, 6, 248],
        [19, -2, 245],
      ],
      [9],
      6,
    ),
    jade,
  );
  face.add(
    taper(
      [
        [-36, -98, 228],
        [-21, -113, 223],
        [0, -120, 214],
        [20, -113, 223],
        [36, -96, 228],
      ],
      [8, 9, 8],
      10,
    ),
    jade,
  );
  return { face, eyes, closed };
}

function hatParts() {
  const parts = new Parts();
  const orange = "#ff7928";
  const fold = "#cb5223";
  const brim = "#ffa044";
  // Rolled cuff and crown of the hat.
  const rows: ColorRow[] = [
    [168, 100, fold],
    [236, 84, fold],
    [258, 82, brim],
    [278, 88, brim],
    [291, 102, brim],
    [295, 121, brim],
    [293, 141, brim],
    [285, 155, brim],
    [271, 163, brim],
    [254, 168, fold],
    [253, 175, orange],
    [248, 190, orange],
    [236, 217, orange],
    [218, 242, orange],
    [195, 265, orange],
    [164, 286, orange],
    [131, 303, orange],
    [93, 314, orange],
    [56, 321, orange],
    [29, 323, orange],
  ];
  parts.add(
    loft(80, rows, ([r, y, color], angle) => {
      const t = max(0, (y - 160) / 164);
      const groove = (0.5 + 0.5 * cos(10 * angle)) ** 4;
      const radius = r - (color === orange ? 13 * groove * min(1, r / 100) : 0);
      return [
        radius * sin(angle) - 25 * t * t,
        y + r * (0.071 * cos(angle) + 0.052 * sin(angle)),
        radius * cos(angle) * 0.905 - 9 - 32 * t * t,
        color === orange && groove > 0.9 ? fold : color,
      ];
    }),
    null,
  );
  smoothHull(parts, 160, -12);
  // Keep the expanded crown tucked into the cuff.
  const { hull } = parts.list[0].attributes;
  for (let i = 0; i < hull.count; i++) {
    const row = Math.floor(i / 80);
    if (row >= 7 && row <= 10) hull.setY(i, -0.19);
  }
  return parts;
}

function puff() {
  const peaks: Lump[] = [{ p: [0, 0, 0], r: 56 }];
  for (let i = 0; i < 14; i++) {
    const y = 1 - (i + 0.5) / 7;
    const r = 58 * sqrt(1 - y * y);
    peaks.push({
      p: [r * sin(2.4 * i), 49 * y, r * cos(2.4 * i)],
      r: 31 + 3 * sin(i),
      melt: 13,
    });
  }
  const parts = new Parts().add(sculpt(peaks, { cell: 8.4 }), "#ff9e38");
  smoothHull(parts, 0, 0);
  return parts;
}

// Heel, instep and toe pads of the bent leg.
function hindLeg() {
  const geometry = sculpt(
    [
      { p: [0, 233, 0], r: [83, 95, 83] },
      { p: [0, 196, 19], to: [0, 84, -6], r: 76, r2: 59, melt: 34 },
      { p: [0, 55, 32], r: [95, 57, 111], melt: 35 },
      { p: [0, 42, 135], r: [40, 40, 44], melt: 15 },
      { p: [-55, 42, 119], r: [36, 40, 44], melt: 14 },
      { p: [55, 42, 119], r: [36, 40, 44], melt: 14 },
    ],
    { cell: 12.7 },
  );
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y < 26) position.setY(i, max(0, y) ** 2 / 26);
  }
  // Expand the outline horizontally where the sole meets the ground.
  const foot = new Parts().add(geometry, mint);
  const { hull } = foot.list[0].attributes;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y < 70) {
      const x = position.getX(i);
      const z = position.getZ(i) - 40;
      const blend = smoothstep(y, 5, 70);
      hull.setXYZ(
        i,
        mix(x / 95, hull.getX(i), blend),
        blend * hull.getY(i),
        mix(z / 123, hull.getZ(i), blend),
      );
    }
  }
  // Precompute heel and toe clearance as a function of sole slope.
  const sole = new Float32Array(2 * soleSamples + 1);
  for (let j = 0; j < sole.length; j++) {
    for (let i = 0; i < position.count; i++) {
      sole[j] = max(
        sole[j],
        (position.getZ(i) * (j - soleSamples)) / slopeScale - position.getY(i),
      );
    }
  }
  return { foot, sole };
}

function forelimb(grip: boolean) {
  const geometry = sculpt(
    grip
      ? [
          { p: [0, 0, 0], r: [70, 72, 70] },
          { p: [-18, -19, 10], to: [-96, -95, 51], r: 60, r2: 52, melt: 32 },
          { p: [-96, -95, 51], to: [-131, -105, 132], r: 54, r2: 47, melt: 27 },
          {
            p: [-141, -100, 153],
            r: [64, 60, 57],
            rot: [-0.3, 0, -0.3],
            melt: 29,
          },
          {
            p: [-109, -84, 153],
            to: [-110, -64, 198],
            r: 30,
            r2: 27,
            melt: 20,
          },
        ]
      : [
          { p: [0, 0, 0], r: [69, 73, 69] },
          { p: [16, -19, 0], to: [85, -100, 8], r: 60, r2: 53, melt: 32 },
          { p: [85, -100, 8], to: [90, -166, 62], r: 54, r2: 49, melt: 30 },
          { p: [88, -182, 78], r: [56, 65, 62], rot: [-0.58, 0, 0], melt: 32 },
          { p: [65, -152, 98], to: [45, -155, 132], r: 30, r2: 27, melt: 20 },
        ],
    { cell: 10.8 },
  );
  const parts = new Parts().add(geometry, mint);
  const { position, hull } = parts.list[0].attributes;
  for (let i = 0; i < position.count; i++) {
    const fade = smoothstep(-position.getY(i), -60, 66);
    hull.setXYZ(
      i,
      hull.getX(i) * fade,
      hull.getY(i) * fade,
      hull.getZ(i) * fade,
    );
  }
  return parts;
}

function staff() {
  const wood = "#9f5c31";
  const gold = "#ffb747";
  const bark = "#623e2a";
  return new Parts().add(
    loft<ColorRow>(
      14,
      [
        [10, -410, bark],
        [16, -404, bark],
        [16, -374, bark],
        [13, -368, wood],
        [13, -195, wood],
        [16, 9, wood],
        [19, 47, wood],
        [18, 60, bark],
        [17, 101, wood],
        [22, 117, wood],
        [24, 124, gold],
        [23, 136, gold],
        [19, 139, bark],
        [25, 150, wood],
        [30, 165, wood],
        [28, 178, wood],
        [19, 189, wood],
        [10, 192, "#e3a461"],
      ],
      ([r, y, color], angle) => [r * sin(angle), y, r * cos(angle), color],
    ),
    null,
  );
}

function scarf() {
  const tangerine = "#ff832e";
  const shade = "#c65023";
  const light = "#ffa044";
  // Two folds crossing at the knot.
  const wrap: ColorRow[] = [
    [116, -42, shade],
    [152, -51, tangerine],
    [179, -47, tangerine],
    [191, -34, tangerine],
    [192, -20, tangerine],
    [187, -9, tangerine],
    [179, -4, shade],
    [187, 2, tangerine],
    [193, 13, light],
    [192, 28, light],
    [180, 44, light],
    [153, 48, tangerine],
    [114, 40, shade],
  ];
  const band = new Parts().add(
    loft(40, wrap, ([r, height, color], angle) => {
      const y = height - 12 * cos(angle) + sin(angle) * (5 - 0.34 * height);
      return [r * sin(angle), y, r * 0.84 * cos(angle), color];
    }),
    null,
  );
  smoothHull(band, -8, 0);
  const end = new Parts();
  const hem: [y: number, width: number, depth: number, color: string][] = [
    [-161, 22, 10, tangerine],
    [-157, 43, 16, tangerine],
    [-147, 53, 20, tangerine],
    [-133, 54, 21, tangerine],
    [-130, 54, 21, "#ffbf60"],
    [-117, 53, 21, "#ffbf60"],
    [-114, 53, 21, tangerine],
    [-87, 48, 22, tangerine],
    [-50, 44, 19, tangerine],
    [-23, 38, 18, shade],
    [0, 31, 15, shade],
    [22, 27, 13, shade],
  ];
  end.add(
    loft(20, hem, ([y, width, depth, color], angle) => {
      const t = -y / 160;
      return [
        width * sin(angle) + 44 * t + 7 * sin(t * 4),
        y - 10 * t * sin(angle),
        depth * cos(angle) +
          66 * t +
          12 * sin(4.2 * t) +
          16 * sin(angle) * t -
          7 * cos(2 * angle),
        color,
      ];
    }),
    null,
  );
  const knot: Pair[] = [
    [-44, 24],
    [-40, 39],
    [-32, 50],
    [-20, 54],
    [10, 53],
    [32, 49],
    [42, 36],
    [44, 22],
  ];
  band.add(
    loft(24, knot, ([y, r], angle) => {
      const fold = 9 * (0.5 + 0.5 * cos(3 * angle + y * 0.026)) ** 4;
      return [
        (r - fold) * sin(angle),
        y + 6 * sin(angle),
        (0.73 * r - fold) * cos(angle),
      ];
    }),
    tangerine,
    [116, -16, 130],
    1,
    [0, 0.62, -0.45],
  );
  return { band, end };
}

export type Turtle = {
  root: THREE.Group;
  height: number;
  // sleep and walk go from 0 to 1. A step takes half a turn (in radians).
  pose: (step: number, walk: number, sleep: number, time: number) => void;
};

// Building it takes a while, so the caller can breathe at every yield.
export function* turtle(): Generator<undefined, Turtle> {
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  // Rig dimensions are in thousandths of a map unit.
  rig.scale.setScalar(0.001);
  function attach(parts: Parts, outline = 11, parent = rig) {
    const group = parts.mesh(outline);
    parent.add(group);
    return group;
  }

  const body = new THREE.Group();
  rig.add(body);
  const belly = attach(trunk(), 11, body);
  const shell = attach(carapace(), 11, body);
  yield;
  const tailShape = taper(
    [
      [0, 0, 0],
      [12, -39, -57],
      [36, -37, -103],
      [66, -17, -142],
    ],
    [41, 33, 22, 5],
    14,
    12,
  );
  const tail = attach(new Parts().add(tailShape, mint), 10, body);
  const { foot, sole } = hindLeg();
  const legs = [attach(foot), attach(foot)];
  yield;
  const left = attach(forelimb(false));
  yield;
  const right = attach(forelimb(true));
  yield;
  const pole = attach(staff(), 9);
  const { band, end } = scarf();
  const collar = attach(band, 9, body);
  const scarfEnd = attach(end, 9, collar);
  scarfEnd.position.set(116, -19, 134);
  yield;
  const head = attach(headParts());
  const { face, eyes, closed } = glasses();
  attach(face, 0, head);
  const openEyes = attach(eyes, 0, head);
  const lids = attach(closed, 0, head);
  yield;
  const hat = attach(hatParts(), 12, head);
  const pomPom = attach(puff(), 11, hat);
  openEyes.position.set(0, -5, 205);
  lids.position.set(0, -5, -7.5);

  // The staff pivots on its tip until the turtle lays it down to sleep.
  const grip = V();
  function plantPole(
    swing: number,
    stride: number,
    rise: number,
    curl: number,
  ) {
    grip
      .set(-141, -100, 153)
      .applyQuaternion(right.quaternion)
      .add(right.position);
    const tipX = -304 - 10 * stride;
    const tipZ = 196 - 80 * stride + 105 * swing;
    const dx = grip.x - tipX;
    const dz = grip.z - tipZ;
    const shaft = grip.y - rise;
    const pitch = mix(Math.atan2(dz, shaft), 1.546, curl);
    const roll = Math.atan2(-dx, Math.hypot(shaft, dz)) * (1 - curl);
    const release = smoothstep(curl, 0.25, 0.88);
    const reach = smoothstep(curl, 0, 0.36);
    const x = tipX - 410 * sin(roll);
    const z = tipZ + 410 * sin(pitch) * cos(roll);

    // Lowest of the ferrule's two edges and the rounded handle.
    const vertical = cos(pitch) * cos(roll);
    const r = sqrt(max(0, 1 - vertical * vertical));
    const contact = max(
      410 * vertical + 10 * r,
      404 * vertical + 16 * r,
      30 * r - 165 * vertical,
    );
    pole.rotation.set(pitch, 0, roll);
    pole.position.set(
      mix(mix(x, grip.x, reach), -369, release),
      contact + rise,
      mix(mix(z, grip.z, reach), 90, release),
    );
  }

  function pose(step: number, walk: number, sleep: number, time: number) {
    const curl = sleep * sleep * (3 - 2 * sleep);
    const awake = 1 - curl;
    const stride = walk * awake;
    const phase = cos(step);
    const swing = sin(step) * stride;
    const weight = phase * stride;
    const breath = 4 * mix(sin(time * 1.7), sin(time * 1.15), curl);
    const bounce = 24 * phase * phase * stride;
    const bob = bounce + breath * awake;
    const rock = sin(step - 0.36) * stride;
    const lag = cos(step - 0.53) * stride;
    const lean = mix(0.065 + 0.055 * stride, PI / 2, curl);
    const settle = smoothstep(curl, 0.38, 1);
    const pelvis = mix(290, 210, curl) + bob - 176 * settle;
    body.position.set(-weight * 24, pelvis, -238 * curl);
    body.rotation.set(lean, -0.12 * rock, -0.115 * weight);

    // Retract the soft underside and level the tilted lip of the shell.
    belly.scale.set(1 + 0.1 * settle, 1, 1 - 0.84 * settle);
    shell.position.set(0, -71 * curl, 90 * settle);
    const spread = 1 + 0.09 * settle;
    const depth = 1 + (0.24 + 0.004 * breath) * settle;
    shell.scale.set(spread, spread, depth);
    shell.rotation.x =
      -Math.atan((rimSlope * depth) / (rimAspect * spread)) * curl;

    // Draw the tip under the rim before rolling the tail against the hip.
    tail.position.set(77 + 32 * settle, -87 + 10 * settle, -75 + 76 * curl);
    tail.rotation.set(0, -0.09 + 0.2 * lag - 1.3 * curl, 0.25 * curl, "ZYX");
    tail.scale.set(1 - 0.65 * settle, 1 - 0.18 * settle, 1 - 0.37 * curl);
    collar.position.set(0, 314 + 43 * curl, 35 - 110 * settle);
    collar.scale.set(1 - 0.2 * settle, 1, 1 - 0.5 * settle);

    // Sole clearance depends on both knee compression and foot rotation.
    const size = 1 - 0.24 * curl;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1;
      const leg = legs[i];
      const lift = max(0, side * phase);
      const reach = side * swing;
      const pitch = -reach * (0.34 + 0.21 * lift);
      const height = size + (bob - 77 * lift * stride) * 0.003 - 0.38 * settle;
      const slope =
        soleSamples + (slopeScale * Math.tan(pitch) * 0.93 * size) / height;
      const j = Math.floor(slope);
      const support =
        mix(sole[j], sole[j + 1], slope - j) * height * cos(pitch);
      leg.position.set(
        side * (111 + 77 * curl),
        support + 68 * lift * lift * stride,
        105 * reach + 12 * awake - 272 * curl,
      );
      leg.rotation.set(pitch, side * 2.19 * curl, 0, "YXZ");
      leg.scale.set(0.94 * size - 0.09 * settle, height, 0.93 * size);
    }

    // The neck traces an arc as the belly settles onto the ground.
    const length = 510 + 76 * curl;
    const forward = 22 * awake;
    const nod = 25 * cos(step - 0.32) ** 2 * stride - bounce;
    head.position.set(
      -weight * 16 + 9 * rock,
      pelvis +
        length * cos(lean) -
        forward * sin(lean) +
        nod -
        34 * curl +
        231 * settle +
        breath * curl * 0.5,
      length * sin(lean) + forward * cos(lean) - 238 * curl,
    );
    head.rotation.set(
      0.015 + 0.04 * lag - 0.035 * curl,
      0.16 * rock + 0.32 * curl,
      0.094 * lag - 0.265 * curl,
    );
    head.scale.setScalar(1 - 0.075 * settle);
    hat.position.y = -16 * curl;
    hat.rotation.x = 0.09 * curl;
    pomPom.position.set(
      -25 - 19 * sin(step - 0.83) * stride,
      365.9 + 8 * sin(2 * step - 1.35) * stride,
      -41 - 12 * lag,
    );
    scarfEnd.rotation.set(
      -0.07 - 0.16 * stride * (1 + sin(2 * step - 0.85)) + 0.5 * curl,
      0.16 * rock,
      0.13 * lag,
    );

    left.position.set(
      163 - 18 * weight - 36 * settle,
      mix(515, 107, curl) + bob - 13 * weight,
      47 - 13 * rock + 14 * swing + 11 * curl + 153 * settle,
    );
    left.rotation.set(
      0.52 * swing - 0.16 * stride - 1.04 * curl,
      -0.94 * curl,
      0.19 * stride,
      "YXZ",
    );
    right.position.set(
      -163 - 21 * weight + 34 * settle,
      mix(515, 128, curl) + bob + 13 * weight,
      43 + 31 * rock + 10 * curl + 130 * settle,
    );
    right.rotation.set(
      -0.22 * max(0, weight) - 0.42 * curl,
      0.15 * swing + 1.03 * curl,
      0,
      "YXZ",
    );
    plantPole(swing, stride, 68 * max(0, phase) ** 2 * stride, curl);

    const blinkTime = Math.abs((time % 4.2) - 2.1);
    const shut = max(curl, min(1, max(0, (0.15 - blinkTime) * 10)));
    openEyes.scale.y = 1 - 0.94 * shut;
    lids.visible = shut > 0.72;
    openEyes.visible = !lids.visible;
  }

  pose(0, 0, 0, 0);
  return { root, height: 1.24, pose };
}
