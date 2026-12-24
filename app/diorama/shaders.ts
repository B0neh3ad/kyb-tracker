import * as THREE from "three";
import { depth, stretch, width } from "./projection";
import { reach } from "./route-map";
import { light } from "./toon";

const f = (n: number) => n.toFixed(4);
const size = /* glsl */ `
#define SIZE vec2(${f(width)}, ${f(depth)})
#define STRETCH ${f(stretch)}
`;

const sky = /* glsl */ `
uniform vec3 uSun, uMoon, uSunCol, uMoonCol, uZenith, uHorizon, uGlow, uBelow;
uniform float uNight, uPhase, uTime, uDip;

vec3 skyColor(vec3 d) {
  float toward = .5 + .5 * dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5));
  vec3 horizon = mix(uHorizon, uGlow, pow(max(toward, 0.), 2.5));
  if (d.y < 0.) return mix(uBelow, horizon, smoothstep(-.42, 0., d.y));
  return mix(horizon, uZenith, pow(min(d.y, 1.), .55));
}

// Far land fades into the sky behind it.
vec3 withHaze(vec3 color, vec3 world, float range) {
  vec3 away = world - cameraPosition;
  float amount = (1. - exp(-pow(length(away) / range, 2.2))) * .82;
  away = normalize(away);
  away.y = max(away.y + uDip, 0.);
  return mix(color, skyColor(away), amount);
}`;

// Neighbouring pieces of land compute the same corner from different origins.
// Snapping to the grid makes the results equal, so no gaps show.
const snap = /* glsl */ `
uniform vec2 uGrid;
vec2 onGrid(vec2 xz) {
  return floor((xz / SIZE + .5) * uGrid + .5) / uGrid;
}`;

