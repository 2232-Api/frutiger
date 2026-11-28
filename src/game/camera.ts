import type { Vector3Tuple } from '../world/scene.ts';

type CameraPose = { position: Vector3Tuple; target: Vector3Tuple };

export const scenarios = {
  wide: { position: [28, 12, 40], target: [2, 3, -11] },
  detail: { position: [30, 5.5, 12], target: [4, 2, -14] },
  garden: { position: [-26, 13, 20], target: [1, 3, -13] },
} satisfies Record<string, CameraPose>;

export const gardenTour = [
  { position: [19, 15, 59], target: [0, 13, -25] },
  { position: [28, 10, 19], target: [23, 13, -33] },
  { position: [-24, 16, 26], target: [13, 12.5, -26] },
  { position: [-14, 11, 11], target: [-33, 15, -44] },
] satisfies CameraPose[];

export type Scenario = keyof typeof scenarios;
