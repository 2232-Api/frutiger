import {
  ACESFilmicToneMapping, CatmullRomCurve3, DirectionalLight, Group, HemisphereLight, MathUtils,
  PCFShadowMap, PerspectiveCamera, RenderPipeline, Scene, Vector3, WebGPURenderer,
  type Object3D,
} from 'three/webgpu';
import { pass } from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import registryDocument from '../content/registry.json';
import {
  defaultEnvironment, parseRegistry, parseScene, validateSceneAssets,
  type AssetRecord, type EnvironmentSettings, type SceneData, type SceneObject,
} from '../world/scene.ts';
import { ModelLibrary, disposeObject } from './assets.ts';
import { gardenTour, scenarios, type Scenario } from './camera.ts';
import { PlayerControls } from './player.ts';
import { TerrainConformer } from './terrain-conform.ts';
import { buildProceduralAsset, createEnvironment, updateArtObject } from './visual/scene-art.ts';

type RuntimeOptions = { mode?: 'game' | 'editor'; backend?: 'auto' | 'webgl'; paused?: boolean };
type MountedAsset = { asset: AssetRecord; root: Group; art: Object3D };

const registry = parseRegistry(registryDocument);
const assets = new Map(registry.assets.map((asset) => [asset.id, asset]));
const fixedStep = 1 / 60;
const tourLength = 60;
function tourCurves(poses: typeof gardenTour) {
  return {
    positions: new CatmullRomCurve3(poses.map(({ position }) => new Vector3(...position)), true),
    targets: new CatmullRomCurve3(poses.map(({ target }) => new Vector3(...target)), true),
  };
}
const benchmarkTour = tourCurves([scenarios.wide, scenarios.detail, scenarios.garden]);
const waterfrontTour = tourCurves(gardenTour);

function setTransform(root: Object3D, object: SceneObject): void {
  root.name = object.name;
  root.position.set(...object.position);
  root.rotation.set(...object.rotation);
  root.scale.set(...object.scale);
}

export class GameRuntime {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(45, 1, 0.1, 260);
  readonly objects = new Map<string, Object3D>();
  readonly canvas: HTMLCanvasElement;
  readonly controls: OrbitControls | undefined;

  private readonly renderer: WebGPURenderer;
  private readonly container: HTMLElement;
  private readonly sun = new DirectionalLight();
  private readonly fill = new HemisphereLight(0xd4efff, 0x9b9075, 0.98);
  private readonly models = new ModelLibrary();
  private readonly terrain = new TerrainConformer();
  private readonly root = new Group();
  private readonly observer: ResizeObserver;
  private readonly scenePass;
  private readonly glow;
  private readonly pipeline: RenderPipeline;
  private readonly tourTarget = new Vector3();
  private player: PlayerControls | undefined;
  private mounted = new Map<string, MountedAsset>();
  private environment: ReturnType<typeof createEnvironment> | undefined;
  private settings: EnvironmentSettings = defaultEnvironment;
  private seed: number | undefined;
  private revision = 0;
  private request = 0;
  private disposed = false;
  private active = false;
  private lastFrame = 0;
  private accumulator = 0;
  private simulationTime = 0;
  private frame = 0;
  private frameMs = 0;
  private drawMs = 0;
  private tourStartedAt: number | undefined;
  private tour = waterfrontTour;

  constructor(container: HTMLElement, renderer: WebGPURenderer, options: RuntimeOptions) {
    this.container = container;
    this.renderer = renderer;
    this.canvas = renderer.domElement;
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('aria-label', options.mode === 'editor' ? 'Editor viewport' : 'Garden viewport');
    container.append(this.canvas);

    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.info.autoReset = false;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    this.sun.castShadow = true;
    // Benchmark animation affects water and atmosphere; authored transforms invalidate static shadows.
    this.sun.shadow.autoUpdate = false;
    this.sun.target.position.set(0, 0, -10);
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -42;
    this.sun.shadow.camera.right = 42;
    this.sun.shadow.camera.top = 42;
    this.sun.shadow.camera.bottom = -42;
    this.sun.shadow.camera.far = 135;
    this.sun.shadow.radius = 2;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.bias = -0.00012;
    this.scene.add(this.root, this.fill, this.sun, this.sun.target);

    this.scenePass = pass(this.scene, this.camera);
    this.glow = bloom(this.scenePass.getTextureNode('output'), this.settings.bloom, 0.46, 1.2);
    this.pipeline = new RenderPipeline(renderer, this.scenePass.getTextureNode('output').add(this.glow));

    this.controls = options.mode === 'editor' ? new OrbitControls(this.camera, this.canvas) : undefined;
    if (this.controls) {
      this.controls.enableDamping = true;
      this.controls.minDistance = 2;
      this.controls.maxDistance = 125;
      this.controls.maxPolarAngle = Math.PI / 2 + 0.06;
    }
    this.setScenario('wide');

    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(container);
    this.resize();
    renderer.onDeviceLost = () => this.fail(new Error('The graphics device stopped. Reload to reconnect the renderer.'));
  }

