import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Euler, Group, InstancedMesh,
  Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, SphereGeometry, Vector3,
} from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { positionGeometry, positionLocal, sin, uniform, vec3 } from "three/tsl";
import { instanceAnchor, registerTerrainAnchors } from "../terrain-conform.ts";
import { branchingTrunk, leafClusterGeometry, leafMaterial } from "./foliage.ts";
import { randomFrom, smooth, surfaceNoise } from "./noise.ts";
import { pavingMaterial, turfMaterial } from "./surface-textures.ts";

export const pond = { x: -2, z: -11, width: 25, depth: 18, level: -0.46 };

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

export function makeLandscape(seed: number): Group {
  const root = new Group();
  const geometry = new PlaneGeometry(240, 210, 132, 118);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -29);
  const vertices = geometry.getAttribute("position");
  const colors = new Float32Array(vertices.count * 3);
  const base = new Color(0x2f661d);
  const sunlit = new Color(0x86a83b);
  const distant = new Color(0x578356);
  const sand = new Color(0xaf9c68);
  const below = new Color(0x648d6a);
  const color = new Color();
  for (let i = 0; i < vertices.count; i += 1) {
    const x = vertices.getX(i);
    const z = vertices.getZ(i);
    const y = landHeight(x, z);
    const n = 0.73 * surfaceNoise(x * 0.12, z * 0.12, seed)
      + 0.27 * surfaceNoise(x * 0.31, z * 0.31, seed + 61);
    vertices.setY(i, y);
    color.copy(base).lerp(sunlit, 0.28 + n * 0.61 + smooth(0.3, 7, y) * 0.11);
    color.lerp(distant, smooth(45, 115, Math.hypot(x, z + 5)) * 0.60);
    color.lerp(sand, (1 - smooth(0.98 + n * 0.02, 1.063 + n * 0.035, shoreline(x, z))) * 0.85);
    color.lerp(below, (1 - smooth(-1.8, -0.55, y)) * 0.68);
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const terrain = new Mesh(geometry, turfMaterial(seed));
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

function ribbon(width: number, yOffset: number, color: number, line = false, points = pathPoints, paved = false): Mesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const across = 5;
  let distance = 0;
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i]!;
    const before = points[Math.max(0, i - 1)]!;
    const after = points[Math.min(points.length - 1, i + 1)]!;
    distance += before.distanceTo(point);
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
      uvs.push(j / across, distance / 3.8);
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
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, paved ? pavingMaterial(color) : new MeshStandardMaterial({ color, roughness: 0.78 }));
  mesh.receiveShadow = true;
  return mesh;
}

export function makeWalkway(): Group {
  const root = new Group();
  root.add(ribbon(3.45, 0.13, 0x9aaf78),
    ribbon(3.17, 0.17, 0xf0ecdd, false, pathPoints, true), ribbon(0.025, 0.18, 0x9fbcad, true));
  return root;
}

export function makePromenade(): Group {
  const root = new Group();
  root.add(
    ribbon(3.56, 0.19, 0x9aaf78, false, promenadePoints),
    ribbon(3.32, 0.225, 0xf0ecdd, false, promenadePoints, true),
    ribbon(0.033, 0.238, 0x6caaa9, true, promenadePoints),
  );
  return root;
}

function nearPath(x: number, z: number): boolean {
  return pathPoints.some((point) => (x - point.x) ** 2 + (z - point.z) ** 2 < 3.45);
}

function grassMaterial(root: Group): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.9, side: DoubleSide, vertexColors: true });
  const time = uniform(0);
  const gust = sin(positionLocal.x.mul(0.47).add(positionLocal.z.mul(0.32)).add(time.mul(1.42)));
  const ripple = sin(positionLocal.z.mul(0.95).sub(positionLocal.x.mul(0.69)).add(time.mul(2.17)));
  const flexibility = positionGeometry.y.pow(2).mul(0.11);
  material.positionNode = positionLocal.add(vec3(gust.mul(flexibility), 0, ripple.mul(flexibility).mul(0.67)));
  root.userData.artUpdate = (elapsed: number) => { time.value = elapsed; };
  return material;
}

