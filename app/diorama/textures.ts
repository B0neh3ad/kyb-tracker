import * as THREE from "three";
import { snowGrid } from "../../lib/relief";
import type { Snow } from "../../lib/snow";
import type { Geo } from "../../lib/trip";
import { clamp, depth, random, stretch, toTexture, width } from "./projection";

export async function bitmap(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error("Missing texture");
  return createImageBitmap(await response.blob());
}

export function picture(image: ImageBitmap, color = false) {
  const texture = new THREE.Texture(image);
  // Bitmaps cannot be flipped on upload. Row 0 is the north edge everywhere.
  texture.flipY = false;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  texture.onUpdate = () => image.close();
  return texture;
}

function halfFloats(
  data: Uint16Array<ArrayBuffer>,
  w: number,
  h: number,
  format: THREE.PixelFormat = THREE.RedFormat,
) {
  const texture = new THREE.DataTexture(
    data,
    w,
    h,
    format,
    THREE.HalfFloatType,
  );
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  // Rows of single half floats are not padded to four bytes.
  texture.unpackAlignment = 2;
  texture.needsUpdate = true;
  return texture;
}
const half = THREE.DataUtils.toHalfFloat;

// Running average along rows, then along columns.
function blur(source: Float32Array, w: number, h: number, radius: number) {
  let from = source;
  for (const [lines, length, step, jump] of [
    [h, w, 1, w],
    [w, h, w, 1],
  ]) {
    const to = new Float32Array(from.length);
    for (let line = 0; line < lines; line++) {
      const first = line * jump,
        last = first + (length - 1) * step;
      let sum = from[first] * radius;
      for (let i = 0; i <= radius; i++)
        sum += from[Math.min(last, first + i * step)];
      for (let i = 0; i < length; i++) {
        const at = first + i * step;
        to[at] = sum / (2 * radius + 1);
        sum += from[Math.min(last, at + (radius + 1) * step)];
        sum -= from[Math.max(first, at - radius * step)];
      }
    }
    from = to;
  }
  return from;
}

export type Ground = (x: number, z: number) => number;

// Metres are packed into the high bits of three channels. Some private modes
// change canvas pixels by a few levels, which must not grow into spikes.
export function relief(image: ImageBitmap) {
  const { width: w, height: h } = image;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  image.close();
  const { data } = context.getImageData(0, 0, w, h);
  const land = new Float32Array(w * h);
  const packed = new Uint16Array(w * h);
  // A quarter of the size is plenty for the wide average around each spot.
  const sw = w >> 2,
    sh = h >> 2;
  const small = new Float32Array(sw * sh);
  for (let i = 0, k = 0; i < land.length; i++, k += 4) {
    const km =
      (((data[k] >> 3) << 8) +
        ((data[k + 1] >> 4) << 4) +
        (data[k + 2] >> 4) -
        450) /
      1000;
    land[i] = Math.max(0, km);
    packed[i] = half(km);
    const column = (i % w) >> 2,
      row = Math.floor(i / w) >> 2;
    if (column < sw && row < sh) small[row * sw + column] += land[i] / 16;
  }
  const wide = blur(blur(small, sw, sh, 2), sw, sh, 2);
  const around = Uint16Array.from(wide, half);

  const ground: Ground = (x, z) => {
    const px = clamp((x / width + 0.5) * w - 0.5, 0, w - 1.001);
    const py = clamp((z / depth + 0.5) * h - 0.5, 0, h - 1.001);
    const column = Math.floor(px),
      row = Math.floor(py);
    const a = px - column,
      b = py - row,
      i = row * w + column;
    const north = land[i] * (1 - a) + land[i + 1] * a;
    const south = land[i + w] * (1 - a) + land[i + w + 1] * a;
    return (north * (1 - b) + south * b) * stretch;
  };
  return {
    ground,
    height: halfFloats(packed, w, h),
    around: halfFloats(around, sw, sh),
  };
}

const { columns, rows } = snowGrid;
export function snowTexture(snow: Snow | null) {
  const data = new Uint16Array(columns * rows * 2);
  snow?.depth.forEach((cm, i) => {
    data[i * 2] = half(Math.min(1, cm / 40));
    data[i * 2 + 1] = half(snow.elevation[i] / 1000);
  });
  return halfFloats(data, columns, rows, THREE.RGFormat);
}

export function snowAt({ depth: cm }: Snow, p: Geo) {
  const { u, v } = toTexture(p);
  const x = clamp(u * columns - 0.5, 0, columns - 1.001),
    y = clamp(v * rows - 0.5, 0, rows - 1.001);
  const column = Math.floor(x),
    row = Math.floor(y);
  const a = x - column,
    b = y - row,
    i = row * columns + column;
  const north = cm[i] * (1 - a) + cm[i + 1] * a;
  const south = cm[i + columns] * (1 - a) + cm[i + columns + 1] * a;
  return north * (1 - b) + south * b;
}

// Tileable value noise, independent in each channel.
export function noiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const rnd = random(7);
  const left = new Uint8Array(size),
    right = new Uint8Array(size),
    ease = new Float32Array(size);
  for (let channel = 0; channel < 4; channel++) {
    const sum = new Float32Array(size * size);
    for (let cells = 8, strength = 0.5; cells <= 128; cells *= 2) {
      const grid = Float32Array.from({ length: cells * cells }, rnd);
      for (let i = 0; i < size; i++) {
        const at = (i / size) * cells,
          f = at % 1;
        left[i] = at;
        right[i] = (left[i] + 1) % cells;
        ease[i] = f * f * (3 - 2 * f);
      }
      for (let y = 0; y < size; y++) {
        const north = left[y] * cells,
          south = right[y] * cells,
          b = ease[y];
        for (let x = 0; x < size; x++) {
          const l = left[x],
            r = right[x],
            a = ease[x];
          const n = grid[north + l] * (1 - a) + grid[north + r] * a;
          const s = grid[south + l] * (1 - a) + grid[south + r] * a;
          sum[y * size + x] += strength * (n * (1 - b) + s * b);
        }
      }
      strength /= 2;
    }
    let low = Infinity,
      high = -Infinity;
    for (const value of sum) {
      if (value < low) low = value;
      if (value > high) high = value;
    }
    for (let i = 0; i < sum.length; i++)
      data[i * 4 + channel] = ((sum[i] - low) / (high - low)) * 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
