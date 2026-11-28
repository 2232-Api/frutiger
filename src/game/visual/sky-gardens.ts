import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Float32BufferAttribute,
  Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry,
  TubeGeometry, Vector2, Vector3,
} from "three";
import { registerTerrainPivot } from "../terrain-conform.ts";
import { leafClusterGeometry, leafMaterial } from "./foliage.ts";
import { addJoined, gardenPorcelain, growCanopy, joinPieces, placePieces, type Piece } from "./garden-meshes.ts";
import { paneGlass, solidGlass } from "./glass.ts";
import { randomFrom } from "./noise.ts";

const fullTurn = Math.PI * 2;

function profile(points: [radius: number, y: number][], segments = 48): LatheGeometry {
  return new LatheGeometry(points.map(([radius, y]) => new Vector2(radius, y)), segments);
}

function serviceCore(root: Group, radius: number): void {
  const core = new Mesh(new CylinderGeometry(radius * 0.8, radius, 27.9, 24), new MeshStandardMaterial({
    color: 0x8ca39a, metalness: 0.12, roughness: 0.52,
  }));
  core.position.y = 14.6;
  core.castShadow = true;
  core.receiveShadow = true;
  root.add(core);
}

function foundation(root: Group, radius: number, landing: number): void {
  addJoined(root, [
    profile([[0, -2.3], [landing * 0.96, -2.3], [landing, 0.32], [landing * 0.94, 0.45], [0, 0.45]]),
    profile([[0, 0.44], [radius, 0.44], [radius, 0.63], [radius * 0.93, 0.76], [0, 0.76]]),
  ], gardenPorcelain());
}

function populateTerraces(root: Group, seed: number, ground: BufferGeometry, terraces: Piece[], canopies: Piece[], trunks: Piece[]): void {
  placePieces(root, ground, new MeshStandardMaterial({ color: 0x578d24, roughness: 0.89 }), terraces);
  const foliage = placePieces(root, leafClusterGeometry(seed + 843, 24), leafMaterial(), canopies, false);
  const stems = placePieces(
    root, new CylinderGeometry(0.43, 1, 1, 6), new MeshStandardMaterial({ color: 0x655740 }), trunks, false,
  );
  root.userData.vegetation = [foliage, stems];
}

function terraceTree(
  random: ReturnType<typeof randomFrom>, canopies: Piece[], trunks: Piece[], x: number, y: number, z: number, size: number,
): void {
  canopies.push(...growCanopy(random, x, y, z, size));
  trunks.push({ position: [x, y + size * 0.58, z], scale: [size * 0.1, size * 1.16, size * 0.1] });
}

const shell: [number, number][] = [[0.29, -1.26], [0.52, -1.19], [0.72, -1.04], [0.89, -0.77], [0.976, -0.43], [1, -0.18], [0.989, 0.12], [0.95, 0.33]];

function terraceInterior(): BufferGeometry {
  const floor = profile([[0, -1.2], [0.43, -1.2], [0.66, -1.02], [0.76, -0.81], [0.76, -0.68], [0, -0.68]]);
  const columns = Array.from({ length: 12 }, (_, index) => {
    const angle = index * fullTurn / 12;
    return new CylinderGeometry(0.014, 0.018, 0.99, 6).translate(Math.sin(angle) * 0.72, -0.18, Math.cos(angle) * 0.72);
  });
  return joinPieces([floor, ...columns]);
}

function shellSeams(): BufferGeometry {
  const rails = [
    profile([[0.889, -0.781], [0.9, -0.766], [0.901, -0.738]]),
    profile([[0.975, -0.44], [0.981, -0.434], [0.985, -0.407]]),
  ];
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let column = 0; column < 32; column += 1) {
    const angle = column * fullTurn / 32;
    const start = vertices.length / 3;
    shell.slice(1).forEach(([radius, y], row) => {
      for (const side of [-1, 1]) {
        const at = angle + side * 0.0026;
        vertices.push(Math.sin(at) * (radius + 0.0017), y, Math.cos(at) * (radius + 0.0017));
      }
      if (row > 0) {
        const end = start + row * 2;
        indices.push(end - 2, end - 1, end, end - 1, end + 1, end);
      }
    });
  }
  const railsGeometry = new BufferGeometry();
  railsGeometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  railsGeometry.setIndex(indices);
  railsGeometry.computeVertexNormals();
  // Match the lathe UV attribute so the rails can share one batch.
  railsGeometry.setAttribute("uv", new Float32BufferAttribute(new Float32Array(vertices.length / 3 * 2), 2));
  return joinPieces([...rails, railsGeometry]);
}

