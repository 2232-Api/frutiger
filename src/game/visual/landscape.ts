import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, DataTexture, DoubleSide,
  Euler, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry,
  RepeatWrapping, RGBAFormat, SphereGeometry, UnsignedByteType, Vector3,
} from "three";
import { instanceAnchor, registerTerrainAnchors } from "../terrain-conform.ts";

export const pond = { x: -2, z: -11, width: 25, depth: 18, level: -0.46 };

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

export function shoreRadius(angle: number): number {
  return 1 + 0.08 * Math.sin(angle * 3 + 0.8) + 0.035 * Math.cos(angle * 5 - 1.2);
}

export function shoreline(x: number, z: number): number {
  const u = (x - pond.x) / pond.width;
  const v = (z - pond.z) / pond.depth;
  return Math.hypot(u, v) / shoreRadius(Math.atan2(v, u));
}

function rise(x: number, z: number, centerX: number, centerZ: number, width: number, depth: number, height: number): number {
  return height * Math.exp(-(((x - centerX) / width) ** 2 + ((z - centerZ) / depth) ** 2));
}

export function landHeight(x: number, z: number): number {
  const edge = shoreline(x, z);
  const basin = -2.6 + 2.87 * smooth(0.73, 1.12, edge);
  const rollingHills =
    rise(x, z, -37, -36, 24, 23, 5.6) +
    rise(x, z, 12, -59, 31, 26, 7.8) +
    rise(x, z, 49, -34, 24, 30, 7.7) +
    rise(x, z, -65, -58, 30, 27, 6.7) +
    rise(x, z, 40, 48, 21, 21, 2.2) +
    rise(x, z, -39, 17, 25, 24, 2.6);
  const texture = 0.3 * Math.sin(x * 0.12 + z * 0.14) + 0.19 * Math.sin(x * 0.3 - z * 0.19);
  return basin + smooth(1.025, 1.56, edge) * (rollingHills + texture);
}

function makeTurfTexture(seed: number): DataTexture {
  const dimension = 128;
  const random = randomFrom(seed);
  const pixels = new Uint8Array(dimension * dimension * 4);
  for (let y = 0; y < dimension; y += 1) {
    for (let x = 0; x < dimension; x += 1) {
      const u = x / dimension * Math.PI * 2;
      const v = y / dimension * Math.PI * 2;
      const thatch = 0.11 * Math.sin(u * 23 + v * 13) * Math.cos(v * 21 - u * 17);
      const shade = 0.065 * Math.sin(u * 4 - v * 3) * Math.sin(v * 4 + u * 2);
      const value = 224 + 255 * (thatch + shade + (random() - 0.5) * 0.15);
      const i = (y * dimension + x) * 4;
      pixels[i] = Math.min(255, value);
      pixels[i + 1] = Math.min(255, value + 4);
      pixels[i + 2] = Math.min(255, value);
      pixels[i + 3] = 255;
    }
  }
  const texture = new DataTexture(pixels, dimension, dimension, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(23, 20);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function makeLandscape(seed: number): Group {
  const root = new Group();
  const geometry = new PlaneGeometry(240, 210, 132, 118);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -29);
  const vertices = geometry.getAttribute("position");
  const colors = new Float32Array(vertices.count * 3);
  const base = new Color(0x2d760d);
  const sunlit = new Color(0x82ba24);
  const distant = new Color(0x548e50);
  const sand = new Color(0xbfbc72);
  const below = new Color(0x3ba493);
  const color = new Color();
  for (let i = 0; i < vertices.count; i += 1) {
    const x = vertices.getX(i);
    const z = vertices.getZ(i);
    const y = landHeight(x, z);
    const n = Math.sin(x * 0.19 + z * 0.22) * Math.cos(z * 0.16 - x * 0.18) + 0.13 * Math.sin(x * 1.55 + z * 0.74);
    vertices.setY(i, y);
    color.copy(base).lerp(sunlit, 0.53 + n * 0.21 + smooth(0.3, 7, y) * 0.13);
    color.lerp(distant, smooth(48, 115, Math.hypot(x, z + 5)) * 0.65);
    color.lerp(sand, (1 - smooth(0.53, 1.038, shoreline(x, z))) * 0.7);
    color.lerp(below, (1 - smooth(-1.45, -0.45, y)) * 0.8);
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const terrain = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.93, map: makeTurfTexture(seed) }));
  terrain.receiveShadow = true;
  root.add(terrain);
  return root;
}

