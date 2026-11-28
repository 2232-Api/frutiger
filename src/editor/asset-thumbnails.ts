import {
  ACESFilmicToneMapping, Box3, Color, DirectionalLight, HemisphereLight, InstancedMesh,
  Matrix4, Mesh, PerspectiveCamera, Scene, SphereGeometry, Vector3, WebGPURenderer, type Object3D,
} from 'three/webgpu';
import { ModelLibrary, disposeObject } from '../game/assets.ts';
import { buildProceduralAsset, updateArtObject } from '../game/visual/scene-art.ts';
import { defaultEnvironment, type AssetRecord } from '../world/scene.ts';

const width = 168;
const height = 140;
const previewSeed = 61989;

function previewBounds(asset: AssetRecord, model: Object3D): Box3 {
  // A full view makes these widely spaced components too small to identify in the picker.
  if (asset.id === 'floating-bubbles') {
    const bubbles = model.children.filter((child) => child instanceof Mesh && child.geometry instanceof SphereGeometry);
    const largest = bubbles.sort((a, b) => b.scale.x - a.scale.x)[0];
    if (largest) return new Box3().setFromCenterAndSize(largest.position, new Vector3(4, 3.3, 3.8).multiplyScalar(largest.scale.x));
  }
  if (asset.id === 'wildflower-meadow' || asset.id === 'shoreline-stone') {
    const details = model.children.find((child) => child instanceof InstancedMesh && child.geometry instanceof SphereGeometry);
    if (details instanceof InstancedMesh && details.count > 0) {
      const matrix = new Matrix4();
      const center = new Vector3();
      if (asset.id === 'wildflower-meadow') {
        details.getMatrixAt(Math.floor(details.count / 3), matrix);
        center.setFromMatrixPosition(matrix);
        return new Box3().setFromCenterAndSize(center, new Vector3(2.7, 1.1, 2.4));
      }
      let widest = 0;
      const scale = new Vector3();
      for (let index = 0; index < details.count; index += 1) {
        details.getMatrixAt(index, matrix);
        scale.setFromMatrixScale(matrix);
        if (scale.x > widest) {
          widest = scale.x;
          center.setFromMatrixPosition(matrix);
        }
      }
      return new Box3().setFromCenterAndSize(center, new Vector3(4.5, 2.3, 4).multiplyScalar(widest));
    }
  }
  return new Box3().setFromObject(model);
}

function frame(camera: PerspectiveCamera, bounds: Box3): void {
  if (bounds.isEmpty()) throw new Error('The asset contains no visible geometry.');

  const center = bounds.getCenter(new Vector3());
  const dimensions = bounds.getSize(new Vector3());
  const radius = dimensions.length() / 2;
  const flat = dimensions.y < Math.min(dimensions.x, dimensions.z) * 0.25;
  const view = new Vector3(dimensions.z < dimensions.x * 0.3 ? 0.38 : 0.88, flat ? 1.04 : 0.59, 1.38).normalize();
  camera.position.copy(center).addScaledVector(view, radius);
  camera.lookAt(center);
  camera.updateMatrixWorld();

  const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const tangentY = Math.tan(camera.fov * Math.PI / 360);
  const tangentX = tangentY * camera.aspect;
  const corner = new Vector3();
  let distance = radius;
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        corner.set(x, y, z).sub(center);
        const framing = Math.max(Math.abs(corner.dot(right)) / tangentX, Math.abs(corner.dot(up)) / tangentY);
        distance = Math.max(distance, corner.dot(view) + framing * 1.16);
      }
    }
  }

  camera.position.copy(center).addScaledVector(view, distance);
  camera.near = Math.max(radius * 0.01, 0.001);
  camera.far = distance + radius * 3;
  camera.updateProjectionMatrix();
}

function studio(): Scene {
  const scene = new Scene();
  scene.background = new Color(0x183746);
  const key = new DirectionalLight(0xffeed7, 2.25);
  key.position.set(-3, 5, 4);
  const rim = new DirectionalLight(0x9bdeff, 1.6);
  rim.position.set(4, 3, -4);
  scene.add(new HemisphereLight(0xe0f4ff, 0x66847c, 1.55), key, rim);
  return scene;
}

export class AssetThumbnails {
  private readonly previews = new Map<string, Promise<string>>();
  private readonly models = new ModelLibrary();
  private readonly camera = new PerspectiveCamera(34, width / height);
  private readonly scene = studio();
  private queue = Promise.resolve();
  private renderer: Promise<WebGPURenderer> | undefined;
  private retiring = Promise.resolve();
  private releaseTimer: number | undefined;
  private disposed = false;

  get(asset: AssetRecord): Promise<string> {
    if (this.disposed) return Promise.reject(new Error('Asset thumbnails are closed.'));
    const cached = this.previews.get(asset.id);
    if (cached) return cached;

    window.clearTimeout(this.releaseTimer);
    const job = this.queue.then(async () => {
      // Give the viewport and input events a chance to run between first-time renders.
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      if (this.disposed) throw new Error('Asset thumbnails are closed.');
      return this.render(asset);
    });
    const tail = job.then(() => undefined, () => undefined);
    this.queue = tail;
    this.previews.set(asset.id, job);
    void job.catch(() => { if (this.previews.get(asset.id) === job) this.previews.delete(asset.id); });
    void tail.then(() => {
      if (this.disposed || this.queue !== tail) return;
      this.releaseTimer = window.setTimeout(() => this.releaseRenderer(), 3000);
    });
    return job;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.clearTimeout(this.releaseTimer);
    this.previews.clear();
    this.models.dispose();
    this.releaseRenderer();
  }

  private getRenderer(): Promise<WebGPURenderer> {
    return this.renderer ??= this.retiring.then(async () => {
      if (this.disposed) throw new Error('Asset thumbnails are closed.');
      const renderer = new WebGPURenderer({ forceWebGL: true, antialias: true, alpha: false });
      await renderer.init();
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.toneMapping = ACESFilmicToneMapping;
      return renderer;
    });
  }

  private releaseRenderer(): void {
    if (!this.renderer) return;
    this.retiring = this.renderer.then((renderer) => renderer.dispose()).catch(() => undefined);
    this.renderer = undefined;
  }

  private async render(asset: AssetRecord): Promise<string> {
    const renderer = await this.getRenderer();
    const model = asset.kind === 'procedural'
      ? buildProceduralAsset(asset.id, previewSeed)
      : await this.models.instantiate(asset);
    try {
      if (this.disposed) throw new Error('Asset thumbnails are closed.');
      if (asset.kind === 'procedural') updateArtObject(model, 2, defaultEnvironment);
      this.scene.add(model);
      frame(this.camera, previewBounds(asset, model));
      renderer.render(this.scene, this.camera);
      return renderer.domElement.toDataURL('image/webp', 0.92);
    } finally {
      model.removeFromParent();
      if (asset.kind === 'procedural') disposeObject(model);
    }
  }
}