export function makeTerraceTower(seed: number): Group {
  const root = new Group();
  registerTerrainPivot(root);
  const random = randomFrom(seed);
  const decks: Piece[] = [];
  const lawns: Piece[] = [];
  const canopies: Piece[] = [];
  const trunks: Piece[] = [];
  const floors = [5.15, 8.9, 12.6, 16.55, 20.3, 24.1, 27.65];
  for (const [index, level] of floors.entries()) {
    const angle = index * 1.94 + 0.45;
    const spread = 1.25 + random() * 0.9;
    const x = Math.cos(angle) * spread;
    const z = Math.sin(angle) * spread;
    const radius = 6.75 - index * 0.43 + random() * 0.54;
    const depth = radius * (0.65 + random() * 0.18);
    const yaw = angle * 0.65;
    const scale: Piece["scale"] = [radius, 1.4 - index * 0.055, depth];
    decks.push({ position: [x, level, z], scale, yaw });
    lawns.push({ position: [x, level + scale[1] * 0.51, z], scale: [radius * 0.89, 0.17, depth * 0.89], yaw });
    for (let grove = 0; grove < 3; grove += 1) {
      const around = grove * 2.05 + index * 0.79;
      for (let tree = 0; tree < 3; tree += 1) {
        const a = around + (tree - 1) * 0.22;
        const dx = Math.cos(a) * radius * (0.63 + random() * 0.13);
        const dz = Math.sin(a) * depth * (0.63 + random() * 0.12);
        const size = (tree === 1 ? 0.91 : 0.51) + random() * 0.38;
        terraceTree(random, canopies, trunks, x + dx * Math.cos(yaw) + dz * Math.sin(yaw),
          level + scale[1] * 0.58, z + dz * Math.cos(yaw) - dx * Math.sin(yaw), size);
      }
    }
  }

  foundation(root, 4.1, 5.45);
  serviceCore(root, 1.31);
  const glazing = paneGlass(0.063);
  const shaft = profile([[2.29, 0.77], [2.22, 2.1], [1.96, 13.2], [1.9, 25.1], [1.58, 29.3]]);
  addJoined(root, [shaft], glazing, false);
  const fins = Array.from({ length: 7 }, (_, index) => profile([[2.2 - index * 0.04, 1.9 + index * 3.9], [2.25 - index * 0.04, 2.09 + index * 3.9]]));
  addJoined(root, fins, gardenPorcelain(), false);

  placePieces(root, terraceInterior(), gardenPorcelain(), decks, false);
  placePieces(root, profile(shell), glazing, decks, false);
  placePieces(root, profile([[0.95, 0.27], [0.992, 0.28], [1.011, 0.37], [1.0, 0.47], [0.965, 0.51], [0, 0.51]]), gardenPorcelain(), decks);
  placePieces(root, shellSeams(), new MeshStandardMaterial({ color: 0x9fbfc5, metalness: 0.32, roughness: 0.34 }), decks, false);
  populateTerraces(root, seed, new CylinderGeometry(1, 1, 1, 40), lawns, canopies, trunks);

  const crown = new Mesh(new SphereGeometry(1, 28, 16), solidGlass(0.55));
  crown.position.set(0, 29.6, 0);
  crown.scale.set(1.95, 1.13, 1.95);
  root.add(crown);
  return root;
}

