// All scenes share a 390 × 660 stage. Only the character comes from an asset.
type Pen = CanvasRenderingContext2D;
const { sin, cos, PI } = Math;
const tau = PI * 2;
export const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
export const ink = "#113e3d",
  cream = "#fff8dc",
  orange = "#ff742f";
function rnd(n: number) {
  const r = sin(n * 143.28 + 8.35) * 9685.23;
  return r - Math.floor(r);
}
function grad(c: Pen, y: number, h: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, y, 0, h);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}
type Fill = string | CanvasGradient;
export function box(
  c: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  color: Fill,
  r = 0,
) {
  c.fillStyle = color;
  if (!r) {
    c.fillRect(x, y, w, h);
    return;
  }
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}
export function oval(
  c: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  color: Fill,
) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, tau);
  c.fill();
}
function shape(c: Pen, d: string, color: Fill) {
  c.fillStyle = color;
  c.fill(new Path2D(d));
}
function line(c: Pen, d: string, color: string, w = 2) {
  c.strokeStyle = color;
  c.lineWidth = w;
  c.stroke(new Path2D(d));
}
export function text(
  c: Pen,
  s: string,
  x: number,
  y: number,
  px: number,
  col = ink,
  weight = 800,
  width = 373,
) {
  c.font = weight + " " + px + "px " + font;
  c.fillStyle = col;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(s, x, y, width);
}
let font = "sans-serif";
export function setFont(f: string) {
  font = f;
}
function star(c: Pen, x: number, y: number, r: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  shape(c, "M0 -1 Q0 0 0.78 0 Q0 0 0 1 Q0 0 -0.78 0 Q0 0 0 -1", color);
  c.restore();
}
function group(c: Pen, x: number, y: number, z: number, angle = 0) {
  c.save();
  c.translate(x, y);
  c.scale(z, z);
  c.rotate(angle);
}
export async function character(source: string) {
  const svg = new DOMParser().parseFromString(source, "image/svg+xml");
  const parts = await Promise.all(
    ["rear-leg", "front-leg", "body", "arm", "pole", "head"].map(async (id) => {
      const img = new Image();
      img.src =
        "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="384" height="384"><g stroke="#133d34" stroke-width="4.8" stroke-linejoin="round" stroke-linecap="round">' +
            svg.getElementById(id)!.outerHTML +
            "</g></svg>",
        );
      await img.decode();
      return img;
    }),
  );
  return function turtle(
    c: Pen,
    x: number,
    y: number,
    size: number,
    t: number,
    pose: "walk" | "dive" | "swim" | "stand",
    tilt = 0,
  ) {
    const walking = pose === "walk",
      swim = pose === "swim",
      dive = pose === "dive";
    const k = walking ? sin(t * 11) : 0,
      bob = walking ? -Math.abs(k) * 5 : sin(t * 4) * 1.6;
    group(c, x, y, size / 160, tilt);
    c.translate(-80, -82);
    function part(i: number, x: number, y: number, a: number, dy = 0) {
      c.save();
      c.translate(x, y + dy);
      c.rotate(a);
      c.drawImage(parts[i], -x, -y, 160, 160);
      c.restore();
    }
    part(
      0,
      56,
      112,
      walking
        ? -0.59 + k * 0.64
        : swim
          ? sin(t * 12) * 0.41
          : dive
            ? 0.52
            : -0.23,
      bob + 2,
    );
    part(
      1,
      74,
      115,
      walking
        ? 0.73 - k * 0.76
        : swim
          ? 0.9 + cos(t * 12) * 0.55
          : dive
            ? 1.3
            : 0.35,
      bob + 2,
    );
    part(2, 70, 95, k * 0.04, bob);
    const arm = swim ? -0.35 + 0.6 * cos(t * 5) : dive ? -0.95 : -k * 0.22;
    if (walking) part(4, 135, 103, -0.1 - k * 0.24, bob);
    part(3, 99, 107, arm, bob);
    part(5, 91, 86, 0.04 * sin(t * 4) - tilt * 0.26, bob + 1.7 * sin(t * 5));
    c.restore();
  };
}
export type Turtle = Awaited<ReturnType<typeof character>>;
function clouds(c: Pen, t: number, y: number, color: string) {
  for (let i = 0; i < 9; i++) {
    const z = 0.4 + rnd(i) * 0.85;
    group(
      c,
      ((((i * 213 + t * (4 + (i % 4))) % 620) + 620) % 620) - 130,
      y + rnd(i + 21) * 130,
      z,
    );
    shape(
      c,
      "M-61 0 Q-65 -7 -35 -8 Q-31 -26 -12 -20 C-7 -54 38 -42 33 -15 Q50 -20 58 -6 Q81 -5 79 0Z",
      color,
    );
    box(c, -30, 6, 51, 3, color, 2);
    c.restore();
  }
}
function gulls(c: Pen, t: number, base: number, col: string) {
  for (let i = 0; i < 5; i++) {
    const x = ((t * 15 + i * 27 + 180) % 530) - 65;
    group(c, x, base + sin(i * 3.77) * 26 + sin(i + t * 2) * 6, 1 - i * 0.09);
    const h = 5 + 4 * sin(t * 3 + i);
    line(
      c,
      "M-10 " + -h + " Q-4 " + -h + " 0 0 Q4 " + -h + " 10 " + (-h + 1),
      col,
      2.3,
    );
    c.restore();
  }
}
function sun(c: Pen, x: number, y: number, r: number, col: string) {
  for (let i = 3; i >= 1; i--)
    oval(c, x, y, r + i * 14, r + i * 14, "#fff4b323");
  oval(c, x, y, r, r, col);
}
function pine(c: Pen, x: number, y: number, z: number, color: string) {
  group(c, x, y, z);
  box(c, -2, -15, 4, 15, color);
  shape(
    c,
    "M-20 -9 L-9 -25 H-16 L-6 -40 H-12 L0 -63 L12 -40 H6 L16 -25 H9 L20 -9Z",
    color,
  );
  c.restore();
}
function light(
  c: Pen,
  x: number,
  y: number,
  z: number,
  t: number,
  night: boolean,
) {
  group(c, x, y, z);
  shape(
    c,
    "M-55 3 L-42 -7 L-19 -9 L-9 -17 L18 -15 L38 -6 L46 -6 L59 3Z",
    night ? "#17374e" : "#3c7582",
  );
  if (night) {
    c.save();
    c.globalAlpha = 0.12 + 0.06 * sin(t);
    shape(c, "M0 -65 L-260 -135 L-263 -26 Z", "#ffeeb1");
    c.restore();
  }
  shape(c, "M-14 -12 L-8 -59 L8 -59 L14 -12 Z", "#fff1cf");
  shape(c, "M2 -59 H8 L14 -12 H5Z", "#f4bc91");
  shape(c, "M-11 -34 L-9 -46 H9 L11 -34Z", "#f05637");
  box(c, -12, -60, 24, 4, "#183f4c");
  box(c, -7, -73, 14, 13, "#234752");
  box(c, -5, -71, 10, 10, "#fff792");
  shape(c, "M-11 -73 L0 -83 L11 -73Z", "#e75232");
  box(c, -3, -22, 6, 10, "#274656", 2);
  if (night) sun(c, 0, -66, 4, "#fffcc9");
  c.restore();
}
function stars(c: Pen, t: number, h: number) {
  const opacity = c.globalAlpha;
  for (let i = 0; i < 95; i++) {
    c.globalAlpha = opacity * (0.55 + 0.42 * sin(t * 1.7 + i * 4));
    star(c, rnd(i) * 390, rnd(i + 412) * h, 1 + rnd(i + 91) * 3.1, cream);
  }
  c.globalAlpha = opacity;
}
export function coast(c: Pen, t: number, night = false, h = 317) {
  box(
    c,
    0,
    0,
    390,
    h + 2,
    night
      ? grad(c, 0, h, "#101c42", "#273569", "#69558d", "#fa8f80", "#ffbf76")
      : grad(c, 0, h, "#6dd6ef", "#acedef", "#fff6c2"),
  );
  if (night) stars(c, t, h * 0.8);
  const sx = night ? 74 : 274;
  sun(
    c,
    sx,
    h - (night ? 10 : 53),
    night ? 41 : 48,
    night ? "#fff1bc" : "#fffcd9",
  );
  clouds(c, t, h - 147, night ? "#ffbb9040" : "#ffffffae");
  if (!night) gulls(c, t, h - 93, "#286479");
  shape(
    c,
    `M0 ${h - 35} Q30 ${h - 48} 68 ${h - 25} L132 ${h + 1} H0Z`,
    night ? "#60547d" : "#88c7ba",
  );
  shape(
    c,
    `M0 ${h - 25} Q39 ${h - 26} 85 ${h + 1} H0Z`,
    night ? "#363d62" : "#529e95",
  );
  for (let i = 0; i < 12; i++)
    pine(
      c,
      i * 4,
      h - 19 + i * 0.95,
      0.24 + rnd(i) * 0.18,
      night ? "#363d62" : "#529e95",
    );
  light(c, 337, h, 0.8, t, night);
  box(
    c,
    0,
    h,
    390,
    665 - h,
    night
      ? grad(c, h, 660, "#916992", "#245781", "#0e3154", "#0a223d")
      : grad(c, h, 660, "#32b8c7", "#13aeb9", "#117a9e", "#164871"),
  );
  for (let i = 0; i < 95; i++) {
    const v = rnd(i + 32),
      a = t * (1.4 + v) + i;
    const x = sx + (rnd(i + 11) - 0.5) * (52 + v * 109) + sin(a) * 10;
    const y = h + v * v * 200;
    box(
      c,
      x - 7,
      y,
      5 + 12 * (1 + sin(a)),
      1 + v * 2,
      night ? "#ffce918c" : "#ffffc790",
      2,
    );
  }
  for (let i = 0; i < 80; i++) {
    const x = rnd(127 + i) * 390 + sin(i + t) * 7,
      y = h + rnd(i + 35) * 233;
    box(c, x, y, 4 + rnd(i) * 23, 1.6, "#f0fff54d", 2);
    if (i % 8 === 0) star(c, x, y, 3 + sin(i + t * 3) * 3, cream);
  }
}
export function wave(
  c: Pen,
  t: number,
  y: number,
  col: string,
  stroke: string,
  amp = 5,
) {
  let p = "M-5 " + y;
  for (let i = -5; i <= 400; i += 4)
    p +=
      " L" +
      i +
      " " +
      (y + amp * (sin(i * 0.042 + t * 2) + 0.45 * cos(i * 0.081 - t * 2.5)));
  shape(c, p + " L400 680H-5Z", col);
  line(c, p, stroke, 3);
}
export function pier(c: Pen, y: number, night = false) {
  group(c, 0, y, 1);
  for (const x of [10, 93]) {
    box(c, x - 7, 0, 14, 109, "#703f37");
    box(c, x - 7, 0, 5, 95, "#b36841");
    for (let j = 0; j < 3; j++) box(c, x - 9, 26 + j * 5, 18, 4, "#ffcf82", 2);
  }
  box(c, 0, 3, 121, 15, "#733e35", 3);
  for (let x = -7; x < 120; x += 26) {
    box(c, x, -3, 25, 13, "#c27541", 2);
    box(c, x, -5, 25, 7, "#ffd084", 2);
  }
  if (night) box(c, 0, -5, 122, 23, "#56335a70", 3);
  c.restore();
}
export function splash(c: Pen, t: number, x: number, y: number) {
  if (t < 0 || t > 1.2) return;
  for (let i = 0; i < 55; i++) {
    const a = rnd(i + 36) * 2.5 - 1.25,
      s = 140 + rnd(i + 12) * 325;
    const dy = -s * cos(a) * t + 420 * t * t;
    if (dy > 10) continue;
    group(c, x + s * sin(a) * t * 0.63, y + dy, 1 - t * 0.61, a);
    oval(
      c,
      0,
      0,
      2 + rnd(i) * 5,
      6 + rnd(i) * 10,
      i % 3 ? "#ecffff" : "#93f3f4",
    );
    c.restore();
  }
}
export function bursts(c: Pen, t: number) {
  for (let i = 0; i < 3; i++) {
    const a = (t - i * 0.63) % 2.6;
    if (a < 0 || a > 1.88) continue;
    const x = [70, 312, 209][i],
      y = [207, 144, 82][i];
    c.save();
    c.globalAlpha = clamp(1.6 - a);
    for (let j = 0; j < 23; j++) {
      const d = (tau * j) / 23,
        r = (1 - Math.exp(-3 * a)) * (42 + 13 * (j % 2));
      star(
        c,
        x + cos(d) * r,
        y + sin(d) * r + 17 * a * a,
        4,
        [cream, "#ff9966", "#a4fbea"][j % 3],
      );
    }
    c.restore();
  }
}
function gate(c: Pen) {
  line(
    c,
    "M-64 0L-13 -70L39 0H5M-42 -114L-14 -70L48 -143V0 M48 -142L64 -160M48 -142L75 -143",
    "#41495a",
    11,
  );
  line(c, "M-63 -3L-13 -73L38 -3M-42 -117L-14 -73L47 -145V-5", "#a9b4bb", 5);
}
function tower(c: Pen) {
  box(c, -3, -103, 6, 98, "#b8bbac");
  box(c, -8, -121, 16, 24, "#edebd6", 3);
  box(c, -10, -114, 20, 9, "#467796");
  box(c, -2, -161, 4, 43, "#ef7059");
  box(c, -2, -149, 4, 9, cream);
}
function cow(c: Pen, t: number) {
  for (let i = 0; i < 4; i++) box(c, -27 + i * 14, -16, 6, 18, "#713f30", 3);
  oval(c, -6, -26, 34, 20, "#ae5c32");
  oval(c, 16, -31, 21, 22, "#ce7a46");
  group(c, 27, -34, 1, 0.15 * sin(t * 3));
  oval(c, 0, 0, 18, 18, "#dc9153");
  oval(c, -17, -9, 10, 5, "#944723");
  oval(c, 17, -9, 10, 5, "#944723");
  for (const x of [-7, 7]) oval(c, x, -3, 2, 3, ink);
  oval(c, 0, 8, 13, 8, "#ffce9a");
  for (const x of [-5, 5]) oval(c, x, 7, 1.6, 2, "#693522");
  c.restore();
}
function turbine(c: Pen, t: number) {
  shape(c, "M-4 0L-2 -98H2L4 0Z", "#f2dcc9");
  group(c, 0, -98, 1, t * 0.85);
  for (let i = 0; i < 3; i++) {
    shape(c, "M0 0Q-8 -7 0 -64 L3 -16Z", cream);
    c.rotate(tau / 3);
  }
  oval(c, 0, 0, 4, 4, "#fd8046");
  c.restore();
}
function house(c: Pen) {
  box(c, -32, -34, 64, 34, "#da8652");
  shape(c, "M-40 -32L-21 -56H20L40 -32Z", "#773c44");
  line(c, "M-40 -32L-21 -56H20L40 -32", cream, 5);
  box(c, -8, -22, 13, 22, "#753a38");
  for (const i of [-22, 19]) box(c, i - 6, -24, 12, 12, "#ffea8e");
}
function ridge(
  c: Pen,
  t: number,
  y: number,
  n: number,
  color: string,
  snow = false,
) {
  const shift = t * n * 8;
  for (let i = -1; i <= 5; i++) {
    const x = i * 122 - (shift % 122);
    const h =
      (0.6 + 0.38 * rnd(26 + i + Math.floor(shift / 122))) *
      (n === 1 ? 132 : 88);
    group(c, x, y, 1);
    shape(
      c,
      `M-146 0 L-65 ${-h * 0.56} L-42 ${-h * 0.61} L0 ${-h} L131 0Z`,
      color,
    );
    if (snow)
      shape(
        c,
        `M-42 ${-h * 0.61} L0 ${-h} L45 ${-h * 0.66} L23 ${-h * 0.72} L17 ${-h * 0.66} L0 ${-h * 0.82} L-21 ${-h * 0.66} L-24 ${-h * 0.73}Z`,
        "#fff3f0c4",
      );
    c.restore();
  }
  box(c, 0, y - 1, 390, 670 - y, color);
}
const chapters = [
  ["서울대 정문", "서울을 등지고, 첫걸음."],
  ["하남 → 국수", "강을 따라 도시가 멀어졌다."],
  ["국수 → 단월", "발끝에 쌓이는 겨울."],
  ["단월 → 횡성읍", "드디어, 강원도!"],
  ["횡성읍 → 둔내", "크리스마스에도 한 걸음씩."],
  ["둔내 → 장평", "달빛 아래 고요한 산길."],
  ["장평 → 진부", "하얀 산 너머로 또 하나의 산."],
  ["진부 → 횡계", "바람이 불어오는 쪽으로."],
  ["대관령 정상", "구름 위로 해가 떴다."],
  ["사근진해변", "서울에서 걸어온 아홉 날."],
];
export const storyLength = 26;
export function story(c: Pen, t: number, turtle: Turtle) {
  const i = Math.min(9, Math.floor(t / 2.5)),
    local = t - i * 2.5,
    night = i === 5,
    dawn = i === 8,
    evening = i === 4 || i === 7;
  const col = night || dawn ? cream : ink;
  const sky = night
    ? ["#101833", "#243365", "#58628c"]
    : dawn
      ? ["#373d74", "#d17a86", "#ffd477"]
      : evening
        ? ["#ffa890", "#ffd49c", "#fff1bf"]
        : ["#78cfee", "#cbf2fb", "#fff6cb"];
  if (i === 9) coast(c, t, false, 345);
  else {
    box(c, 0, 0, 390, 440, grad(c, 0, 385, ...sky));
    if (night || dawn) stars(c, t, 316);
    sun(
      c,
      night ? 92 : 282,
      dawn ? 345 - 29 * local : 238,
      night ? 29 : dawn ? 64 : 41,
      night ? "#fffad8" : "#fff4c0",
    );
    clouds(c, t * 1.9, 180, night ? "#8294bf40" : "#fff9e99c");
    if (!night && !dawn) gulls(c, t, 238, "#386174");
    ridge(
      c,
      t,
      383,
      1,
      night ? "#384674" : dawn ? "#9e657c" : evening ? "#bb8680" : "#82b4c4",
      i >= 6,
    );
    ridge(
      c,
      t,
      403,
      2,
      night ? "#202f58" : dawn ? "#6c5472" : evening ? "#986475" : "#548d9c",
      false,
    );
    if (i < 2) {
      for (let j = 0; j < 19; j++) {
        const h = 27 + rnd(j) * 60,
          x = j * 26 - 32 - t * 13;
        box(c, x, 394 - h, 23, h, "#567883");
        for (let k = 0; k < 4; k++)
          box(c, x + 3, 403 - h + k * 7, 10, 1.5, "#cbe5dc");
      }
      group(c, 72 - t * 9, 342, 0.82);
      tower(c);
      c.restore();
      box(c, 0, 389, 390, 85, "#68c8cd");
      for (let j = 0; j < 30; j++)
        box(
          c,
          rnd(j) * 392,
          389 + rnd(j + 21) * 76,
          9 + sin(t * 3 + j) * 6,
          2,
          "#b2edf1",
        );
      for (let j = 0; j < 6; j++) {
        group(c, j * 108 - t * 25, 375, 1);
        line(c, "M0 44V0H108V44 M0 0L27 -30L54 0L81 -30L108 0", "#e15b3a", 5);
        c.restore();
      }
    } else {
      for (let j = 0; j < 31; j++)
        pine(
          c,
          j * 17 - 32 - ((t * 24) % 17),
          418 + sin(j) * 4,
          0.62 + rnd(j) * 0.83,
          night ? "#172c4d" : dawn ? "#493a56" : "#326867",
        );
      box(
        c,
        0,
        411,
        390,
        95,
        night ? "#253b62" : evening ? "#fad6ac" : "#beefef",
      );
    }
    const x = 304 - (local - 1) * 107;
    if (i === 0) {
      group(c, x, 455, 0.98);
      gate(c);
      c.restore();
    }
    if (i === 3 || i === 4 || i === 6) {
      for (let j = -1; j < 9; j++) {
        const u = j * 64 - ((t * 88) % 64);
        box(c, u, 420, 6, 44, "#94573c");
        box(c, u, 425, 65, 6, "#bc7e4b");
        box(c, u, 438, 65, 6, "#bc7e4b");
      }
      group(c, x, 423, 1.12);
      if (i === 3) cow(c, t);
      else house(c);
      c.restore();
    }
    if (i === 7 || dawn) {
      for (let j = 0; j < 3; j++) {
        group(c, x - 217 + j * 117, 395, j === 1 ? 1.1 : 0.63);
        turbine(c, t + j);
        c.restore();
      }
    }
    if (i === 2 || i === 5 || i === 6) {
      for (let j = 0; j < 6; j++)
        pine(
          c,
          j * 120 - 90 - ((t * 80) % 120),
          450,
          1.1 + rnd(j) * 1.7,
          night ? "#0d203a" : "#185251",
        );
    }
    if (i === 4 || i === 6)
      for (let j = 0; j < 75; j++)
        oval(
          c,
          (rnd(j) * 450 + 430 - t * 16) % 430,
          (rnd(j * 13) * 490 + t * 40) % 490,
          2,
          2,
          "#fffdf6c9",
        );
  }
  const sand = i === 9;
  if (sand) wave(c, t, 413, "#8ce2de", "#f9fff1");
  box(c, 0, 450, 390, 150, night ? "#5c7792" : sand ? "#ffdc99" : "#ffefc9");
  box(c, 0, 451, 390, 4, night ? "#a5c3df" : "#fffdef");
  for (let j = 0; j < 35; j++)
    box(
      c,
      ((rnd(j) * 410 + 4100 - t * 123) % 410) - 8,
      459 + rnd(j + 30) * 65,
      5 + rnd(j) * 12,
      3,
      night ? "#273d6266" : "#d5995f70",
      2,
    );
  const stop = sand && local > 1.2;
  const tx = 120 + (sand ? 68 * smooth(local / 1.2) : sin(t * 1.1) * 11);
  oval(c, tx, 479, 46, 7, "#283d4533");
  turtle(c, tx, 422, 134, t, stop ? "stand" : "walk");
  if (stop) {
    group(c, tx + 87, 328, 0.8 + smooth(local * 3) * 0.2, -0.08);
    box(c, -56, -24, 112, 44, cream, 22);
    shape(c, "M-35 10L-47 31L-12 14", cream);
    text(c, "바다다!", 0, 0, 21);
    c.restore();
  }
  box(c, 0, 526, 390, 150, "#113d3b");
  for (let j = 0; j < 10; j++)
    oval(c, j * 50 - ((t * 110) % 50), 531, 36, 13, "#113d3b");
  const day = Math.min(i + 1, 9);
  box(c, 120, 80, 150, 30, night || dawn ? "#ffffff2e" : "#ffffffac", 15);
  text(
    c,
    "12." + (20 + day) + "   /   DAY " + String(day).padStart(2, "0"),
    195,
    96,
    14,
    col,
  );
  text(c, chapters[i][0], 195, 144, 33, col, 900);
  text(c, chapters[i][1], 195, 180, 16, col, 600);
  const p = clamp(t / 22.5);
  line(c, "M32 567H358", "#547875", 3);
  line(c, "M32 567H" + (32 + 326 * p), "#ffad57", 3);
  for (let j = 0; j < 9; j++)
    oval(c, 32 + 40.75 * j, 567, 4, 4, j / 8 <= p ? "#ffb65b" : "#91aca7");
  oval(c, 32 + 326 * p, 567, 7, 7, cream);
  oval(c, 32 + 326 * p, 567, 4, 4, orange);
  text(c, "서울대 정문", 59, 589, 13, cream);
  text(c, "사근진해변", 331, 589, 13, cream);
  text(c, "계획 245.5 km", 195, 589, 13, "#fdc988");
  // A quick horizontal wipe at each cut.
  const a =
    i > 0 && local < 0.16
      ? local / 0.16
      : i < 9 && local > 2.34
        ? (2.5 - local) / 0.16
        : 1;
  if (a < 1) {
    c.save();
    c.globalAlpha = (1 - a) * 0.34;
    box(c, 0, 64, 390, 460, cream);
    c.restore();
  }
}
