import * as THREE from "three";
import { cow, dragon, sheep, snowman } from "./models/creatures";
import { place, type Parts } from "./models/kit";
import {
  book,
  bun,
  flag,
  flower,
  gate,
  hanok,
  lighthouse,
  mug,
  rotor,
  tower,
} from "./models/places";
import { church, pagoda, racks, ranch, signpost } from "./models/sights";
import { clamp, depth, random, smoothstep, toScene, width } from "./projection";
import { sights, type Sight } from "./sights";
import type { Ground } from "./textures";
import type { Track } from "./track";
import turbines from "./turbines.json";

// Models face the walker, who comes from the west.
const west = -Math.PI / 2;
const at = (lng: number, lat: number) => toScene({ lat, lng });
const builders = { bun, church, mug, pagoda, racks, ranch, signpost };
const sizes = {
  bun: 2.7,
  church: 3.1,
  mug: 2.9,
  pagoda: 3.3,
  racks: 2.9,
  ranch: 3,
  signpost: 2.5,
};

type Point = { x: number; z: number };
type Landmark = {
  group: THREE.Group;
  x: number;
  z: number;
  // Beyond this distance the shader has shrunk all of it to nothing.
  range: number;
};

export class Landmarks {
  // Where the name of each sight floats.
  readonly signs: (Point & { sight: Sight; y: number })[] = [];
  // The animals and flowers that belong to a sight.
  readonly herds: (Point & { name: string; y: number })[] = [];
  private readonly list: Landmark[] = [];
  private readonly next = random(11);
  private beast?: {
    group: THREE.Group;
    head: THREE.Group;
    end: THREE.Vector3;
  };

  constructor(
    private readonly scene: THREE.Scene,
    private readonly ground: Ground,
    private readonly phone: boolean,
  ) {}

  // Every part takes a moment to compute. The caller can breathe in between.
  *build(track: Track) {
    const road: Point[] = Array.from(
      { length: Math.ceil(track.length / 1.5) },
      (_, i) => track.at(i * 1.5),
    );
    yield* this.raiseSights(track, road);
    this.put(gate(), 126.965, 37.449, 3.1, 0.15, 30, 0.02);
    this.put(hanok(), 127.385, 37.541, 2.7, -0.3);
    yield;
    yield* this.raiseDragon();
    yield;
    // Herds keep off the road and away from the models beside it.
    road.push(...this.signs);
    const cows = this.phone ? 24 : 34;
    this.herd("횡성", cow(), cows, 127.96, 37.482, 7.8, 2.1, 1.9, road);
    yield;
    this.put(book(), 128.375, 37.625, 2.9, 0.1);
    this.herd("봉평", flower(), 26, 128.372, 37.612, 5.5, 1.35, 1.2, road);
    yield;
    const ranch = "대관령 양떼목장";
    this.herd(ranch, sheep(), 15, 128.74, 37.712, 6, 1.7, 1.7, road);
    yield;
    this.put(snowman(), 128.69, 37.625, 3.6, -0.35);
    yield;
    this.put(lighthouse("#e2453c"), 128.985, 37.778, 3.1);
    this.put(lighthouse("#fbfdfc"), 128.975, 37.8, 3.1);
    this.put(flag("#ff7a28"), 128.947, 37.7745, 2.4, 0, 60);
    this.windFarms();
  }

  // The models are far larger than the real things, so most of them step aside
  // to let the turtle pass. They face the walker who comes up the road.
  private *raiseSights(track: Track, road: Point[]) {
    for (const sight of sights) {
      const { model, stands, lift = 1.2 } = sight;
      let spot = toScene(stands ?? sight);
      if (model) {
        const gap = model === "signpost" ? 2.7 : 3.5;
        if (!stands) spot = this.aside(spot, gap, road);
        const from = track.at(Math.max(0, track.near(sight).km - 3));
        const yaw = Math.atan2(from.x - spot.x, from.z - spot.z);
        this.stand(builders[model](), spot, sizes[model], yaw);
        yield;
      }
      const { x, z } = spot;
      this.signs.push({ sight, x, y: this.ground(x, z) + lift, z });
    }
  }

  // A dry spot close to the place and clear of the road. Neighbours keep some
  // distance where that is possible.
  private aside(place: Point, gap: number, road: Point[]) {
    let best = { ...place, cost: Infinity };
    for (let away = 0; away < Math.min(8, best.cost); away += 0.25)
      for (let turn = 0; turn < 24; turn++) {
        const angle = (turn / 24) * Math.PI * 2;
        const x = place.x + Math.cos(angle) * away,
          z = place.z + Math.sin(angle) * away;
        const to = (p: Point) => Math.hypot(p.x - x, p.z - z);
        if (this.ground(x, z) < 0.01 || road.some((p) => to(p) < gap)) continue;
        const room = Math.min(6, ...this.signs.map(to));
        const cost = away + (6 - room) / 2;
        if (room > 3.4 && cost < best.cost) best = { x, z, cost };
      }
    return best;
  }