function bladeGeometry(reed = false): BufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];
  const colors: number[] = [];
  const strands = [
    { x: -0.070, z: -0.026, lean: -0.27, yaw: 0.22, height: 0.62 },
    { x: 0.002, z: 0.025, lean: 0.23, yaw: 2.15, height: 0.89 },
    { x: 0.057, z: -0.017, lean: 0.27, yaw: 0.92, height: 0.72 },
    { x: 0.014, z: 0.054, lean: 0.32, yaw: 3.45, height: 0.55 },
  ];
  const segments = reed ? 3 : 2;
  for (const { x, z, lean, yaw, height } of (reed ? strands : strands.slice(0, 3))) {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const first = vertices.length / 3;
    for (let point = 0; point <= segments; point += 1) {
      const t = point / segments;
      const reach = lean * t * t;
      const width = (reed ? 0.026 : 0.018) * (1 - t * 0.98);
      vertices.push(
        x + cos * reach - sin * width, height * t, z + sin * reach + cos * width,
        x + cos * reach + sin * width, height * t, z + sin * reach - cos * width,
      );
      const shade = 0.30 + t * 0.71;
      colors.push(shade, shade * 0.92, shade * 0.71, shade * 0.91, shade * 0.87, shade * 0.65);
      if (point < segments) {
        const i = first + point * 2;
        indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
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
    { x: 29, z: 27, width: 38, depth: 45, density: 5900 },
    { x: 0, z: 26, width: 35, depth: 37, density: 2550 },
    { x: -20, z: 4, width: 25, depth: 27, density: 2500 },
    { x: 5, z: 9.8, width: 38, depth: 13, density: 2700 },
    { x: -9, z: -37, width: 53, depth: 12, density: 2100 },
  ];
  const grass = new InstancedMesh(bladeGeometry(), grassMaterial(root), fields.reduce((count, field) => count + field.density, 0));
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
      const patch = surfaceNoise(x * 0.41, z * 0.37, seed);
      const size = 0.12 + random() * (0.24 + patch * 0.27);
      dummy.position.set(x, y + 0.015, z);
      dummy.rotation.set(0, random() * Math.PI * 2, (random() - 0.5) * 0.33);
      dummy.scale.set(size * (1.15 + random()), size, size * 1.28);
      dummy.updateMatrix();
      grass.setMatrixAt(bladeCount, dummy.matrix);
      grass.setColorAt(bladeCount, color.setHSL(0.208 + random() * 0.073, 0.45 + random() * 0.24, 0.20 + random() * 0.18));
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

export function makeGrove(seed: number, woodland: boolean): Group {
  const root = new Group();
  const random = randomFrom(seed);
  const count = woodland ? 9 : 6;
  const canopies = new InstancedMesh(leafClusterGeometry(seed + 1159, woodland ? 34 : 86), leafMaterial(), count * 7);
  const trunks = new InstancedMesh(
    branchingTrunk(seed + 989), new MeshStandardMaterial({ color: 0x665844, roughness: 0.93 }), count,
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
      canopies.setColorAt(i * 7 + j, color.setHSL(hue + random() * 0.017,
        0.48 + random() * 0.19, 0.18 + random() * 0.15 + (1 - tier) * 0.075));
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
  const reeds = new InstancedMesh(bladeGeometry(true), grassMaterial(root), 170);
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
  const vertices = geometry.getAttribute("position");
  const tints = new Float32Array(vertices.count * 3);
  for (let i = 0; i < vertices.count; i += 1) {
    const x = vertices.getX(i);
    const y = vertices.getY(i);
    const z = vertices.getZ(i);
    const mineral = surfaceNoise(x * 3.8 + y * 2.3, z * 4.5 + y * 1.6, seed);
    const facets = 0.91 + mineral * 0.16;
    vertices.setXYZ(i, x * facets, y * (facets + z * 0.12), z * (facets - x * 0.09));
    const value = 0.67 + mineral * 0.33;
    tints.set([value, value * 0.98, value * 0.92], i * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(tints, 3));
  geometry.computeVertexNormals();
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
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
    shade.setHSL(0.085 + random() * 0.084, 0.04 + random() * 0.14, 0.19 + random() * 0.29);
    stone.setColorAt(placed, shade);
    placed += 1;
  }
  stone.count = placed;
  stone.receiveShadow = true;
  root.add(stone);
  registerTerrainAnchors(root, () => baseHeights.map((height, index) => instanceAnchor(stone, index, height)));
  return root;
}
