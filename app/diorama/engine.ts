import * as THREE from "three";
import type { Snow } from "../../lib/snow";
import type { Geo } from "../../lib/trip";
import {
  kmAt,
  reachedAt,
  stopAt,
  timetable,
  type Timetable,
  type Voyage,
} from "../../lib/voyage";
import earthDay from "./assets/earth-day.webp";
import earthNight from "./assets/earth-night.webp";
import koreaDay from "./assets/korea-day.webp";
import koreaNight from "./assets/korea-night.webp";
import lights from "./assets/lights.webp";
import reliefImage from "./assets/relief.webp";
import satellite from "./assets/satellite.webp";
import water from "./assets/water.webp";
import { Rig } from "./camera";
import { Globe } from "./globe";
import { Labels, type Speech } from "./labels";
import { Landmarks } from "./landmarks";
import { turtle as buildTurtle, type Turtle } from "./models/turtle";
import {
  clamp,
  depth,
  lerp,
  smoothstep,
  stretch,
  turn,
  width,
} from "./projection";
import { RouteMap } from "./route-map";
import { shopsAhead, type Shop, type Shops } from "./shops";
import { sights, type Sight } from "./sights";
import { degree, exposure, setSky, type Sky } from "./sky";
import { Stage } from "./stage";
import { Terrain } from "./terrain";
import {
  bitmap,
  noiseTexture,
  picture,
  relief,
  snowAt,
  snowTexture,
  type Ground,
} from "./textures";
import { TimeStrip } from "./time-strip";
import { light } from "./toon";
import towns from "./towns.json";
import { Track } from "./track";

const hour = 3600_000;
const minute = 60_000;
const kst = 9 * hour;
// Some time to look at the sea after the last step.
const epilogue = 2 * hour;
// Follow the turtle, see all of the road, or look at the mountains around.
export type View = "road" | "whole" | "peaks";
const sizes = { road: 4.4, whole: 11, peaks: 1.3 };

export type Note = { id: string; at: number; text: string; photo?: string };
// How many km are left to something, negative once it is passed, and when the
// turtle gets there.
export type Stop = { away: number; at: number };
// What the buttons and the card need to know.
export type Shown = {
  place: string;
  time: number;
  when: "past" | "now" | "last" | "future";
  // Unknown until the map is loaded.
  metres: number | null;
  snow: number | null;
  sun: "day" | "sunrise" | "sunset" | null;
  // Share of the moon that is lit, or null while it is below the horizon.
  moon: number | null;
  view: View;
  playing: boolean;
  space: boolean;
  // The sights along the road, in walking order.
  sights: (Stop & { sight: Sight })[];
  // The one the visitor is looking at.
  visited: Sight | null;
};
type Elements = {
  root: HTMLElement;
  view: HTMLElement;
  pins: HTMLElement;
  bubble: HTMLElement;
  flash: HTMLElement;
  days: HTMLElement;
  tape: HTMLElement;
};
type Options = {
  phone: boolean;
  // Skips flights and other large movements.
  still: boolean;
  voyage: Voyage;
  now: number;
  onShow: (shown: Shown) => void;
  onSight: (name: string) => void;
  onLost: () => void;
};
type Land = {
  scene: THREE.Scene;
  ground: Ground;
  terrain: Terrain;
  landmarks: Landmarks;
  hero: Turtle;
  route: RouteMap;
};
// step runs from 0 far out in space to 1 just above the map.
type Flight = { step: number; way: -1 | 0 | 1; turn: number; tilt: number };

function townAt({ lat, lng }: Geo) {
  const north = lat * 1000,
    east = lng * 1000;
  let best = Infinity,
    name = 0;
  for (const [x, y, index] of towns.spots) {
    const away = ((x - east) * 0.79) ** 2 + (y - north) ** 2;
    if (away < best) [best, name] = [away, index];
  }
  return towns.names[name];
}
// Lets the browser draw and answer taps between two pieces of work.
const breathe = () => new Promise((resolve) => setTimeout(resolve));

export class Engine {
  private readonly canvas = document.createElement("canvas");
  private readonly stage: Stage;
  private readonly labels: Labels;
  private readonly strip: TimeStrip;
  private readonly closing = new AbortController();
  private readonly watcher: ResizeObserver;
  private land: Land | null = null;
  private globe: Globe | null = null;
  private globeLoading: Promise<Globe> | null = null;
  private rig: Rig | null = null;

