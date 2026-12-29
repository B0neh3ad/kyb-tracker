import {
  box,
  bursts,
  clamp,
  coast,
  cream,
  ink,
  smooth,
  oval,
  pier,
  splash,
  text,
  wave,
  type Turtle,
} from "./art";
type Pen = CanvasRenderingContext2D;
const { sin, PI } = Math;
export const flightTime = 0.92;
export function power(t: number) {
  return 1 - Math.abs(((t / 1.24) % 2) - 1);
}
export const landing = (charge: number) => 138 + 234 * charge;
const middle = 277;
export const win = (x: number) => Math.abs(x - middle) <= 32;
export type Landing = { x: number; time: number };
export type Jump = { start: number; x: number };
function ring(c: Pen, y: number, front: boolean) {
  c.save();
  c.translate(middle, y);
  c.scale(1, 0.326);
  for (let j = 0; j < 8; j++) {
    const a = (j * PI) / 4;
    if (front !== j < 4) continue;
    for (const [dy, color] of [
      [12, j % 2 ? "#b35233" : "#c8d4c3"],
      [0, j % 2 ? "#ff6d33" : "#fffee4"],
    ] as const) {
      c.beginPath();
      c.strokeStyle = color;
      c.lineWidth = 18;
      c.arc(0, dy, 42, a, a + PI / 4 + 0.02);
      c.stroke();
    }
  }
  c.restore();
}
function dive(
  c: Pen,
  t: number,
  turtle: Turtle,
  age: number,
  x: number,
  y: number,
) {
  const a = clamp(age / flightTime),
    end = age - flightTime;
  if (end < 0) {
    const px = 69 + (x - 69) * a;
    turtle(
      c,
      px,
      309 + (y - 309) * a - 4 * a * (1 - a) * 133,
      103,
      t,
      "dive",
      1.03 * a,
    );
  } else {
    const appear = clamp((end - 0.22) * 2.5);
    turtle(
      c,
      x,
      y + 65 - 88 * appear + 4 * sin(t * 5),
      107,
      t,
      "swim",
      -0.09 + 0.1 * sin(t * 3),
    );
    wave(c, t, y, "#1593ae", "#d8fffa", 3);
  }
}
export function game(
  c: Pen,
  t: number,
  turtle: Turtle,
  charge: number | null,
  jump: Jump | null,
) {
  const age = jump ? t - jump.start : 0,
    finished = age > flightTime + 0.47;
  const won = !!jump && win(jump.x);
  coast(c, t);
  const y = 411 + sin(t * 3) * 5;
  const hint = finished
    ? won
      ? "거북이도, 우리도, 드디어 동해!"
      : jump!.x < middle
        ? "힘을 조금 더 모아 봐요."
        : "조금 더 일찍 손을 떼 봐요."
    : "튜브 한가운데로 뛰어들어 보세요.";
  text(
    c,
    finished ? (won ? "입수 성공!" : "아깝다!") : "풍덩! 사근진",
    195,
    117,
    39,
    ink,
    900,
  );
  text(c, hint, 195, 157, 16, ink, 650);
  if (finished && won) bursts(c, age - flightTime - 0.47);
  wave(c, t, 381, "#21b1c2", "#9debea", 4);
  pier(c, 355);
  if (!jump) oval(c, 69, 351, 38, 5, "#65352244");
  ring(c, y, false);
  if (jump) {
    dive(c, t, turtle, age, jump.x, y);
  } else {
    turtle(
      c,
      69,
      303 + (charge ?? 0) * 9,
      111,
      t,
      "stand",
      0.04 + (charge ?? 0) * 0.2,
    );
    if (charge !== null) {
      const x = landing(charge);
      for (let j = 1; j <= 14; j++) {
        const f = j / 14;
        oval(
          c,
          69 + (x - 69) * f,
          307 + f * (y - 307) - 4 * f * (1 - f) * 130,
          j === 14 ? 6 : 3,
          j === 14 ? 6 : 3,
          win(x) ? "#11795a" : "#ffffffee",
        );
      }
    }
  }
  ring(c, y, true);
  if (jump) splash(c, age - flightTime, jump.x, y);
  wave(c, t, 447, "#0e839e", "#60d7db", 5);
  wave(c, t + 3, 468, "#104962", "#2fb2c4", 6);
  if (!jump) {
    const x = 52,
      w = 286,
      fill = charge ?? 0;
    text(
      c,
      charge === null
        ? "초록 구간에서 손을 떼세요"
        : win(landing(fill))
          ? "지금!"
          : "점프 힘",
      195,
      505,
      16,
      cream,
      750,
    );
    box(c, x - 4, 525, w + 8, 28, "#0b3545", 14);
    box(c, x, 529, w, 20, "#486e7b", 10);
    box(
      c,
      x + ((middle - 32 - 138) / 234) * w,
      529,
      (w * 64) / 234,
      20,
      "#72e495",
      4,
    );
    if (fill > 0) box(c, x, 534, w * fill, 10, "#ffb44b", 5);
    box(c, x + fill * w - 4, 523, 8, 32, "#fff7dc", 4);
  } else if (finished) {
    text(
      c,
      won ? "12.30   ·   사근진해변" : "초록 구간에서 다시 도전!",
      195,
      522,
      17,
      "#fff1c3",
    );
  }
}
export function creditLength(names: string[]) {
  return !names.length
    ? 6
    : 6.5 + (265 + Math.ceil(names.length / 2) * 42) / 48;
}
export function credits(
  c: Pen,
  t: number,
  turtle: Turtle,
  names: string[],
  sample: boolean,
  hit: Landing,
) {
  // Continue bobbing from the player's landing point. Only the game jumps.
  const fade = smooth(t / 2.1);
  const clock = hit.time + t;
  const h = 317 + 179 * fade;
  if (fade < 1) coast(c, clock, false, h);
  c.save();
  c.globalAlpha = fade;
  coast(c, clock, true, h);
  c.restore();
  const y = 411 + 147 * fade + sin(clock * 3) * 5;
  c.save();
  c.translate(-150 * fade, 0);
  pier(c, 355 + fade * 135, true);
  c.restore();
  c.save();
  c.translate((195 - middle) * fade, 0);
  ring(c, y, false);
  turtle(
    c,
    hit.x + (middle - hit.x) * fade,
    y - 23 + 4 * sin(clock * 5),
    107,
    clock,
    "swim",
    -0.09 + 0.1 * sin(clock * 3),
  );
  c.restore();
  wave(c, clock, y, "#124468", "#d8fffa", 3);
  c.save();
  c.translate((195 - middle) * fade, 0);
  ring(c, y, true);
  c.restore();
  wave(c, clock + 1, y + 30, "#102d51", "#4679a1", 6);
  const end = creditLength(names) - 4.1;
  if (names.length && t >= 1.3 && t < end + 0.5) {
    c.save();
    c.globalAlpha = clamp((t - 1.3) * 1.3) * clamp((end + 0.5 - t) * 1.5);
    text(c, "함께 걸어주신 분들", 195, 120, 28, cream, 900);
    text(
      c,
      sample ? "후원자 크레딧   ·   예시 명단" : "후원해 주셔서 고맙습니다",
      195,
      155,
      14,
      "#ffcb9b",
      700,
    );
    for (const [i, name] of names.entries()) {
      const yy = 425 + Math.floor(i / 2) * 42 - (t - 1.3) * 48;
      if (yy < 175 || yy > 448) continue;
      c.save();
      c.globalAlpha *= clamp((yy - 175) / 45) * clamp((448 - yy) / 46);
      c.shadowColor = "#21244a";
      c.shadowBlur = 6;
      text(
        c,
        name,
        i === names.length - 1 && i % 2 === 0 ? 195 : i % 2 ? 276 : 114,
        yy,
        19,
        "#fff8eb",
        750,
        150,
      );
      c.restore();
    }
    c.restore();
  }
  if (t >= end) {
    c.save();
    c.globalAlpha = clamp((t - end) * 1.4);
    bursts(c, t - end);
    text(c, "덕분에 여기까지", 195, 231, 32, cream, 900);
    text(c, "걸어왔어요.", 195, 274, 32, cream, 900);
    text(
      c,
      "응원해 주신 모든 분들께 감사합니다.",
      195,
      326,
      16,
      "#fff3dc",
      700,
    );
    text(c, "—  KYB  —", 195, 373, 16, "#ffd0a0", 800);
    c.restore();
  }
}