  get backend(): 'webgpu' | 'webgl2' {
    return 'isWebGPUBackend' in this.renderer.backend ? 'webgpu' : 'webgl2';
  }

  async setScene(input: SceneData): Promise<void> {
    if (this.disposed) return;
    const data = parseScene(input);
    validateSceneAssets(data, registry);
    const revision = ++this.revision;
    const created = new Set<MountedAsset>();
    const results = await Promise.allSettled(data.objects.map(async (object) => {
      const current = this.mounted.get(object.id);
      if (current?.asset.id === object.assetId && this.seed === data.seed) return [object, current] as const;
      const asset = assets.get(object.assetId);
      if (!asset) throw new Error(`Unknown asset ${object.assetId}`);
      const art = asset.kind === 'procedural'
        ? buildProceduralAsset(asset.id, data.seed)
        : await this.models.instantiate(asset);
      const root = new Group();
      root.userData.sceneObjectId = object.id;
      root.add(art);
      const instance = { root, art, asset };
      created.add(instance);
      return [object, instance] as const;
    }));

    const failure = results.find((result) => result.status === 'rejected');
    if (revision !== this.revision || this.disposed || failure) {
      for (const instance of created) this.remove(instance);
      if (failure && revision === this.revision && !this.disposed) throw failure.reason;
      return;
    }

    const previous = this.mounted;
    const mounted = new Map<string, MountedAsset>();
    for (const result of results) {
      if (result.status === 'fulfilled') {
        const [object, instance] = result.value;
        mounted.set(object.id, instance);
      }
    }
    // Detach authored child roots before disposing the leaf art of a replaced parent.
    for (const instance of previous.values()) instance.root.removeFromParent();
    for (const [id, instance] of previous) {
      if (mounted.get(id) !== instance) this.remove(instance);
    }
    this.mounted = mounted;
    this.objects.clear();
    for (const object of data.objects) {
      const instance = mounted.get(object.id);
      if (!instance) continue;
      const parent = object.parentId ? mounted.get(object.parentId)?.root : this.root;
      parent?.add(instance.root);
      this.objects.set(object.id, instance.root);
      setTransform(instance.root, object);
    }
    this.terrain.apply(this.root, data.objects, this.mounted);
    if (this.player) this.terrain.updatePlayerSurfaces(this.root, this.mounted);

    if (this.seed !== data.seed) {
      this.environment?.dispose();
      this.environment = createEnvironment(this.scene, data.seed);
      this.seed = data.seed;
    }
    this.setEnvironment(data.environment);
    this.render();
  }

  applyTransforms(data: SceneData): void {
    for (const object of data.objects) {
      const root = this.objects.get(object.id);
      if (root) setTransform(root, object);
    }
    this.terrain.apply(this.root, data.objects, this.mounted);
    this.sun.shadow.needsUpdate = true;
  }

  setEnvironment(settings: EnvironmentSettings): void {
    this.settings = { ...settings };
    const azimuth = MathUtils.degToRad(settings.sunAzimuth);
    const elevation = MathUtils.degToRad(settings.sunElevation);
    const horizontal = 60 * Math.cos(elevation);
    this.sun.position.copy(this.sun.target.position).add(
      new Vector3(horizontal * Math.sin(azimuth), 60 * Math.sin(elevation), horizontal * Math.cos(azimuth)),
    );
    this.sun.color.set(settings.sunColor);
    this.sun.shadow.needsUpdate = true;
    this.fill.color.set(settings.skyColor).lerp(this.sun.color, 0.65);
    this.sun.intensity = settings.sunIntensity;
    this.renderer.toneMappingExposure = settings.exposure;
    this.glow.strength.value = settings.bloom;
    this.environment?.apply(settings);
    this.updateArt();
  }

  setScenario(id: Scenario): void {
    const { position, target } = scenarios[id];
    this.tourStartedAt = undefined;
    this.showPlayer(false);
    this.camera.position.set(...position);
    this.camera.lookAt(...target);
    if (this.controls) {
      this.controls.target.set(...target);
      this.controls.update();
    }
  }

  setEditorCamera(): void {
    this.setScenario('wide');
  }

  resetPlayer(): void {
    if (this.controls) return;
    if (!this.player) {
      this.terrain.updatePlayerSurfaces(this.root, this.mounted);
      this.player = new PlayerControls(this.canvas, this.camera, this.terrain, this.scene);
    }
    this.tourStartedAt = undefined;
    this.player.reset();
    this.showPlayer(true);
    if (!this.active) this.render();
  }

  get touring(): boolean {
    return this.tourStartedAt !== undefined;
  }

  toggleTour(): void {
    this.tourStartedAt = this.touring ? undefined : this.simulationTime;
    this.tour = waterfrontTour;
    this.showPlayer(!this.touring);
  }

  setActive(active: boolean): void {
    if (this.disposed || this.active === active) return;
    this.active = active;
    if (this.player) {
      this.player.enabled = active && this.player.visible;
      if (!active) this.player.clearInput();
    }
    this.lastFrame = 0;
    this.accumulator = 0;
    if (active) {
      this.request = requestAnimationFrame(this.tick);
    } else {
      cancelAnimationFrame(this.request);
    }
  }

