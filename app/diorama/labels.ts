import * as THREE from "three";
import type { Geo } from "../../lib/trip";
import { onGlobe } from "./globe";
import { places } from "./landmarks";
import { clamp, lerp, toScene } from "./projection";
import type { Ground } from "./textures";

type Box = { left: number; top: number; right: number; bottom: number };
type Place = { x: number; y: number; z: number };
export type Speech = { text: string; photo?: string };

// A small sign made of plain elements, so that its text stays sharp.
class Sign {
  readonly element = document.createElement("div");
  private readonly note = document.createElement("span");
  private wide = false;
  private size: { width: number; height: number } | null = null;

  constructor(host: HTMLElement, name: string, note: string, kind = "") {
    const title = document.createElement("b");
    title.textContent = name;
    this.note.textContent = note;
    this.element.className = "diorama-pin " + kind;
    this.element.append(title, this.note);
    this.hide();
    host.append(this.element);
  }

  setNote(note: string) {
    this.note.textContent = note;
    this.size = null;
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
  private pins: (Place & { sign: Sign })[] = [];
  private readonly at = new THREE.Vector3();
  private taken: Box[] = [];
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
  land(ground: Ground) {
    this.pins = places.map(({ name, note, lift = 1.2, ...p }) => {
      const { x, z } = toScene(p);
      const sign = new Sign(this.host, name, note);
      return { sign, x, y: ground(x, z) + lift, z };
    });
  }

  setNote(name: string, note: string) {
    this.pins[places.findIndex((p) => p.name === name)]?.sign.setNote(note);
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

  // Keeps a sign inside the screen and clear of the ones already placed.
  private claim(
    spot: { x: number; y: number },
    { width, height }: { width: number; height: number },
  ) {
    const half = width / 2 + 8;
    const x = clamp(spot.x, half, Math.max(half, this.width - half));
    const box = {
      left: x - half + 5,
      right: x + half - 5,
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
    return { x, free };
  }

  overMap(
    camera: THREE.Camera,
    turtle: Place & { size: number; sleep: number },
    overview: number,
    speech: Speech | null,
  ) {
    this.turtle.hide();
    for (const { sign } of this.far) sign.hide();
    this.taken = [];
    const point = new THREE.Vector3(turtle.x, turtle.y + turtle.size, turtle.z);
    if (overview > 0.5) {
      // Leave the turtle itself visible.
      const spot = this.project(point, camera);
      if (spot)
        this.taken.push({
          left: spot.x - 24,
          right: spot.x + 24,
          top: spot.y - 16,
          bottom: spot.y + 52,
        });
    }
    point.y = turtle.y + turtle.size * lerp(1.1, 0.5, turtle.sleep);
    this.say(speech, this.project(point, camera));

    // The end of the road matters most when there is not enough room.
    for (const pin of this.pins.toReversed()) {
      const away = Math.hypot(pin.x - turtle.x, pin.z - turtle.z);
      const near = away > 6.5 ? clamp((34 - away) / 8) : 0;
      const opacity = overview > 0.5 ? 1 : near;
      pin.sign.setWide(overview <= 0.5 && away < 26);
      const spot =
        opacity > 0 &&
        this.project(point.set(pin.x, pin.y + overview, pin.z), camera);
      if (!spot) {
        pin.sign.hide();
        continue;
      }
      const { x, free } = this.claim(spot, pin.sign.measure());
      pin.sign.show(x, spot.y, free ? opacity : 0);
    }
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
    const { x } = this.claim({ x: spot.x, y: spot.y - 8 }, this.bubbleSize);
    bubble.style.transform = `translate(${x.toFixed(1)}px, ${(spot.y - 8).toFixed(1)}px) translate(-50%, -100%)`;
  }

  // others: also point out some places around the world.
  overGlobe(
    camera: THREE.Camera,
    turtle: Geo,
    { self, others }: { self: boolean; others: boolean },
  ) {
    for (const { sign } of this.pins) sign.hide();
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