  private voyage: Voyage;
  private track: Track;
  private table: Timetable;
  private tableAt = 0;
  private clock: { now: number; at: number };
  private notes: Note[] = [];
  private snow: Snow | null = null;

  private time: number;
  // Following the present, until the visitor picks another moment.
  private live = true;
  private playing = false;
  private view: View = "road";
  // Where to look for mountains first.
  private outlook?: number;
  // The sights along the line, and the one the visitor asked to see.
  private road: { sight: Sight; km: number }[] = [];
  private visited: {
    sight: Sight;
    km: number;
    // Where to go back to, or null for the present.
    from: number | null;
    arrived: boolean;
  } | null = null;
  private flight: Flight | null = null;
  private leaving = false;

  private note: Note | null = null;
  private noteFor = 0;
  private heard: number;

  // Values that ease towards their goal.
  private all = 0;
  private aside = 0;
  private size = sizes.road;
  private sleep = 0;
  private walk = 1;
  private face: number | null = null;
  private step = 0;
  private km: number;
  private lag = 0;
  private flash = 0;

  private frame = 0;
  private last = 0;
  private began = 0;
  private idle = 0;
  private shadedAt = 0;
  private shadeWait = 0;
  private told = { at: 0, key: "" };
  private readonly fingers = new Map<number, { x: number; y: number }>();
  private spread = 0;

  constructor(
    private readonly elements: Elements,
    private readonly options: Options,
  ) {
    this.voyage = options.voyage;
    this.track = new Track(this.voyage.line);
    this.lineUp();
    this.clock = { now: options.now, at: performance.now() };
    this.table = timetable(this.voyage, options.now);
    this.time = this.heard = this.now;
    this.km = this.voyage.recorded.at(-1)!.km;
    this.stage = new Stage(this.canvas, options.phone);
    elements.view.append(this.canvas);
    this.labels = new Labels(elements.pins, elements.bubble);
    this.strip = new TimeStrip(elements.days, elements.tape, {
      still: options.still,
      time: () => this.time,
      seek: (time) => this.seek(time),
      ground: (time) => this.groundAt(time),
      marks: () => this.notes,
    });
    this.strip.setSpan(this.table.from, this.end, this.now);
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(elements.root);
    this.resize();
    this.listen();
  }

  private get today() {
    return this.clock.now + performance.now() - this.clock.at;
  }
  // The present stands still once the journey is over.
  private get now() {
    return Math.min(this.today, this.end);
  }
  private get end() {
    return this.table.to + epilogue;
  }
  private get signal() {
    return this.closing.signal;
  }

  // ---- Loading ----

  // Shows the globe first when the visitor flies in, and the map after it.
  async open(fly: boolean) {
    if (fly) {
      await this.loadGlobe();
      this.flight = { step: 0, way: 0, turn: 0, tilt: 0 };
      this.start();
    }
    const land = await this.loadLand();
    this.signal.throwIfAborted();
    this.land = land;
    // Reports may have come or gone while the map was loading.
    land.route.draw(this.stage.renderer, this.track);
    this.rig = new Rig(land.ground);
    this.labels.land(land.ground, land.landmarks);
    this.labels.setQuests(this.notes);
    this.applySnow();
    this.resize();
    if (this.flight) this.flight.way = 1;
    else this.start();
  }

  private loadGlobe() {
    this.globeLoading ??= (async () => {
      const [day, night, near, nearNight] = await Promise.all(
        [earthDay, earthNight, koreaDay, koreaNight].map(({ src }) =>
          bitmap(src, this.signal),
        ),
      );
      const globe = new Globe({
        day: picture(day, true),
        night: picture(night, true),
        koreaDay: picture(near, true),
        koreaNight: picture(nearNight, true),
      });
      await this.stage.prepare(globe.scene, globe.camera);
      this.signal.throwIfAborted();
      return (this.globe = globe);
    })();
    this.globeLoading.catch(() => (this.globeLoading = null));
    return this.globeLoading;
  }

