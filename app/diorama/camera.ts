import * as THREE from "three";
import { clamp, lerp, smoothstep, turn } from "./projection";
import { degree, type Sky } from "./sky";
import type { Ground } from "./textures";

type Pose = {
  // Direction the camera looks, clockwise from north, and how far down.
  yaw: number;
  pitch: number;
  distance: number;
  x: number;
  y: number;
  z: number;
  fov: number;
};
const fromAbove = { yaw: 0, pitch: 1.5, x: 0, y: 0, z: 0, fov: 46 };

export class Rig {
  readonly camera = new THREE.PerspectiveCamera(46, 1, 0.3, 2400);
  private pose: Pose | null = null;
  // What the visitor changed with their fingers.
  private yaw = 0;
  private pitch = 0;
  private zoom = 1;

  constructor(private readonly ground: Ground) {}

  drag(x: number, y: number) {
    this.yaw -= x * 0.006;
    this.pitch = clamp(this.pitch + y * 0.004, -0.5, 1);
  }
  scale(by: number) {
    this.zoom = clamp(this.zoom * by, 0.45, 3.2);
  }
  reset() {
    this.yaw = this.pitch = 0;
    this.zoom = 1;
  }

  get distance() {
    return this.pose?.distance ?? 20;
  }

  // Start high above the map, where the flight from space ends.
  drop() {
    this.pose = { ...fromAbove, distance: 480 };
  }

  // The whole map at once, clear of the card above it and the bar below it.
  overview(width: number, height: number): Pose {
    const crowded = height / Math.max(120, height - 195);
    const fit = { y: 0, z: 0, fov: 46 };
    return width > height
      ? {
          ...fit,
          yaw: 0.32,
          pitch: 0.62,
          distance: Math.max(93 * crowded, (229 * height) / width),
          x: -4,
        }
      : {
          ...fit,
          yaw: Math.PI / 2 - 0.1,
          pitch: 0.68,
          distance: Math.max(156 * crowded, (102 * height) / width),
          x: -30,
        };
  }

  // Up and away, back into space.
  leaving(): Pose {
    return { ...fromAbove, distance: 520 };
  }

  // Behind the turtle, looking down the road. At dawn, dusk and night the
  // camera comes down and turns so that the sun or the moon is in the picture.
  behind(
    turtle: { x: number; y: number; z: number; size: number },
    road: number,
    sky: Sky,
    aspect: number,
  ): Pose {
    const low = smoothstep(-sky.sun, -14, 1);
    let yaw = road - 0.5;
    if (sky.morning && sky.sun > -9) {
      // Stay with the sun until it is well up.
      const drawn = smoothstep(-sky.sun, -13, -4);
      yaw += (turn(yaw, sky.sunAzimuth * degree) - 0.11) * drawn;
    } else if (sky.moon > -2) {
      const away = turn(yaw, sky.moonAzimuth * degree);
      yaw += clamp(away, -1.15, 1.15) * low * 0.92;
    }
    return {
      yaw,
      pitch: lerp(0.36, 0.07, low),
      distance: lerp(21, 19, low) * (aspect < 1 ? 1 : 0.9),
      x: turtle.x,
      y: turtle.y + turtle.size * lerp(0.62, 1.32, low),
      z: turtle.z,
      fov: lerp(46, 58, low * Math.min(1, 1 / aspect)),
    };
  }

  // Eases towards the goal. pull: how much of the way to go in this frame.
  // follow: the same for the spot looked at. held: fingers are on the screen.
  move(goal: Pose, pull: number, follow: number, held: boolean) {
    const pose = (this.pose ??= { ...goal });
    const direct = held ? 1 : pull;
    pose.yaw += turn(pose.yaw, goal.yaw + this.yaw) * direct;
    pose.pitch = lerp(
      pose.pitch,
      clamp(goal.pitch + this.pitch, -0.06, 1.5),
      direct,
    );
    pose.distance = lerp(pose.distance, goal.distance * this.zoom, pull);
    pose.fov = lerp(pose.fov, goal.fov, pull);
    pose.x = lerp(pose.x, goal.x, follow);
    pose.y = lerp(pose.y, goal.y, follow);
    pose.z = lerp(pose.z, goal.z, follow);

    const { camera } = this;
    const flat = Math.cos(pose.pitch) * pose.distance;
    camera.position.set(
      pose.x - Math.sin(pose.yaw) * flat,
      pose.y + Math.sin(pose.pitch) * pose.distance,
      pose.z + Math.cos(pose.yaw) * flat,
    );
    const { x, z } = camera.position;
    camera.position.y = Math.max(camera.position.y, this.ground(x, z) + 1.1);
    camera.lookAt(pose.x, pose.y, pose.z);
    if (Math.abs(camera.fov - pose.fov) > 0.01) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
