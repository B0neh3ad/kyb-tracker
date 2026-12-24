import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { depth, stretch, width } from "./projection";
import {
  shadowMaterial,
  skyMaterial,
  terrainMaterial,
  wallMaterial,
  type Maps,
} from "./shaders";

// The land is laid out in square pieces, so that the ones out of view cost
// nothing. All of them share one flat grid that the shader lifts.
const across = 16,
  down = 6;
const floor = -4.6;

export class Terrain {
  readonly group = new THREE.Group();
  private readonly land: THREE.ShaderMaterial;
  private readonly sides: THREE.ShaderMaterial;
  private readonly shadow: THREE.WebGLRenderTarget;
  private readonly caster: FullScreenQuad;

  constructor(maps: Omit<Maps, "shadow">, phone: boolean) {
    this.shadow = new THREE.WebGLRenderTarget(
      phone ? 1024 : 1536,
      phone ? 382 : 574,
      { depthBuffer: false },
    );
    this.caster = new FullScreenQuad(shadowMaterial(maps.height));

    const cells = phone ? 45 : 68;
    const grid = new THREE.Vector2(across * cells, down * cells);
    this.land = terrainMaterial({ ...maps, shadow: this.shadow.texture }, grid);
    const piece = new THREE.PlaneGeometry(
      width / across,
      depth / down,
      cells,
      cells,
    ).rotateX(-Math.PI / 2);
    // The highest peak is about 1.6 km above the sea.
    piece.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(0, 0.8 * stretch, 0),
      Math.hypot(width / across, depth / down) / 2 + 0.8 * stretch,
    );
    for (let row = 0; row < down; row++)
      for (let column = 0; column < across; column++) {
        const mesh = new THREE.Mesh(piece, this.land);
        mesh.position.set(
          ((column + 0.5) / across - 0.5) * width,
          0,
          ((row + 0.5) / down - 0.5) * depth,
        );
        this.group.add(mesh);
      }

    this.sides = wallMaterial(maps, grid);
    const walls = new THREE.Mesh(wallGeometry(grid), this.sides);
    walls.frustumCulled = false;
    const sky = new THREE.Mesh(
      new THREE.BoxGeometry(1100, 1100, 1100),
      skyMaterial(maps.noise),
    );
    sky.frustumCulled = false;
    // Last, so that only the visible part of it is computed.
    sky.renderOrder = 1;
    this.group.add(walls, sky);
  }

  castShadows(renderer: THREE.WebGLRenderer) {
    renderer.setRenderTarget(this.shadow);
    this.caster.render(renderer);
    renderer.setRenderTarget(null);
  }

  // done: how far the road is walked. distance: from the camera to its target.
  update(done: number, distance: number) {
    this.land.uniforms.uDone.value = done;
    this.land.uniforms.uLine.value = Math.min(
      1.15,
      Math.max(0.13, distance * 0.0088),
    );
    this.land.uniforms.uRange.value = this.sides.uniforms.uRange.value =
      62 + distance * 3.1;
  }

  setSnow(snow: THREE.Texture) {
    const { tSnow } = this.land.uniforms;
    tSnow.value.dispose();
    tSnow.value = snow;
  }

  dispose() {
    this.shadow.dispose();
    this.caster.material.dispose();
    this.caster.dispose();
  }
}

function wallGeometry({ x: columns, y: rows }: THREE.Vector2) {
  const position: number[] = [],
    normal: number[] = [],
    index: number[] = [];
  function side(
    steps: number,
    at: (f: number) => [number, number],
    out: [number, number, number],
  ) {
    for (let i = 0; i <= steps; i++) {
      const [x, z] = at(i / steps - 0.5);
      const first = position.length / 3;
      position.push(x * width, 0, z * depth, x * width, floor, z * depth);
      normal.push(...out, ...out);
      if (i < steps)
        index.push(
          first,
          first + 1,
          first + 2,
          first + 2,
          first + 1,
          first + 3,
        );
    }
  }
  side(columns, (f) => [f, -0.5], [0, 0, -1]);
  side(columns, (f) => [f, 0.5], [0, 0, 1]);
  side(rows, (f) => [-0.5, f], [-1, 0, 0]);
  side(rows, (f) => [0.5, f], [1, 0, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}
