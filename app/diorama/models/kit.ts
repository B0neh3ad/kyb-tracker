import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { toon } from "../toon";

// Building blocks for the characters and landmarks. There are no model files:
// everything is assembled from these shapes when the 3D map opens.
export type Triple = [number, number, number];
export type Paint =
  | string
  | ((
      x: number,
      y: number,
      z: number,
      nx: number,
      ny: number,
      nz: number,
    ) => string);
type Amount = number | ((x: number, y: number, z: number) => number);
// gloss: a crisp highlight. glow: shines at night. sway: swings in the wind.
export type Fx = { gloss?: Amount; glow?: Amount; sway?: Amount };

export const V = (...a: number[]) => new THREE.Vector3(...a);
export const ball = new THREE.SphereGeometry(1, 26, 18);
export const small = new THREE.SphereGeometry(1, 12, 9);
export const cyl = (top: number, bottom: number, h: number, n = 14) =>
  new THREE.CylinderGeometry(top, bottom, h, n);
export const cone = (r: number, h: number, n = 12) =>
  new THREE.ConeGeometry(r, h, n);
export const ring = (r: number, thick: number, arc = Math.PI * 2) =>
  new THREE.TorusGeometry(r, thick, 8, 30, arc);
export const tube = (points: THREE.Vector3[], r: number, steps = 10) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, r, 6);
export const box = (x: number, y: number, z: number) =>
  new THREE.BoxGeometry(x, y, z);
export const rbox = (x: number, y: number, z: number, r = 0.05, steps = 3) =>
  new RoundedBoxGeometry(x, y, z, steps, r);
export const lathe = (points: number[][], n = 28) =>
  new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    n,
  );

