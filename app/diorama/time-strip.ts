import { getMoonIllumination, getMoonPosition, getPosition } from "suncalc";
import { clamp } from "./projection";
import { stripColors } from "./sky";

const hour = 3600_000;
const day = 24 * hour;
const kst = 9 * hour;
// The sky is computed once for every ten minutes and stretched from there.
const slice = hour / 6;
// How much sky is painted before the first and after the last moment.
const margin = 30 * hour;

const midnight = (time: number) => Math.floor((time + kst) / day) * day - kst;

type Moon = { at: number; fraction: number; phase: number };
type Options = {
  still: boolean;
  time: () => number;
  seek: (time: number) => void;
  // Metres above the sea and whether snow lies where the turtle is then.
  ground: (time: number) => { metres: number; snowy: boolean };
  marks: () => { at: number }[];
};

// The bar at the bottom: dates to jump to, and a strip of sky that slides past
// the turtle. Its colours, sun, moon and hills are the real ones of each hour.
export class TimeStrip {
  private from = 0;
  private to = 0;
  private now = 0;
  private readonly canvas: HTMLCanvasElement;
  private readonly walker: HTMLImageElement;
  private readonly pen: CanvasRenderingContext2D;
  private readonly sky = document.createElement("canvas");
  private altitude = new Float32Array(1);
  private suns: number[] = [];
  private moons: Moon[] = [];
  private dates: { button: HTMLButtonElement; at: number }[] = [];
  private width = 0;
  private height = 0;
  private hourWidth = 10;
  private font = "";
  private painted = "";
  private held: {
    x: number;
    time: number;
    moved: boolean;
    speed: number;
    lastX: number;
    lastAt: number;
  } | null = null;
  private slide: { x: number; moved: boolean } | null = null;
  // Milliseconds of map time per second after a flick.
  private coast = 0;
  private trip: {
    from: number;
    to: number;
    done: number;
    seconds: number;
  } | null = null;
  private readonly listeners = new AbortController();

  constructor(
    private readonly days: HTMLElement,
    private readonly tape: HTMLElement,
    private readonly options: Options,
  ) {
    this.canvas = tape.querySelector("canvas")!;
    this.walker = tape.querySelector("img")!;
    this.pen = this.canvas.getContext("2d")!;
    this.listen();
  }

  // Sets the first and last moment of the journey and the present.
  setSpan(from: number, to: number, now: number) {
    this.now = now;
    this.painted = "";
    if (
      from !== this.from ||
      to > this.to ||
      midnight(to) !== midnight(this.to)
    ) {
      this.from = from;
      this.to = to;
      this.paintSky();
      this.layDates();
    }
    this.to = to;
    for (const { button, at } of this.dates) {
      button.classList.toggle("later", at > now);
      button.classList.toggle("today", midnight(now) === at);
    }
  }

  private paintSky() {
    const start = this.from - margin;
    const count = Math.ceil((this.to + margin - start) / slice);
    this.sky.width = count;
    this.sky.height = 2;
    const pen = this.sky.getContext("2d")!;
    this.altitude = new Float32Array(count);
    this.suns = [];
    this.moons = [];
    let moons = [-90, -90];
    for (let i = 0; i < count; i++) {
      const at = start + i * slice,
        date = new Date(at);
      const sun = getPosition(date, 37.6, 128).altitude,
        moon = getMoonPosition(date, 37.6, 128).altitude;
      stripColors(sun).forEach((color, row) => {
        pen.fillStyle = color;
        pen.fillRect(i, row, 1, 1);
      });
      // Each stands in the strip where it is highest in the sky.
      const [a, b] = this.altitude.slice(Math.max(0, i - 2), i);
      if (i > 1 && b > a && b >= sun && b > 0) this.suns.push(at - slice);
      if (i > 1 && moons[1] > moons[0] && moons[1] >= moon && moons[1] > 0)
        this.moons.push({ at: at - slice, ...getMoonIllumination(date) });
      this.altitude[i] = sun;
      moons = [moons[1], moon];
    }
  }

