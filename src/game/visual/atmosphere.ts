import {
  BackSide, Color, DataTexture, EquirectangularReflectionMapping, Fog, Group, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshBasicMaterial, PlaneGeometry, RGBAFormat, Scene, SphereGeometry, SRGBColorSpace,
  UnsignedByteType, Vector3,
} from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { color, mix, positionLocal, smoothstep, uniform, vec3 } from "three/tsl";
import type { EnvironmentSettings } from "../../world/scene.ts";
import { randomFrom, smooth, surfaceNoise } from "./noise.ts";

function cloudTexture(seed: number): DataTexture {
  const random = randomFrom(seed);
  const width = 384;
  const height = 176;
  const bytes = new Uint8Array(width * height * 4);
  const densityField = new Float32Array(width * height);
  const peak = 0.43 + random() * 0.18;
  const puffs = Array.from({ length: 22 }, (_, index) => {
    const x = 0.12 + index / 21 * 0.76 + (random() - 0.5) * 0.035;
    const mound = Math.exp(-((x - peak) ** 2) * 18);
    const high = random() * 0.19 + mound * 0.26;
    const y = 0.29 + high * 0.87;
    return {
      x,
      y,
      rx: 0.041 + random() * 0.039 + mound * 0.021,
      ry: Math.min(0.105 + high * 0.51 + random() * 0.062, 0.945 - y),
      density: 0.57 + random() * 0.43,
    };
  });
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const turbulence = surfaceNoise(u * 35, v * 17, seed) - 0.5;
      const detail = surfaceNoise(u * 99, v * 56, seed + 447) - 0.5;
      const warpU = u + turbulence * 0.017 + detail * 0.005;
      const warpV = v + turbulence * 0.034 + detail * 0.014;
      let mass = 0;
      for (const puff of puffs) {
        const distance = ((warpU - puff.x) / puff.rx) ** 2 + ((warpV - puff.y) / puff.ry) ** 2;
        mass += smooth(0, 0.9, 1 - distance) * puff.density;
      }
      densityField[y * width + x] = mass;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const mass = densityField[index]!;
      const sunward = densityField[Math.min(y + 11, height - 1) * width + Math.max(x - 12, 0)]!;
      const litEdge = 1 - smooth(0.12, 1.53, sunward);
      const sunlight = Math.min(1, 0.26 + smooth(0.25, 0.85, y / height) * 0.57 + litEdge * 0.31);
      const alpha = (1 - Math.exp(-mass * 3.7)) * smooth(0.015, 0.18, mass);
      bytes[index * 4] = (0.64 + sunlight * 0.36) * 255;
      bytes[index * 4 + 1] = (0.70 + sunlight * 0.30) * 255;
      bytes[index * 4 + 2] = (0.78 + sunlight * 0.20) * 255;
      bytes[index * 4 + 3] = alpha * 255;
    }
  }
  const texture = new DataTexture(bytes, width, height, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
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
  root.name = "Garden atmosphere";
  const fog = new Fog(0xcdeff5, 36, 132);
  scene.fog = fog;
  const environment = daylightTexture();
  scene.environment = environment;

  const skyColor = uniform(new Color(0x318bf0));
  const horizonColor = uniform(new Color(0xcdeff5));
  const sunDirection = uniform(new Vector3(-0.7, 0.65, -0.2));
  const skyMaterial = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false, toneMapped: false });
  const skyDirection = positionLocal.normalize();
  const skyGradient = mix(horizonColor, skyColor, smoothstep(-0.07, 0.47, skyDirection.y).pow(0.73));
  const halo = smoothstep(0.73, 0.999, skyDirection.dot(sunDirection));
  const sunCore = smoothstep(0.99945, 0.9999, skyDirection.dot(sunDirection));
  skyMaterial.colorNode = mix(mix(skyGradient, color(0xffefd7), halo.mul(0.22)), vec3(1.0, 0.96, 0.86), sunCore);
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