// A tube with round ends whose thickness follows the radii along its length.
export function taper(
  points: (number[] | THREE.Vector3)[],
  radii: number[],
  steps = 16,
  sides = 8,
) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => (Array.isArray(p) ? V(...p) : p)),
  );
  const { tangents, normals, binormals } = curve.computeFrenetFrames(
    steps,
    false,
  );
  const position: number[] = [],
    index: number[] = [];
  function thickness(t: number) {
    if (radii.length < 2) return radii[0];
    const x = t * (radii.length - 1),
      i = Math.min(radii.length - 2, Math.floor(x)),
      f = x - i;
    return radii[i] + (radii[i + 1] - radii[i]) * f * f * (3 - 2 * f);
  }
  function loop(center: THREE.Vector3, i: number, r: number) {
    for (let side = 0; side < sides; side++) {
      const a = (side / sides) * Math.PI * 2;
      const p = center
        .clone()
        .addScaledVector(normals[i], Math.cos(a) * r)
        .addScaledVector(binormals[i], Math.sin(a) * r);
      position.push(p.x, p.y, p.z);
    }
  }
  const caps = [0.35, 0.72, 0.95];
  const first = curve.getPointAt(0),
    last = curve.getPointAt(1);
  const r0 = thickness(0),
    r1 = thickness(1);
  for (const k of caps)
    loop(
      first.clone().addScaledVector(tangents[0], -r0 * Math.sqrt(1 - k * k)),
      0,
      r0 * k,
    );
  for (let i = 0; i <= steps; i++)
    loop(curve.getPointAt(i / steps), i, thickness(i / steps));
  for (const k of caps.toReversed())
    loop(
      last.clone().addScaledVector(tangents[steps], r1 * Math.sqrt(1 - k * k)),
      steps,
      r1 * k,
    );
  const count = position.length / 3;
  for (let row = 0; row < count - sides; row += sides)
    for (let side = 0; side < sides; side++) {
      const a = row + side,
        b = row + ((side + 1) % sides);
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  const tip = first.addScaledVector(tangents[0], -r0),
    end = last.addScaledVector(tangents[steps], r1);
  position.push(tip.x, tip.y, tip.z, end.x, end.y, end.z);
  for (let side = 0; side < sides; side++) {
    const next = (side + 1) % sides,
      row = count - sides;
    index.push(count, next, side, count + 1, row + side, row + next);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Copies of a part that touch at the same spot share one outline direction, so
// that hard edges keep a closed outline.
function outlineNormals(
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  normal: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
) {
  const { count } = position;
  let extent = 0;
  for (let i = 0; i < count; i++)
    extent = Math.max(
      extent,
      Math.abs(position.getX(i)),
      Math.abs(position.getY(i)),
      Math.abs(position.getZ(i)),
    );
  // Three 17 bit coordinates fit exactly into one number.
  const scale = Math.min(2e4, 65000 / (extent || 1)),
    half = 65536,
    span = 131072;
  const group = new Map<number, number>(),
    of = new Uint32Array(count);
  const sum = new Float32Array(count * 3),
    hull = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const key =
      ((Math.round(position.getX(i) * scale) + half) * span +
        Math.round(position.getY(i) * scale) +
        half) *
        span +
      Math.round(position.getZ(i) * scale) +
      half;
    const id = group.get(key) ?? group.size;
    group.set(key, id);
    of[i] = id;
    sum[id * 3] += normal.getX(i);
    sum[id * 3 + 1] += normal.getY(i);
    sum[id * 3 + 2] += normal.getZ(i);
  }
  for (let i = 0; i < count; i++) {
    const x = sum[of[i] * 3],
      y = sum[of[i] * 3 + 1],
      z = sum[of[i] * 3 + 2];
    const length = Math.hypot(x, y, z) || 1;
    hull[i * 3] = x / length;
    hull[i * 3 + 1] = y / length;
    hull[i * 3 + 2] = z / length;
  }
  return hull;
}

const kept = new Set(["position", "normal", "color", "hull", "fx"]);

// Collects painted shapes into one mesh.
export class Parts {
  list: THREE.BufferGeometry[] = [];
  private merged?: THREE.BufferGeometry;

  // Pass null as the paint to keep the colours a shape already has.
  add(
    shape: THREE.BufferGeometry,
    paint: Paint | null,
    at: Triple = [0, 0, 0],
    size: Triple | number = 1,
    rotation: THREE.EulerTuple = [0, 0, 0],
    fx: Fx = {},
  ) {
    const g = shape.clone();
    const { count } = g.attributes.position;
    if (!g.index) g.setIndex(Array.from({ length: count }, (_, i) => i));
    const scale: Triple = Array.isArray(size) ? size : [size, size, size];
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        V(...at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
        V(...scale),
      ),
    );
    // A mirrored shape is inside out until its triangles turn round.
    if (scale[0] * scale[1] * scale[2] < 0) {
      const { array } = g.index!;
      for (let i = 0; i < array.length; i += 3)
        [array[i + 1], array[i + 2]] = [array[i + 2], array[i + 1]];
    }
    const { position, normal } = g.attributes;
    if (paint || !g.attributes.color) {
      const colors = new Float32Array(count * 3);
      const c = new THREE.Color(typeof paint === "string" ? paint : "#fff");
      for (let i = 0; i < count; i++) {
        if (typeof paint === "function")
          c.set(
            paint(
              position.getX(i),
              position.getY(i),
              position.getZ(i),
              normal.getX(i),
              normal.getY(i),
              normal.getZ(i),
            ),
          );
        c.toArray(colors, i * 3);
      }
      g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    }
    const effects = new Float32Array(count * 3);
    [fx.gloss, fx.glow, fx.sway].forEach((amount, k) => {
      if (!amount) return;
      for (let i = 0; i < count; i++)
        effects[i * 3 + k] =
          typeof amount === "function"
            ? amount(position.getX(i), position.getY(i), position.getZ(i))
            : amount;
    });
    g.setAttribute(
      "hull",
      new THREE.BufferAttribute(outlineNormals(position, normal), 3),
    );
    g.setAttribute("fx", new THREE.BufferAttribute(effects, 3));
    for (const name of Object.keys(g.attributes))
      if (!kept.has(name)) g.deleteAttribute(name);
    g.morphAttributes = {};
    this.list.push(g);
    return this;
  }

  geo() {
    return (this.merged ??= mergeGeometries(this.list));
  }

  // One draw call for the colours and one for the outline, for one model or
  // for many copies. pop: distance at which it rises out of the map.
  mesh(
    outline = 0.014,
    {
      at,
      pop = 0,
      spin = false,
    }: { at?: THREE.Matrix4[]; pop?: number; spin?: boolean } = {},
  ) {
    const group = new THREE.Group();
    for (const o of outline ? [0, outline] : [0]) {
      const material = toon({ outline: o, pop, spin });
      let mesh: THREE.Mesh;
      if (at) {
        const copies = new THREE.InstancedMesh(this.geo(), material, at.length);
        at.forEach((matrix, i) => copies.setMatrixAt(i, matrix));
        mesh = copies;
      } else mesh = new THREE.Mesh(this.geo(), material);
      // The shader moves the vertices, so three.js cannot know the bounds.
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    return group;
  }
}

export const place = (x: number, y: number, z: number, size = 1, yaw = 0) =>
  new THREE.Matrix4().compose(
    V(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw),
    V(size, size, size),
  );
