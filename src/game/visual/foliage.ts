import {
  BufferGeometry, CylinderGeometry, DataTexture, DoubleSide, Float32BufferAttribute, LinearFilter,
  LinearMipmapLinearFilter, MeshStandardMaterial, Quaternion, RGBAFormat, SphereGeometry, UnsignedByteType, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { randomFrom, smooth, surfaceNoise } from "./noise.ts";

const up = new Vector3(0, 1, 0);
const tile = 96;
const atlasHeight = tile * 2;
let atlas: Uint8Array | undefined;

function leafAtlas(): Uint8Array {
  const pixels = new Uint8Array(tile * atlasHeight * 4);
  const leaves = [
    [-0.61, 0.24, 0.83, 0.29, 0.115], [-0.52, -0.27, -0.74, 0.31, 0.125],
    [-0.27, 0.37, 0.98, 0.35, 0.155], [-0.20, -0.36, -0.68, 0.37, 0.14],
    [0.08, 0.41, 1.02, 0.39, 0.16], [0.17, -0.36, -0.76, 0.39, 0.17],
    [0.43, 0.32, 0.65, 0.35, 0.15], [0.52, -0.27, -0.62, 0.33, 0.136],
    [0.69, 0.02, 0.09, 0.27, 0.128],
  ].map(([x, y, angle, length, width]) => ({
    x: x!, y: y!, cos: Math.cos(angle!), sin: Math.sin(angle!), length: length!, width: width!,
  }));

  for (let y = 0; y < tile; y += 1) {
    for (let x = 0; x < tile; x += 1) {
      const u = (x + 0.5) / tile * 2 - 1;
      const v = (y + 0.5) / tile * 2 - 1;
      const stem = 0.041 + u * 0.06;
      let alpha = (1 - smooth(0.014, 0.034, Math.abs(v - stem))) * smooth(-0.94, -0.87, u) * (1 - smooth(0.83, 0.91, u));
      let tone = 0.61;
      for (const leaf of leaves) {
        const dx = u - leaf.x;
        const dy = v - leaf.y;
        const along = (dx * leaf.cos + dy * leaf.sin) / leaf.length;
        const across = (-dx * leaf.sin + dy * leaf.cos) / leaf.width;
        const edge = across * across + Math.pow(Math.abs(along), 1.54);
        const coverage = 1 - smooth(0.89, 1.05, edge);
        if (coverage <= alpha) continue;
        alpha = coverage;
        const vein = 1 - smooth(0.017, 0.15, Math.abs(across));
        tone = 0.77 + along * 0.065 - Math.abs(across) * 0.10 + vein * 0.10;
      }
      const spray = (y * tile + x) * 4;
      pixels[spray] = tone * 253;
      pixels[spray + 1] = tone * 255;
      pixels[spray + 2] = tone * 222;
      pixels[spray + 3] = alpha * 255;

      const ink = 0.52 + 0.28 * surfaceNoise(x * 0.23, y * 0.23, 822)
        + 0.19 * surfaceNoise(x * 0.67, y * 0.71, 742);
      const core = spray + tile * tile * 4;
      pixels[core] = ink * 250;
      pixels[core + 1] = ink * 255;
      pixels[core + 2] = ink * 229;
      pixels[core + 3] = 255;
    }
  }
  return pixels;
}

export function leafMaterial(): MeshStandardMaterial {
  const map = new DataTexture(atlas ??= leafAtlas(), tile, atlasHeight, RGBAFormat, UnsignedByteType);
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.anisotropy = 2;
  map.needsUpdate = true;
  return new MeshStandardMaterial({ map, alphaTest: 0.38, vertexColors: true, side: DoubleSide, roughness: 0.88 });
}

// A low interior volume sets the canopy's value while loose leaves break up its outline.
export function leafClusterGeometry(seed: number, count: number): BufferGeometry {
  const random = randomFrom(seed);
  const core = new SphereGeometry(0.77, count > 52 ? 12 : 8, count > 52 ? 8 : 6);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const point = new Vector3();
  const center = new Vector3();
  const normal = new Vector3();
  const tangent = new Vector3();
  const across = new Vector3();
  const pos = core.getAttribute("position");
  const uv = core.getAttribute("uv");
  for (let i = 0; i < pos.count; i += 1) {
    point.fromBufferAttribute(pos, i);
    const scale = 1 + 0.10 * Math.sin(point.x * 11 + point.y * 4) * Math.cos(point.z * 8 - point.y * 7);
    positions.push(point.x * scale, point.y * scale, point.z * scale);
    uvs.push(uv.getX(i), 0.525 + uv.getY(i) * 0.465);
    const tone = 0.49 + (point.y + 0.73) * 0.20 + random() * 0.1;
    colors.push(tone * 0.94, tone, tone * 0.84);
  }
  for (let i = 0; i < core.index!.count; i += 1) indices.push(core.index!.getX(i));
  core.dispose();

  for (let i = 0; i < count; i += 1) {
    const y = 1 - 2 * (i + 0.5) / count;
    const azimuth = i * 2.399963 + (random() - 0.5) * 0.53;
    const horizontal = Math.sqrt(1 - y * y);
    normal.set(Math.cos(azimuth) * horizontal, y, Math.sin(azimuth) * horizontal);
    const radius = 0.60 + random() * 0.31;
    center.copy(normal).multiplyScalar(radius);
    normal.y += 0.35 + random() * 0.57;
    normal.normalize();
    tangent.set(-Math.sin(azimuth), 0, Math.cos(azimuth)).applyAxisAngle(normal, random() * 6.28);
    across.crossVectors(normal, tangent).normalize();
    const length = (0.29 + random() * 0.14) * (count < 68 ? 1.22 : 1);
    const width = length * (0.65 + random() * 0.26);
    const brightness = 0.67 + (y + 1) * 0.084 + random() * 0.27;
    const gold = random() * 0.16;
    const first = positions.length / 3;
    const shape = [
      [-1, -1, -0.03], [1, -1, -0.16], [1, 1, -0.11], [-1, 1, -0.04], [0, 0, 0.13],
    ] as const;
    shape.forEach(([u, v, rise], vertex) => {
      point.copy(center).addScaledVector(tangent, u * length).addScaledVector(across, v * width)
        .addScaledVector(normal, rise * width);
      positions.push(point.x, point.y, point.z);
      uvs.push((u + 1) * 0.5, (v + 1) * 0.247);
      const tone = vertex === 4 ? brightness : brightness * (0.83 + 0.13 * (u + 1) / 2);
      colors.push(tone * (0.91 + gold), tone, tone * (0.85 - gold));
    });
    for (let edge = 0; edge < 4; edge += 1) indices.push(first + edge, first + (edge + 1) % 4, first + 4);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function branchingTrunk(seed: number): BufferGeometry {
  const random = randomFrom(seed);
  const pieces: BufferGeometry[] = [new CylinderGeometry(0.38, 0.88, 0.96, 9).translate(0, -0.04, 0)];
  for (let index = 0; index < 6; index += 1) {
    const angle = index * 2.4;
    // The vertical space is compressed here because the tree instances stretch it with height.
    const start = new Vector3(0, -0.10 + random() * 0.25, 0);
    const end = new Vector3(Math.cos(angle) * 2.8, 0.22 + random() * 0.15, Math.sin(angle) * 2.8);
    const delta = end.clone().sub(start);
    const limb = new CylinderGeometry(0.09, 0.31, delta.length(), 6);
    limb.applyQuaternion(new Quaternion().setFromUnitVectors(up, delta.normalize()));
    limb.translate(...start.lerp(end, 0.5).toArray());
    pieces.push(limb);
  }
  const geometry = mergeGeometries(pieces);
  pieces.forEach((piece) => piece.dispose());
  return geometry;
}
