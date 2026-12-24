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
import { clamp, depth, random, smoothstep, toScene, width } from "./projection";
import type { Ground } from "./textures";
import type { Track } from "./track";
import turbines from "./turbines.json";

// Models face the walker, who comes from the west.
const west = -Math.PI / 2;
const at = (lng: number, lat: number) => toScene({ lat, lng });

// Names on the map, with the reason why the place is worth a look. lift raises
// the name above what stands there.
export const places = [
  { name: "서울대", note: "여기서 출발", lng: 126.948, lat: 37.4663 },
  {
    name: "양서면 신원리",
    note: "여운형이 태어난 동네",
    lng: 127.385,
    lat: 37.541,
    lift: 2.5,
  },
  {
    name: "청운면 용두리",
    note: "용머리라는 뜻",
    lng: 127.742,
    lat: 37.566,
    lift: 9,
  },
  { name: "횡성", note: "사람보다 소가 많은 동네", lng: 127.99, lat: 37.49 },
  { name: "안흥", note: "찐빵", lng: 128.155, lat: 37.425, lift: 2.6 },
  { name: "봉평", note: "이효석의 고향", lng: 128.375, lat: 37.625, lift: 2.4 },
  { name: "대관령", note: "일출 보는 곳", lng: 128.735, lat: 37.7 },
  { name: "안목해변", note: "도착", lng: 128.9454, lat: 37.7736 },
];

type Landmark = {
  group: THREE.Group;
  x: number;
  z: number;
  // Beyond this distance the shader has shrunk all of it to nothing.
  range: number;
};

export class Landmarks {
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
    const road = Array.from({ length: Math.ceil(track.length / 1.5) }, (_, i) =>
      track.at(i * 1.5),
    );
    this.put(gate(), 126.965, 37.449, 3.1, 0.15, 30, 0.02);
    this.put(hanok(), 127.385, 37.541, 2.7, -0.3);
    yield;
    yield* this.raiseDragon();
    yield;
    const cows = this.phone ? 24 : 34;
    this.herd(cow(), cows, 127.985, 37.482, 10.5, 2.1, 1.9, road);
    yield;
    this.put(bun(), 128.155, 37.425, 2.7, 0.2);
    this.put(book(), 128.375, 37.625, 2.9, 0.1);
    this.herd(flower(), 26, 128.372, 37.612, 5.5, 1.35, 1.2, road);
    yield;
    this.herd(sheep(), 15, 128.74, 37.712, 6, 1.7, 1.7, road);
    yield;
    this.put(snowman(), 128.69, 37.625, 3.6, -0.35);
    this.put(mug(), 128.905, 37.742, 3.5, 0.3);
    yield;
    this.put(lighthouse("#e2453c"), 128.985, 37.778, 3.1);
    this.put(lighthouse("#fbfdfc"), 128.975, 37.8, 3.1);
    this.put(flag("#ff7a28"), 128.947, 37.7745, 2.4, 0, 60);
    this.windFarms();
  }

  private put(
    parts: Parts,
    lng: number,
    lat: number,
    size: number,
    yaw = 0,
    pop = 24,
    outline = 0.016,
  ) {
    const { x, z } = at(lng, lat);
    const group = parts.mesh(outline, { pop });
    group.position.set(x, this.ground(x, z) - 0.05, z);
    group.scale.setScalar(size);
    group.rotation.y = west + yaw;
    this.scene.add(group);
    this.list.push({ group, x, z, range: pop });
  }

  // Copies scattered around a place, clear of each other and of the road.
  private herd(
    parts: Parts,
    count: number,
    lng: number,
    lat: number,
    spread: number,
    size: number,
    gap: number,
    road: { x: number; z: number }[],
  ) {
    const center = at(lng, lat);
    const spots: { x: number; z: number }[] = [];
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
    const spots: { x: number; z: number }[] = [];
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

  update(turtle: { x: number; z: number }, overview: number, clock: number) {
    for (const { group, x, z, range } of this.list) {
      group.visible =
        overview > 0.001 || Math.hypot(x - turtle.x, z - turtle.z) < range;
      // Seen from far above, the outlines are thinner than a pixel.
      group.children[1].visible = overview < 0.5;
    }
    if (!this.beast) return;
    const { group: beast, head, end } = this.beast;
    const away = Math.hypot(turtle.x - end.x, turtle.z - end.z);
    const up = clamp(1 - smoothstep(away, 26, 44) + overview);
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