const pathControls = [
  [39, 53], [31, 40], [27.6, 28], [26, 20], [24, 13], [20.4, 8.5],
  [15.7, 6.2], [12.1, 2], [11.3, -2.8], [11.5, -7.1],
] as const;

const pathCurve = new CatmullRomCurve3(pathControls.map(([x, z]) => new Vector3(x, 0, z)));
const pathPoints = pathCurve.getSpacedPoints(108);

const promenadePoints = new CatmullRomCurve3([
  new Vector3(22.85, 0, 11.5), new Vector3(25.3, 0, 10.15), new Vector3(28.3, 0, 7.15),
  new Vector3(30.8, 0, 2.95), new Vector3(32.1, 0, -4.1), new Vector3(32.25, 0, -11.75),
  new Vector3(34.15, 0, -19.5), new Vector3(38.25, 0, -24.7), new Vector3(43.5, 0, -29.5),
]).getSpacedPoints(90);

function ribbon(width: number, yOffset: number, color: number, line = false, points = pathPoints): Mesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  const across = 5;
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i]!;
    const before = points[Math.max(0, i - 1)]!;
    const after = points[Math.min(points.length - 1, i + 1)]!;
    const length = Math.hypot(after.x - before.x, after.z - before.z);
    const normalX = (after.z - before.z) / length;
    const normalZ = -(after.x - before.x) / length;
    for (let j = 0; j <= across; j += 1) {
      const offset = (j / across - 0.5) * width + (line ? 1.365 : 0);
      const x = point.x + normalX * offset;
      const z = point.z + normalZ * offset;
      const bridge = points === pathPoints ? smooth(27, 37, i) * smooth(78, 99, i) : 0;
      const startBlend = points === promenadePoints ? 0.1 * (1 - smooth(0, 9, i)) : 0;
      const y = Math.max(landHeight(x, z), 0.05 + bridge * 0.24) + yOffset - startBlend;
      vertices.push(x, y, z);
      if (i < points.length - 1 && j < across) {
        if (line && points === promenadePoints && i < 7) continue;
        const index = i * (across + 1) + j;
        const next = index + across + 1;
        indices.push(index, next, index + 1, index + 1, next, next + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.78 }));
  mesh.receiveShadow = true;
  return mesh;
}

export function makeWalkway(): Group {
  const root = new Group();
  root.add(ribbon(3.45, 0.13, 0x9aaf78), ribbon(3.17, 0.17, 0xf6efd6), ribbon(0.025, 0.18, 0x9fbcad, true));
  return root;
}

export function makePromenade(): Group {
  const root = new Group();
  root.add(
    ribbon(3.56, 0.19, 0x9aaf78, false, promenadePoints),
    ribbon(3.32, 0.225, 0xf6efd6, false, promenadePoints),
    ribbon(0.033, 0.238, 0x6caaa9, true, promenadePoints),
  );
  return root;
}

function nearPath(x: number, z: number): boolean {
  return pathPoints.some((point) => (x - point.x) ** 2 + (z - point.z) ** 2 < 3.45);
}

const bladeMaterial = () => new MeshStandardMaterial({ roughness: 0.92, side: DoubleSide });

