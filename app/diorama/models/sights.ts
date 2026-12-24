import * as THREE from "three";
import {
  Parts,
  box,
  cyl,
  rbox,
  cone,
  V,
  type Triple,
  type Paint,
  type Fx,
} from "./kit";

type Point = [number, number];
type Profile = [radius: number, y: number][];
type Scale = number | Triple;
type Side = -1 | 1;

const { PI, sin, cos, abs } = Math;
const sides: Side[] = [-1, 1];
const snow = "#f7fcff";
const ink = "#24393d";
const honey = "#ffb443";

function oval(segments = 10, rings = 6) {
  return new THREE.SphereGeometry(1, segments, rings);
}

function ringPoints(
  count: number,
  point: (angle: number, i: number) => Triple,
) {
  return Array.from({ length: count }, (_, i) =>
    point((2 * PI * i) / count, i),
  );
}

function midpoint(start: Triple, end: Triple): Triple {
  return [
    (start[0] + end[0]) / 2,
    (start[1] + end[1]) / 2,
    (start[2] + end[2]) / 2,
  ];
}

// Model dimensions are in thousandths of a map unit.
function mapUnits([x, y, z]: Triple): Triple {
  return [x / 1000, y / 1000, z / 1000];
}

function workshop() {
  const parts = new Parts();

  function put(
    shape: THREE.BufferGeometry,
    color: Paint,
    position: Triple = [0, 0, 0],
    scale: Scale = 1,
    rotation?: Triple,
    edge = 1,
    fx?: Fx,
  ) {
    const size = typeof scale === "number" ? scale / 1000 : mapUnits(scale);
    parts.add(shape, color, mapUnits(position), size, rotation, fx);

    // Thin the outline on details that sit against a larger surface.
    if (edge === 1) return;
    const hull = parts.list[parts.list.length - 1].attributes.hull.array;
    for (let i = 0; i < hull.length; i++) {
      hull[i] *= edge;
    }
  }

  function block(
    size: Triple,
    position: Triple,
    color: Paint,
    edge = 1,
    rotation?: Triple,
    radius = 0,
  ) {
    const shape = radius ? rbox(...size, radius, 1) : box(...size);
    put(shape, color, position, 1, rotation, edge);
  }

  function beam(
    start: Triple,
    end: Triple,
    radius: number,
    color: Paint,
    edge: number,
    segments = 7,
    top = radius,
  ) {
    const direction = V(...end).sub(V(...start));
    const rotation = new THREE.Quaternion().setFromUnitVectors(
      V(0, 1, 0),
      direction.clone().normalize(),
    );
    const shape = cyl(
      top,
      radius,
      direction.length(),
      segments,
    ).applyQuaternion(rotation);
    put(shape, color, midpoint(start, end), 1, undefined, edge);
  }

  return { parts, put, block, beam };
}

