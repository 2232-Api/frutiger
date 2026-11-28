import {
  Color, Group, InstancedMesh, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, SphereGeometry,
  type BufferGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Vector3Tuple } from "../../world/scene.ts";

export type Piece = {
  position: Vector3Tuple;
  scale: Vector3Tuple;
  yaw?: number;
  color?: Color;
};

export function gardenPorcelain(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color: 0xeaf4ef, roughness: 0.29, metalness: 0.12, clearcoat: 0.56, clearcoatRoughness: 0.18,
  });
}

export function placePieces(
  root: Group, geometry: BufferGeometry, material: MeshStandardMaterial, pieces: Piece[], shadow = true,
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, pieces.length);
  const transform = new Object3D();
  pieces.forEach(({ position, scale, yaw = 0, color }, index) => {
    transform.position.set(...position);
    transform.scale.set(...scale);
    transform.rotation.y = yaw;
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    if (color) mesh.setColorAt(index, color);
  });
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  root.add(mesh);
  return mesh;
}

export function joinPieces(pieces: BufferGeometry[]): BufferGeometry {
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return geometry;
}

export function addJoined(
  root: Group, pieces: BufferGeometry[], material: MeshStandardMaterial, shadow = true,
): Mesh {
  const mesh = new Mesh(joinPieces(pieces), material);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  root.add(mesh);
  return mesh;
}

export function growCanopy(
  random: () => number, x: number, y: number, z: number, size: number,
): Piece[] {
  const tint = 0.226 + random() * 0.065;
  return Array.from({ length: 5 }, (_, index) => {
    const angle = index * 2.4 + random() * 0.6;
    const spread = index === 0 ? 0 : size * (0.36 + random() * 0.3);
    const width = size * (0.44 + random() * 0.31);
    return {
      position: [x + Math.cos(angle) * spread, y + size * (index === 0 ? 1.28 : 0.68 + random() * 0.33), z + Math.sin(angle) * spread],
      scale: [width, width * (0.84 + random() * 0.64), width * (0.76 + random() * 0.35)],
      yaw: angle,
      color: new Color().setHSL(tint + random() * 0.027, 0.58 + random() * 0.25, 0.18 + random() * 0.19),
    };
  });
}

export function canopyGeometry(): SphereGeometry {
  const geometry = new SphereGeometry(1, 12, 8);
  const vertices = geometry.getAttribute("position");
  for (let i = 0; i < vertices.count; i += 1) {
    const x = vertices.getX(i);
    const y = vertices.getY(i);
    const z = vertices.getZ(i);
    const contour = 1 + 0.084 * Math.sin(x * 8 + y * 5) * Math.cos(z * 8 - y * 7);
    vertices.setXYZ(i, x * contour, y * contour, z * contour);
  }
  geometry.computeVertexNormals();
  return geometry;
}
