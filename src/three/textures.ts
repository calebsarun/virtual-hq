import * as THREE from "three";

/**
 * Small procedural textures (made in the browser, nothing downloaded): soft mottled noise
 * between two colours, tiled `repeat` times. Gives floors and lawn a subtle surface
 * instead of a flat colour, at almost no cost.
 */
export function noiseTexture(a: string, b: string, contrast: number, repeat: number, size = 128) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  // Work in plain sRGB bytes (THREE.Color would hand back linear values here).
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const ca = hex(a);
  const cb = hex(b);
  const img = ctx.createImageData(size, size);
  // Value noise at two scales, wrapped so the tile repeats seamlessly.
  const grid = (n: number, seed: number) => {
    const g: number[] = [];
    for (let i = 0; i < n * n; i++) g.push(Math.abs(Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453) % 1);
    return (x: number, y: number) => {
      const fx = (x / size) * n;
      const fy = (y / size) * n;
      const x0 = Math.floor(fx) % n;
      const y0 = Math.floor(fy) % n;
      const x1 = (x0 + 1) % n;
      const y1 = (y0 + 1) % n;
      const tx = fx - Math.floor(fx);
      const ty = fy - Math.floor(fy);
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const top = g[y0 * n + x0] * (1 - sx) + g[y0 * n + x1] * sx;
      const bot = g[y1 * n + x0] * (1 - sx) + g[y1 * n + x1] * sx;
      return top * (1 - sy) + bot * sy;
    };
  };
  const big = grid(8, 1);
  const small = grid(32, 2);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const v = 0.5 + (big(x, y) * 0.6 + small(x, y) * 0.4 - 0.5) * contrast * 2;
      const t = Math.min(1, Math.max(0, v));
      const i = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) img.data[i + k] = ca[k] + (cb[k] - ca[k]) * t;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
