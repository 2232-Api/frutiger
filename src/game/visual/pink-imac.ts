import {
  BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, Float32BufferAttribute, Group, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { MeshPhysicalNodeMaterial } from "three/webgpu";
import { color, exp, mix, positionLocal, smoothstep } from "three/tsl";
import { registerTerrainPivot } from "../terrain-conform.ts";
import { addJoined } from "./garden-meshes.ts";

function makeShell(): BufferGeometry {
  // Sections are [depth, half-width, bottom, top]. The top leans into the wide shoulders
  // by the display, and the lower case stays full where it wraps around the back of the CRT.
  const sections = [
    [-1.88, 0, 1.10, 1.10],
    [-1.81, 0.49, 0.64, 1.51],
    [-1.61, 0.92, 0.43, 1.87],
    [-1.25, 1.20, 0.31, 2.20],
    [-0.73, 1.39, 0.25, 2.55],
    [-0.14, 1.49, 0.22, 2.82],
    [0.47, 1.56, 0.19, 2.96],
    [0.89, 1.56, 0.17, 2.96],
    [1.08, 1.51, 0.20, 2.88],
  ] as const;
  const lower = new CatmullRomCurve3(sections.map(([z, w, y]) => new Vector3(w, y, z)), false, "catmullrom");
  const upper = new CatmullRomCurve3(sections.map(([z, , , y]) => new Vector3(0, y, z)), false, "catmullrom");
  const positions: number[] = [];
  const indices: number[] = [];
  const rows = 36;
  const sides = 64;

  for (let row = 0; row <= rows; row += 1) {
    const t = row / rows;
    const { x: width, y: bottom, z } = lower.getPoint(t);
    const { y: top } = upper.getPoint(t);
    const power = 1 - 0.56 * t;
    for (let side = 0; side < sides; side += 1) {
      const angle = side * Math.PI * 2 / sides;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const x = width * Math.sign(cos) * Math.abs(cos) ** power;
      const y = (top + bottom + (top - bottom) * Math.sign(sin) * Math.abs(sin) ** power) / 2;
      positions.push(x, y, z - 0.18 * y / 3);

      if (row < rows) {
        const a = row * sides + side;
        const b = row * sides + (side + 1) % sides;
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  }
  const front = rows * sides;
  for (let side = 1; side < sides - 1; side += 1) {
    indices.push(front, front + side, front + side + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function makeScreen(): BufferGeometry {
  const halfWidth = 1.20;
  const halfHeight = 0.865;
  const radius = 0.14;
  const geometry = new PlaneGeometry(halfWidth * 2, halfHeight * 2, 40, 32);
  const positions = geometry.getAttribute("position");
  const colors: number[] = [];
  const glass = new Color(0x181a36);
  const sky = new Color(0x608da6);
  const lilac = new Color(0x916986);
  const tint = new Color();

  for (let index = 0; index < positions.count; index += 1) {
    const px = positions.getX(index);
    const py = positions.getY(index);
    const cornerX = Math.max(0, (Math.abs(px) - halfWidth + radius) / radius);
    const cornerY = Math.max(0, (Math.abs(py) - halfHeight + radius) / radius);
    const x = px - Math.sign(px) * radius * cornerX * (1 - Math.sqrt(1 - cornerY * cornerY / 2));
    const y = py - Math.sign(py) * radius * cornerY * (1 - Math.sqrt(1 - cornerX * cornerX / 2));
    const u = x / halfWidth;
    const v = y / halfHeight;
    positions.setXYZ(index, x, y, 0.092 * (1 - u * u) * (1 - v * v));
    const ribbon = Math.exp(-(((u + v * 0.82 + 0.31) * 1.65) ** 2));
    tint.copy(glass).lerp(sky, 0.31 + v * 0.21).lerp(lilac, ribbon * (0.47 + v * 0.25));
    tint.toArray(colors, colors.length);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function makePinkImac(): Group {
  const root = new Group();
  registerTerrainPivot(root);
  const plastic = new MeshPhysicalNodeMaterial({
    roughness: 0.27, clearcoat: 0.88, clearcoatRoughness: 0.18,
  });
  const joint = positionLocal.y.sub(positionLocal.z.mul(0.09).add(0.86));
  const groove = exp(joint.mul(65).pow(2).negate()).mul(0.36);
  const pink = mix(color(0xe1448e), color(0xff92bf), smoothstep(0.72, 2.97, positionLocal.y).mul(0.58));
  const pearl = mix(color(0xf3c8db), pink, smoothstep(-0.014, 0.014, joint));
  plastic.colorNode = mix(pearl, color(0xa83c72), groove);
  const shell = new Mesh(makeShell(), plastic);
  shell.castShadow = true;
  shell.receiveShadow = true;
  root.add(shell);

  const moldedPink = new MeshPhysicalMaterial({
    color: 0xda578f, roughness: 0.32, clearcoat: 0.65, clearcoatRoughness: 0.23,
  });
  addJoined(root, [
    new RoundedBoxGeometry(2.50, 0.48, 2.40, 4, 0.23).translate(0, -0.01, -0.07),
    new RoundedBoxGeometry(2.70, 0.19, 2.56, 4, 0.092).translate(0, 0.19, -0.04),
  ], moldedPink);

  const face = new Group();
  face.position.z = 1.10;
  face.rotation.x = -0.060;
  root.add(face);
  addJoined(face, [new RoundedBoxGeometry(3.02, 2.74, 0.29, 5, 0.141).translate(0, 1.55, 0)], new MeshPhysicalMaterial({
    color: 0xf5bed6, roughness: 0.31, clearcoat: 0.59, clearcoatRoughness: 0.24,
  }));
  addJoined(face, [new RoundedBoxGeometry(2.56, 1.90, 0.14, 4, 0.067).translate(0, 1.79, 0.126)], new MeshStandardMaterial({
    color: 0x312333, roughness: 0.37,
  }), false);
  addJoined(face, [makeScreen().translate(0, 1.79, 0.199)], new MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.13,
    emissive: 0x413855, emissiveIntensity: 0.15,
  }), false);

  addJoined(face, [-1, 1].map((side) =>
    new CircleGeometry(1, 36).scale(0.172, 0.218, 1).translate(side * 1.048, 0.53, 0.148),
  ), moldedPink, false);
  const perforations = [-1, 1].flatMap((side) =>
    Array.from({ length: 23 }, (_, index) => {
      const angle = index * 2.39996;
      const radius = Math.sqrt(index / 22);
      return new CircleGeometry(0.013, 8).translate(
        side * 1.048 + Math.cos(angle) * radius * 0.131,
        0.53 + Math.sin(angle) * radius * 0.163,
        0.150,
      );
    }),
  );
  addJoined(face, perforations, new MeshStandardMaterial({ color: 0x542240, roughness: 0.72 }), false);
  addJoined(face, [
    new RoundedBoxGeometry(0.91, 0.12, 0.045, 3, 0.02).translate(-0.025, 0.53, 0.145),
  ], moldedPink, false);
  addJoined(face, [
    new RoundedBoxGeometry(0.80, 0.035, 0.022, 3, 0.010).translate(-0.025, 0.53, 0.168),
  ], new MeshStandardMaterial({ color: 0x43263a, roughness: 0.67 }), false);
  addJoined(face, [
    new CircleGeometry(0.033, 20).translate(0.59, 0.53, 0.148),
  ], new MeshStandardMaterial({ color: 0xff93c6, emissive: 0xe85396, emissiveIntensity: 0.19 }), false);

  return root;
}
