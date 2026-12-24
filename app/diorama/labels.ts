import * as THREE from "three";
import type { Geo } from "../../lib/trip";
import { onGlobe } from "./globe";
import type { Landmarks } from "./landmarks";
import peaks from "./peaks.json";
import { clamp, lerp, toScene, turn } from "./projection";
import { proofOf, type Sight } from "./sights";
import type { Ground } from "./textures";

type Box = { left: number; top: number; right: number; bottom: number };
type Place = { x: number; y: number; z: number };
export type Speech = { text: string; photo?: string };
type Model = Place & { name: string; size: number };
// rank: the mountain that stands out most comes first.
type Peak = Place & { sign: Sign; seen: boolean; rank: number };

const mountains = peaks as [string, number, number, number][];
// Kilometres. Mountains beyond fade into the haze.
const horizon = 42;

// A small sign made of plain elements, so that its text stays sharp.
class Sign {
  readonly element = document.createElement("div");
  private wide = false;
  private size: { width: number; height: number } | null = null;

  constructor(host: HTMLElement, name: string, note: string, kind = "") {
    const title = document.createElement("b"),
      line = document.createElement("span");
    title.textContent = name;
    line.textContent = note;
    this.element.className = "diorama-pin " + kind;
    this.element.append(title, line);
    this.hide();
    host.append(this.element);
  }

