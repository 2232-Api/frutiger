import { MathUtils, Vector3, type PerspectiveCamera, type Scene } from 'three/webgpu';
import type { TerrainConformer } from './terrain-conform.ts';
import { PlayerAvatar } from './visual/avatar.ts';

const spawn = { x: 18.0, z: 6.85, yaw: 0.9 };
const startingPitch = -0.015;
const startingDistance = 6.1;

export class PlayerControls {
  enabled = false;
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: PerspectiveCamera;
  private readonly terrain: Pick<TerrainConformer, 'groundHeight' | 'waterHeight'>;
  private readonly avatar = new PlayerAvatar();
  private readonly keys = new Set<string>();
  private readonly events = new AbortController();
  private readonly target = new Vector3();
  private readonly motion = new Vector3();
  private yaw = spawn.yaw;
  private pitch = startingPitch;
  private distance = startingDistance;
  private cameraHeight = 0;
  private phase = 0;
  private gait = 0;
  private running = 0;
  private pointer: number | undefined;

  constructor(
    canvas: HTMLCanvasElement,
    camera: PerspectiveCamera,
    terrain: Pick<TerrainConformer, 'groundHeight' | 'waterHeight'>,
    scene: Scene,
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.terrain = terrain;
    scene.add(this.avatar.root);
    const { signal } = this.events;
    window.addEventListener('keydown', this.keyDown, { signal });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code), { signal });
    window.addEventListener('blur', this.clearInput, { signal });
    canvas.addEventListener('pointerdown', this.pointerDown, { signal });
    canvas.addEventListener('pointermove', this.pointerMove, { signal });
    canvas.addEventListener('lostpointercapture', () => { this.pointer = undefined; }, { signal });
    canvas.addEventListener('wheel', this.wheel, { signal, passive: false });
  }

  get visible(): boolean { return this.avatar.root.visible; }

  setVisible(visible: boolean): void {
    this.avatar.root.visible = visible;
    this.clearInput();
    if (visible) this.placeCamera();
  }

  reset(): void {
    this.clearInput();
    this.yaw = spawn.yaw;
    this.pitch = startingPitch;
    this.distance = startingDistance;
    this.phase = 0;
    this.gait = 0;
    this.running = 0;
    const height = this.terrain.groundHeight(spawn.x, spawn.z) ?? 0;
    this.avatar.root.position.set(spawn.x, height, spawn.z);
    this.avatar.rig.rotation.y = spawn.yaw;
    this.avatar.fitShadow(this.terrain.groundHeight);
    this.avatar.pose(0, 0, 0, 0, 0, this.terrain.groundHeight);
    this.cameraHeight = height;
    this.placeCamera();
  }

  update(delta: number, time: number): void {
    const forward = Number(this.keys.has('KeyW') || this.keys.has('ArrowUp'))
      - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown'));
    const right = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight'))
      - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'));
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = running ? 4.55 : 2.35;
    this.motion.set(right * cos - forward * sin, 0, -right * sin - forward * cos).normalize();
    const distance = this.move(this.motion.x * speed * delta, this.motion.z * speed * delta);
    this.running = MathUtils.damp(this.running, running && distance > 0 ? 1 : 0, 10, delta);
    this.gait = MathUtils.damp(this.gait, distance > 0 ? 1 : 0, 15, delta);
    const stride = MathUtils.lerp(1.42, 1.78, this.running);
    this.phase = (this.phase + distance / stride) % 1;
    if (distance > 0) {
      const heading = Math.atan2(-this.motion.x, -this.motion.z);
      const rotation = this.avatar.rig.rotation;
      const turn = MathUtils.euclideanModulo(heading - rotation.y + Math.PI, Math.PI * 2) - Math.PI;
      rotation.y += MathUtils.damp(0, turn, 17, delta);
      this.avatar.fitShadow(this.terrain.groundHeight);
    }
    this.avatar.pose(time, this.phase, stride, this.gait, this.running, this.terrain.groundHeight);
    this.cameraHeight = MathUtils.damp(this.cameraHeight, this.avatar.root.position.y, 13, delta);
    this.placeCamera();
  }

  clearInput = (): void => {
    this.keys.clear();
    if (this.pointer !== undefined && this.canvas.hasPointerCapture(this.pointer)) {
      this.canvas.releasePointerCapture(this.pointer);
    }
    this.pointer = undefined;
  };

  snapshot() {
    return {
      position: this.avatar.root.position.toArray(),
      heading: this.avatar.rig.rotation.y,
      gaitPhase: this.phase,
    };
  }

  dispose(): void {
    this.clearInput();
    this.events.abort();
    this.avatar.dispose();
  }

  private move(dx: number, dz: number): number {
    if (dx === 0 && dz === 0) return 0;
    const { position } = this.avatar.root;
    const x = position.x + dx;
    const z = position.z + dz;
    const height = this.terrain.groundHeight(x, z);
    if (height === undefined && this.terrain.groundHeight(position.x, position.z) !== undefined) return 0;
    const water = this.terrain.waterHeight(x, z);
    if (water !== undefined && (height ?? 0) < water - 0.045) return 0;
    position.set(x, height ?? 0, z);
    return Math.hypot(dx, dz);
  }

  private placeCamera(): void {
    const { position } = this.avatar.root;
    this.target.set(position.x, this.cameraHeight + 1.67, position.z);
    const radius = this.distance * Math.cos(this.pitch);
    const x = this.target.x + radius * Math.sin(this.yaw);
    const z = this.target.z + radius * Math.cos(this.yaw);
    const surface = Math.max(this.terrain.groundHeight(x, z) ?? 0, this.terrain.waterHeight(x, z) ?? -Infinity);
    const y = Math.max(this.target.y + this.distance * Math.sin(this.pitch), surface + 0.26);
    this.camera.position.set(x, y, z);
    this.camera.lookAt(this.target);
  }

  private readonly keyDown = (event: KeyboardEvent): void => {
    if (!this.enabled || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLElement && event.target.closest('input, button, a, select, textarea, [contenteditable]')) return;
    if (!/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(event.code)) return;
    event.preventDefault();
    this.keys.add(event.code);
  };

  private readonly pointerDown = (event: PointerEvent): void => {
    if (!this.enabled || !event.isPrimary || event.button !== 0) return;
    this.canvas.focus({ preventScroll: true });
    this.pointer = event.pointerId;
    this.canvas.setPointerCapture(event.pointerId);
  };

  private readonly pointerMove = (event: PointerEvent): void => {
    if (!this.enabled || event.pointerId !== this.pointer) return;
    this.yaw -= event.movementX * 0.005;
    this.pitch = MathUtils.clamp(this.pitch + event.movementY * 0.005, -0.36, 1.08);
    this.placeCamera();
  };

  private readonly wheel = (event: WheelEvent): void => {
    if (!this.enabled || event.ctrlKey) return;
    event.preventDefault();
    const delta = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 18 : event.deltaY;
    this.distance = MathUtils.clamp(this.distance * Math.exp(MathUtils.clamp(delta * 0.0012, -0.65, 0.65)), 3.25, 9);
    this.placeCamera();
  };
}