export function makeLanternTower(seed: number): Group {
  const root = new Group();
  registerTerrainPivot(root);
  const random = randomFrom(seed);
  foundation(root, 3.97, 5.2);
  serviceCore(root, 1.3);
  const shaft = profile([[3.15, 0.76], [3.35, 2.4], [3.32, 9], [3.06, 19.5], [2.91, 28.3]]);
  addJoined(root, [shaft], paneGlass(0.045), false);

  const mullions = Array.from({ length: 28 }, (_, index) => {
    const a = index * fullTurn / 28;
    const points = ([[3.16, 0.83], [3.358, 2.4], [3.327, 9], [3.067, 19.5], [2.917, 27.9]] as const)
      .map(([radius, y]) => new Vector3(Math.sin(a) * radius, y, Math.cos(a) * radius));
    return new TubeGeometry(new CatmullRomCurve3(points), 28, index % 7 === 0 ? 0.055 : 0.021, 5, false);
  });
  addJoined(root, mullions, new MeshStandardMaterial({ color: 0x85b4c2, metalness: 0.24, roughness: 0.37 }), false);

  const floors: Piece[] = [];
  for (let index = 0; index < 23; index += 1) {
    const y = 2.6 + index * 1.1;
    const radius = 3.46 - Math.max(0, y - 8) * 0.023;
    floors.push({ position: [0, y, 0], scale: [radius, 1, radius] });
  }
  placePieces(root, profile([[0, -0.11], [0.99, -0.105], [1, -0.042], [1, 0.035], [0.98, 0.09], [0, 0.09]], 40), gardenPorcelain(), floors);
  const crownShape = [[0, 26.45], [2.8, 26.45], [4.4, 26.57], [5.62, 26.96], [6.12, 27.39], [6.05, 27.63], [5.65, 27.89], [0, 27.89]] satisfies [number, number][];
  addJoined(root, [profile(crownShape)], gardenPorcelain());
  addJoined(root, [profile([[6.108, 27.366], [6.129, 27.394], [6.116, 27.453], [6.105, 27.462]])],
    new MeshStandardMaterial({ color: 0x67b3c2, metalness: 0.31, roughness: 0.26 }), false);
  const lawns: Piece[] = [{ position: [0, 27.96, 0], scale: [5.28, 0.18, 5.28] }];
  const canopies: Piece[] = [];
  const trunks: Piece[] = [];
  for (let index = 0; index < 15; index += 1) {
    const angle = index * fullTurn / 15;
    const radius = 3.99 + (random() - 0.5) * 1.5;
    terraceTree(random, canopies, trunks, Math.sin(angle) * radius, 28, Math.cos(angle) * radius, 0.68 + random() * 0.51);
  }
  populateTerraces(root, seed, new CylinderGeometry(1, 1, 1, 40), lawns, canopies, trunks);
  const lantern = new Mesh(new SphereGeometry(1, 22, 12), solidGlass(0.35));
  lantern.position.y = 28.27;
  lantern.scale.set(2.6, 0.84, 2.6);
  root.add(lantern);
  return root;
}

const span = 16;

function bridgeRise(x: number): number {
  return 0.6 * (1 - (x / (span / 2)) ** 2);
}

function deckSkin(section: [z: number, y: number][]): BufferGeometry {
  const vertices: number[] = [];
  const triangles: number[] = [];
  for (let i = 0; i <= 20; i += 1) {
    const x = (i / 20 - 0.5) * span;
    section.forEach(([z, y], j) => {
      vertices.push(x, y + bridgeRise(x), z);
      if (i === 20 || j === section.length - 1) return;
      const a = i * section.length + j;
      const b = a + section.length;
      triangles.push(a, a + 1, b, b, a + 1, b + 1);
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeSkybridge(): Group {
  const root = new Group();
  const structure = new Mesh(deckSkin([
    [-1.53, 0.15], [1.53, 0.15], [1.52, -0.08], [1.34, -0.33], [0.99, -0.48],
    [-0.99, -0.48], [-1.34, -0.33], [-1.52, -0.08], [-1.53, 0.15],
  ]), gardenPorcelain());
  structure.castShadow = true;
  structure.receiveShadow = true;
  root.add(structure);

  const rails: BufferGeometry[] = [];
  const posts: BufferGeometry[] = [];
  const glass = paneGlass(0.024);
  for (const z of [-1.43, 1.43]) {
    root.add(new Mesh(deckSkin([[z, 0.21], [z, 1.17]]), glass));
    for (const y of [0.23, 1.2]) {
      const points = [-8, -4, 0, 4, 8].map((x) => new Vector3(x, y + bridgeRise(x), z));
      rails.push(new TubeGeometry(new CatmullRomCurve3(points), 24, y > 1 ? 0.052 : 0.035, 7, false));
    }
    for (let i = 0; i <= 16; i += 1) {
      const x = i - span / 2;
      posts.push(new BoxGeometry(0.065, 1.03, 0.065).translate(x, bridgeRise(x) + 0.7, z));
    }
  }
  addJoined(root, [...rails, ...posts], new MeshStandardMaterial({ color: 0xbcdcdc, metalness: 0.38, roughness: 0.28 }), false);
  return root;
}