  // The mark of a quest: "!" while it waits, a tick once it is done.
  setQuest(done: boolean) {
    this.element.dataset.quest = done ? "done" : "open";
  }
  setWide(wide: boolean) {
    if (wide === this.wide) return;
    this.wide = wide;
    this.element.classList.toggle("wide", wide);
    this.size = null;
  }
  // Reading sizes is slow, so do it only after the text changed.
  measure() {
    return (this.size ??= {
      width: this.element.offsetWidth,
      height: this.element.offsetHeight,
    });
  }
  show(x: number, y: number, opacity = 1, below = false) {
    this.element.style.opacity = opacity.toFixed(2);
    this.element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, ${below ? 0 : -100}%)`;
  }
  hide() {
    if (this.element.style.opacity !== "0") this.element.style.opacity = "0";
  }
}

export class Labels {
  private readonly turtle: Sign;
  private readonly far: { sign: Sign; at?: Geo; below?: boolean }[];
  private pins: (Place & { sight: Sight; sign: Sign })[] = [];
  // Models and animals, and the signs on the screen. All of them can be tapped.
  private models: Model[] = [];
  private shown: { name: string; box: Box }[] = [];
  // Models within this distance of the turtle are full-size.
  private reach = { x: 0, z: 0, range: 0 };
  private peaks: Peak[] = [];
  private naming = false;
  private readonly lookedFrom = new THREE.Vector3(Infinity);
  private readonly top = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private taken: Box[] = [];
  // The card and the buttons, measured now and then.
  private edges: Box[] = [];
  private edgesAt = -Infinity;
  private ground: Ground = () => 0;
  private width = 1;
  private height = 1;
  private speech = "";
  private bubbleSize = { width: 0, height: 0 };
  private readonly photo: HTMLImageElement;

  constructor(
    private readonly host: HTMLElement,
    private readonly bubble: HTMLElement,
  ) {
    this.photo = bubble.querySelector("img")!;
    this.photo.onerror = () => {
      this.photo.hidden = true;
      this.measureBubble();
    };
    this.turtle = new Sign(host, "김용범", "지금 여기", "me wide");
    const sign = (name: string, note: string, kind: string) =>
      new Sign(host, name, note, "dot wide " + kind);
    this.far = [
      {
        sign: sign("오키나와", "용범이의 남쪽", "below"),
        at: { lat: 26.3, lng: 127.8 },
        below: true,
      },
      { sign: sign("우루과이 앞바다", "땅을 뚫고 나가면 여기", "") },
      {
        sign: sign("샌프란시스코", "안목해변이랑 같은 위도", ""),
        at: { lat: 37.775, lng: -122.42 },
      },
    ];
  }

  // Puts the names on the map once its heights are known.
  land(ground: Ground, { signs, herds }: Landmarks) {
    this.pins = signs.map(({ sight, x, y, z }) => {
      const { name, note, quest } = sight;
      const sign = new Sign(this.host, name, quest ?? note ?? "");
      return { sight, sign, x, y, z };
    });
    this.models = [
      ...signs.map(({ sight: { name, lift = 1.2 }, x, y, z }) => {
        return { name, x, y: y - lift, z, size: Math.max(2, lift) };
      }),
      ...herds.map((p) => ({ ...p, size: 2 })),
    ];
    this.peaks = mountains.map(([name, metres, lng, lat]) => {
      const { x, z } = toScene({ lat, lng });
      const height = metres.toLocaleString("ko-KR") + "m";
      const sign = new Sign(this.host, name, height, "peak");
      return { sign, x, y: ground(x, z), z, seen: false, rank: 0 };
    });
    this.ground = ground;
  }

  // Ticks off the quests that a post tells about.
  setQuests(posts: { text: string }[]) {
    for (const { sight, sign } of this.pins)
      if (sight.quest) sign.setQuest(!!proofOf(sight, posts));
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  // Position on the screen in pixels, or null outside the view.
  private project(p: THREE.Vector3, camera: THREE.Camera) {
    this.at.copy(p).project(camera);
    const { x, y, z } = this.at;
    if (z >= 1 || Math.abs(x) > 1.15 || Math.abs(y) > 1.1) return null;
    return {
      x: ((x + 1) / 2) * this.width,
      y: ((1 - y) / 2) * this.height,
    };
  }

  private measureEdges() {
    const now = performance.now();
    if (now - this.edgesAt < 700) return;
    this.edgesAt = now;
    const parts = this.host.parentElement!.querySelectorAll(
      ".diorama-card, .diorama-side, .diorama-time, .diorama-next, .diorama-now",
    );
    this.edges = Array.from(parts, (e) => e.getBoundingClientRect());
  }

  // Keeps a sign inside the screen and clear of the ones already placed.
  private claim(
    spot: { x: number; y: number },
    { width, height }: { width: number; height: number },
  ) {
    const half = width / 2 + 13;
    const x = clamp(spot.x, half, Math.max(half, this.width - half));
    const box = {
      left: x - half + 10,
      right: x + half - 10,
      top: spot.y - height - 4,
      bottom: spot.y,
    };
    const free = this.taken.every(
      (t) =>
        box.left >= t.right ||
        box.right <= t.left ||
        box.top >= t.bottom ||
        box.bottom <= t.top,
    );
    if (free) this.taken.push(box);
    return { x, box, free };
  }

  overMap(
    camera: THREE.Camera,
    turtle: Place & { size: number; sleep: number },
    view: { whole: boolean; peaks: boolean; sight?: Sight },
    speech: Speech | null,
  ) {
    this.turtle.hide();
    for (const { sign } of this.far) sign.hide();
    this.measureEdges();
    this.taken = [...this.edges];
    this.shown = [];
    const point = new THREE.Vector3(turtle.x, turtle.y, turtle.z);
    const feet = this.project(point, camera);
    point.y += turtle.size;
    const head = this.project(point, camera);
    point.y = turtle.y + turtle.size * lerp(1.1, 0.5, turtle.sleep);
    this.say(speech, this.project(point, camera));
    if (feet && head) {
      // Leave the turtle itself visible.
      const half = (feet.y - head.y) * 0.34;
      this.taken.push({
        left: head.x - half,
        right: head.x + half,
        top: head.y,
        bottom: feet.y,
      });
    }
    this.nameMountains(camera, view.peaks);

    const away = (p: Place) => Math.hypot(p.x - turtle.x, p.z - turtle.z);
    // What is near matters most when there is not enough room. On the whole
    // map it is the end of the road.
    const pins = view.whole
      ? this.pins.toReversed()
      : this.pins.toSorted((a, b) => away(a) - away(b));
    for (const pin of pins) {
      const near = away(pin);
      let opacity = clamp((34 - near) / 8);
      if (view.peaks) opacity = 0;
      else if (view.whole) opacity = Number(!!pin.sight.main);
      // Only the one being looked at.
      else if (view.sight) opacity = Number(pin.sight === view.sight);
      pin.sign.setWide(!view.whole && near < 26);
      const spot =
        opacity > 0 && this.project(point.set(pin.x, pin.y, pin.z), camera);
      if (!spot) {
        pin.sign.hide();
        continue;
      }
      const { x, box, free } = this.claim(spot, pin.sign.measure());
      const room = free || !!view.sight;
      pin.sign.show(x, spot.y, room ? opacity : 0);
      if (room) this.shown.push({ name: pin.sight.name, box });
    }
    const range = view.peaks ? 0 : view.whole ? Infinity : 20;
    this.reach = { x: turtle.x, z: turtle.z, range };
  }

  // The sight whose sign, model or animal is at this spot of the screen.
  sightAt(camera: THREE.Camera, x: number, y: number) {
    const inside = (b: Box) =>
      x > b.left && x < b.right && y > b.top && y < b.bottom;
    const sign = this.shown.find(({ box }) => inside(box));
    if (sign) return sign.name;
    const { reach } = this;
    let name: string | undefined,
      least = 1;
    for (const p of this.models) {
      if (Math.hypot(p.x - reach.x, p.z - reach.z) >= reach.range) continue;
      const foot = this.project(this.top.set(p.x, p.y, p.z), camera);
      const top = this.project(this.top.setY(p.y + p.size), camera);
      if (!foot || !top || foot.y <= top.y) continue;
      // How far it is from the middle to here, 1 at the edge. Models overlap,
      // and the dragon is so large that the closest one is often not meant.
      const tall = foot.y - top.y;
      const off = Math.max(
        Math.abs(x - foot.x) / (tall * 0.55),
        Math.abs(y - (foot.y + top.y) / 2) / (tall / 2),
      );
      if (off < least) [least, name] = [off, p.name];
    }
    return name;
  }

  // The names of the mountains in view, over their tops.
  private nameMountains(camera: THREE.Camera, shown: boolean) {
    if (!shown && !this.naming) return;
    this.naming = shown;
    const moved = camera.position.distanceTo(this.lookedFrom) > 0.4;
    if (shown && moved) this.survey(camera.position);
    let room = this.width < 700 ? 5 : 8;
    for (const { sign, seen, ...top } of this.peaks) {
      const spot =
        shown && seen && room ? this.project(this.top.copy(top), camera) : null;
      // Hills at the feet of the turtle are not worth a name.
      if (!spot || spot.y > this.height * 0.6) {
        sign.hide();
        continue;
      }
      const { x, free } = this.claim(
        { x: spot.x, y: spot.y - 12 },
        sign.measure(),
      );
      if (!free || Math.abs(x - spot.x) > 12) {
        sign.hide();
        continue;
      }
      room--;
      sign.show(x, spot.y - 12);
    }
  }

  // The direction with the most mountains to see, clockwise from north. High
  // ones count for more.
  outlook({ x, y, z }: Place) {
    this.survey(this.top.set(x, y + 2, z));
    const seen = this.peaks
      .filter((p) => p.seen)
      .map((p) => ({ yaw: Math.atan2(p.x - x, z - p.z), worth: 0.05 + p.rank }))
      .map((p, _, all) => {
        const close = all.filter((q) => Math.abs(turn(p.yaw, q.yaw)) < 0.22);
        return { yaw: p.yaw, sum: close.reduce((s, q) => s + q.worth, 0) };
      });
    return seen.sort((a, b) => b.sum - a.sum)[0]?.yaw;
  }

  // Finds the mountains that no ridge hides from this spot.
  private survey(from: THREE.Vector3) {
    this.lookedFrom.copy(from);
    for (const peak of this.peaks) {
      const away = Math.hypot(peak.x - from.x, peak.z - from.z);
      peak.rank = (peak.y - from.y) / (away + 10);
      peak.seen = away > 2 && away < horizon;
      for (let gone = 1; peak.seen && gone < away - 1; gone += 0.4) {
        const f = gone / away;
        const ridge = this.ground(
          lerp(from.x, peak.x, f),
          lerp(from.z, peak.z, f),
        );
        peak.seen = ridge < lerp(from.y, peak.y, f) + 0.1;
      }
    }
    this.peaks.sort((a, b) => b.rank - a.rank);
  }

  private measureBubble() {
    const { offsetWidth: width, offsetHeight: height } = this.bubble;
    this.bubbleSize = { width, height };
  }

  private say(speech: Speech | null, spot: { x: number; y: number } | null) {
    const { bubble } = this;
    bubble.hidden = !speech || !spot;
    if (!speech || !spot) return;
    const key = JSON.stringify(speech);
    if (key !== this.speech) {
      this.speech = key;
      const { photo } = this;
      bubble.querySelector("span")!.textContent = speech.text;
      photo.hidden = !speech.photo;
      if (speech.photo) photo.src = speech.photo;
      else photo.removeAttribute("src");
      this.measureBubble();
    }
    const { x, box, free } = this.claim(
      { x: spot.x, y: spot.y - 8 },
      this.bubbleSize,
    );
    // It shows in any case, so signs have to keep clear.
    if (!free) this.taken.push(box);
    bubble.style.transform = `translate(${x.toFixed(1)}px, ${(spot.y - 8).toFixed(1)}px) translate(-50%, -100%)`;
  }

  // others: also point out some places around the world.
  overGlobe(
    camera: THREE.Camera,
    turtle: Geo,
    { self, others }: { self: boolean; others: boolean },
  ) {
    for (const { sign } of [...this.pins, ...this.peaks]) sign.hide();
    this.shown = [];
    this.reach.range = 0;
    this.bubble.hidden = true;
    const place = (sign: Sign, p: Geo, visible: boolean, below = false) => {
      const at = onGlobe(p, 1.002);
      const front = at.dot(camera.position) > 1.02;
      const spot = visible && front ? this.project(at, camera) : null;
      if (spot) sign.show(spot.x, spot.y + (below ? 10 : -9), 1, below);
      else sign.hide();
    };
    place(this.turtle, turtle, self);
    // The far side of the Earth, straight through its middle.
    const through = { lat: -turtle.lat, lng: turtle.lng - 180 };
    for (const { sign, at = through, below } of this.far)
      place(sign, at, others, below);
  }

  dispose() {
    this.photo.onerror = null;
    this.host.replaceChildren();
  }
}