function bladeGeometry(): BufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];
  const strands = [{ x: -0.035, lean: -0.13, yaw: 0.3 }, { x: 0.025, lean: 0.2, yaw: 1.8 }];
  for (const { x, lean, yaw } of strands) {
    const first = vertices.length / 3;
    for (let point = 0; point < 4; point += 1) {
      const t = point / 3;
      const reach = lean * t * t;
      const width = 0.029 * (1 - t * 0.96);
      const height = (0.72 + x * 1.7) * t;
      vertices.push(
        x + Math.cos(yaw) * (reach - width), height, Math.sin(yaw) * (reach - width),
        x + Math.cos(yaw) * (reach + width), height, Math.sin(yaw) * (reach + width),
      );
      if (point < 3) {
        const i = first + point * 2;
        indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

interface Field {
  x: number;
  z: number;
  width: number;
  depth: number;
  density: number;
}

export function makeMeadow(seed: number): Group {
  const root = new Group();
  const random = randomFrom(seed);
  const fields: Field[] = [
    { x: 29, z: 27, width: 38, depth: 45, density: 4800 },
    { x: 0, z: 26, width: 35, depth: 37, density: 2200 },
    { x: -20, z: 4, width: 25, depth: 27, density: 1700 },
    { x: 4, z: 10, width: 39, depth: 13, density: 1450 },
    { x: -9, z: -37, width: 53, depth: 12, density: 1600 },
  ];
  const grass = new InstancedMesh(bladeGeometry(), bladeMaterial(), 15000);
  const flowers = new InstancedMesh(new SphereGeometry(1, 7, 5), new MeshStandardMaterial({ roughness: 0.7 }), 440);
  const dummy = new Object3D();
  const color = new Color();
  let bladeCount = 0;
  let flowerCount = 0;
  const flowersByBlade = new Map<number, number>();
  for (const field of fields) {
    for (let i = 0; i < field.density; i += 1) {
      const x = field.x + (random() - 0.5) * field.width;
      const z = field.z + (random() - 0.5) * field.depth;
      const y = landHeight(x, z);
      if (y < -0.08 || nearPath(x, z) || (x > -1 && x < 17 && z > -22 && z < -4)) continue;
      const patch = (Math.sin(x * 0.38 + z * 0.2) + Math.cos(z * 0.72 - x * 0.12)) * 0.25 + 0.5;
      if (patch < 0.12 && random() < 0.57) continue;
      const size = 0.19 + random() * (0.29 + patch * 0.45);
      dummy.position.set(x, y + 0.015, z);
      dummy.rotation.set(0, random() * Math.PI * 2, (random() - 0.5) * 0.33);
      dummy.scale.set(size * (1.4 + random()), size, size * 1.28);
      dummy.updateMatrix();
      grass.setMatrixAt(bladeCount, dummy.matrix);
      grass.setColorAt(bladeCount, color.setHSL(0.236 + random() * 0.059, 0.58 + random() * 0.23, 0.135 + random() * 0.14));
      bladeCount += 1;
      if (flowerCount < 440 && random() > 0.955 && z > 10) {
        flowersByBlade.set(bladeCount - 1, flowerCount);
        const radius = 0.065 + random() * 0.072;
        dummy.position.y += size * 0.62;
        dummy.scale.set(radius, radius * 0.52, radius);
        dummy.updateMatrix();
        flowers.setMatrixAt(flowerCount, dummy.matrix);
        flowers.setColorAt(flowerCount, color.set(random() > 0.64 ? 0xffd35f : 0xfff7d5));
        flowerCount += 1;
      }
    }
  }
  grass.count = bladeCount;
  flowers.count = flowerCount;
  grass.receiveShadow = true;
  flowers.receiveShadow = true;
  root.add(grass, flowers);
  registerTerrainAnchors(root, () => Array.from({ length: bladeCount }, (_, index) => {
    const anchor = instanceAnchor(grass, index, 0.015);
    const flower = flowersByBlade.get(index);
    if (flower !== undefined) anchor.parts.push({ mesh: flowers, start: flower });
    return anchor;
  }));
  root.userData.vegetation = [grass, flowers];
  return root;
}

function crownGeometry(woodland: boolean): BufferGeometry {
  const geometry = new SphereGeometry(1, woodland ? 14 : 22, woodland ? 9 : 16);
  const vertices = geometry.getAttribute("position");
  for (let i = 0; i < vertices.count; i += 1) {
    const x = vertices.getX(i);
    const y = vertices.getY(i);
    const z = vertices.getZ(i);
    const bumps = 1 + 0.045 * Math.sin(x * 7 + y * 4) * Math.sin(z * 5 - y * 3) + 0.019 * Math.cos(x * 12 + z * 8);
    vertices.setXYZ(i, x * bumps, y * (bumps - x * 0.08), z * bumps);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function makeGrove(seed: number, woodland: boolean): Group {
  const root = new Group();
  const random = randomFrom(seed);
  const count = woodland ? 9 : 6;
  const canopies = new InstancedMesh(
    crownGeometry(woodland), new MeshStandardMaterial({ roughness: 0.85 }), count * 7,
  );
  const trunks = new InstancedMesh(
    new ConeGeometry(1, 1, 8), new MeshStandardMaterial({ color: 0x63533a, roughness: 0.93 }), count,
  );
  const dummy = new Object3D();
  const color = new Color();
  const treeBases: Vector3[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = 2.39996 * i + random() * 0.23;
    const distance = Math.sqrt(i) * (woodland ? 4.25 : 2.7);
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance * 0.64;
    const y = (random() - 0.5) * (woodland ? 0.98 : 0.5) - 0.3;
    treeBases.push(new Vector3(x, y, z));
    const height = 2.55 + random() * (woodland ? 2.5 : 1.58);
    const width = 0.83 + random() * 0.43;
    dummy.position.set(x, y + height * 0.46, z);
    dummy.scale.set(width * 0.32, height * 1.13, width * 0.32);
    dummy.rotation.set(0.12 * (random() - 0.5), random(), 0.14 * (random() - 0.5));
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    const hue = 0.221 + random() * 0.071;
    for (let j = 0; j < 7; j += 1) {
      const rotation = 2.39996 * j + angle;
      const tier = Math.sqrt(j / 6);
      const spread = width * tier * (1.24 + 0.3 * random());
      dummy.position.set(x + Math.cos(rotation) * spread, y + height - tier * 1.13, z + Math.sin(rotation) * spread);
      const size = width * (j === 0 ? 1.32 : 0.92 + random() * 0.38);
      dummy.scale.set(size, size * (1.05 + random() * 0.4), size * (0.86 + random() * 0.26));
      dummy.rotation.copy(new Euler(0.12, random() * 6.28, (random() - 0.5) * 0.5));
      dummy.updateMatrix();
      canopies.setMatrixAt(i * 7 + j, dummy.matrix);
      canopies.setColorAt(i * 7 + j, color.setHSL(hue + random() * 0.017, 0.57 + random() * 0.19, 0.135 + random() * 0.19 + (1 - tier) * 0.10));
    }
  }
  canopies.castShadow = !woodland;
  canopies.receiveShadow = true;
  trunks.castShadow = !woodland;
  root.add(trunks, canopies);
  registerTerrainAnchors(root, () => treeBases.map((point, index) => ({
    point, parts: [{ mesh: trunks, start: index }, { mesh: canopies, start: index * 7, count: 7 }],
  })));
  return root;
}

export function makeReeds(seed: number): Group {
  const root = new Group();
  const random = randomFrom(seed);
  const reeds = new InstancedMesh(bladeGeometry(), bladeMaterial(), 170);
  const dummy = new Object3D();
  const color = new Color();
  for (let i = 0; i < reeds.count; i += 1) {
    const angle = random() * 6.2832;
    const distance = Math.sqrt(random()) * 1.6;
    const height = 0.48 + random() * 1.36;
    dummy.position.set(Math.cos(angle) * distance, 0, Math.sin(angle) * distance * 0.62);
    dummy.rotation.set((random() - 0.5) * 0.25, random() * 6.28, (random() - 0.5) * 0.4);
    dummy.scale.set(0.52 + random() * 0.64, height, 0.38 + random() * 0.65);
    dummy.updateMatrix();
    reeds.setMatrixAt(i, dummy.matrix);
    reeds.setColorAt(i, color.setHSL(0.18 + random() * 0.078, 0.54, 0.19 + random() * 0.28));
  }
  root.add(reeds);
  registerTerrainAnchors(root, () => Array.from({ length: reeds.count }, (_, index) => instanceAnchor(reeds, index)));
  return root;
}

export function makeShoreStone(seed: number): Group {
  const root = new Group();
  const random = randomFrom(seed + 8810);
  const geometry = new SphereGeometry(1, 11, 8);
  const material = new MeshStandardMaterial({ roughness: 0.6, metalness: 0.04 });
  const stone = new InstancedMesh(geometry, material, 146);
  const dummy = new Object3D();
  const shade = new Color();
  const baseHeights: number[] = [];
  let placed = 0;
  for (let i = 0; i < 320 && placed < stone.count; i += 1) {
    const t = random() * Math.PI * 2;
    const edge = shoreRadius(t) * (0.96 + random() * 0.074);
    const x = pond.x + Math.cos(t) * pond.width * edge;
    const z = pond.z + Math.sin(t) * pond.depth * edge;
    if (nearPath(x, z) || Math.sin(t * 4.0 + 0.31) + 0.56 * Math.cos(t * 11 - 0.1) < -0.22) continue;
    const radius = 0.09 + random() ** 2.7 * 0.47;
    const y = Math.max(pond.level - radius * 0.13, landHeight(x, z));
    baseHeights.push(radius * 0.12);
    dummy.position.set(x, y + radius * 0.12, z);
    dummy.rotation.set(random() * 0.28, random() * 6.28, random() * 0.27);
    dummy.scale.set(radius * (1 + random() * 0.47), radius * (0.43 + random() * 0.24), radius);
    dummy.updateMatrix();
    stone.setMatrixAt(placed, dummy.matrix);
    shade.setHSL(0.132 + random() * 0.06, 0.06 + random() * 0.13, 0.25 + random() * 0.28);
    stone.setColorAt(placed, shade);
    placed += 1;
  }
  stone.count = placed;
  stone.receiveShadow = true;
  root.add(stone);
  registerTerrainAnchors(root, () => baseHeights.map((height, index) => instanceAnchor(stone, index, height)));
  return root;
}
