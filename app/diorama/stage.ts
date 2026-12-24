import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

// Below about 40 frames a second the picture gets coarser, step by step.
const slow = 25;
const sample = 45;
const coarsest = 0.9;

// The canvas: renderer, glow and a resolution that follows the device's speed.
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  width = 1;
  height = 1;
  private readonly composer: EffectComposer;
  private readonly pass: RenderPass;
  private readonly bloom: UnrealBloomPass;
  private readonly times: number[] = [];
  private first: { ratio: number; time: number } | null = null;
  private settled = false;

  constructor(canvas: HTMLCanvasElement, phone: boolean) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      // The composer smooths edges itself.
      antialias: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.composer = new EffectComposer(
      this.renderer,
      new THREE.WebGLRenderTarget(4, 4, {
        type: THREE.HalfFloatType,
        samples: phone ? 2 : 4,
        resolveDepthBuffer: false,
      }),
    );
    this.pass = new RenderPass(new THREE.Scene(), new THREE.Camera());
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.6, 1);
    this.composer.addPass(this.pass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(this.width, this.height);
  }

  light(exposure: number, glow: number, threshold: number) {
    this.renderer.toneMappingExposure = exposure;
    this.bloom.strength = glow;
    this.bloom.threshold = threshold;
  }

  render(scene: THREE.Scene, camera: THREE.Camera, seconds: number) {
    this.pass.scene = scene;
    this.pass.camera = camera;
    this.composer.render(seconds);
  }

  // Compiles the shaders without blocking and uploads all shapes, so that later
  // frames do not stutter. three.js makes other programs for a render target
  // than for the screen, and the composer draws every scene into a target.
  async prepare(scene: THREE.Scene, camera: THREE.Camera) {
    const { renderer } = this;
    const target = this.composer.readBuffer;
    renderer.setRenderTarget(target);
    const ready = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await ready;
    // The visitor may have left meanwhile.
    if (renderer.getContext().isContextLost()) return;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    renderer.setRenderTarget(null);
    if (status !== gl.FRAMEBUFFER_COMPLETE)
      throw Error("This device cannot draw into half floats");
  }

  // Takes the time between two frames in milliseconds while the view moves.
  measure(milliseconds: number) {
    if (this.settled || milliseconds > 250) return;
    this.times.push(milliseconds);
    if (this.times.length < sample) return;
    const time = this.times.sort((a, b) => a - b)[sample >> 1];
    this.times.length = 0;
    if (time <= slow) return;
    const ratio = this.renderer.getPixelRatio();
    if (ratio > coarsest) {
      this.first ??= { ratio, time };
      this.setRatio(Math.max(coarsest, ratio * 0.75));
      return;
    }
    // Some phones cap the frame rate to save power. Fewer pixels do not help
    // then, so go back to the sharper picture and leave it.
    if (this.first && time > this.first.time * 0.9)
      this.setRatio(this.first.ratio);
    this.settled = true;
  }

  private setRatio(ratio: number) {
    this.renderer.setPixelRatio(ratio);
    this.resize(this.width, this.height);
  }

  dispose() {
    this.composer.dispose();
    for (const pass of this.composer.passes) pass.dispose();
    this.renderer.dispose();
    // Browsers allow only a few contexts, and phones are slow to collect them.
    if (!this.renderer.getContext().isContextLost())
      this.renderer.forceContextLoss();
  }
}
