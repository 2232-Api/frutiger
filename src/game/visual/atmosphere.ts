import {
  BackSide, Color, DataTexture, EquirectangularReflectionMapping, Fog, Group, LinearFilter,
  Mesh, MeshBasicMaterial, PlaneGeometry, RGBAFormat, Scene, SphereGeometry, SRGBColorSpace,
  UnsignedByteType, Vector3,
} from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { color, mix, positionLocal, smoothstep, uniform, vec3 } from "three/tsl";
import type { EnvironmentSettings } from "../../world/scene.ts";
import { randomFrom, smooth } from "./landscape.ts";

function cloudTexture(seed: number): DataTexture {
  const random = randomFrom(seed);
  const width = 384;
  const height = 160;
  const bytes = new Uint8Array(width * height * 4);
  const puffs = Array.from({ length: 17 }, (_, index) => {
    const x = 0.16 + index / 16 * 0.68;
    const mound = Math.exp(-((x - 0.48) ** 2) * 17);
    return {
      x,
      y: 0.36 + mound * 0.16 + (random() - 0.5) * 0.155,
      rx: 0.048 + random() * 0.044,
      ry: 0.14 + mound * 0.17 + random() * 0.087,
      density: 0.67 + random() * 0.30,
    };
  });
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      let mass = 0;
      let high = 0;
      for (const puff of puffs) {
        const distance = ((u - puff.x) / puff.rx) ** 2 + ((v - puff.y) / puff.ry) ** 2;
        const density = Math.max(0, 1 - distance) * puff.density;
        mass += density * 0.8;
        high = Math.max(high, density);
      }
      const noise = Math.sin(u * 112 + v * 46) * Math.cos(v * 112 - u * 105) * 0.007 +
        Math.sin(u * 42 - v * 25) * Math.cos(v * 28 + u * 28) * 0.043;
      const alpha = smooth(0.015, 0.53, mass + high * 0.36 + noise * Math.min(1, mass * 10));
      const sunlight = smooth(0.2, 0.74, v + noise + high * 0.14) * 0.29;
      const blueShadow = 1 - smooth(0.11, 0.66, v + noise - mass * 0.016);
      const brightness = Math.min(1, 0.89 + sunlight - blueShadow * 0.11);
      const offset = (y * width + x) * 4;
      bytes[offset] = Math.floor(255 * brightness * (1 - blueShadow * 0.08));
      bytes[offset + 1] = Math.floor(255 * brightness * (1 - blueShadow * 0.024));
      bytes[offset + 2] = Math.floor(255 * Math.min(1, brightness + blueShadow * 0.11));
      bytes[offset + 3] = Math.floor(255 * alpha);
    }
  }
  const texture = new DataTexture(bytes, width, height, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function daylightTexture(): DataTexture {
  const width = 128;
  const height = 64;
  const contents = new Uint8Array(width * height * 4);
  const earth = new Color(0x566a46);
  const horizon = new Color(0xc5e7ea);
  const zenith = new Color(0x70aadf);
  const sun = new Color(0xffffe2);
  const rgb = new Color();
  for (let y = 0; y < height; y += 1) {
    const v = y / (height - 1);
    for (let x = 0; x < width; x += 1) {
      const u = x / (width - 1);
      rgb.copy(earth).lerp(horizon, smooth(0.30, 0.54, v)).lerp(zenith, smooth(0.49, 0.93, v));
      const glow = Math.exp(-(((u - 0.22) * 10) ** 2 + ((v - 0.67) * 8) ** 2));
      rgb.lerp(sun, glow * 0.9).convertLinearToSRGB();
      const offset = (y * width + x) * 4;
      contents[offset] = Math.round(rgb.r * 255);
      contents[offset + 1] = Math.round(rgb.g * 255);
      contents[offset + 2] = Math.round(rgb.b * 255);
      contents[offset + 3] = 255;
    }
  }
  const texture = new DataTexture(contents, width, height, RGBAFormat, UnsignedByteType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createAtmosphere(scene: Scene, seed: number) {
  const root = new Group();
  root.name = "Benchmark atmosphere";
  const fog = new Fog(0xcdeff5, 36, 132);
  scene.fog = fog;
  const environment = daylightTexture();
  scene.environment = environment;

  const skyColor = uniform(new Color(0x318bf0));
  const horizonColor = uniform(new Color(0xcdeff5));
  const sunDirection = uniform(new Vector3(-0.7, 0.65, -0.2));
  const skyMaterial = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false, toneMapped: false });
  const skyDirection = positionLocal.normalize();
  const skyGradient = mix(horizonColor, skyColor, smoothstep(-0.09, 0.32, skyDirection.y));
  const halo = smoothstep(0.83, 0.999, skyDirection.dot(sunDirection));
  const sunCore = smoothstep(0.99945, 0.9999, skyDirection.dot(sunDirection));
  skyMaterial.colorNode = mix(mix(skyGradient, color(0xffebbd), halo.mul(0.18)), vec3(1.0, 0.96, 0.8), sunCore);
  const sky = new Mesh(new SphereGeometry(172, 46, 28), skyMaterial);
  sky.renderOrder = -100;
  root.add(sky);

  const cloudMaps = [cloudTexture(seed + 3702), cloudTexture(seed + 8411), cloudTexture(seed + 140)];
  const formations = [
    [-43, 22, -78, 46, 15, 0], [3, 24, -91, 56, 18, 1],
    [44, 32, -87, 52, 20, 2], [-66, 35, -60, 31, 10, 1],
    [76, 23, -65, 29, 9, 2], [22, 14, -112, 41, 8, 0],
    [55, 62, -78, 49, 24, 0],
    [-56, 16, -102, 47, 12, 1], [83, 36, -38, 30, 10, 1],
    [86, 18, -70, 60, 14, 0], [-84, 16, -48, 57, 12, 2],
  ] as const;
  const clouds = formations.map(([x, y, z, width, height, mapIndex], index) => {
    const material = new MeshBasicMaterial({
      map: cloudMaps[mapIndex], transparent: true, depthWrite: false, fog: false, toneMapped: false,
      opacity: index > 7 ? 0.82 : 0.98,
    });
    const cloud = new Mesh(new PlaneGeometry(width, height), material);
    cloud.position.set(x, y, z);
    cloud.lookAt(12, y - 10, 35);
    root.add(cloud);
    return cloud;
  });
  scene.add(root);

  return {
    apply(settings: EnvironmentSettings) {
      skyColor.value.set(settings.skyColor);
      horizonColor.value.set(settings.fogColor);
      fog.color.set(settings.fogColor);
      fog.near = settings.fogNear;
      fog.far = settings.fogFar;
      const azimuth = settings.sunAzimuth * Math.PI / 180;
      const elevation = settings.sunElevation * Math.PI / 180;
      sunDirection.value.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
      scene.environmentIntensity = 0.84;
    },
    update(time: number) {
      clouds.forEach((cloud, index) => {
        const form = formations[index]!;
        cloud.position.x = form[0] + Math.sin(time * 0.012 + index * 0.41) * 1.15;
      });
    },
    dispose() {
      root.removeFromParent();
      if (scene.fog === fog) scene.fog = null;
      if (scene.environment === environment) scene.environment = null;
      environment.dispose();
      sky.geometry.dispose();
      sky.material.dispose();
      for (const cloud of clouds) {
        cloud.geometry.dispose();
        cloud.material.dispose();
      }
      for (const map of cloudMaps) map.dispose();
    },
  };
}
