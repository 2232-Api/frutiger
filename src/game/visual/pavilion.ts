import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry,
  DoubleSide, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, SphereGeometry, TorusGeometry,
  TubeGeometry, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type EC = (angle: number) => number;

const constant = (value: number): EC => () => value;
const ringSize = 108;

function band(
  outerA: number, outerB: number, innerA: number, innerB: number,
  outerY: EC, innerY: EC,
  included: (angle: number) => boolean = () => true,
): BufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= ringSize; i += 1) {
    const angle = i / ringSize * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    vertices.push(cos * outerA, outerY(angle), sin * outerB, cos * innerA, innerY(angle), sin * innerB);
    if (i < ringSize && included(angle)) {
      const j = i * 2;
      indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function plate(width: number, depth: number, height: number, y: number): BufferGeometry {
  const geometry = new CylinderGeometry(1, 1, height, 96, 1);
  geometry.scale(width, 1, depth);
  geometry.translate(0, y, 0);
  return geometry;
}

function pole(from: Vector3, to: Vector3, radius: number): BufferGeometry {
  const delta = to.clone().sub(from);
  const points = [from, from.clone().addScaledVector(delta, 0.5), to];
  return new TubeGeometry(new CatmullRomCurve3(points), 4, radius, 7);
}

function merged(shapes: BufferGeometry[]): BufferGeometry {
  const geometry = mergeGeometries(shapes);
  shapes.forEach((shape) => shape.dispose());
  return geometry;
}

function add(
  root: Group, geometry: BufferGeometry, material: MeshStandardMaterial, castShadow = true, receiveShadow = true,
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  root.add(mesh);
  return mesh;
}

export function makePavilion(): Group {
  const root = new Group();
  const porcelain = new MeshPhysicalMaterial({
    color: 0xfff9ea, roughness: 0.25, metalness: 0.04, clearcoat: 0.6, clearcoatRoughness: 0.22, side: DoubleSide,
  });
  const underside = new MeshStandardMaterial({ color: 0xa3c4bc, roughness: 0.46, side: DoubleSide });
  const aqua = new MeshPhysicalMaterial({
    color: 0x67c4ca, roughness: 0.16, metalness: 0.23, clearcoat: 0.78, side: DoubleSide,
  });
  const frame = new MeshStandardMaterial({ color: 0xdae9e6, metalness: 0.5, roughness: 0.32, side: DoubleSide });
  const glass = new MeshPhysicalMaterial({
    color: 0x8adfe7, metalness: 0.18, opacity: 0.39, transparent: true, depthWrite: false,
    roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.07, side: DoubleSide,
  });
  const inner = new MeshStandardMaterial({ color: 0x4d9290, metalness: 0.12, roughness: 0.52 });
  const pale = new MeshStandardMaterial({ color: 0xe7e4cb, roughness: 0.64, side: DoubleSide });
  const highlights = new MeshStandardMaterial({
    color: 0xc7ffff, emissive: 0x3cabb4, emissiveIntensity: 0.42, roughness: 0.2, side: DoubleSide,
  });

  add(root, plate(9.93, 5.5, 0.46, -0.37), underside);
  add(root, plate(11.75, 6.65, 0.27, 0.02), pale);
  add(root, plate(11.65, 6.59, 0.14, 0.218), porcelain);
  add(root, plate(10.47, 5.55, 0.19, 0.348), porcelain);
  add(root, band(10.23, 5.33, 8.99, 4.75, constant(0.464), constant(0.464)), aqua, false);
  add(root, plate(8.98, 4.74, 0.045, 0.462), pale, false);
  add(root, plate(5.93, 2.83, 0.19, 0.61), inner);
  add(root, plate(5.89, 2.79, 0.094, 0.76), aqua);
  add(root, plate(2.9, 1.46, 0.2, 0.895), pale);
  add(root, plate(2.72, 1.41, 0.072, 1.01), porcelain);
  const centerpiece = add(root, new SphereGeometry(0.7, 23, 14), new MeshPhysicalMaterial({
    color: 0x7ed4df, metalness: 0.28, roughness: 0.12, clearcoat: 0.97,
  }), false, false);
  centerpiece.position.y = 1.92;
  centerpiece.scale.set(1.14, 0.89, 1);
  const rings: BufferGeometry[] = [];
  for (const angle of [-0.56, 0.53]) {
    const ring = new TorusGeometry(1.05, 0.023, 6, 54);
    ring.rotateX(Math.PI * 0.5 + angle);
    ring.rotateZ(angle * 0.64);
    ring.translate(0, 1.93, 0);
    rings.push(ring);
  }
  add(root, merged(rings), highlights, false, false);


  const end = Math.PI * 2;
  const side = (angle: number) => 0.56 * Math.cos(angle - 0.38) + 0.34 * Math.sin(2 * angle + 0.4);
  const glassTop: EC = (angle) => 3.75 + side(angle);
  const roofEdge: EC = (angle) => 4.17 + side(angle);
  const upperRound: EC = (angle) => 5.17 + side(angle) * 0.48;
  const centerRoof: EC = (angle) => 5.42 + Math.sin(angle + 0.24) * 0.16;
  const noDoor = (angle: number) => angle < 0.95 || angle > 1.33;
  const glassMesh = add(root, band(9.83, 5.16, 9.11, 4.8, constant(0.53), glassTop, noDoor), glass, false, false);
  glassMesh.renderOrder = 1;

  const columns: BufferGeometry[] = [];
  for (let i = 0; i < 36; i += 1) {
    const angle = i / 36 * end;
    if (!noDoor(angle)) continue;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    columns.push(pole(new Vector3(c * 9.84, 0.52, s * 5.17), new Vector3(c * 9.12, glassTop(angle), s * 4.81), i % 3 === 0 ? 0.056 : 0.034));
  }
  for (const angle of [0.95, 1.33]) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    columns.push(pole(new Vector3(c * 9.92, 0.47, s * 5.19), new Vector3(c * 9.12, glassTop(angle), s * 4.82), 0.1));
  }
  add(root, merged(columns), frame);
  add(root, band(9.99, 5.25, 9.91, 5.17, constant(0.65), constant(0.65), noDoor), frame, false);
  add(root, band(9.95, 5.24, 9.88, 5.19, constant(0.56), constant(0.53), noDoor), aqua, false);
  add(root, band(10.94, 5.83, 9.09, 4.77, roofEdge, glassTop), underside, true, true);
  add(root, band(11.36, 6.08, 10.94, 5.83, (angle) => roofEdge(angle) + 0.15, roofEdge), porcelain);
  add(root, band(11.59, 6.14, 11.36, 6.08, (angle) => roofEdge(angle) + 0.24, (angle) => roofEdge(angle) + 0.15), highlights, false);
  add(root, band(11.59, 6.14, 10.7, 5.63, (angle) => roofEdge(angle) + 0.24, (angle) => roofEdge(angle) + 0.48), porcelain);
  add(root, band(10.7, 5.63, 7.21, 3.63, (angle) => roofEdge(angle) + 0.48, upperRound), porcelain);
  add(root, band(7.21, 3.63, 4.88, 2.42, upperRound, centerRoof), porcelain);
  add(root, band(4.88, 2.42, 4.63, 2.28, centerRoof, (angle) => centerRoof(angle) + 0.045), aqua);
  add(root, band(4.63, 2.28, 0.001, 0.001, (angle) => centerRoof(angle) + 0.045, constant(5.98)), aqua);

  const steps: BufferGeometry[] = [];
  for (let i = 0; i < 3; i += 1) {
    const step = new BoxGeometry(2.64 + i * 0.3, 0.11, 0.46);
    step.rotateY(0.17);
    step.translate(4.14 + i * 0.07, 0.39 - i * 0.09, 5.84 + i * 0.37);
    steps.push(step);
  }
  add(root, merged(steps), porcelain);
  return root;
}