const fullscreen = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0., 1.);
}`;

export type Maps = {
  height: THREE.Texture;
  around: THREE.Texture;
  satellite: THREE.Texture;
  water: THREE.Texture;
  lights: THREE.Texture;
  noise: THREE.Texture;
  shadow: THREE.Texture;
  route: THREE.Texture;
  snow: THREE.Texture;
};

// How much of the sun or moon each spot can see, marched through the heights.
export const shadowMaterial = (height: THREE.Texture) =>
  new THREE.ShaderMaterial({
    uniforms: { tHeight: { value: height }, uKey: light.uKey },
    vertexShader: fullscreen,
    fragmentShader: /* glsl */ `
      ${size}
      varying vec2 vUv;
      uniform sampler2D tHeight;
      uniform vec3 uKey;

      float ground(vec2 at) {
        return max(texture2D(tHeight, at).r, 0.) * STRETCH;
      }
      void main() {
        float level = max(length(uKey.xz), .001);
        vec2 toLight = uKey.xz / level / SIZE;
        float rise = uKey.y / level, from = ground(vUv) + .015;
        float hidden = -1., d = .12;
        for (int i = 0; i < 64; i++) {
          vec2 at = vUv + toLight * d;
          float ray = from + d * rise;
          if (ray > 4.4 || at != clamp(at, 0., 1.)) break;
          hidden = max(hidden, (ground(at) - ray) / (.05 + d * .045));
          d += .1 + d * .06;
        }
        gl_FragColor = vec4(1. - smoothstep(-.75, .55, hidden));
      }`,
    depthTest: false,
    depthWrite: false,
  });

export const terrainMaterial = (maps: Maps, grid: THREE.Vector2) =>
  new THREE.ShaderMaterial({
    uniforms: {
      ...light,
      uGrid: { value: grid },
      uDone: { value: 0 },
      uLine: { value: 0.3 },
      uRange: { value: 60 },
      tHeight: { value: maps.height },
      tAround: { value: maps.around },
      tSatellite: { value: maps.satellite },
      tWater: { value: maps.water },
      tLights: { value: maps.lights },
      tNoise: { value: maps.noise },
      tShadow: { value: maps.shadow },
      tRoute: { value: maps.route },
      tSnow: { value: maps.snow },
    },
    vertexShader: /* glsl */ `
      ${size} ${snap}
      uniform sampler2D tHeight;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = onGrid((modelMatrix * vec4(position, 1.)).xz);
        vec2 at = (vUv - .5) * SIZE;
        vWorld = vec3(at.x, max(texture2D(tHeight, vUv).r, 0.) * STRETCH, at.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
      }`,
    fragmentShader: /* glsl */ `
      ${size} ${sky}
      varying vec2 vUv;
      varying vec3 vWorld;
      uniform sampler2D tHeight, tAround, tSatellite, tWater, tLights, tNoise;
      uniform sampler2D tShadow, tRoute, tSnow;
      uniform vec3 uAmb, uKey, uTurtle;
      uniform float uTurtleSize, uDone, uLine, uRange, uMist, uAll;

      float capsule(vec2 p, vec2 a, vec2 b, float r) {
        vec2 q = p - a, line = b - a;
        float t = clamp(dot(q, line) / max(dot(line, line), 1e-4), 0., 1.);
        return length(q - line * t) - r;
      }
      // Shadow of the turtle: body, head and pompom, as long as the real sun or
      // moon makes it.
      float turtleShadow(vec2 p) {
        float level = length(uKey.xz), r = uTurtleSize;
        float far = min(r * level / max(uKey.y, .05), r * 7.);
        vec2 from = uTurtle.xz, along = -uKey.xz / max(level, .001) * far;
        float soft = .05 + .018 * length(p - from);
        float d = capsule(p, from, from + along * .55, r * .2);
        d = min(d, capsule(p, from + along * .7, from + along * .92, r * .2));
        d = min(d, length(p - from - along * 1.08) - r * .06);
        return smoothstep(-soft, soft, d);
      }
      float land(vec2 at) {
        return max(texture2D(tHeight, at).r, 0.);
      }

      void main() {
        vec2 km = vWorld.xz, px = 1. / vec2(textureSize(tHeight, 0));
        float raw = texture2D(tHeight, vUv).r, h = max(raw, 0.);
        float east = land(vUv + vec2(px.x, 0.)) - land(vUv - vec2(px.x, 0.));
        float south = land(vUv + vec2(0., px.y)) - land(vUv - vec2(0., px.y));
        vec2 slope = vec2(east, south) * STRETCH / (2. * SIZE * px);
        vec3 n = normalize(vec3(-slope.x, 1., -slope.y));
        vec3 v = normalize(cameraPosition - vWorld);
        vec4 coarse = texture2D(tNoise, km * .021);
        vec4 fine = texture2D(tNoise, km * .13);

        // The satellite picture is from summer. Recolour it to a December in
        // Korea: brown fields and leafless hills with patches of pine.
        vec3 photo = texture2D(tSatellite, vUv).rgb;
        float bright = dot(photo, vec3(.3, .59, .11));
        float tree = smoothstep(0., .022, photo.g - max(photo.r, photo.b) * 1.02);
        vec3 bare = vec3(1.32, 1., .7) * (.05 + pow(bright, .8) * 1.25);
        vec3 pine = vec3(.62, 1.02, .66) * (.035 + pow(bright, .8) * 1.15);
        vec3 forest = mix(bare, pine, smoothstep(.5, .72, coarse.r * .6 + fine.g * .4));
        vec3 color = mix(pow(photo, vec3(.82)) * 1.15, forest, tree);

        // Snow depth comes on a coarse grid. Real heights sharpen its edge.
        vec2 snow = texture2D(tSnow, vUv).rg;
        float cover = snow.r * smoothstep(0., .02, snow.r)
          * smoothstep(-.35, .3, h - snow.g + .12);
        float white = smoothstep(.02, .34, cover + (fine.b - .5) * .14 * step(.02, cover));
        white *= mix(1., .5, tree) * smoothstep(.3, .75, n.y);
        color = mix(color, vec3(.86, .91, .98), white);

        float valley = texture2D(tAround, vUv).r - h;
        float open = clamp(1. - valley * 1.9, .4, 1.12);
        float toTurtle = length(km - uTurtle.xz);
        open *= mix(.45, 1., smoothstep(uTurtleSize * .08, uTurtleSize * .42, toTurtle));
        float seen = min(texture2D(tShadow, vUv).r, turtleShadow(km));
        vec3 direct = (uSunCol + uMoonCol) * max(dot(n, uKey), 0.) * seen;
        vec3 c = color * (direct + uAmb * (.62 + .38 * n.y) * open);

        // Rivers and the East Sea mirror the sky, the sun and the moon.
        vec2 wet = texture2D(tWater, vUv).rg;
        float sea = smoothstep(.4, .6, wet.g) * step(h, .02);
        float water = max(sea, smoothstep(.3, .62, wet.r));
        if (water > 0.) {
          vec2 waves = texture2D(tNoise, km * .31 + uTime * .012).rg
            + texture2D(tNoise, km * .83 - uTime * .017).ba - 1.;
          waves *= .09 * mix(1., .22, uAll);
          vec3 wn = normalize(vec3(waves.x, 1., waves.y));
          vec3 r = reflect(-v, wn);
          r.y = abs(r.y);
          float mirror = .04 + .96 * pow(1. - max(dot(v, wn), 0.), 4.);
          float shallow = max(exp(min(raw, 0.) * 26.) * sea * .85, (1. - sea) * .22);
          vec3 w = mix(vec3(.012, .07, .105), vec3(.05, .3, .31), shallow)
            * (uAmb * 1.5 + uSunCol * .3 * seen + uMoonCol * .5);
          w += skyColor(r) * mirror * .9;
          float bySun = max(dot(r, uSun), 0.), byMoon = max(dot(r, uMoon), 0.);
          w += uSunCol * (pow(bySun, 90.) * 1.1 + pow(bySun, 700.) * 7.)
            * smoothstep(-.02, .03, uSun.y);
          w += uMoonCol * (pow(byMoon, 70.) * .45 + pow(byMoon, 600.) * 3.2)
            * mix(1., .16, uAll) * smoothstep(0., .05, uMoon.y);
          float foam = sea * smoothstep(-.004, -.0005, raw)
            * (.5 + .5 * sin(uTime * 1.4 + fine.r * 9.));
          c = mix(c, w + foam * .12 * (uAmb + uSunCol * .4), water);
        }

        // City lights seen from orbit, broken up by the built-up area.
        float town = smoothstep(.16, .95, texture2D(tLights, vUv).r);
        float block = smoothstep(.05, .22, bright) * (1. - tree);
        float speck = pow(texture2D(tNoise, km * .47).r, 3.) * 3.4
          + pow(texture2D(tNoise, km * 1.37).g, 5.) * 6.;
        c += vec3(1., .56, .2) * uNight * (1. - water * .75)
          * (town * town * .42 + town * (.12 + block) * speck * 1.1);

        // The turtle carries a lantern after dark.
        c += color * vec3(1., .62, .28) * uNight * 1.25
          * exp(-toTurtle * toTurtle / (uTurtleSize * uTurtleSize * 1.5));

        // Mist fills the valleys around dawn.
        float drift = texture2D(tNoise, km * .011 + uTime * .0016).r;
        float mist = uMist * smoothstep(-.02, .2, valley + .03)
          * smoothstep(.25, .75, drift * .65 + fine.a * .35 + .12);
        c = mix(c, mix(uHorizon, uGlow, .45) * .8 + uAmb * .3, clamp(mist, 0., .9) * (1. - sea));

        // The walked road is a solid line and the planned one a row of beads.
        vec2 route = texture2D(tRoute, vUv).rg;
        float off = (1. - route.r) * ${f(reach)}, aa = fwidth(off) + .012;
        float done = 1. - smoothstep(uDone - .04, uDone + .04, route.g);
        float gap = uLine * 6.5;
        float bead = length(vec2((fract(route.g / gap) - .5) * gap, off));
        #define WITHIN(d, r) (1. - smoothstep((r) - aa, (r) + aa, d))
        float day = 1. - uNight;
        float pulse = pow(.5 + .5 * cos((uDone - route.g) * (.42 / uLine) + uTime * 4.2), 10.);
        vec3 walked = mix(vec3(.04, .85, .45), vec3(0., .5, .24), day) * mix(.8, .95, day)
          + pulse * mix(.35, .8, day);
        vec3 planned = vec3(1., .86, .42) * mix(.6, 1.05, day);
        float border = mix(WITHIN(bead, uLine * 1.5) * .5, WITHIN(off, uLine * 1.55) * .75, done);
        c = mix(c, vec3(.01, .06, .045), border * day);
        c = mix(c, mix(planned, walked, done),
          mix(WITHIN(bead, uLine * 1.05), WITHIN(off, uLine), done));
        c += vec3(.05, .95, .5) * done * (.015 + .2 * uNight)
          * exp(-off * off / (uLine * uLine * 9.)) * (1. - smoothstep(1.5, 2.5, off));

        gl_FragColor = vec4(withHaze(c, vWorld, uRange), 1.);
      }`,
  });

// The cut sides of the land: layers of soil, and water where the sea is cut.
export const wallMaterial = (
  { height, noise }: Pick<Maps, "height" | "noise">,
  grid: THREE.Vector2,
) =>
  new THREE.ShaderMaterial({
    uniforms: {
      ...light,
      uGrid: { value: grid },
      uRange: { value: 60 },
      tHeight: { value: height },
      tNoise: { value: noise },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${size} ${snap}
      uniform sampler2D tHeight;
      varying vec3 vWorld, vNormal;
      varying float vGround;
      void main() {
        vec2 at = onGrid(position.xz);
        vGround = texture2D(tHeight, at).r * STRETCH;
        at = (at - .5) * SIZE;
        // Points at 0 belong to the upper edge and follow the land.
        vWorld = vec3(at.x, position.y < 0. ? position.y : max(vGround, 0.), at.y);
        vNormal = normal;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
      }`,
    fragmentShader: /* glsl */ `
      ${sky}
      varying vec3 vWorld, vNormal;
      varying float vGround;
      uniform sampler2D tNoise;
      uniform vec3 uAmb, uKey;
      uniform float uRange;
      void main() {
        float under = vWorld.y - vGround;
        float wave = texture2D(tNoise, vec2((vWorld.x + vWorld.z) * .018, vWorld.y * .05)).r;
        float y = vWorld.y + (wave - .5) * 1.5 * (1. - smoothstep(-1.2, 0., under));
        vec3 c = mix(vec3(.36, .24, .15), vec3(.55, .39, .24), smoothstep(-.1, .05, sin(y * 5.2)));
        c = mix(vec3(.25, .19, .17), c, smoothstep(-3.6, -2.4, y));
        c = mix(c, vec3(.2, .28, .13), smoothstep(-.3, -.12, under));
        c *= uAmb * .75 + (uSunCol + uMoonCol) * max(dot(vNormal, uKey), 0.) * .8;
        if (under > .01) {
          c = mix(vec3(.02, .16, .24), vec3(.1, .5, .55), smoothstep(-1.4, 0., vWorld.y));
          c *= uAmb * 1.6 + uSunCol * .3 + uMoonCol;
        }
        gl_FragColor = vec4(withHaze(c, vWorld, uRange), 1.);
      }`,
  });

