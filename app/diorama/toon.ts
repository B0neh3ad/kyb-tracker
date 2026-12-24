import * as THREE from "three";

// One set of light uniforms, shared by every material of the scene.
export const light = {
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uMoon: { value: new THREE.Vector3(0, 1, 0) },
  // Direction of whichever of the two lights the ground right now.
  uKey: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color() },
  uMoonCol: { value: new THREE.Color() },
  uAmb: { value: new THREE.Color() },
  uZenith: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  uGlow: { value: new THREE.Color() },
  uBelow: { value: new THREE.Color() },
  uNight: { value: 0 },
  uMist: { value: 0 },
  uPhase: { value: 0 },
  uTime: { value: 0 },
  // How far the land's edge lies below eye level towards the sun.
  uDip: { value: 0 },
  uTurtle: { value: new THREE.Vector3() },
  uTurtleSize: { value: 4 },
  // 0 while following the turtle, 1 when the whole map is in view.
  uAll: { value: 0 },
  // 1 while the landmarks make room for the mountains.
  uAway: { value: 0 },
};

// Cartoon shading in three steps with a dark outline. Every vertex carries
//   color
//   hull  smoothed normal along which the outline grows
//   fx    gloss, glow at night, and how far it swings in the wind
export function toon({ outline = 0, spin = false, pop = 0 } = {}) {
  const vertexShader = /* glsl */ `
    attribute vec3 color, hull, fx;
    varying vec3 vColor, vNormal, vWorld;
    varying vec2 vFx;
    uniform float uOutline, uPop, uTime, uAll, uAway;
    uniform vec3 uTurtle;

    void main() {
      vec3 p = position, n = normal, h = hull;
      mat4 m = modelMatrix;
      #ifdef USE_INSTANCING
        m = modelMatrix * instanceMatrix;
      #endif
      vec3 base = m[3].xyz;

      float beat = base.x * 3.1 + base.z * 1.7;
      p.x += sin(uTime * 2.1 + beat + p.y * 2.) * fx.z;
      p.z += cos(uTime * 1.4 + beat + p.y * 1.3) * fx.z * .35;
      #ifdef SPIN
        float a = uTime * 1.5 + base.x * 3.;
        mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
        p.xy = r * p.xy;
        n.xy = r * n.xy;
        h.xy = r * h.xy;
      #endif
      p += h * uOutline;

      // Landmarks spring out of the map as the turtle comes near, and make
      // room when they would stand between it and the camera.
      float size = 1.;
      if (uPop > 0.) {
        float near = 1. - smoothstep(uPop * .55, uPop, length(base.xz - uTurtle.xz));
        float t = max(uAll, near) - 1.;
        size = max(0., 1. + 2.9 * t * t * t + 1.9 * t * t);
        vec2 toCamera = cameraPosition.xz - uTurtle.xz, offset = base.xz - uTurtle.xz;
        float along = clamp(dot(offset, toCamera) / dot(toCamera, toCamera), 0., 1.);
        float room = smoothstep(4.5, 9., length(base - cameraPosition))
          * smoothstep(1., 2.6, length(offset - toCamera * along));
        size *= mix(room, 1., uAll) * (1. - uAway);
      }
      vec4 world = m * vec4(p * size, 1.);
      vColor = color;
      vFx = fx.xy;
      vNormal = normalize(mat3(m) * n);
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`;
  const line = /* glsl */ `
    uniform float uNight;
    void main() {
      gl_FragColor = vec4(vec3(.006, .045, .034) * (1. + uNight * .6), 1.);
    }`;
  const fill = /* glsl */ `
    varying vec3 vColor, vNormal, vWorld;
    varying vec2 vFx;
    uniform vec3 uKey, uSunCol, uMoonCol, uAmb;
    uniform float uNight;

    void main() {
      vec3 n = normalize(vNormal), v = normalize(cameraPosition - vWorld);
      float d = dot(n, uKey);
      float steps = smoothstep(-.12, -.04, d) * .5 + smoothstep(.38, .46, d) * .5;
      vec3 key = uSunCol + uMoonCol * 1.3;
      // A lantern keeps the turtle and its friends readable at night.
      vec3 lantern = vec3(1., .66, .36) * uNight;
      float front = smoothstep(.1, .2, n.z * .4 + n.y * .3 + .2);
      vec3 l = key * (.12 + .42 * steps)
        + uAmb * (.78 + .22 * n.y)
        + lantern * (.26 + .16 * front);
      float rim = smoothstep(.62, .72, 1. - max(dot(n, v), 0.));
      l += (uSunCol * .55 + uMoonCol * 2.2) * rim * smoothstep(-.2, .5, d + .3);
      float hot = pow(max(dot(n, normalize(uKey + v)), 0.), 48.);
      vec3 c = vColor * l;
      c += (key * .5 + lantern * .2) * smoothstep(.3, .5, hot) * vFx.x * .55;
      c += vColor * vFx.y * uNight * 1.7;
      gl_FragColor = vec4(c, 1.);
    }`;
  return new THREE.ShaderMaterial({
    defines: spin ? { SPIN: "" } : {},
    uniforms: { ...light, uOutline: { value: outline }, uPop: { value: pop } },
    side: outline ? THREE.BackSide : THREE.FrontSide,
    vertexShader,
    fragmentShader: outline ? line : fill,
  });
}
