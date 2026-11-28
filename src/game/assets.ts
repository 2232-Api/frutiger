import { BufferGeometry, InstancedMesh, Material, Mesh, Object3D, SkinnedMesh, Texture } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetRecord } from '../world/scene.ts';

export function disposeObject(object: Object3D): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  const bitmaps = new Set<ImageBitmap>();
  object.traverse((node) => {
    if (node instanceof InstancedMesh) node.dispose();
    if (node instanceof SkinnedMesh) node.skeleton.dispose();
    if (node instanceof Mesh || 'geometry' in node) {
      const renderable = node as Mesh;
      if (renderable.geometry instanceof BufferGeometry) geometries.add(renderable.geometry);
      const applied = Array.isArray(renderable.material) ? renderable.material : [renderable.material];
      for (const material of applied) {
        if (material instanceof Material) materials.add(material);
      }
    }
  });
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof Texture) textures.add(value);
    }
    material.dispose();
  }
  for (const texture of textures) {
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) bitmaps.add(texture.image);
    texture.dispose();
  }
  for (const bitmap of bitmaps) bitmap.close();
  for (const geometry of geometries) geometry.dispose();
}

export class ModelLibrary {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, Promise<Object3D>>();
  private closed = false;

  async instantiate(asset: AssetRecord): Promise<Object3D> {
    const path = asset.path;
    if (!path) throw new Error(`Missing GLB path for ${asset.name}`);
    let source = this.cache.get(path);
    if (!source) {
      source = this.loader.loadAsync(`${import.meta.env.BASE_URL}${path}`).then(({ scene }) => scene).catch((error: unknown) => {
        this.cache.delete(path);
        throw new Error(`Could not load ${asset.name}`, { cause: error });
      });
      this.cache.set(path, source);
    }
    const model = await source;
    if (this.closed) throw new Error('The asset library has been closed');
    return clone(model);
  }

  dispose(): void {
    this.closed = true;
    for (const source of this.cache.values()) void source.then(disposeObject).catch(() => {});
    this.cache.clear();
  }
}