  private layDates() {
    this.dates = [];
    this.days.replaceChildren();
    for (let at = midnight(this.from); at < this.to; at += day) {
      const date = new Date(at + kst);
      const button = document.createElement("button");
      const number = document.createElement("span");
      number.textContent = String(date.getUTCDate());
      button.type = "button";
      button.setAttribute(
        "aria-label",
        `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일로`,
      );
      button.append(number);
      // Keep the hour of the day when changing the date.
      button.onclick = () =>
        this.glide(at + ((this.options.time() + kst) % day));
      this.days.append(button);
      this.dates.push({ button, at });
    }
  }

  private seek(time: number) {
    this.options.seek(clamp(time, this.from, this.to));
  }

  stop() {
    this.coast = 0;
    this.trip = null;
  }

  glide(time: number) {
    this.stop();
    const from = this.options.time(),
      to = clamp(time, this.from, this.to);
    const far = Math.abs(to - from);
    if (this.options.still || far < 60_000) this.seek(to);
    else
      this.trip = {
        from,
        to,
        done: 0,
        seconds: clamp(0.45 + far / day / 5, 0.45, 1.5),
      };
  }

  private listen() {
    const { tape, days } = this;
    const { signal } = this.listeners;
    tape.addEventListener(
      "pointerdown",
      (e) => {
        tape.setPointerCapture(e.pointerId);
        this.stop();
        const time = this.options.time();
        this.held = {
          x: e.clientX,
          time,
          moved: false,
          speed: 0,
          lastX: e.clientX,
          lastAt: e.timeStamp,
        };
      },
      { signal },
    );
    tape.addEventListener(
      "pointermove",
      (e) => {
        const { held } = this;
        if (!held) return;
        if (!held.moved && Math.abs(e.clientX - held.x) < 5) return;
        held.moved = true;
        const perPixel = hour / this.hourWidth;
        this.seek(held.time - (e.clientX - held.x) * perPixel);
        const seconds = Math.max(1, e.timeStamp - held.lastAt) / 1000;
        const speed = (-(e.clientX - held.lastX) * perPixel) / seconds;
        held.speed = held.speed * 0.6 + speed * 0.4;
        held.lastX = e.clientX;
        held.lastAt = e.timeStamp;
      },
      { signal },
    );
    tape.addEventListener(
      "pointerup",
      (e) => {
        const { held } = this;
        this.held = null;
        if (!held) return;
        if (!held.moved) {
          const middle = tape.getBoundingClientRect().left + this.width / 2;
          this.glide(
            held.time + ((e.clientX - middle) / this.hourWidth) * hour,
          );
        } else if (!this.options.still && e.timeStamp - held.lastAt < 70)
          this.coast = clamp(held.speed, -60 * hour, 60 * hour);
      },
      { signal },
    );
    tape.addEventListener("pointercancel", () => (this.held = null), {
      signal,
    });
    tape.addEventListener(
      "keydown",
      (e) => {
        const step = {
          ArrowLeft: -hour / 2,
          ArrowDown: -hour / 2,
          ArrowRight: hour / 2,
          ArrowUp: hour / 2,
          PageDown: -day,
          PageUp: day,
          Home: -Infinity,
          End: Infinity,
        }[e.key];
        if (!step) return;
        e.preventDefault();
        this.stop();
        this.seek(this.options.time() + step);
      },
      { signal },
    );
    // Sliding along the dates moves by days.
    days.addEventListener(
      "pointerdown",
      (e) => (this.slide = { x: e.clientX, moved: false }),
      { signal },
    );
    days.addEventListener(
      "pointermove",
      (e) => {
        // The button may have been released outside the window.
        if (!e.buttons) this.slide = null;
        const { slide } = this;
        if (!slide || (!slide.moved && Math.abs(e.clientX - slide.x) < 7))
          return;
        if (!slide.moved) {
          slide.moved = true;
          this.stop();
          days.setPointerCapture(e.pointerId);
        }
        const { left, width } = days.getBoundingClientRect();
        const along = ((e.clientX - left) / width) * this.dates.length;
        this.seek(this.dates[0].at + along * day);
      },
      { signal },
    );
    for (const name of ["pointerup", "pointercancel"])
      window.addEventListener(name, () => (this.slide = null), { signal });
  }