  private async loadLand(): Promise<Land> {
    const { phone } = this.options;
    const { renderer } = this.stage;
    const images = Promise.all(
      [reliefImage, satellite, water, lights].map(({ src }) =>
        bitmap(src, this.signal),
      ),
    );
    // The models do not need the pictures, so build the first ones meanwhile.
    images.catch(() => {});
    await breathe();
    const hero = await this.patiently(buildTurtle());
    await breathe();
    const noise = noiseTexture();
    const [heights, photo, wet, bulbs] = await images;
    const { ground, height, around } = relief(heights);
    await breathe();

    const route = new RouteMap(phone ? 1536 : 2048);
    const textures = {
      height,
      around,
      noise,
      satellite: picture(photo, true),
      water: picture(wet),
      lights: picture(bulbs),
    };
    const terrain = new Terrain(
      { ...textures, route: route.texture, snow: snowTexture(this.snow) },
      phone,
    );
    const scene = new THREE.Scene();
    scene.add(terrain.group, hero.root);
    const landmarks = new Landmarks(scene, ground, phone);
    await breathe();
    await this.patiently(landmarks.build(this.track));
    for (const texture of Object.values(textures)) {
      await breathe();
      this.signal.throwIfAborted();
      renderer.initTexture(texture);
    }
    await this.stage.prepare(scene, new THREE.PerspectiveCamera());
    return { scene, ground, terrain, landmarks, hero, route };
  }

  // Finishes work that pauses now and then, and rests at each pause.
  private async patiently<T>(work: Generator<unknown, T>) {
    for (;;) {
      this.signal.throwIfAborted();
      const { done, value } = work.next();
      if (done) return value;
      await breathe();
    }
  }

  // ---- Data that changes while the map is open ----

  setNow(now: number) {
    this.clock = { now, at: performance.now() };
    // The rest of the timetable starts at the present.
    if (Math.abs(now - this.tableAt) < minute) return;
    this.plan();
  }
  private plan() {
    this.tableAt = this.today;
    this.table = timetable(this.voyage, this.today);
    this.strip.setSpan(this.table.from, this.end, this.now);
    this.time = clamp(this.time, this.table.from, this.end);
  }

  setVoyage(voyage: Voyage) {
    const before = this.voyage.recorded.at(-1)!.km;
    this.voyage = voyage;
    this.track = new Track(voyage.line);
    this.lineUp();
    // Walk over to a new report instead of jumping there. A report that was
    // taken back must not show on the way, so there is no walk backwards.
    const ahead = voyage.recorded.at(-1)!.km - before;
    this.lag = this.live && ahead >= 0 && ahead < 20 ? this.lag - ahead : 0;
    this.plan();
    this.land?.route.draw(this.stage.renderer, this.track);
  }

  // The road can change with every report, so look up the sights again.
  private lineUp() {
    this.road = sights
      .map((sight) => ({ sight, km: this.track.near(sight).km }))
      .sort((a, b) => a.km - b.km);
  }

  setNotes(notes: Note[]) {
    this.notes = notes.toSorted((a, b) => a.at - b.at);
    this.note = this.playing
      ? (this.notes.find((n) => n.id === this.note?.id) ?? null)
      : this.noteNear(this.time);
    this.strip.refresh();
    this.labels.setQuests(this.notes);
  }

  setSnow(snow: Snow | null) {
    this.snow = snow;
    this.applySnow();
  }
  private applySnow() {
    const { land, snow } = this;
    if (!land || !snow) return;
    land.terrain.setSnow(snowTexture(snow));
    this.strip.refresh();
  }

  // ---- What the visitor does ----

  private seek(time: number) {
    this.time = this.heard = clamp(time, this.table.from, this.end);
    this.live = Math.abs(this.time - this.now) < 2 * minute;
    this.playing = false;
    this.note = this.noteNear(this.time);
  }

  play(playing: boolean) {
    this.strip.stop();
    if (playing && this.time >= this.end - 1000) this.seek(this.table.from);
    this.playing = playing;
    if (playing) this.live = false;
    this.visited = null;
  }

  // Pressing the same button again leads back to the road.
  toggle(view: View) {
    this.setView(this.view === view ? "road" : view);
  }
  private setView(view: View) {
    this.view = view;
    this.visited = null;
    this.rig?.reset();
    if (view === "peaks" && this.land)
      this.outlook = this.labels.outlook(this.land.hero.root.position);
  }

  toPresent() {
    this.setView("road");
    this.strip.glide(this.now);
  }

