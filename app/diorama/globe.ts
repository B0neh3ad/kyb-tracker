import * as THREE from "three";
import type { Geo } from "../../lib/trip";
import { random } from "./projection";
import { degree, type Sky } from "./sky";

// The detailed picture of Korea and its neighbours covers this part of the
// globe: west edge, south edge, width and height in degrees.
const inset = "vec4(118., 30., 20., 16.)";

export function onGlobe(
  { lat, lng }: Geo,
  radius = 1,
  target = new THREE.Vector3(),
) {
  const a = lat * degree,
    b = lng * degree;
  return target
    .set(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b))
    .multiplyScalar(radius);
}

const surface = /* glsl */ `
varying vec3 vAt;
void main() {
  vAt = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;

export type GlobeMaps = Record<
  "day" | "night" | "koreaDay" | "koreaNight",
  THREE.Texture
>;

// The Earth from space, lit by the sun of the moment that is shown.
export class Globe {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(46, 1, 0.01, 60);
  private readonly sun = { value: new THREE.Vector3() };

  constructor(maps: GlobeMaps) {
    for (const map of Object.values(maps)) {
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
    }
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(1, 160, 100),
      new THREE.ShaderMaterial({
        uniforms: {
          uSun: this.sun,
          tDay: { value: maps.day },
          tNight: { value: maps.night },
          tKoreaDay: { value: maps.koreaDay },
          tKoreaNight: { value: maps.koreaNight },
        },
        vertexShader: surface,
        fragmentShader: /* glsl */ `
          varying vec3 vAt;
          uniform vec3 uSun;
          uniform sampler2D tDay, tNight, tKoreaDay, tKoreaNight;
          void main() {
            vec3 p = normalize(vAt), v = normalize(cameraPosition - p);
            vec2 at = degrees(vec2(atan(p.x, p.z), asin(p.y)));
            vec2 uv = vec2(at.x / 360. + .5, .5 - at.y / 180.);
            vec3 day = textureLod(tDay, uv, 0.).rgb;
            vec3 night = textureLod(tNight, uv, 0.).rgb;
            vec4 box = ${inset};
            vec2 near = (at - box.xy) / box.zw, edge = min(near, 1. - near);
            float detail = smoothstep(0., .12, min(edge.x, edge.y));
            if (detail > 0.) {
              near.y = 1. - near.y;
              day = mix(day, textureLod(tKoreaDay, near, 0.).rgb, detail);
              night = mix(night, textureLod(tKoreaNight, near, 0.).rgb, detail);
            }
            float height = dot(p, uSun), lit = smoothstep(-.06, .22, height);
            float sea = smoothstep(-.001, .0065, day.b - day.g * 1.02);
            day = mix(pow(day, vec3(.86)), vec3(.006, .034, .085), sea);
            vec3 c = day * (vec3(1.9, 1.8, 1.65) * pow(max(height, 0.), .7) + .025);
            c *= mix(vec3(1.25, .72, .5), vec3(1.), smoothstep(0., .25, height));
            float glint = pow(max(dot(reflect(-v, p), uSun), 0.), 70.);
            c += glint * sea * vec3(1., .86, .66) * .32 * lit;
            float city = max(night.r - .035, 0.);
            c += vec3(1., .6, .27) * (city * 1.6 + city * city * 5.) * (1. - lit);
            c += vec3(.22, .5, 1.) * pow(1. - max(dot(p, v), 0.), 3.2)
              * (.1 + 1.1 * smoothstep(-.2, .4, height));
            gl_FragColor = vec4(c, 1.);
          }`,
      }),
    );
    const air = new THREE.Mesh(
      new THREE.SphereGeometry(1.09, 96, 64),
      new THREE.ShaderMaterial({
        uniforms: { uSun: this.sun },
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: surface,
        fragmentShader: /* glsl */ `
          varying vec3 vAt;
          uniform vec3 uSun;
          void main() {
            vec3 ray = normalize(vAt - cameraPosition);
            float above = length(cross(cameraPosition, ray)) - 1.;
            float glow = exp(-max(above, 0.) * 46.) * step(0., above);
            float lit = smoothstep(-.35, .5, dot(normalize(vAt), uSun));
            gl_FragColor = vec4(vec3(.2, .5, 1.) * glow * (.05 + .7 * lit), 1.);
          }`,
      }),
    );
    this.scene.add(earth, air, stars());
  }

  // Turns the sun seen from one place into its direction from the Earth.
  light(place: Geo, { sun, sunAzimuth }: Sky) {
    const up = onGlobe(place);
    const east = new THREE.Vector3(
      Math.cos(place.lng * degree),
      0,
      -Math.sin(place.lng * degree),
    );
    const north = up.clone().cross(east);
    const height = sun * degree,
      azimuth = sunAzimuth * degree;
    this.sun.value
      .copy(up)
      .multiplyScalar(Math.sin(height))
      .addScaledVector(north, Math.cos(height) * Math.cos(azimuth))
      .addScaledVector(east, Math.cos(height) * Math.sin(azimuth));
  }

  // altitude is in Earth radii.
  look(from: Geo, altitude: number, aspect: number, roll: number) {
    const { camera } = this;
    camera.aspect = aspect;
    camera.fov = aspect < 1 ? 46 : 38;
    onGlobe(from, 1 + altitude, camera.position);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.rotateZ(roll);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}

function stars() {
  const next = random(5);
  const position: number[] = [],
    color: number[] = [];
  for (let i = 0; i < 2600; i++) {
    const y = next() * 2 - 1,
      a = next() * Math.PI * 2,
      r = Math.sqrt(1 - y * y),
      bright = 0.25 + next() ** 6 * 2.2;
    position.push(Math.cos(a) * r * 30, y * 30, Math.sin(a) * r * 30);
    color.push(
      bright * (0.85 + next() * 0.3),
      bright * 0.95,
      bright * (0.9 + next() * 0.4),
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  return new THREE.Points(
    g,
    new THREE.PointsMaterial({
      size: 2.2,
      sizeAttenuation: false,
      vertexColors: true,
    }),
  );
}