  private altitudeAt(time: number) {
    const i = Math.round((time - this.from + margin) / slice);
    return this.altitude[clamp(i, 0, this.altitude.length - 1)];
  }

  // Height of the ground in the strip, in pixels from its top.
  private level(time: number) {
    const { metres, snowy } = this.options.ground(
      clamp(time, this.from, this.to),
    );
    return { y: this.height - 6 - (metres / 850) * 9, snowy };
  }

  private paint(time: number) {
    const { pen, width, height, hourWidth } = this;
    const half = ((width / 2) * hour) / hourWidth;
    const left = time - half,
      right = time + half;
    const toX = (at: number) => ((at - left) / hour) * hourWidth;
    const inView = (at: number) => at > left - hour && at < right + hour;
    function dot(x: number, y: number, r: number, color: string) {
      pen.fillStyle = color;
      pen.beginPath();
      pen.arc(x, y, r, 0, Math.PI * 2);
      pen.fill();
    }
    pen.setTransform(
      this.canvas.width / width,
      0,
      0,
      this.canvas.height / height,
      0,
      0,
    );
    pen.drawImage(
      this.sky,
      (left - this.from + margin) / slice,
      0,
      (right - left) / slice,
      2,
      0,
      -height * 0.25,
      width,
      height * 1.35,
    );
    this.paintStars(left, right, toX);

    const suns = this.suns.filter(inView),
      moons = this.moons.filter((m) => inView(m.at));
    for (const at of suns) {
      const x = toX(at);
      const glow = pen.createRadialGradient(x, 14, 4, x, 14, 19);
      glow.addColorStop(0, "rgb(255 244 196 / 95%)");
      glow.addColorStop(1, "rgb(255 244 196 / 0%)");
      pen.fillStyle = glow;
      pen.fillRect(x - 20, 0, 40, 34);
      dot(x, 14, 7, "#ffcf4d");
    }
    for (const moon of moons) this.paintMoon(toX(moon.at), moon);

    pen.font = this.font;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillStyle = "rgb(255 255 255 / 92%)";
    // Leave out the hours that the turtle, the sun or the moon would cover.
    const taken = [time, ...suns, ...moons.map((m) => m.at)].map(toX);
    for (let at = midnight(left) + 6 * hour; at < right + hour; at += day / 2) {
      const x = toX(at);
      if (taken.every((other) => Math.abs(other - x) > 25))
        pen.fillText(`${((at + kst) % day) / hour}시`, x, 15);
    }

    // The road as a line of hills, white where snow lies.
    const hills: { x: number; y: number; snowy: boolean }[] = [];
    for (let x = -2; x <= width + 2; x += 2)
      hills.push({ x, ...this.level(left + (x / hourWidth) * hour) });
    pen.fillStyle = "#2f8f68";
    pen.beginPath();
    pen.moveTo(-2, height);
    for (const { x, y } of hills) pen.lineTo(x, y);
    pen.lineTo(width + 2, height);
    pen.fill();
    pen.strokeStyle = "#f7fbfd";
    pen.lineWidth = 3;
    pen.beginPath();
    let drawing = false;
    for (const { x, y, snowy } of hills) {
      if (snowy && drawing) pen.lineTo(x, y + 1);
      else if (snowy) pen.moveTo(x, y + 1);
      drawing = snowy;
    }
    pen.stroke();

    for (const { at } of this.options.marks()) {
      if (at < left || at > right) continue;
      const y = this.level(at).y + 1;
      dot(toX(at), y, 3.9, "#fff");
      dot(toX(at), y, 2.7, "#ff7a28");
    }
    pen.fillStyle = "rgb(255 255 255 / 62%)";
    if (left < this.from) pen.fillRect(0, 0, toX(this.from), height);
    if (right > this.to)
      pen.fillRect(toX(this.to), 0, width - toX(this.to), height);
    pen.fillStyle = "#ff7a28";
    pen.fillRect(toX(this.now) - 1, 0, 2, height);
  }

