import type { Vector3Tuple } from '../world/scene.ts';

export const scenarios = {
  wide: { position: [28, 12, 40], target: [2, 3, -11] },
  detail: { position: [30, 5.5, 12], target: [4, 2, -14] },
  garden: { position: [-26, 13, 20], target: [1, 3, -13] },
} satisfies Record<string, { position: Vector3Tuple; target: Vector3Tuple }>;

export type Scenario = keyof typeof scenarios;
