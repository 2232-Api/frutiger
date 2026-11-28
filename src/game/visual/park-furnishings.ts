import {
  CatmullRomCurve3, Color, CylinderGeometry, Group, InstancedMesh,
  Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { registerTerrainPivot } from "../terrain-conform.ts";
import { leafClusterGeometry, leafMaterial } from "./foliage.ts";
import { addJoined, gardenPorcelain, growCanopy, placePieces, type Piece } from "./garden-meshes.ts";
import { randomFrom } from "./noise.ts";
import { cedarMaterial } from "./surface-textures.ts";
import type { EnvironmentSettings } from "../../world/scene.ts";

function hoop(radius: number, tube: number, y: number): TorusGeometry {
  return new TorusGeometry(radius, tube, 10, 48).rotateX(-Math.PI / 2).translate(0, y, 0);
}

export function makeParkBench(): Group {
  const root = new Group();
  const ribs: TubeGeometry[] = [];
  for (const x of [-0.88, 0.88]) {
    const points = ([[0.38, 0.04], [0.38, 0.31], [0.28, 0.5], [-0.28, 0.5], [-0.38, 0.43], [-0.4, 0.06]] as const)
      .map(([z, y]) => new Vector3(x, y, z));
    const back = ([[-0.21, 0.44], [-0.32, 0.59], [-0.46, 1], [-0.49, 1.1]] as const).map(([z, y]) => new Vector3(x, y, z));
    const arm = ([[0.22, 0.48], [0.23, 0.73], [0.09, 0.79], [-0.38, 0.77]] as const).map(([z, y]) => new Vector3(x, y, z));
    for (const line of [points, back, arm]) ribs.push(new TubeGeometry(new CatmullRomCurve3(line), 18, 0.042, 8, false));
  }
  addJoined(root, ribs, new MeshStandardMaterial({ color: 0xc8e5e5, metalness: 0.62, roughness: 0.24 }));
  const slats = [
    ...Array.from({ length: 5 }, (_, index) =>
      new RoundedBoxGeometry(2.15, 0.052, 0.101, 2, 0.021).translate(0, 0.51, 0.33 - index * 0.133)),
    ...Array.from({ length: 4 }, (_, index) =>
      new RoundedBoxGeometry(2.15, 0.087, 0.057, 2, 0.021).rotateX(-0.18).translate(0, 0.69 + index * 0.122, -0.347 - index * 0.044)),
  ];
  addJoined(root, slats, cedarMaterial());
  return root;
}

export function makeFlowerPlanter(seed: number): Group {
  const root = new Group();
  registerTerrainPivot(root);
  addJoined(root, [
    new CylinderGeometry(1, 0.88, 0.66, 32).translate(0, -0.08, 0),
    hoop(0.959, 0.066, 0.248),
  ], gardenPorcelain());
  addJoined(root, [new CylinderGeometry(0.9, 0.9, 0.05, 32).translate(0, 0.234, 0)], new MeshStandardMaterial({
    color: 0x4f572f, roughness: 0.98,
  }));

  const random = randomFrom(seed);
  const leaves: Piece[] = [];
  const petals: Piece[] = [];
  const centers: Piece[] = [];
  const palette = [0xffad44, 0xffebe2, 0xe65089, 0x826bda, 0xf07554];
  const featured = (seed >>> 7) % palette.length;
  for (let flower = 0; flower < 27; flower += 1) {
    const angle = flower * 2.39996;
    const distance = Math.sqrt(flower / 27) * 0.83;
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    const y = 0.4 + random() * 0.32 - distance * 0.14;
    for (const side of [-1, 1]) {
      const leaf = angle + side * 0.98;
      leaves.push({
        position: [x + Math.cos(leaf) * 0.09, (y + 0.24) / 2, z + Math.sin(leaf) * 0.09],
        scale: [0.142, 0.08, 0.054], yaw: -leaf,
        color: new Color().setHSL(0.22 + random() * 0.09, 0.68, 0.22 + random() * 0.15),
      });
    }
    const color = new Color(palette[random() > 0.26 ? featured : Math.floor(random() * palette.length)]);
    const size = 0.05 + random() * 0.038;
    for (let index = 0; index < 5; index += 1) {
      const a = angle + index * Math.PI * 0.4;
      petals.push({
        position: [x + Math.cos(a) * size, y, z - Math.sin(a) * size],
        scale: [size * 0.95, size * 0.32, size * 0.58], yaw: a, color,
      });
    }
    leaves.push({ position: [x, (y + 0.22) / 2, z], scale: [0.018, (y - 0.22) * 0.54, 0.022], color: new Color(0x4d752a) });
    centers.push({ position: [x, y + 0.017, z], scale: [size * 0.53, size * 0.27, size * 0.53] });
  }
  const green = placePieces(root, new SphereGeometry(1, 8, 5), new MeshStandardMaterial({ roughness: 0.84 }), leaves, false);
  const flowers = placePieces(root, new SphereGeometry(1, 8, 5), new MeshStandardMaterial({ roughness: 0.76 }), petals, false);
  const pollen = placePieces(root, new SphereGeometry(1, 7, 4), new MeshStandardMaterial({ color: 0xffcb51 }), centers, false);
  // Keep a complete flower head visible together as vegetation density changes.
  root.userData.artUpdate = (_time: number, settings: EnvironmentSettings) => {
    const count = Math.floor(centers.length * settings.vegetation);
    const sizes = [count * 3, count * 5, count];
    if (pollen.count === count) return;
    [green, flowers, pollen].forEach((mesh, index) => {
      mesh.count = sizes[index]!;
      mesh.boundingBox = null;
      mesh.boundingSphere = null;
    });
  };
  return root;
}

export function makeGardenCanopy(seed: number): Group {
  const root = new Group();
  registerTerrainPivot(root);
  const base: Piece[] = [{ position: [0, -0.57, 0], scale: [4.2, 1.65, 3.15] }];
  placePieces(root, new CylinderGeometry(1, 0.96, 1, 48), gardenPorcelain(), base);
  const columns: TubeGeometry[] = [];
  for (let i = 0; i < 5; i += 1) {
    const a = (i + 0.5) * Math.PI * 2 / 5;
    const points = [
      new Vector3(Math.cos(a) * 1.36, 0.31, Math.sin(a) * 1.17),
      new Vector3(Math.cos(a) * 1.58, 1.7, Math.sin(a) * 1.28),
      new Vector3(Math.cos(a) * 2.58, 2.72, Math.sin(a) * 1.91),
      new Vector3(Math.cos(a) * 3.41, 3.03, Math.sin(a) * 2.46),
    ];
    columns.push(new TubeGeometry(new CatmullRomCurve3(points), 15, 0.117, 8, false));
  }
  addJoined(root, columns, gardenPorcelain());

  const roof = placePieces(root, new SphereGeometry(1, 48, 16), gardenPorcelain(), [
    { position: [0, 3.21, 0], scale: [4.35, 0.37, 3.29] },
  ]);
  roof.receiveShadow = false;
  const fascia = hoop(1, 0.008, 0);
  fascia.scale(4.34, 1.9, 3.28);
  fascia.translate(0, 3.23, 0);
  addJoined(root, [fascia], new MeshPhysicalMaterial({ color: 0x4fabb9, metalness: 0.33, roughness: 0.23 }), false);
  placePieces(root, new SphereGeometry(1, 32, 12), new MeshStandardMaterial({ color: 0x638b2e, roughness: 0.9 }), [
    { position: [0, 3.49, 0], scale: [3.1, 0.18, 2.18] },
  ]);
  placePieces(root, new CylinderGeometry(1, 0.94, 1, 40), new MeshStandardMaterial({ color: 0xae8552, roughness: 0.53 }), [
    { position: [0, 0.5, 0], scale: [1.27, 0.34, 1.12] },
  ]);
  addJoined(root, [new CylinderGeometry(0.68, 0.53, 0.23, 32).translate(0, 0.74, 0)], gardenPorcelain());
  const random = randomFrom(seed);
  const crowns = growCanopy(random, 0, 0.8, 0, 0.68);
  for (let tree = 0; tree < 12; tree += 1) {
    const angle = tree * 2.39996;
    const radius = Math.sqrt(tree / 12) * 2.53;
    crowns.push(...growCanopy(random, Math.cos(angle) * radius, 3.49, Math.sin(angle) * radius * 0.67, 0.28 + random() * 0.33));
  }
  root.userData.vegetation = [placePieces(root, leafClusterGeometry(seed + 443, 43), leafMaterial(), crowns)];
  return root;
}

export function makePetalFountain(): Group {
  const root = new Group();
  registerTerrainPivot(root);
  const basinLift = 0.17;
  addJoined(root, [
    new CylinderGeometry(2.7, 2.47, 1.21, 56).translate(0, -0.155, 0),
    hoop(2.56, 0.117, 0.37 + basinLift),
  ], gardenPorcelain());
  const water = new MeshPhysicalMaterial({
    color: 0x07859e, metalness: 0.16, roughness: 0.22, clearcoat: 0.63, clearcoatRoughness: 0.16,
  });
  addJoined(root, [
    new CylinderGeometry(2.48, 2.48, 0.043, 56).translate(0, 0.31 + basinLift, 0),
    hoop(2.42, 0.037, 0.32 + basinLift),
  ], water, false);
  addJoined(root, [new CylinderGeometry(0.33, 0.43, 0.45, 36).translate(0, 0.51 + basinLift, 0)], gardenPorcelain());
  addJoined(root, [new SphereGeometry(0.19, 24, 12).scale(1, 0.64, 1).translate(0, 0.8 + basinLift, 0)], water, false);

  const jets: CatmullRomCurve3[] = [];
  for (let index = 0; index < 8; index += 1) {
    const a = index * Math.PI / 4;
    const points = ([[0.14, 0.84], [0.52, 1.41], [1.0, 1.58], [1.48, 1.25], [1.94, 0.34]] as const)
      .map(([r, y]) => new Vector3(Math.cos(a) * r, y + basinLift, Math.sin(a) * r));
    jets.push(new CatmullRomCurve3(points));
  }
  const spray = new MeshPhysicalMaterial({
    color: 0xa8edf5, emissive: 0x1b7485, emissiveIntensity: 0.2, metalness: 0.05,
    transparent: true, opacity: 0.65, depthWrite: false, roughness: 0.1, clearcoat: 1,
  });
  addJoined(root, jets.map((jet) => new TubeGeometry(jet, 15, 0.019, 6, false)), spray, false);
  const droplets = new InstancedMesh(new SphereGeometry(1, 8, 5), new MeshStandardMaterial({
    color: 0xb5f6fb, emissive: 0x337583, emissiveIntensity: 0.32, roughness: 0.19,
  }), jets.length * 5);
  droplets.frustumCulled = false;
  root.add(droplets);

  const transform = new Object3D();
  root.userData.artUpdate = (time: number, { waterMotion }: EnvironmentSettings) => {
    jets.forEach((jet, index) => {
      for (let i = 0; i < 5; i += 1) {
        const travel = (time * 0.53 * waterMotion + i / 5 + index * 0.039) % 1;
        jet.getPointAt(travel, transform.position);
        transform.scale.set(0.025, 0.035 + travel * 0.022, 0.025);
        transform.updateMatrix();
        droplets.setMatrixAt(index * 5 + i, transform.matrix);
      }
    });
    droplets.instanceMatrix.needsUpdate = true;
  };
  return root;
}