  // Walk over to a sight and look at it, and back again.
  visit(name: string) {
    const place = this.road.find((p) => p.sight.name === name);
    if (!place) return;
    const from = this.visited
      ? this.visited.from
      : this.live
        ? null
        : this.time;
    this.setView("road");
    this.visited = { ...place, from, arrived: false };
    this.strip.glide(reachedAt(this.table, place.km));
  }
  leave() {
    const from = this.visited?.from;
    this.setView("road");
    this.strip.glide(from ?? this.now);
  }

  private stop(km: number): Stop {
    return { away: km - this.km, at: reachedAt(this.table, km) };
  }
  async shops(): Promise<Shops<Shop & Stop>> {
    const { store, food, toilet } = await shopsAhead(this.track, this.km);
    const reach = <T extends Shop | null | undefined>(shop: T) =>
      shop && { ...shop, ...this.stop(shop.km) };
    return { store: reach(store), food: reach(food), toilet: reach(toilet) };
  }

  // Up into space, or down from there.
  async travel() {
    if (this.flight) {
      if (!this.land) return;
      this.setView("road");
      if (this.options.still) this.flight = null;
      else this.flight.way = 1;
      return;
    }
    if (this.leaving) return;
    await this.loadGlobe();
    this.playing = false;
    this.visited = null;
    this.strip.stop();
    this.rig?.reset();
    if (this.options.still) this.flight = { step: 0, way: 0, turn: 0, tilt: 0 };
    else this.leaving = true;
  }

