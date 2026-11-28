import {
  BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  Object3D, RingGeometry, SphereGeometry, Vector3,
} from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  atan, cameraPosition, color, cos, mix, modelWorldMatrix, positionGeometry, positionWorld,
  reflector, sin, smoothstep, uniform, vec2, vec3, vec4,
} from "three/tsl";
import type { EnvironmentSettings } from "../../world/scene.ts";
import { pond, shoreRadius } from "./landscape.ts";
import { randomFrom } from "./noise.ts";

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
  const reflective = uniform(0.91);
  const pondColor = uniform(new Color(0x18a5be));
  const sunDirection = uniform(new Vector3());
  const sunColor = uniform(new Color());
  const position = positionGeometry.xy;
  const u = position.x;
  const v = position.y;
  const t = clock.mul(movement);
  const gust = sin(u.mul(0.23).add(v.mul(0.37)).add(t.mul(0.33)));
  const swell = u.mul(0.91).add(v.mul(1.41)).add(t.mul(1.23)).add(gust.mul(0.69));
  const wave = v.mul(1.91).sub(u.mul(2.37)).sub(t.mul(1.71)).add(sin(swell).mul(0.37)).add(gust.mul(0.76));
  const ripple = u.mul(4.16).add(v.mul(0.65)).add(t.mul(2.2)).add(sin(wave).mul(0.41));
  const fine = sin(v.mul(4.6).sub(u.mul(2.8)).sub(t.mul(2.7)));
  const slopeX = cos(swell).mul(0.032).sub(cos(wave).mul(0.057)).add(cos(ripple).mul(0.042));
  const slopeY = cos(swell).mul(0.050).add(cos(wave).mul(0.046)).add(fine.mul(0.029));
  const localNormal = vec4(slopeX.negate(), slopeY.negate(), 1, 0);
  const normal = modelWorldMatrix.mul(localNormal).xyz.normalize();
  const eye = cameraPosition.sub(positionWorld).normalize();
  const facing = normal.dot(eye).clamp(0, 1);
  const fresnel = facing.oneMinus().pow(5).mul(0.83).add(0.14);

  const pondUV = vec2(u.div(pond.width), v.div(pond.depth));
  const azimuth = atan(pondUV.y.negate(), pondUV.x);
  const shore = sin(azimuth.mul(3).add(0.8)).mul(0.08).add(cos(azimuth.mul(5).sub(1.2)).mul(0.035)).add(1);
  const basin = pondUV.length().div(shore);
  const shallows = smoothstep(0.61, 1.025, basin);
  const caustics = smoothstep(0.78, 1.48, sin(wave).add(cos(ripple.mul(0.85))).abs())
    .mul(smoothstep(0.70, 0.995, basin)).mul(facing);
  const surface = mix(pondColor.rgb, color(0x55b697), shallows.mul(0.68))
    .add(color(0xb0e6aa).mul(caustics.mul(0.10)));

  const material = new MeshBasicNodeMaterial({ toneMapped: true });
  const water = new Mesh(pondSurface(), material);
  water.rotation.x = -Math.PI / 2;
  const mirror = reflector({ resolutionScale: 0.42, bounces: false, samples: 0 });
  mirror.uvNode = mirror.uvNode!.add(vec2(slopeX, slopeY).mul(0.035));
  water.add(mirror.target);
  const reflectionWeight = fresnel.mul(reflective).min(0.94);
  const halfAngle = sunDirection.add(eye).normalize();
  const glint = normal.dot(halfAngle).max(0).pow(218);
  material.colorNode = mix(surface, mirror.rgb.mul(color(0xeaf6f2)), reflectionWeight)
    .add(sunColor.mul(glint.mul(0.29)));
  material.addEventListener("dispose", () => mirror.dispose());
  root.add(water);
  root.userData.artUpdate = (time: number, settings: EnvironmentSettings) => {
    clock.value = time;
    movement.value = settings.waterMotion;
    reflective.value = settings.reflections;
    pondColor.value.set(settings.waterColor);
    const azimuth = settings.sunAzimuth * Math.PI / 180;
    const elevation = settings.sunElevation * Math.PI / 180;
    sunDirection.value.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
    sunColor.value.set(settings.sunColor).multiplyScalar(settings.sunIntensity);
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