export const skyMaterial = (noise: THREE.Texture) =>
  new THREE.ShaderMaterial({
    uniforms: { ...light, tNoise: { value: noise } },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        vec4 world = vec4(position + cameraPosition, 1.);
        // Behind everything else.
        gl_Position = (projectionMatrix * viewMatrix * world).xyww;
      }`,
    fragmentShader: /* glsl */ `
      ${sky}
      varying vec3 vDirection;
      uniform sampler2D tNoise;

      float hash(vec3 p) {
        p = fract(p * vec3(.1031, .1030, .0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      void main() {
        // The land ends below eye level. Lower the sky by the same angle, or
        // the sun would come up behind the edge long before sunrise.
        vec3 d = normalize(vDirection);
        d = normalize(vec3(d.x, d.y + uDip, d.z));
        vec3 c = skyColor(d);
        float bySun = max(dot(d, uSun), 0.);
        c += uSunCol * (pow(bySun, 7.) * .07 + pow(bySun, 90.) * .35);
        c += uSunCol * smoothstep(.99905, .9994, bySun) * 9. * smoothstep(-.035, 0., d.y);

        // Thin high cloud, coloured by the low sun or the moon.
        if (d.y > .005) {
          vec2 q = d.xz / (d.y + .16);
          float wisp = texture2D(tNoise, q * .085 + uTime * .0006).r * .62
            + texture2D(tNoise, q * .27 - uTime * .0009).g * .38;
          float amount = smoothstep(.5, .82, wisp) * smoothstep(.005, .09, d.y) * .62;
          vec3 cloud = mix(uHorizon, uGlow, pow(bySun, 3.)) * 1.25
            + uSunCol * .1 * pow(bySun, 4.) + uMoonCol * .05;
          c = mix(c, cloud, amount);
        }

        // The moon with its real phase.
        float byMoon = dot(d, uMoon);
        if (byMoon > .9 && uMoon.y > -.08) {
          vec3 right = normalize(cross(uMoon, vec3(0., 1., 0.)));
          vec2 q = vec2(dot(d, right), dot(d, cross(right, uMoon))) / .052;
          float r = length(q);
          c += uMoonCol * (exp(-r * .7) * .5 + exp(-r * .2) * .16) * smoothstep(.9, .985, byMoon);
          if (r < 1.) {
            float turn = uPhase * 6.28318;
            vec3 surface = vec3(q, sqrt(1. - r * r));
            float lit = smoothstep(-.05, .12, dot(surface, vec3(sin(turn), 0., -cos(turn))));
            float mare = smoothstep(.3, .62, texture2D(tNoise, q * .13 + .37).r);
            vec3 disc = vec3(1., .93, .78) * mix(.42, 1.05, mare) * mix(.04, 1., lit)
              * mix(.5, 1.05, clamp(uNight + .25, 0., 1.));
            c = mix(c, disc, 1. - smoothstep(.94, 1., r));
          }
        }

        if (uNight > .01 && d.y > -.5) {
          vec3 cell = d * 170.;
          float h = hash(floor(cell));
          if (h > .9962) {
            float star = 1. - smoothstep(0., .3, length(fract(cell) - .5));
            c += vec3(.8, .9, 1.) * star * uNight * (.5 + .5 * sin(uTime * 2. + h * 9e3)) * 1.1;
          }
        }
        gl_FragColor = vec4(c, 1.);
      }`,
  });