  private listen() {
    const { canvas, signal, fingers } = this;
    // Where a tap began, until it turns out to be a drag.
    let tap: { x: number; y: number } | null = null;
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        canvas.setPointerCapture(e.pointerId);
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        tap = fingers.size === 1 ? { x: e.clientX, y: e.clientY } : null;
        this.spread = 0;
      },
      { signal },
    );
    canvas.addEventListener(
      "pointermove",
      (e) => {
        const before = fingers.get(e.pointerId);
        if (!before) {
          canvas.style.cursor = this.sightAt(e) ? "pointer" : "";
          return;
        }
        const x = e.clientX - before.x,
          y = e.clientY - before.y;
        if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8)
          tap = null;
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (fingers.size === 1 && this.flight) {
          this.flight.turn -= x * 0.32;
          this.flight.tilt = clamp(this.flight.tilt - y * 0.25, -60, 75);
        } else if (fingers.size === 1) this.rig?.drag(x, y);
        else {
          const [a, b] = [...fingers.values()];
          const spread = Math.hypot(a.x - b.x, a.y - b.y);
          if (this.spread) this.rig?.scale(this.spread / spread);
          this.spread = spread;
        }
      },
      { signal },
    );
    canvas.addEventListener(
      "pointerup",
      (e) => {
        const name = tap && this.sightAt(e);
        if (name) this.options.onSight(name);
      },
      { signal },
    );
    for (const name of ["pointerup", "pointercancel"] as const)
      canvas.addEventListener(name, (e) => fingers.delete(e.pointerId), {
        signal,
      });
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.idle = 0;
        this.rig?.scale(Math.exp(e.deltaY * 0.0012));
      },
      { signal, passive: false },
    );
    canvas.addEventListener(
      "webglcontextlost",
      (e) => {
        e.preventDefault();
        // Stops the frames and whatever is still loading.
        cancelAnimationFrame(this.frame);
        this.closing.abort();
        this.options.onLost();
      },
      { signal },
    );
  }

  private sightAt({ offsetX, offsetY }: PointerEvent) {
    if (!this.rig) return;
    return this.labels.sightAt(this.rig.camera, offsetX, offsetY);
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.elements.root;
    this.stage.resize(width, height);
    this.labels.resize(width, height);
    this.rig?.resize(width / height);
    this.strip.resize();
  }

  // ---- Every frame ----

  private start() {
    if (this.frame || this.signal.aborted) return;
    this.began = this.last = performance.now();
    const loop = (at: number) => {
      this.frame = requestAnimationFrame(loop);
      const passed = at - this.last;
      // Nothing much moves while someone just watches, so save the battery.
      const calm = this.idle > 2;
      if (passed < (calm ? 30 : 14)) return;
      this.last = at;
      if (!calm) this.stage.measure(passed);
      this.draw(Math.min(0.05, passed / 1000), (at - this.began) / 1000);
    };
    this.frame = requestAnimationFrame(loop);
  }

  private draw(seconds: number, clock: number) {
    if (this.playing) this.advance(seconds);
    else if (this.live && !this.strip.busy) {
      this.time = this.now;
      this.note = this.noteNear(this.time);
    }
    const { step } = this;
    this.strip.tick(seconds, this.options.still || this.sleep > 0.5 ? 0 : step);

    this.lag *= Math.exp(-seconds * 1.2);
    const km = this.kmAt(this.time) + (this.live ? this.lag : 0);
    const moved = km - this.km;
    this.km = km;
    const at = this.track.at(km);
    this.flash = Math.max(0, this.flash - seconds * 1.9);
    const sky = setSky(this.time, at);
    const { flight, land, rig } = this;
    if (flight) this.drawGlobe(flight, seconds, at, sky);
    else if (land && rig) this.drawMap(land, rig, seconds, clock, moved, sky);
    this.elements.flash.style.opacity = this.flash.toFixed(2);
    this.elements.root.classList.toggle("space", !!flight);

    const still =
      !this.playing && !this.strip.busy && !this.fingers.size && !flight;
    this.idle = still && !this.leaving ? this.idle + seconds : 0;
    this.show(at, sky);
  }

  // At the present the turtle waits where it was last seen.
  private kmAt(time: number) {
    return this.live ? this.voyage.recorded.at(-1)!.km : kmAt(this.table, time);
  }

  private advance(seconds: number) {
    const stop = stopAt(this.table, this.time);
    // Skip through nights, linger at posts and at the sunrise on the pass.
    let speed = stop > 4 * hour ? 4.6 : 1.5;
    if (stop && this.km === this.voyage.summit) speed = 0.1;
    this.noteFor += seconds;
    const reading = this.note && this.noteFor < 1.5;
    if (reading) speed *= 0.12;
    this.time = Math.min(this.end, this.time + seconds * speed * hour);
    const next = this.notes.find((n) => n.at > this.heard && n.at <= this.time);
    if (next && !reading) {
      this.note = next;
      this.noteFor = 0;
      this.heard = next.at;
    } else if (this.noteFor > 2.6) this.note = null;
    if (this.time >= this.end) this.seek(this.end);
  }

  // The latest thing said within about an hour before this moment.
  private noteNear(time: number) {
    const note = this.notes.findLast((n) => n.at <= time);
    return note && time - note.at < 1.1 * hour ? note : null;
  }

  private groundAt(time: number) {
    const live = Math.abs(time - this.now) < 2 * minute;
    const p = this.track.at(live ? this.kmAt(time) : kmAt(this.table, time));
    return {
      metres: this.land
        ? Math.round((this.land.ground(p.x, p.z) / stretch) * 1000)
        : 0,
      snowy: !!this.snow && snowAt(this.snow, p) > 3,
    };
  }

  private drawGlobe(flight: Flight, seconds: number, at: Geo, sky: Sky) {
    const { globe, stage } = this;
    if (!globe) return;
    flight.step = clamp(flight.step + (seconds / 3.6) * flight.way);
    const f = flight.step;
    const eased = f < 0.5 ? 4 * f ** 3 : 1 - (2 - 2 * f) ** 3 / 2;
    const near = smoothstep(f, 0, 0.62);
    if (flight.way === 1) {
      const back = 1 - Math.min(1, seconds * 2.6);
      flight.turn *= back;
      flight.tilt *= back;
    } else if (f === 0 && !this.fingers.size && !this.options.still)
      flight.turn += seconds * 2.4;
    globe.light(at, sky);
    globe.look(
      {
        lat: lerp(at.lat - 24, 37.6, near) - flight.tilt,
        lng: lerp(at.lng - 34, 128.01, near) + flight.turn,
      },
      2.9 * (0.075 / 2.9) ** eased,
      stage.width / stage.height,
      (1 - near) * -0.12,
    );
    stage.light(lerp(1.15, 1.7, near), 0.3, 0.95);
    stage.render(globe.scene, globe.camera, seconds);
    this.labels.overGlobe(globe.camera, at, {
      self: f < 0.9,
      others: flight.way < 1 && f < 0.05,
    });
    if (flight.way !== 1) return;
    // A white flash hides the cut from the globe to the map.
    this.flash = Math.max(this.flash, (f - 0.93) / 0.07);
    if (f < 1) return;
    this.flight = null;
    this.rig?.drop();
  }

  private drawMap(
    land: Land,
    rig: Rig,
    seconds: number,
    clock: number,
    moved: number,
    sky: Sky,
  ) {
    const { stage } = this;
    const { ground, hero, terrain, landmarks } = land;
    const ease = (speed: number) => 1 - Math.exp(-seconds * speed);
    const aspect = stage.width / stage.height;
    const goal = this.view === "whole" ? 1 : 0;
    this.all = lerp(this.all, goal, ease(3.2));
    this.aside = lerp(this.aside, Number(this.view === "peaks"), ease(5));
    this.size = lerp(this.size, sizes[this.view], ease(3.2));

    // The turtle
    const rest = this.rest();
    this.sleep = lerp(this.sleep, rest.asleep ? 1 : 0, ease(6));
    this.walk = lerp(this.walk, rest.walking ? 1 : 0, ease(8));
    this.step += clamp(Math.abs(moved) * 2.3, 0, 0.55);
    if (rest.walking && !this.playing) this.step += seconds * 3.4;
    const { x, z } = this.track.at(this.km);
    const reach = this.size * 0.12;
    const y =
      (ground(x, z) * 2 +
        ground(x + reach, z) +
        ground(x - reach, z) +
        ground(x, z + reach) +
        ground(x, z - reach)) /
      6;
    // Everyone up at dawn turns to watch the sun rise.
    const watching =
      rest.length > 20 * minute && !rest.asleep && sky.morning && sky.sun < 8;
    const sign = this.visiting(landmarks);
    const face = sign
      ? Math.atan2(sign.x - x, sign.z - z)
      : watching && sky.sun > -8
        ? Math.PI - sky.sunAzimuth * degree
        : this.track.heading(this.km);
    this.face ??= face;
    this.face += turn(this.face, face) * ease(7);
    hero.root.position.set(x, y, z);
    hero.root.scale.setScalar(this.size / hero.height);
    hero.root.rotation.y = this.face;
    hero.pose(this.step, this.walk, this.sleep, clock);

    // The camera
    const turtle = { x, y, z, size: this.size };
    let view;
    if (this.leaving) view = rig.leaving();
    else if (this.view === "whole")
      view = rig.overview(stage.width, stage.height);
    else {
      const a = this.track.at(Math.max(0, this.km - 5)),
        b = this.track.at(Math.min(this.track.length, this.km + 9));
      const road = Math.atan2(b.x - a.x, a.z - b.z);
      if (this.view === "peaks") {
        view = rig.among(turtle, this.outlook ?? road, aspect);
        // Look around slowly until the visitor takes over.
        if (!this.options.still && !rig.held) rig.spin(seconds * 0.07);
      } else if (sign) view = rig.beside(turtle, sign, road, aspect);
      else view = rig.behind(turtle, road, sky, aspect);
    }
    const pull = ease(goal === Math.round(this.all) ? 2.8 : 2);
    const follow = this.playing && !goal ? Math.max(pull, 0.12) : pull;
    rig.move(view, pull, follow, !!this.fingers.size && !this.leaving);

    // The light
    light.uTime.value = this.options.still ? 0 : clock;
    light.uTurtle.value.set(x, y, z);
    light.uTurtleSize.value = this.size;
    light.uAll.value = this.all;
    light.uAway.value = this.aside;
    light.uDip.value = this.dip(rig.camera.position, sky);
    this.castShadows(terrain);
    const night = light.uNight.value;
    stage.light(exposure(), lerp(0.12, 0.3, night), lerp(1.5, 1.05, night));
    terrain.update(this.km, rig.distance);
    const beat = this.options.still ? 0 : clock;
    landmarks.update(turtle, this.all, this.aside, beat);
    stage.render(land.scene, rig.camera, seconds);
    this.labels.overMap(
      rig.camera,
      { ...turtle, sleep: this.sleep },
      {
        whole: this.all > 0.5,
        peaks: this.view === "peaks",
        sight: sign?.sight,
      },
      sign ? null : this.speech(),
    );

    if (this.leaving && rig.distance > 400) {
      this.leaving = false;
      this.flight = { step: 1, way: -1, turn: 0, tilt: 0 };
      this.flash = 1;
    }
  }

  // The sign of the sight the visitor asked for, once the turtle is there.
  private visiting({ signs }: Landmarks) {
    const { visited } = this;
    if (!visited) return null;
    if (Math.abs(this.km - visited.km) > 2) {
      // The visitor went on to another moment.
      if (visited.arrived) this.visited = null;
      return null;
    }
    visited.arrived = true;
    const sign = signs.find((s) => s.sight === visited.sight)!;
    const { x, z } = this.track.at(this.km);
    // On the road itself there is nothing to turn to.
    return Math.hypot(sign.x - x, sign.z - z) > 2 ? sign : null;
  }

  // Is the turtle walking, resting or sleeping at the shown moment?
  private rest() {
    const at = this.time;
    const local = new Date(at + kst).getUTCHours();
    const night = local >= 21 || local < 7;
    if (this.live) {
      const since = at - this.voyage.recorded.at(-1)!.at;
      return {
        length: since,
        asleep: night && since > 2 * hour,
        walking: since < 20 * minute,
      };
    }
    const length = stopAt(this.table, at);
    const arrived = at >= this.table.to;
    return {
      length: arrived ? at - this.table.to : length,
      asleep: night && length > 5 * hour,
      walking: !length && !arrived,
    };
  }

  private speech(): Speech | null {
    if (this.sleep > 0.6) return { text: "Zzz" };
    const { note } = this;
    if (!note) return null;
    // The present shows only words, so that the picture does not hide the view.
    return {
      text: note.text,
      photo: this.live ? undefined : note.photo,
    };
  }

  // How far below eye level the land ends in the direction of the sun.
  private dip({ x, y, z }: THREE.Vector3, { sunAzimuth }: Sky) {
    const east = Math.sin(sunAzimuth * degree),
      south = -Math.cos(sunAzimuth * degree);
    const toEdge = (at: number, way: number, size: number) =>
      Math.abs(way) < 1e-6
        ? Infinity
        : (Math.sign(way) * size) / 2 / way - at / way;
    const edge = Math.min(toEdge(x, east, width), toEdge(z, south, depth));
    return clamp(y / Math.max(edge, 1), 0, 0.35) * (1 - this.all);
  }

  // Shadows of mountains move slowly, so they are not drawn for every frame.
  private castShadows(terrain: Terrain) {
    this.shadeWait--;
    const old = Math.abs(this.time - this.shadedAt) > 2.5 * minute;
    if (!old || this.shadeWait > 0) return;
    this.shadedAt = this.time;
    this.shadeWait = this.options.phone ? 6 : 3;
    terrain.castShadows(this.stage.renderer);
  }

  private show(at: Geo, sky: Sky) {
    const clock = performance.now();
    if (clock - this.told.at < 80) return;
    const { live, time, now } = this;
    const report = this.voyage.recorded.at(-1)!.at;
    const fresh = this.today - report < 20 * minute;
    const when = live
      ? fresh
        ? "now"
        : "last"
      : time > now
        ? "future"
        : "past";
    const recent = this.snow && Math.abs(time - this.snow.at) < 12 * hour;
    const shown: Shown = {
      place: townAt(at),
      time: when === "last" ? report : time,
      when,
      metres: this.land && this.groundAt(time).metres,
      snow: recent ? Math.round(snowAt(this.snow!, at)) : null,
      sun:
        sky.sun > 1
          ? "day"
          : sky.sun > -2
            ? sky.morning
              ? "sunrise"
              : "sunset"
            : null,
      moon: sky.moon > 0 ? sky.moonlit : null,
      view: this.view,
      playing: this.playing,
      space: !!this.flight || this.leaving,
      sights: this.road.map(({ sight, km }) => {
        const { away, at } = this.stop(km);
        return { sight, away: Math.round(away * 10) / 10, at };
      }),
      visited: this.visited && this.visited.sight,
    };
    const key = JSON.stringify({
      ...shown,
      time: Math.floor(shown.time / minute),
    });
    if (key === this.told.key) return;
    this.told = { at: clock, key };
    this.options.onShow(shown);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.closing.abort();
    this.watcher.disconnect();
    this.strip.dispose();
    this.labels.dispose();
    for (const scene of [this.land?.scene, this.globe?.scene])
      scene?.traverse((part) => {
        if (!(part instanceof THREE.Mesh || part instanceof THREE.Points))
          return;
        part.geometry.dispose();
        part.material.dispose();
      });
    this.land?.terrain.dispose();
    this.land?.route.dispose();
    this.stage.dispose();
    // A canvas cannot get a second context, so the next visit needs a new one.
    this.canvas.remove();
  }
}
