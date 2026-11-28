import { MathUtils, PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Vector3Tuple } from '../world/scene.ts';

export const scenarios = {
  wide: { position: [28, 12, 40], target: [2, 3, -11] },
  detail: { position: [30, 5.5, 12], target: [4, 2, -14] },
  garden: { position: [-26, 13, 20], target: [1, 3, -13] },
} satisfies Record<string, { position: Vector3Tuple; target: Vector3Tuple }>;

export type Scenario = keyof typeof scenarios;

const worldUp = new Vector3(0, 1, 0);

export class ExploreControls {
  enabled = true;
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: PerspectiveCamera;
  private readonly keys = new Set<string>();
  private readonly events = new AbortController();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly motion = new Vector3();
  private pointer: number | undefined;

  constructor(canvas: HTMLCanvasElement, camera: PerspectiveCamera) {
    this.canvas = canvas;
    this.camera = camera;
    const { signal } = this.events;
    window.addEventListener('keydown', this.keyDown, { signal });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code), { signal });
    window.addEventListener('blur', this.reset, { signal });
    canvas.addEventListener('pointerdown', this.pointerDown, { signal });
    canvas.addEventListener('pointermove', this.pointerMove, { signal });
    canvas.addEventListener('lostpointercapture', () => { this.pointer = undefined; }, { signal });
    canvas.addEventListener('wheel', this.wheel, { signal, passive: false });
    camera.rotation.order = 'YXZ';
  }

  update(delta: number): void {
    if (!this.enabled || this.keys.size === 0) return;
    this.camera.getWorldDirection(this.forward);
    this.forward.y = 0;
    this.forward.normalize();
    this.right.crossVectors(this.forward, worldUp).normalize();
    this.motion.set(0, 0, 0);
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.motion.add(this.forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.motion.sub(this.forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.motion.add(this.right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.motion.sub(this.right);
    if (this.keys.has('KeyE')) this.motion.y += 1;
    if (this.keys.has('KeyQ')) this.motion.y -= 1;
    const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 15 : 6;
    this.camera.position.addScaledVector(this.motion.normalize(), speed * delta);
    this.clampToGarden();
  }

  reset = (): void => {
    this.keys.clear();
    if (this.pointer !== undefined && this.canvas.hasPointerCapture(this.pointer)) {
      this.canvas.releasePointerCapture(this.pointer);
    }
    this.pointer = undefined;
  };

  dispose(): void {
    this.reset();
    this.events.abort();
  }

  private readonly keyDown = (event: KeyboardEvent): void => {
    if (!this.enabled || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLElement && event.target.closest('input, button, a, select, textarea, [contenteditable]')) return;
    if (!/^(Key[WASDQE]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(event.code)) return;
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
    const rotation = this.camera.rotation;
    rotation.y -= event.movementX * 0.003;
    rotation.x = MathUtils.clamp(rotation.x - event.movementY * 0.003, -1.47, 1.47);
    rotation.z = 0;
  };

  private readonly wheel = (event: WheelEvent): void => {
    if (!this.enabled || event.ctrlKey) return;
    event.preventDefault();
    this.camera.getWorldDirection(this.forward);
    const delta = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 18 : event.deltaY;
    this.camera.position.addScaledVector(this.forward, MathUtils.clamp(-delta * 0.018, -4, 4));
    this.clampToGarden();
  };

  private clampToGarden(): void {
    const { position } = this.camera;
    position.x = MathUtils.clamp(position.x, -95, 95);
    position.y = MathUtils.clamp(position.y, 1.8, 52);
    position.z = MathUtils.clamp(position.z, -95, 88);
  }
}