function loft(rows: Triple[][], smooth = false, centered = false) {
  const count = rows[0].length;
  const points = rows.flat();
  const indices: number[] = [];
  for (let i = 0; i < points.length - count; i++) {
    const j = (i + 1) % count ? i + 1 : i + 1 - count;
    indices.push(i, j, i + count, j, j + count, i + count);
  }

  // Separate cap vertices keep the rim sharp even when the sides are smooth.
  for (const end of [0, rows.length - 1]) {
    const row = rows[end];
    const isLast = end !== 0;
    const first = points.length;
    points.push(...row);
    if (centered) {
      const mid = points.length;
      points.push([0, row[0][1], 0]);
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count;
        if (isLast) {
          indices.push(mid, first + i, first + j);
        } else {
          indices.push(mid, first + j, first + i);
        }
      }
    } else {
      for (let i = 1; i < count - 1; i++) {
        const vertex = first + i;
        if (isLast) {
          indices.push(first, vertex, vertex + 1);
        } else {
          indices.push(first, vertex + 1, vertex);
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(points.flat(), 3),
  );
  geometry.setIndex(indices);
  const result = smooth ? geometry : geometry.toNonIndexed();
  result.computeVertexNormals();
  return result;
}

function turned(profile: Profile, segments: number, smooth = false) {
  const phase = PI / segments;
  return loft(
    profile.map(([r, y]) =>
      ringPoints(segments, (angle) => [
        r * sin(angle + phase),
        y,
        r * cos(angle + phase),
      ]),
    ),
    smooth,
  );
}

function prism(path: Point[], depth: number) {
  return loft(
    [-depth / 2, depth / 2].map((z) => path.map<Triple>(([x, y]) => [x, y, z])),
  );
}

function gable(
  halfWidth: number,
  base: number,
  eave: number,
  ridge: number,
  depth: number,
) {
  return prism(
    [
      [-halfWidth, base],
      [halfWidth, base],
      [halfWidth, eave],
      [0, ridge],
      [-halfWidth, eave],
    ],
    depth,
  );
}

function arch(width: number, height: number, depth: number) {
  const r = width / 2;
  return prism(
    [
      [-r, 0],
      [r, 0],
      [r, height - 1.22 * r],
      [0.88 * r, height - 0.74 * r],
      [0.56 * r, height - 0.32 * r],
      [0, height],
      [-0.56 * r, height - 0.32 * r],
      [-0.88 * r, height - 0.74 * r],
      [-r, height - 1.22 * r],
    ],
    depth,
  );
}

export function church() {
  const { parts, put, block, beam } = workshop();
  const brick = "#c55940";
  const stone = "#c7c4b6";
  const trim = "#eee3cb";
  const shade = "#928e80";
  const slate = "#38495b";
  const lead = "#493637";
  const towerZ = 365;

  // Coordinates on a facade, with depth measured out from the wall.
  function wall(x: number, y: number, z: number, angle: number) {
    return (
      shape: THREE.BufferGeometry,
      color: Paint,
      across: number,
      up: number,
      depth: number,
      edge = 0.15,
      glow = 0,
      roll = 0,
    ) =>
      put(
        shape,
        color,
        [
          x + across * cos(angle) + depth * sin(angle),
          y + up,
          z - across * sin(angle) + depth * cos(angle),
        ],
        1,
        [0, angle, roll],
        edge,
        { glow },
      );
  }

  type Wall = ReturnType<typeof wall>;

  function windowAt(place: Wall, width: number, height: number, vent = false) {
    place(arch(width + 20, height + 16, 12), stone, 0, -6, 3);
    place(arch(width + 6, height + 5, 10), lead, 0, -2, 7);
    place(
      arch(width, height, 8),
      vent ? "#23343a" : honey,
      0,
      0,
      10,
      0.1,
      vent ? 0 : 1,
    );
    place(box(width + 24, 10, 19), trim, 0, -6, 6);
    if (vent) {
      for (let i = 0; i < 6; i++) {
        place(
          box(width - (i === 5 ? 10 : 3), 7, 7),
          "#63747a",
          0,
          12 + i * 19,
          15,
        );
      }
    } else {
      place(box(6, height - 3, 6), lead, 0, height / 2, 15);
      place(box(width + 3, 6, 6), lead, 0, height * 0.54, 15);
    }
  }

  function rose(place: Wall) {
    for (const [r, depth, color] of [
      [83, 3, shade],
      [77, 8, trim],
      [64, 12, lead],
    ] as const) {
      place(cyl(r, r, 14, 18).rotateX(PI / 2), color, 0, 0, depth);
    }
    const petal = oval(7, 3).scale(12, 22, 5);
    for (let i = 0; i < 8; i++) {
      const angle = (2 * PI * i) / 8;
      place(
        petal,
        i % 2 ? "#ff8851" : "#ffce62",
        36 * sin(angle),
        36 * cos(angle),
        19,
        0.1,
        1,
        -angle,
      );
    }
    place(cyl(13, 13, 8, 12).rotateX(PI / 2), "#ffdf83", 0, 0, 20, 0.1, 1);
  }

  // Nave and lean-to aisles
  put(gable(165, 0, 416, 538, 850), brick, [0, 0, -120]);
  put(gable(273, 0, 263, 408, 840), "#bb503c", [0, 0, -120]);
  block([562, 44, 854], [0, 22, -120], shade, 0.5);
  for (const side of sides) {
    for (const [x, y, width, height, slope, depth] of [
      [92, 480, 241, 32, 0.64, 837],
      [228, 299, 170, 25, 0.49, 886],
    ]) {
      const rotation: Triple = [0, 0, -side * slope];
      const mid = depth / 2 - 571;
      block([width, height, depth], [side * x, y, mid], slate, 0.8, rotation);
      block(
        [35, 17, depth + 2],
        [
          side *
            (x + (width / 2 - 12) * cos(slope) + (height / 2) * sin(slope)),
          y - (width / 2 - 12) * sin(slope) + (height / 2) * cos(slope),
          mid,
        ],
        snow,
        0.4,
        rotation,
      );
    }
    for (let i = 0; i <= 5; i++) {
      const z = -527 + 163 * i;
      block([42, 241, 34], [side * 276, 120.5, z], stone, 0.45);
      block([52, 65, 44], [side * 277, 32.5, z], shade, 0.3);
      block([51, 16, 42], [side * 277, 239, z], trim, 0.3, [
        0,
        0,
        -side * 0.29,
      ]);
      if (i === 5) continue;
      windowAt(wall(side * 273, 76, z + 81.5, (side * PI) / 2), 69, 133);
      block([9, 30, 47], [side * 165, 371, z + 81.5], lead, 0.16);
    }
    for (const angle of [0, PI]) {
      windowAt(wall(side * 220, 77, angle ? -540 : 300, angle), 54, 133);
    }
    block([34, 360, 32], [side * 149, 180, -544], stone, 0.5);
    windowAt(wall(side * 66, 80, -545, PI), 68, 174);
  }
  rose(wall(0, 375, -545, PI));
  put(cyl(18, 18, 839, 10), snow, [0, 560, -153], 1, [PI / 2, 0, 0], 0.43);

  // Tower masonry and stepped shoulders
  block([302, 865, 302], [0, 432.5, towerZ], brick);
  for (const [y, width, height, color] of [
    [33, 324, 66, shade],
    [283, 327, 15, stone],
    [494, 321, 14, stone],
    [657, 319, 14, stone],
    [857, 328, 23, stone],
    [875, 349, 18, slate],
    [885, 346, 10, snow],
  ] as const) {
    block([width, height, width], [0, y, towerZ], color, 0.54);
  }
  for (const side of sides) {
    for (const t of sides) {
      const post = (width: number, y: number, height: number, color: Paint) =>
        block(
          [width, height, width],
          [142 * side, y, towerZ + 142 * t],
          color,
          0.52,
        );
      post(39, 427, 854, stone);
      post(53, 243, 486, "#bab8ad");
      post(65, 137, 274, stone);
      post(73, 34, 68, shade);
      post(70, 274, 18, trim);
      post(60, 488, 17, trim);
    }
  }
  for (let i = 0; i < 4; i++) {
    const angle = (i * PI) / 2;
    const face = (offsetX: number, y: number) =>
      wall(
        151 * sin(angle) + offsetX * cos(angle),
        y,
        towerZ + 151 * cos(angle) - offsetX * sin(angle),
        angle,
      );
    for (const side of sides) {
      windowAt(face(side * 55, 691), 69, 135, true);
      windowAt(face(side * 54, i === 2 ? 572 : 527), 57, i === 2 ? 60 : 96);
    }
    if (i % 2) {
      const offset = -22 * sin(angle);
      windowAt(face(offset, 335), 65, 107);
      windowAt(face(offset, 98), 69, 133);
    }
  }

  // Scattered brick faces break up the broad courses.
  for (const side of sides) {
    for (const [x, y] of [
      [82, 316],
      [58, 453],
      [77, 464],
      [16, 632],
      [79, 239],
    ]) {
      block(
        [26, 10, 4],
        [x * side, y, 516],
        y % 2 ? "#ae4937" : "#d66b4c",
        0.04,
      );
    }
    for (let j = 0; j < 5; j++) {
      const z = -445 + 163 * j;
      block([4, 10, 31], [side * 273, 219, z - 39], "#d76c4e", 0.04);
      block([4, 10, 23], [side * 273, 230, z - 19], "#a54434", 0.04);
    }
  }
  rose(wall(0, 390, 516, 0));
  const door = wall(0, 26, 516, 0);
  for (const [width, height, depth, color] of [
    [207, 235, 5, shade],
    [193, 226, 11, trim],
    [167, 211, 17, shade],
    [151, 200, 23, stone],
    [132, 188, 29, lead],
  ] as const) {
    door(arch(width, height, 17), color, 0, -depth * 0.08, depth, 0.25);
  }
  door(arch(109, 174, 10), "#ef913d", 0, -3, 36, 0.12, 1);
  door(box(7, 171, 6), lead, 0, 85, 43);
  door(box(112, 9, 7), lead, 0, 111, 43);
  for (const side of sides) {
    door(box(6, 109, 6), lead, side * 39, 55, 43);
  }
  block([224, 20, 90], [0, 10, 543], stone, 0.65);
  block([194, 15, 77], [0, 24, 536], trim, 0.5);
  beam([141, 201, 531], [141, 201, 572], 6, ink, 0.4);
  put(cyl(17, 14, 39, 8), "#ffcf58", [141, 178, 568], 1, undefined, 0.4, {
    glow: 1,
  });
  put(cone(23, 20, 6), ink, [141, 205, 568], 1, undefined, 0.5);
  put(cyl(16, 9, 10, 6), ink, [141, 156, 568], 1, undefined, 0.4);
  for (const side of sides) {
    put(oval(11, 7), "#226857", [side * 207, 60, 470], [77, 60, 75]);
    put(
      oval(11, 6),
      snow,
      [side * 207, 86, 470],
      [72, 41, 70],
      [0, 0, side * 0.13],
      0.35,
    );
  }

  function cross(x: number, y: number, z: number, scale: number) {
    block(
      [15 * scale, 108 * scale, 15 * scale],
      [x, y + 54 * scale, z],
      "#edb54f",
      0.65 * scale,
    );
    block(
      [74 * scale, 15 * scale, 14 * scale],
      [x, y + 72 * scale, z],
      "#edb54f",
      0.6 * scale,
    );
  }
  put(
    turned(
      [
        [159, 887],
        [161, 906],
        [127, 932],
        [15, 1240],
        [9, 1256],
      ],
      8,
    ),
    slate,
    [0, 0, towerZ],
  );
  put(oval(10, 6), "#da9641", [0, 1244, towerZ], 20, undefined, 0.46);
  cross(0, 1242, towerZ, 1);
  for (const side of sides) {
    for (const t of sides) {
      const x = side * 137;
      const z = towerZ + t * 137;
      block([50, 40, 50], [x, 906, z], stone, 0.56);
      put(
        turned(
          [
            [45, 921],
            [38, 935],
            [6, 1010],
          ],
          4,
        ),
        slate,
        [x, 0, z],
        1,
        undefined,
        0.65,
      );
      cross(x, 1004, z, 0.52);
    }
  }
  return parts;
}

export function pagoda() {
  const { parts, put, block } = workshop();
  const granite = "#e8d4b1";
  const light = "#ffedd0";
  const shadow = "#af9475";
  const bronze = "#925730";
  const gold = "#f5af39";
  const stone = (profile: Profile, color: Paint, edge = 0.65) =>
    put(turned(profile, 8), color, undefined, 1, undefined, edge);
  stone(
    [
      [215, 0],
      [226, 15],
      [226, 37],
      [193, 48],
    ],
    granite,
  );
  stone(
    [
      [189, 44],
      [177, 65],
      [177, 104],
      [196, 119],
    ],
    shadow,
  );
  stone(
    [
      [202, 108],
      [221, 121],
      [221, 139],
      [180, 154],
    ],
    light,
  );
  stone(
    [
      [170, 148],
      [170, 170],
      [144, 190],
    ],
    granite,
  );

  // Pointed lotus petals around the waist of the plinth.
  const petal = turned(
    [
      [4, 48],
      [34, 84],
      [29, 110],
    ],
    5,
    true,
  );
  for (let i = 0; i < 16; i++) {
    const angle = (2 * PI * i) / 16;
    put(
      petal,
      granite,
      [172 * sin(angle), 0, 172 * cos(angle)],
      [1, 1, 0.62],
      [0, angle, 0],
      0.2,
    );
  }
  const bell = turned(
    [
      [14, -29],
      [8, -18],
      [4, 13],
    ],
    4,
    true,
  );
  let y = 174;
  for (let i = 0; i < 9; i++) {
    const r = 195 - i * 10;
    const tierHeight = i === 0 ? 130 : 93 - i * 2;
    const eave = y + tierHeight - 34;
    stone(
      [
        [r * 0.652, y - 4],
        [r * 0.652, eave - 19],
        [r * 0.748, eave - 15],
        [r * 0.748, eave + 2],
      ],
      i === 0 ? granite : "#c3a686",
      0.42,
    );
    if (i === 0) {
      block([42, 62, 12], [0, 216, 117], shadow, 0.17);
      block([25, 49, 11], [0, 214, 123], bronze, 0.15);
      for (const side of sides) {
        block([13, 74, 16], [side * 44, 212, 116], light, 0.18);
      }
    }
    // Raised corners give each roof its upswept eaves.
    const roof: [factor: number, offset: number, lift: number][] = [
      [0.73, -9, 0],
      [1, 0, 10],
      [1, 16, 13],
      [0.55, 37, 0],
    ];
    const rows = roof.map(([factor, offset, lift]) =>
      ringPoints(16, (angle, j) => {
        const radius = r * factor * (j % 2 ? cos(PI / 8) : 1);
        return [
          sin(angle + PI / 8) * radius,
          eave + offset + (j % 2 ? 0 : lift),
          cos(angle + PI / 8) * radius,
        ];
      }),
    );
    put(
      loft(rows, false, true),
      (_x, _y, _z, _nx, ny) => {
        if (ny < -0.1) return shadow;
        if (ny < 0.4) return granite;
        return light;
      },
      undefined,
      1,
      undefined,
      0.72,
    );
    const bellOffset = PI / 8 + ((i % 2) * PI) / 4;
    for (let j = 0; j < 4; j++) {
      const angle = (2 * PI * j) / 4 + bellOffset;
      const x = 0.94 * r * sin(angle);
      const z = 0.94 * r * cos(angle);
      put(
        bell,
        (_x, y) => (y * 1000 < eave - 23 ? gold : bronze),
        [x, eave, z],
        1,
        undefined,
        0.28,
        { sway: (_x, y) => Math.max(0, eave / 1000 - y) * 0.24 },
      );
    }
    y += tierHeight;
  }

  // Gilt lotus, ringed staff and twin jewels
  const finial = (profile: Profile, color: Paint, segments = 10) =>
    put(turned(profile, segments, true), color, [0, y, 0], 1, undefined, 0.45, {
      gloss: 0.28,
    });
  finial(
    [
      [50, 0],
      [64, 12],
      [41, 33],
      [59, 50],
      [53, 70],
      [26, 88],
    ],
    gold,
    12,
  );
  const height = 1300 - y;
  finial(
    [
      [25, 78],
      [13, height - 114],
      [6, height - 99],
      [3, height],
    ],
    bronze,
    8,
  );
  for (let i = 0; i < 6; i++) {
    const r = 49 - i * 4;
    const base = 89 + i * 23;
    finial(
      [
        [r - 10, base],
        [r, base + 5],
        [r, base + 11],
        [r - 12, base + 13],
      ],
      gold,
      8,
    );
  }
  for (const t of [37, 81]) {
    put(
      oval(7, 4),
      gold,
      [0, 1300 - t, 0],
      t === 37 ? 14 : 18,
      undefined,
      0.4,
      { gloss: 0.4 },
    );
  }

  function fir(x: number, z: number, scale: number) {
    put(cyl(21, 28, 140, 5), "#765039", [x, 70 * scale, z], scale);
    for (let i = 0; i < 3; i++) {
      const r = 121 - 25 * i;
      const base = 69 + i * 107;
      const rows = [
        [0.91, 12],
        [1, 37],
        [0.95, 60],
        [0.49, 130],
        [0.084, 195],
      ].map(([factor, height], j) =>
        ringPoints(10, (angle, index) => [
          factor * r * sin(angle),
          height + (j === 1 || j === 2 ? (index % 2) * 18 : 0),
          factor * r * cos(angle),
        ]),
      );
      const green = i === 1 ? "#207463" : "#146453";
      put(
        loft(rows, true),
        (_x, y) => (y * 1000 < (base + 58) * scale ? green : snow),
        [x, base * scale, z],
        scale,
        undefined,
        0.69,
      );
    }
    put(
      oval(8, 4),
      snow,
      [x, 17 * scale, z],
      [96 * scale, 17 * scale, 92 * scale],
      undefined,
      0.4,
    );
  }
  fir(-284, -74, 1);
  fir(280, 85, 0.74);
  return parts;
}

export function ranch() {
  const { parts, put, block, beam } = workshop();
  const wood = "#9d5531";
  const dark = "#613c2b";
  const pine = "#e19a59";
  const boards = ["#b5693d", "#c87c4b", "#b97347", "#cd8656"];

  // A low, uneven snow shelf over the pasture.
  const ground: Profile = [
    [0.91, 0],
    [0.992, 19],
    [1, 42],
    [0.979, 61],
    [0.84, 82],
    [0.6, 102],
    [0.25, 110],
  ];
  const terrain = ground.map(([r, y], j) =>
    ringPoints(32, (angle) => {
      const width = r * (1 + 0.023 * sin(5 * angle) + 0.015 * cos(7 * angle));
      return [
        width * 643 * sin(angle),
        y + (j > 2 ? (sin(3 * angle) + cos(5 * angle)) * r * 5 : 0),
        width * 442 * cos(angle),
      ];
    }),
  );
  put(loft(terrain, true, true), (_x, y) => (y < 0.046 ? "#78a451" : snow));

  const hutX = -210;
  const hutZ = -111;
  put(gable(175, 66, 353, 473, 312), wood, [hutX, 0, hutZ]);
  for (const side of sides) {
    for (let i = 0; i < 9; i++) {
      block(
        [38, 271, 12],
        [hutX + (i - 4) * 38, 213, hutZ + side * 155],
        boards[(5 * i + 1) % 4],
        0.16,
      );
      block(
        [12, 263, 33],
        [hutX + side * 174, 209, hutZ + (i - 4) * 34],
        boards[(7 * i + 1) % 4],
        0.16,
      );
    }
    for (const t of sides) {
      block(
        [27, 281, 26],
        [hutX + side * 169, 216, hutZ + t * 151],
        dark,
        0.36,
      );
    }
    block([364, 22, 21], [hutX, 332, hutZ + side * 160], dark, 0.23);
    block([23, 22, 311], [hutX + side * 175, 332, hutZ], dark, 0.23);
    const rotation: Triple = [0, 0, -side * 0.606];
    block(
      [279, 39, 398],
      [hutX + side * 105, 407, hutZ],
      dark,
      0.72,
      rotation,
      9,
    );
  }

  // One continuous snow blanket, rolled over both eaves.
  const slope: Point[] = [
    [0, 540],
    [22, 535],
    [224, 395],
    [239, 378],
    [239, 361],
    [225, 344],
    [210, 343],
    [0, 488],
  ];
  const blanket = [
    ...slope,
    ...slope
      .slice(1, -1)
      .reverse()
      .map<Point>(([x, y]) => [-x, y]),
  ];
  const section = new THREE.Shape(
    blanket.map(([x, y]) => new THREE.Vector2(x, y)),
  );
  const roof = new THREE.ExtrudeGeometry(section, {
    depth: 376,
    bevelSize: 11,
    bevelThickness: 14,
    bevelSegments: 2,
  });
  put(roof, snow, [hutX, 0, hutZ - 188], 1, undefined, 0.88);
  block([53, 140, 56], [hutX - 131, 467, hutZ - 34], "#a34532", 0.65);
  block([69, 21, 72], [hutX - 131, 531, hutZ - 34], dark, 0.5);
  block([76, 20, 78], [hutX - 131, 546, hutZ - 34], snow, 0.55, undefined, 9);

  // Stable door with diagonal brace
  block([115, 204, 23], [hutX - 78, 198, 58], dark, 0.24);
  block([87, 186, 15], [hutX - 78, 193, 70], "#28746a", 0.22);
  for (const y of [124, 263]) {
    block([91, 13, 9], [hutX - 78, y, 81], "#66ae92", 0.15);
  }
  block([14, 158, 10], [hutX - 78, 194, 80], "#66ae92", 0.14, [0, 0, -0.48]);
  put(oval(8, 5), honey, [hutX - 49, 194, 84], 10, undefined, 0.25);
  block([144, 32, 55], [hutX - 78, 107, 92], pine, 0.3);

  function pane(x: number, y: number, z: number, angle: number) {
    function panel(
      width: number,
      height: number,
      depth: number,
      dy: number,
      outward: number,
      color: Paint,
      glow = 0,
    ) {
      put(
        box(width, height, depth),
        color,
        [x + outward * sin(angle), y + dy, z + outward * cos(angle)],
        1,
        [0, angle, 0],
        0.23,
        { glow },
      );
    }
    panel(129, 122, 22, 0, 5, dark);
    panel(105, 98, 15, 0, 13, "#ffb749", 1);
    panel(9, 99, 8, 0, 22, dark);
    panel(107, 9, 8, 0, 22, dark);
    panel(145, 16, 36, -60, 13, pine);
    panel(139, 13, 33, 61, 12, snow);
  }
  pane(hutX + 67, 231, 49, 0);
  pane(hutX, 228, -270, PI);
  for (const side of sides) {
    pane(hutX + side * 179, 222, hutZ, (side * PI) / 2);
  }
  put(cyl(26, 26, 20, 12), dark, [hutX, 391, 48], 1, [PI / 2, 0, 0], 0.35);
  put(cyl(17, 17, 12, 12), honey, [hutX, 391, 57], 1, [PI / 2, 0, 0], 0.18, {
    glow: 1,
  });

  // Swing with splayed trestles and looped ropes
  const swingX = 307;
  const swingZ = -79;
  for (const side of sides) {
    const x = swingX + side * 149;
    for (const t of sides) {
      beam(
        [x + side * 29, 54, swingZ + t * 126],
        [x, 462, swingZ - t * 7],
        21,
        wood,
        0.77,
        8,
        17,
      );
    }
    beam(
      [x + side * 17, 229, swingZ - 79],
      [x + side * 17, 229, swingZ + 79],
      12,
      pine,
      0.55,
    );
    const ropeX = swingX + side * 79;
    beam([ropeX, 182, swingZ + 12], [ropeX, 459, swingZ], 6, "#bc8343", 0.4, 6);
    put(
      cyl(26, 26, 19, 9),
      "#e6b462",
      [ropeX, 456, swingZ],
      1,
      [0, 0, PI / 2],
      0.24,
    );
    put(oval(7, 4), dark, [ropeX, 177, swingZ + 12], 10, undefined, 0.25);
  }
  beam([103, 456, swingZ], [511, 456, swingZ], 23, dark, 0.8, 10);
  block([403, 22, 45], [swingX, 477, swingZ], snow, 0.5, undefined, 10);
  block([206, 25, 89], [swingX, 191, swingZ + 11], pine, 0.66, undefined, 10);

  // Crooked rails with offset posts
  const posts: [x: number, z: number, height: number][] = [
    [-555, 2, 219],
    [-456, 194, 232],
    [-302, 285, 245],
    [-125, 334, 226],
    [234, 305, 227],
    [398, 230, 217],
    [529, 97, 232],
  ];
  posts.forEach(([x, z, y], i) => {
    const dx = 13 * sin(i * 4 + 2);
    beam([x, 24, z], [x + dx, y, z + 9], 24, i % 2 ? dark : wood, 0.68, 7, 21);
    put(oval(8, 4), snow, [x + dx, y, z + 9], [26, 13, 26], undefined, 0.42);
    // Leave an opening between the two fence runs.
    if (i === 0 || i === 4) return;
    const [prevX, prevZ, prevY] = posts[i - 1];
    for (const drop of [32, 94]) {
      const start: Triple = [x + dx, y - drop, z + 18];
      const end: Triple = [
        prevX + 11 * sin(i * 4 - 2),
        prevY - drop,
        prevZ + 18,
      ];
      const length = Math.hypot(start[0] - end[0], start[2] - end[2]);
      block(
        [length + 44, 29, 18],
        midpoint(start, end),
        drop === 32 ? pine : "#c08047",
        0.47,
        [
          0,
          -Math.atan2(start[2] - end[2], start[0] - end[0]),
          Math.atan2(start[1] - end[1], length),
        ],
      );
    }
  });

  // Round bale with wrapped bands and coiled straw end
  const baleX = 61;
  const baleY = 183;
  const baleZ = 181;
  const roll: Triple = [PI / 2, 0, 0];
  put(
    turned(
      [
        [76, -82],
        [90, -67],
        [91, 66],
        [78, 83],
      ],
      16,
      true,
    ),
    "#efa332",
    [baleX, baleY, baleZ],
    1,
    roll,
    0.8,
  );
  const straw = loft(
    Array.from({ length: 29 }, (_, j) => {
      const angle = j * 0.42;
      const r = 8 + j * 2.1;
      return ringPoints(5, (t) => [
        (r + 6 * cos(t)) * cos(angle),
        (r + 6 * cos(t)) * sin(angle),
        -6 * sin(t),
      ]);
    }),
    true,
  );
  for (const side of sides) {
    put(
      cyl(93, 93, 13, 16),
      "#af652f",
      [baleX, baleY, baleZ + side * 45],
      1,
      roll,
      0.3,
    );
    put(
      cyl(73, 73, 7, 16),
      "#ffcb51",
      [baleX, baleY, baleZ + side * 83],
      1,
      roll,
      0.12,
    );
    put(
      straw,
      "#db9330",
      [baleX, baleY, baleZ + side * 87],
      1,
      undefined,
      0.07,
    );
  }
  for (const [x, z] of [
    [-492, -104],
    [-76, 216],
    [466, 120],
    [93, -288],
    [321, 231],
  ]) {
    for (const side of [-1, 0, 1]) {
      put(
        cone(16, 87, 5),
        side ? "#9ab14a" : "#659245",
        [x + side * 17, 105, z + side * 6],
        1,
        [0, 0, -side * 0.5],
        0.28,
      );
    }
  }
  return parts;
}

export function racks() {
  const { parts, put, beam } = workshop();
  const bark = "#905234";
  const cut = "#efac60";
  const rope = "#e3ad60";

  function log(start: Triple, end: Triple, r: number, segments = 8) {
    const axis = V(...end)
      .sub(V(...start))
      .normalize();
    beam(
      start,
      end,
      r,
      (_x, _y, _z, nx, ny, nz) =>
        abs(axis.dot(V(nx, ny, nz))) > 0.98 ? cut : bark,
      0.8,
      segments,
      r * 0.91,
    );
  }
  const postZ = 194;
  const poleZ = postZ + 34;
  for (const side of sides) {
    const z = side * postZ;
    for (const t of [-1, 0, 1]) {
      const x = t * 563;
      log([x + 13 * t, 1, z], [x, 576, z - side * 8], 33);
      put(
        oval(6, 3),
        snow,
        [x, 574, z - side * 8],
        [35, 17, 35],
        undefined,
        0.5,
      );
      put(
        turned(
          [
            [87, 0],
            [90, 18],
            [61, 48],
            [19, 60],
          ],
          7,
          true,
        ),
        snow,
        [x, 0, z],
        [1, 1, 1.09],
        undefined,
        0.72,
      );
      put(
        turned(
          [
            [58, 0],
            [52, 19],
            [17, 36],
          ],
          5,
          true,
        ),
        snow,
        [x + 36, 0, z + side * 59],
        1,
        undefined,
        0.57,
      );
      if (t) {
        log([x, 74, z + side * 7], [x - 140 * t, 147, z + side * 7], 17, 6);
        log([x, 383, z], [x, 70, 0], 19, 6);
        if (side > 0) log([x, 70, -204], [x, 70, 204], 20, 7);
      }
      for (const height of [155, 517]) {
        put(
          cyl(36, 36, 27, 6),
          rope,
          [x, height - 38, z - 5 * side],
          1,
          undefined,
          0.35,
        );
      }
    }
    for (const y of [149, 513]) {
      log([-649, y, side * poleZ], [653, y, side * poleZ], 28, 8);
      const cap: [x: number, radius: number][] = [
        [-645, 8],
        [-631, 22],
        [-447, 25],
        [-191, 19],
        [85, 23],
        [373, 21],
        [628, 24],
        [649, 9],
      ];
      const rows = cap.map(([x, r]) =>
        ringPoints(6, (angle) => [
          x,
          y + 21 + sin(angle) * r * 0.61,
          side * poleZ + cos(angle) * r,
        ]),
      );
      put(loft(rows.reverse(), true), snow, undefined, 1, undefined, 0.59);
    }
  }
  const tailPath: Point[] = [
    [-7, 6],
    [-29, -39],
    [0, -23],
    [29, -39],
    [7, 6],
  ];
  const fork = new THREE.Shape(
    tailPath.map(([x, y]) => new THREE.Vector2(x, y)),
  );
  const tail = new THREE.ExtrudeGeometry(fork, {
    depth: 14,
    bevelEnabled: false,
  }).translate(0, 0, -7);
  const eye = cyl(8, 8, 12, 6).rotateX(PI / 2);
  const fin = prism(
    [
      [-14, 4],
      [13, -19],
      [9, 12],
    ],
    13,
  );
  const tones = ["#ed9637", "#d8842b", "#ffb143", "#df9038"];

  // Each fish flexes about the knot at the upper lip.
  function fish(
    x: number,
    z: number,
    side: Side,
    lean: Side,
    length: number,
    index: number,
    comic: boolean,
  ) {
    const head = 454;
    const tilt = 0.038 * lean;
    const width = comic ? 1.08 : 0.93;
    const fx: Fx = { sway: (_x, y) => Math.max(0, head / 1000 - y) * 0.064 };
    function part(
      shape: THREE.BufferGeometry,
      color: Paint,
      dx: number,
      dy: number,
      dz: number,
      scale: Scale = 1,
      edge = 0.42,
      effects = fx,
    ) {
      put(
        shape,
        color,
        [
          x + cos(tilt) * dx - sin(tilt) * dy,
          head + sin(tilt) * dx + cos(tilt) * dy,
          z + dz,
        ],
        scale,
        [0, 0, tilt],
        edge,
        effects,
      );
    }
    const body: Profile = [
      [9, -length],
      [31, -111],
      [36, -63],
      [32, -30],
      [13, 0],
    ];
    const rows = body.map(([r, offsetY]) =>
      ringPoints(6, (angle) => [
        r * width * sin(angle) + lean * 4 * sin((PI * offsetY) / length),
        offsetY,
        r * 0.66 * cos(angle),
      ]),
    );
    part(
      loft(rows, true),
      (_x, _y, _z, nx) => {
        const facing = nx * lean;
        if (facing > 0.45) return "#ffdb80";
        if (facing < -0.5) return "#b35c23";
        return tones[index % tones.length];
      },
      0,
      0,
      0,
      1,
      0.51,
    );
    part(tail, "#c66629", 0, -length, 0, 1, 0.49);
    part(fin, "#cb7226", 0, comic ? -111 : -85, side * 19, 1, 0.12);
    for (const face of sides) {
      if (comic && face === side) {
        for (const t of sides) {
          part(
            oval(8, 5),
            "#fffbee",
            t * 15,
            -45,
            face * 21,
            [16, 18, 9],
            0.26,
          );
          part(oval(7, 3), "#182d32", t * 13, -46, face * 30, [7, 9, 4], 0.13, {
            ...fx,
            gloss: 0.7,
          });
        }
        part(oval(8, 4), "#ff6b32", 0, -73, face * 25, [14, 17, 5], 0.19);
        part(oval(7, 3), "#542924", 0, -73, face * 29, [8, 12, 3], 0.13);
      } else {
        part(eye, ink, -lean * 12, -39, face * 19, 1, 0.13, {
          ...fx,
          gloss: 0.45,
        });
      }
    }
  }
  for (const side of sides) {
    const z = side * poleZ;
    for (const [i, x] of [-456, -281, -106, 106, 281, 456].entries()) {
      put(cyl(31, 31, 19, 6), rope, [x, 513, z], 1, [0, 0, PI / 2], 0.32);
      for (const t of sides) {
        const fishX = x + t * 40;
        const fishZ = z + 7 * t;
        beam([x, 497, z], [fishX, 449, fishZ], 5, rope, 0.32, 5);
        fish(
          fishX,
          fishZ,
          side,
          t,
          193 + 14 * sin(2 * i + t + side),
          i + (t + 1),
          side === 1 && i === 3 && t === 1,
        );
      }
    }
  }
  return parts;
}

// A wooden arrow for places without a model of their own.
export function signpost() {
  const { parts, put, beam } = workshop();
  const wood = "#9d5531";
  const board = "#f0bd78";
  const grain = "#c98a4b";
  beam([-12, 0, 0], [10, 1010, 0], 47, wood, 0.8, 10, 39);
  put(oval(10, 6), snow, [10, 1012, 0], [60, 32, 60], undefined, 0.5);

  const arrow = (
    y: number,
    tilt: number,
    direction: Side,
    length: number,
    color: Paint,
  ) => {
    const placeOnArrow = (
      shape: THREE.BufferGeometry,
      paint: Paint,
      x: number,
      dy: number,
      z: number,
      edge: number,
    ) =>
      put(
        shape,
        paint,
        [
          direction * x * cos(tilt) - dy * sin(tilt),
          y + direction * x * sin(tilt) + dy * cos(tilt),
          z,
        ],
        1,
        [0, 0, tilt],
        edge,
      );
    const path = [
      [-length * 0.45, -92],
      [length * 0.4, -92],
      [length * 0.62, 0],
      [length * 0.4, 92],
      [-length * 0.45, 92],
    ].map<Point>(([x, dy]) => [direction * x, dy]);
    if (direction < 0) path.reverse();
    placeOnArrow(prism(path, 62), color, 0, 0, 62, 0.8);
    for (const [x, dy, width] of [
      [-0.06, 34, 0.56],
      [0.02, -4, 0.68],
      [-0.1, -42, 0.46],
    ]) {
      placeOnArrow(box(length * width, 17, 8), grain, length * x, dy, 96, 0.08);
    }
    placeOnArrow(
      rbox(length * 0.84, 34, 84, 14, 1),
      snow,
      -length * 0.02,
      101,
      60,
      0.5,
    );
  };
  arrow(800, 0.045, 1, 700, board);
  arrow(545, -0.05, -1, 560, "#e6a55f");
  put(
    turned(
      [
        [176, 0],
        [184, 24],
        [126, 66],
        [36, 88],
      ],
      9,
      true,
    ),
    snow,
    [0, 0, 0],
    [1, 1, 0.82],
    undefined,
    0.6,
  );
  return parts;
}