  private paintStars(left: number, right: number, toX: (at: number) => number) {
    for (let k = Math.floor(left / hour); k <= right / hour; k++)
      for (let j = 0; j < 3; j++) {
        // Fixed to the hour, so that the stars slide with the sky.
        const a = Math.abs(Math.sin(k * 12.9898 + j * 78.233) * 43758.5453) % 1,
          b = Math.abs(Math.sin(k * 39.346 + j * 11.135) * 24634.6345) % 1;
        const at = (k + a) * hour;
        const dark = clamp((-this.altitudeAt(at) - 7) / 8);
        if (!dark) continue;
        this.pen.fillStyle = `rgb(255 255 255 / ${dark * (0.35 + b * 0.5)})`;
        this.pen.fillRect(toX(at), 3 + b * this.height * 0.5, 1.4, 1.4);
      }
  }

  private paintMoon(x: number, { fraction, phase }: Moon) {
    const { pen } = this;
    const r = 7,
      y = 14;
    // The right half is lit while the moon grows and the left one after that.
    const growing = phase < 0.5;
    pen.fillStyle = "#33456f";
    pen.beginPath();
    pen.arc(x, y, r, 0, Math.PI * 2);
    pen.fill();
    pen.fillStyle = "#fff6d8";
    pen.beginPath();
    pen.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !growing);
    pen.ellipse(
      x,
      y,
      Math.abs(1 - 2 * fraction) * r,
      r,
      0,
      Math.PI / 2,
      -Math.PI / 2,
      growing === fraction < 0.5,
    );
    pen.fill();
  }

  // Runs every frame. Moves the time after a flick or a jump, and repaints
  // when something changed. step makes the turtle hop.
  tick(seconds: number, step: number) {
    let time = this.options.time();
    if (this.trip) {
      const { trip } = this;
      trip.done = Math.min(1, trip.done + seconds / trip.seconds);
      const f = trip.done;
      const eased = f < 0.5 ? 4 * f ** 3 : 1 - (2 - 2 * f) ** 3 / 2;
      time = trip.from + (trip.to - trip.from) * eased;
      if (f === 1) this.trip = null;
      this.seek(time);
    } else if (this.coast) {
      time = clamp(time + this.coast * seconds, this.from, this.to);
      this.seek(time);
      this.coast *= Math.exp(-seconds * 3.4);
      const edge = time === this.from || time === this.to;
      if (Math.abs(this.coast) < 0.4 * hour || edge) this.coast = 0;
    }
    if (!this.width) return;
    // A twelfth of a pixel is not worth a repaint.
    const moment = String(Math.round(time / 20_000));
    if (moment !== this.painted) {
      this.painted = moment;
      this.paint(time);
      this.describe(time);
    }
    const lift = this.level(time).y - this.height + 2;
    const hop = Math.abs(Math.sin(step)) * 2.4;
    this.walker.style.transform = `translate(-50%, ${(lift - hop).toFixed(1)}px) rotate(${(Math.sin(step) * 3.5).toFixed(1)}deg)`;
  }

  private describe(time: number) {
    const today = midnight(time),
      date = new Date(time + kst);
    for (const { button, at } of this.dates)
      button.setAttribute("aria-pressed", String(at === today));
    const share = (time - this.from) / (this.to - this.from || 1);
    this.tape.setAttribute("aria-valuenow", String(Math.round(share * 100)));
    this.tape.setAttribute(
      "aria-valuetext",
      `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 ${date.toISOString().slice(11, 16)}`,
    );
  }

  // Notes, snow or the road changed.
  refresh() {
    this.painted = "";
  }

  get busy() {
    return !!(this.held || this.slide || this.trip || this.coast);
  }

  resize() {
    this.width = this.tape.clientWidth;
    this.height = this.tape.clientHeight;
    this.hourWidth = clamp(this.width / 26, 9, 14);
    this.font = "650 11px " + getComputedStyle(this.tape).fontFamily;
    const ratio = Math.min(3, devicePixelRatio);
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.painted = "";
  }

  dispose() {
    this.listeners.abort();
    this.days.replaceChildren();
  }
}