  private put(
    parts: Parts,
    lng: number,
    lat: number,
    size: number,
    yaw = 0,
    pop?: number,
    outline?: number,
  ) {
    this.stand(parts, at(lng, lat), size, west + yaw, pop, outline);
  }
  private stand(
    parts: Parts,
    { x, z }: Point,
    size: number,
    yaw: number,
    pop = 24,
    outline = 0.016,
  ) {
    const group = parts.mesh(outline, { pop });
    group.position.set(x, this.ground(x, z) - 0.05, z);
    group.scale.setScalar(size);
    group.rotation.y = yaw;
    this.scene.add(group);
    this.list.push({ group, x, z, range: pop });
  }

  // Copies scattered around a place, clear of each other and of the road.
  private herd(
    name: string,
    parts: Parts,
    count: number,
    lng: number,
    lat: number,
    spread: number,
    size: number,
    gap: number,
    road: Point[],
  ) {
    const center = at(lng, lat);
    const spots: Point[] = [];
    const free = (x: number, z: number) =>
      Math.abs(x) < width / 2 - 1 &&
      Math.abs(z) < depth / 2 - 1 &&
      spots.every((p) => Math.hypot(p.x - x, p.z - z) >= size * 0.95) &&
      road.every((p) => Math.hypot(p.x - x, p.z - z) >= gap);
    const copies: THREE.Matrix4[] = [];
    for (let tries = 0; copies.length < count && tries < 900; tries++) {
      const x = center.x + (this.next() - 0.5) * spread * 2,
        z = center.z + (this.next() - 0.5) * spread * 1.5;
      if (!free(x, z)) continue;
      spots.push({ x, z });
      this.herds.push({ name, x, y: this.ground(x, z), z });
      copies.push(
        place(
          x,
          this.ground(x, z) - 0.04,
          z,
          size * (0.8 + this.next() * 0.4),
          this.next() * Math.PI * 2,
        ),
      );
    }
    const pop = 22;
    const group = parts.mesh(0.02, { at: copies, pop });
    this.scene.add(group);
    this.list.push({ group, ...center, range: pop + spread * 1.25 });
  }

  // Turbines stand where the real ones do. The copies are far larger, so only
  // some of them have room.
  private windFarms() {
    const pop = 46,
      size = 1.3,
      yaw = west + 0.35;
    const spots: Point[] = [];
    for (const [lng, lat] of turbines) {
      const { x, z } = at(lng, lat);
      if (Math.abs(x) >= width / 2 || Math.abs(z) >= depth / 2) continue;
      if (spots.every((p) => Math.hypot(p.x - x, p.z - z) >= 1.7))
        spots.push({ x, z });
    }
    this.scene.add(
      tower().mesh(0.012, {
        at: spots.map(({ x, z }) => place(x, this.ground(x, z), z, size, yaw)),
        pop,
      }),
      rotor().mesh(0.009, {
        at: spots.map(({ x, z }) =>
          place(
            x + Math.sin(yaw) * 0.12,
            this.ground(x, z) + size + 0.01,
            z + Math.cos(yaw) * 0.12,
            size,
            yaw,
          ),
        ),
        pop,
        spin: true,
      }),
    );
  }

  // It lies along the ridges and rests its head at 용두리, "dragon's head".
  private *raiseDragon() {
    const ridge = [
      [127.29, 37.645],
      [127.355, 37.6],
      [127.42, 37.59],
      [127.48, 37.615],
      [127.54, 37.585],
      [127.6, 37.575],
      [127.65, 37.6],
      [127.705, 37.585],
      [127.742, 37.566],
    ].map(([lng, lat]): [number, number] => {
      const { x, z } = at(lng, lat);
      return [x, z];
    });
    this.beast = yield* dragon(this.ground, ridge);
    this.scene.add(this.beast.group);
  }

  // away: from 0 to 1 while everything makes room for the mountains.
  update(turtle: Point, overview: number, away: number, clock: number) {
    for (const { group, x, z, range } of this.list) {
      group.visible =
        away < 0.99 &&
        (overview > 0.001 || Math.hypot(x - turtle.x, z - turtle.z) < range);
      // Seen from far above, the outlines are thinner than a pixel.
      group.children[1].visible = overview < 0.5;
    }
    if (!this.beast) return;
    const { group: beast, head, end } = this.beast;
    const far = Math.hypot(turtle.x - end.x, turtle.z - end.z);
    const up = clamp(1 - smoothstep(far, 26, 44) + overview) * (1 - away);
    beast.visible = up > 0.02;
    beast.position.y = (up - 1) * 14 + Math.sin(clock * 0.8) * 0.12;
    // The head follows the turtle.
    head.rotation.set(
      0,
      Math.atan2(turtle.x - head.position.x, turtle.z - head.position.z),
      0,
    );
    head.rotateX(0.32 + Math.sin(clock * 0.9) * 0.05);
  }
}
