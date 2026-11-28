import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping,
  RGBAFormat, UnsignedByteType, Vector2,
} from "three";

import { lattice, surfaceNoise } from "./noise.ts";

const size = 256;

function texture(pixels: Uint8Array, repeat: Vector2): DataTexture {
  const result = new DataTexture(pixels, size, size, RGBAFormat, UnsignedByteType);
  result.wrapS = result.wrapT = RepeatWrapping;
  result.repeat.copy(repeat);
  result.generateMipmaps = true;
  result.minFilter = LinearMipmapLinearFilter;
  result.magFilter = LinearFilter;
  result.anisotropy = 4;
  result.needsUpdate = true;
  return result;
}

function makeSurfaceMaps(seed: number, kind: "turf" | "paving") {
  const albedo = new Uint8Array(size * size * 4);
  const normals = new Uint8Array(albedo.length);
  const elevation = new Float32Array(size * size);
  const turf = kind === "turf";
  const repeat = turf ? new Vector2(27, 24) : new Vector2(1, 1);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = y * size + x;
      const granular = lattice(x, y, seed);
      const u = x / size;
      const v = y / size;
      const broad = surfaceNoise(u * 7, v * 7, seed, 7);
      const tufts = surfaceNoise(u * 29, v * 29, seed + 79, 29);
      // Rotate a fine noise layer diagonally so the close turf reads as fibres.
      const fibres = surfaceNoise((u + v) * 64, v * 64, seed + 71, 64);
      const groove = turf ? 0 : Math.max(0, 1 - Math.abs(y - 8) / 2.0);
      const value = turf
        ? 0.60 + broad * 0.14 + tufts * 0.12 + fibres * 0.085 + granular * 0.07
        : 0.91 + broad * 0.045 + granular * 0.04 - groove * 0.24;
      elevation[offset] = turf
        ? granular * 0.05 + tufts * 0.24 + fibres * 0.17
        : granular * 0.065 + tufts * 0.07 - groove * 0.25;
      albedo[offset * 4] = value * 255;
      albedo[offset * 4 + 1] = (value - (turf ? 0 : 0.011)) * 255;
      albedo[offset * 4 + 2] = (value - (turf ? 0.085 * broad : 0.028)) * 255;
      albedo[offset * 4 + 3] = 255;
    }
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = elevation[y * size + (x + size - 1) % size]! - elevation[y * size + (x + 1) % size]!;
      const dy = elevation[((y + size - 1) % size) * size + x]! - elevation[((y + 1) % size) * size + x]!;
      const magnitude = Math.hypot(dx, dy, 0.58);
      const offset = (y * size + x) * 4;
      normals[offset] = 127.5 + dx / magnitude * 127.5;
      normals[offset + 1] = 127.5 + dy / magnitude * 127.5;
      normals[offset + 2] = 127.5 + 0.58 / magnitude * 127.5;
      normals[offset + 3] = 255;
    }
  }
  return { map: texture(albedo, repeat), normalMap: texture(normals, repeat) };
}

export function turfMaterial(seed: number): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    ...makeSurfaceMaps(seed, "turf"), normalScale: new Vector2(0.45, 0.45),
    vertexColors: true, roughness: 0.98, specularIntensity: 0.38,
  });
}

export function pavingMaterial(color: number): MeshStandardMaterial {
  return new MeshStandardMaterial({
    ...makeSurfaceMaps(711, "paving"), normalScale: new Vector2(0.21, 0.21), color, roughness: 0.83,
  });
}

export function cedarMaterial(): MeshPhysicalMaterial {
  const grain = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const curl = surfaceNoise(u * 3, v * 9, 3312);
      const annualRings = Math.sin(v * 148 + curl * 10);
      const fibres = surfaceNoise(u * 10, v * 135, 1623);
      const shade = 0.71 + fibres * 0.16 + (annualRings + 1) * 0.052;
      const i = (y * size + x) * 4;
      grain[i] = shade * 255;
      grain[i + 1] = shade * 251;
      grain[i + 2] = shade * 244;
      grain[i + 3] = 255;
    }
  }
  return new MeshPhysicalMaterial({
    map: texture(grain, new Vector2(1, 1)), color: 0xa5784e, roughness: 0.58, clearcoat: 0.23,
  });
}
