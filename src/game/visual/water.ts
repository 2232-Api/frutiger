import {
  BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  Object3D, RingGeometry, SphereGeometry, Vector3,
} from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { color, mix, positionGeometry, reflector, sin, smoothstep, uniform, vec2 } from "three/tsl";
import type { EnvironmentSettings } from "../../world/scene.ts";
import { pond, randomFrom, shoreRadius } from "./landscape.ts";

function pondSurface(): BufferGeometry {
  const count = 144;
  const points = [0, 0, 0];
  const indices: number[] = [];
  for (let i = 0; i <= count; i += 1) {
    const angle = i / count * Math.PI * 2;
    const radius = shoreRadius(-angle) * 1.1;
    points.push(Math.cos(angle) * pond.width * radius, Math.sin(angle) * pond.depth * radius, 0);
    if (i < count) indices.push(0, i + 1, i + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeWater(): Group {
  const root = new Group();
  const clock = uniform(0);
  const movement = uniform(0.65);
  const reflective = uniform(0.54);
  const pondColor = uniform(new Color(0x18a5be));
  const position = positionGeometry.xy;
  const u = position.x;
  const v = position.y;
  const t = clock.mul(movement);
  const waveU = sin(u.mul(2.97).add(v.mul(1.95)).add(t.mul(1.2)));
  const waveV = sin(v.mul(4.08).sub(u.mul(1.12)).sub(t.mul(1.08)));
  const displacement = waveU.mul(waveV);
  const drift = sin(u.mul(0.41).add(v.mul(0.56)).add(t.mul(0.45))).mul(0.5).add(0.5);
  const streak = sin(u.mul(7.4).add(v.mul(2.7)).add(waveV.mul(1.2)).sub(t.mul(1.5)));
  const caustic = smoothstep(0.65, 1, waveU.mul(0.53).add(waveV.mul(0.47)).abs()).mul(drift);
  const radius = vec2(u.div(pond.width), v.div(pond.depth)).length();
  const nearEdge = smoothstep(0.48, 1.03, radius);
  const shallow = pondColor.rgb.add(color(0x3caa83).mul(nearEdge.mul(0.53)));
  const surface = shallow.add(color(0x80d7c9).mul(caustic.mul(0.18))).add(streak.mul(0.005));

  const material = new MeshBasicNodeMaterial({ toneMapped: true });
  const water = new Mesh(pondSurface(), material);
  water.rotation.x = -Math.PI / 2;
  const mirror = reflector({ resolutionScale: 0.4, bounces: false, samples: 0 });
  mirror.uvNode = mirror.uvNode!.add(vec2(displacement.mul(0.0028), waveV.mul(0.0019)));
  water.add(mirror.target);
  const reflectionWeight = reflective.mul(smoothstep(0.27, 0.98, radius).oneMinus().mul(0.34).add(0.49));
  material.colorNode = mix(surface, mirror.rgb.mul(color(0xdff9f9)), reflectionWeight);
  material.addEventListener("dispose", () => mirror.dispose());
  root.add(water);
  root.userData.artUpdate = (time: number, settings: EnvironmentSettings) => {
    clock.value = time;
    movement.value = settings.waterMotion;
    reflective.value = Math.min(0.85, settings.reflections * 0.53);
    pondColor.value.set(settings.waterColor);
  };
  return root;
}

export function makeFloatingDetails(seed: number): Group {
  const root = new Group();
  const random = randomFrom(seed + 5049);
  const bubbleMaterial = new MeshPhysicalMaterial({
    color: 0xc9f9ff, metalness: 0.26, roughness: 0.13, clearcoat: 1,
    transparent: true, opacity: 0.32, depthWrite: false, iridescence: 1,
    iridescenceThicknessMinimum: 105, iridescenceThicknessMaximum: 285,
  });
  const ringMaterial = new MeshBasicMaterial({ color: 0xc1f2eb, transparent: true, opacity: 0.28, depthWrite: false });
  const bubbleGeometry = new SphereGeometry(1, 18, 12);
  const ringGeometry = new RingGeometry(0.96, 1, 40);
  ringGeometry.rotateX(-Math.PI * 0.5);
  const floaters: { mesh: Object3D; origin: Vector3; phase: number; size: number }[] = [];
  const rings: { mesh: Object3D; phase: number }[] = [];

  for (let i = 0; i < 12; i += 1) {
    const size = 0.11 + random() ** 2 * 0.35;
    const origin = new Vector3(-4 + i * 1.64, 0.4 + random() * 4.8, 0.5 - random() * 8.5);
    const mesh = new Mesh(bubbleGeometry, bubbleMaterial);
    mesh.scale.setScalar(size);
    root.add(mesh);
    floaters.push({ mesh, origin, phase: random() * 6.28, size });
  }
  for (let i = 0; i < 6; i += 1) {
    const mesh = new Mesh(ringGeometry, ringMaterial);
    mesh.position.set(-12 + random() * 26, pond.level + 0.018, -0.3 - random() * 12);
    root.add(mesh);
    rings.push({ mesh, phase: random() });
  }
  root.userData.artUpdate = (time: number, settings: EnvironmentSettings) => {
    const drift = time * settings.waterMotion;
    for (const { mesh, origin, phase, size } of floaters) {
      mesh.position.copy(origin);
      mesh.position.x += Math.sin(drift * 0.32 + phase) * 0.63;
      mesh.position.y += Math.sin(drift * 0.68 + phase) * 0.44;
      mesh.position.z += Math.cos(drift * 0.26 + phase) * 0.42;
      mesh.scale.setScalar(size * (1 + Math.sin(drift * 0.4 + phase) * 0.08));
    }
    for (const { mesh, phase } of rings) {
      const radius = 0.19 + ((drift * 0.12 + phase) % 1) * 0.73;
      mesh.scale.set(radius, 1, radius);
    }
  };
  return root;
}
