import { Group, InstancedMesh, Object3D, Scene } from "three";
import type { EnvironmentSettings } from "../../world/scene.ts";
import { createAtmosphere } from "./atmosphere.ts";
import { makeGrove, makeLandscape, makeMeadow, makePromenade, makeReeds, makeShoreStone, makeWalkway } from "./landscape.ts";
import { makeFlowerPlanter, makeGardenCanopy, makeParkBench, makePetalFountain } from "./park-furnishings.ts";
import { makePavilion } from "./pavilion.ts";
import { makePinkImac } from "./pink-imac.ts";
import { makeLanternTower, makeSkybridge, makeTerraceTower } from "./sky-gardens.ts";
import { makeFloatingDetails, makeWater } from "./water.ts";

export function buildProceduralAsset(assetId: string, seed: number): Group {
  switch (assetId) {
    case "rolling-landscape": return makeLandscape(seed);
    case "clearwater-pond": return makeWater();
    case "aurora-pavilion": return makePavilion();
    case "garden-walkway": return makeWalkway();
    case "wildflower-meadow": return makeMeadow(seed);
    case "ornamental-grove": return makeGrove(seed, false);
    case "distant-woodland": return makeGrove(seed, true);
    case "shoreline-stone": return makeShoreStone(seed);
    case "shoreline-reeds": return makeReeds(seed);
    case "floating-bubbles": return makeFloatingDetails(seed);
    case "terrace-tower": return makeTerraceTower(seed);
    case "lantern-tower": return makeLanternTower(seed);
    case "glass-skybridge": return makeSkybridge();
    case "garden-canopy": return makeGardenCanopy(seed);
    case "garden-promenade": return makePromenade();
    case "park-bench": return makeParkBench();
    case "flower-planter": return makeFlowerPlanter(seed);
    case "petal-fountain": return makePetalFountain();
    case "pink-imac": return makePinkImac();
    default: throw new Error(`Unknown procedural asset ${assetId}`);
  }
}

export function createEnvironment(scene: Scene, seed: number) {
  return createAtmosphere(scene, seed);
}

export function updateArtObject(object: Object3D, time: number, settings: EnvironmentSettings): void {
  const update = object.userData.artUpdate as ((time: number, options: EnvironmentSettings) => void) | undefined;
  const vegetation = object.userData.vegetation as InstancedMesh[] | undefined;
  update?.(time, settings);
  if (vegetation) {
    if (object.userData.previousVegetation === settings.vegetation) return;
    object.userData.previousVegetation = settings.vegetation;
    const capacities = object.userData.vegetationCapacity as number[] | undefined;
    const counts = capacities ?? vegetation.map((mesh) => mesh.count);
    object.userData.vegetationCapacity = counts;
    vegetation.forEach((mesh, index) => {
      mesh.count = Math.floor(counts[index]! * settings.vegetation);
      mesh.boundingBox = null;
      mesh.boundingSphere = null;
    });
  }
}
