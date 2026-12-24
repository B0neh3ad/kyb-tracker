import * as THREE from "three";
import { depth, width } from "./projection";
import type { Track } from "./track";

// How far from the line the map still knows about it, in kilometres.
export const reach = 2.6;

// For every spot of the map: how close the walking line is, and how far along
// it. Each stretch is drawn as a quad whose depth is the distance to it, so the
// nearest stretch wins. That way a new report costs one small draw.
export class RouteMap {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly mesh: THREE.Mesh<
    THREE.InstancedBufferGeometry,
    THREE.ShaderMaterial
  >;

  constructor(columns: number) {
    this.target = new THREE.WebGLRenderTarget(
      columns,
      Math.round((columns * depth) / width),
      { type: THREE.HalfFloatType, format: THREE.RGFormat },
    );
    this.mesh = new THREE.Mesh(
      new THREE.InstancedBufferGeometry(),
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
          attribute vec3 from, to;
          varying vec2 vAt;
          varying vec3 vFrom, vTo;
          void main() {
            vec2 low = min(from.xy, to.xy) - ${reach.toFixed(2)};
            vec2 high = max(from.xy, to.xy) + ${reach.toFixed(2)};
            vAt = mix(low, high, position.xy);
            vFrom = from;
            vTo = to;
            vec2 size = vec2(${width.toFixed(4)}, ${depth.toFixed(4)});
            gl_Position = vec4(vAt / size * 2., 0., 1.);
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vAt;
          varying vec3 vFrom, vTo;
          void main() {
            vec2 line = vTo.xy - vFrom.xy;
            float t = dot(vAt - vFrom.xy, line) / max(dot(line, line), 1e-9);
            t = clamp(t, 0., 1.);
            float d = distance(vAt, vFrom.xy + line * t) / ${reach.toFixed(2)};
            if (d >= 1.) discard;
            gl_FragDepth = d;
            gl_FragColor = vec4(1. - d, mix(vFrom.z, vTo.z, t), 0., 1.);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  get texture() {
    return this.target.texture;
  }

  draw(renderer: THREE.WebGLRenderer, { vertices }: Track) {
    const from: number[] = [],
      to: number[] = [];
    let last = vertices[0];
    for (const p of vertices) {
      // Shorter stretches are smaller than a pixel of this texture.
      if (p.km - last.km < 0.09 && p !== vertices.at(-1)) continue;
      from.push(last.x, last.z, last.km);
      to.push(p.x, p.z, p.km);
      last = p;
    }
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3),
    );
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    geometry.setAttribute(
      "from",
      new THREE.InstancedBufferAttribute(new Float32Array(from), 3),
    );
    geometry.setAttribute(
      "to",
      new THREE.InstancedBufferAttribute(new Float32Array(to), 3),
    );
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.target.dispose();
  }
}