  stepFrames(count: number): void {
    if (!Number.isInteger(count) || count < 0 || count > 3600) throw new Error('Expected 0–3600 whole frames');
    for (let index = 0; index < count; index += 1) this.simulate(fixedStep);
    this.render();
  }

  beginBenchmark(): void {
    this.setActive(false);
    this.simulationTime = 0;
    this.setScenario('wide');
    this.tour = benchmarkTour;
    this.tourStartedAt = 0;
    this.setActive(true);
  }

  focusViewport(): void {
    this.canvas.focus({ preventScroll: true });
  }

  snapshot() {
    const { render, memory } = this.renderer.info;
    return {
      frame: this.frame, time: this.simulationTime, backend: this.backend,
      frameMs: this.frameMs, drawMs: this.drawMs,
      width: this.canvas.width, height: this.canvas.height,
      displayWidth: this.canvas.clientWidth, displayHeight: this.canvas.clientHeight,
      drawCalls: render.drawCalls, triangles: render.triangles, textureBytes: memory.texturesSize,
      camera: this.camera.position.toArray(), objectCount: this.objects.size,
      player: this.player?.visible ? this.player.snapshot() : undefined,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.setActive(false);
    this.disposed = true;
    this.revision += 1;
    this.observer.disconnect();
    this.player?.dispose();
    this.controls?.dispose();
    for (const instance of this.mounted.values()) this.remove(instance);
    this.mounted.clear();
    this.objects.clear();
    this.models.dispose();
    this.environment?.dispose();
    this.pipeline.dispose();
    this.scenePass.dispose();
    this.glow.dispose();
    this.sun.shadow.dispose();
    this.canvas.remove();
    void this.renderer.dispose().catch(() => {});
  }

  private remove(instance: MountedAsset): void {
    instance.root.removeFromParent();
    if (instance.asset.kind === 'procedural') disposeObject(instance.art);
  }

  private readonly resize = (): void => {
    const { clientWidth, clientHeight } = this.container;
    if (clientWidth < 1 || clientHeight < 1) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5, 1920 / clientWidth, 1080 / clientHeight));
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    if (!this.active && this.environment) this.render();
  };

  private readonly tick = (timestamp: number): void => {
    if (!this.active || this.disposed) return;
    try {
      this.frameMs = this.lastFrame ? timestamp - this.lastFrame : fixedStep * 1000;
      this.lastFrame = timestamp;
      this.accumulator += Math.min(this.frameMs / 1000, 0.1);
      while (this.accumulator >= fixedStep) {
        this.simulate(fixedStep);
        this.accumulator -= fixedStep;
      }
      this.controls?.update(Math.min(this.frameMs / 1000, 0.1));
      this.render();
      this.request = requestAnimationFrame(this.tick);
    } catch (error) {
      this.fail(error);
    }
  };

  private simulate(delta: number): void {
    this.simulationTime += delta;
    if (this.tourStartedAt === undefined) {
      if (this.player?.visible) this.player.update(delta, this.simulationTime);
    } else {
      const progress = ((this.simulationTime - this.tourStartedAt) % tourLength) / tourLength;
      this.tour.positions.getPointAt(progress, this.camera.position);
      this.camera.lookAt(this.tour.targets.getPointAt(progress, this.tourTarget));
    }
    this.updateArt();
  }

  private showPlayer(visible: boolean): void {
    if (!this.player) return;
    this.player.enabled = this.active && visible;
    this.player.setVisible(visible);
  }

  private updateArt(): void {
    this.environment?.update(this.simulationTime);
    for (const instance of this.mounted.values()) {
      if (instance.asset.kind === 'procedural') updateArtObject(instance.art, this.simulationTime, this.settings);
    }
  }

  private render(): void {
    const start = performance.now();
    this.renderer.info.reset();
    if (this.settings.bloom > 0) this.pipeline.render();
    else this.renderer.render(this.scene, this.camera);
    this.drawMs = performance.now() - start;
    this.frame += 1;
  }

  private fail(error: unknown): void {
    this.setActive(false);
    this.container.dispatchEvent(new CustomEvent('frutiger:error', { bubbles: true, detail: error }));
  }
}

export async function createRuntime(container: HTMLElement, scene: SceneData, options: RuntimeOptions = {}): Promise<GameRuntime> {
  const renderer = new WebGPURenderer({ antialias: true, forceWebGL: options.backend === 'webgl' });
  try {
    await renderer.init();
  } catch (error) {
    void renderer.dispose().catch(() => {});
    throw new Error('A WebGPU or WebGL 2 graphics device is required. Check browser hardware acceleration and reload.', { cause: error });
  }
  const runtime = new GameRuntime(container, renderer, options);
  try {
    await runtime.setScene(scene);
    if (!options.paused) {
      runtime.resetPlayer();
      runtime.setActive(true);
    }
    return runtime;
  } catch (error) {
    runtime.dispose();
    throw error;
  }
}
