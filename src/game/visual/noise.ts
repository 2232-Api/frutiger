export function randomFrom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export function smooth(low: number, high: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

export function lattice(x: number, y: number, seed: number): number {
  let value = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

export function surfaceNoise(x: number, y: number, seed: number, period = 512): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const tx = fx * fx * (3 - 2 * fx);
  const ty = fy * fy * (3 - 2 * fy);
  const u = ((ix % period) + period) % period;
  const v = ((iy % period) + period) % period;
  const nextU = (u + 1) % period;
  const nextV = (v + 1) % period;
  const top = lattice(u, v, seed) * (1 - tx) + lattice(nextU, v, seed) * tx;
  const bottom = lattice(u, nextV, seed) * (1 - tx) + lattice(nextU, nextV, seed) * tx;
  return top * (1 - ty) + bottom * ty;
}
