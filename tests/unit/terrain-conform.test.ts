import { describe, expect, it } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, Vector3 } from 'three/webgpu';
import { TerrainConformer } from '../../src/game/terrain-conform.ts';
import { makeGrove } from '../../src/game/visual/landscape.ts';
import type { AssetRecord, SceneObject } from '../../src/world/scene.ts';

function record(id: string, terrainSurface?: boolean): AssetRecord {
  return { id, name: id, kind: 'procedural', source: 'test', creator: 'test', license: 'test', category: 'Test', status: 'approved', terrainSurface };
}

function sampleInstance(mesh: InstancedMesh, index: number) {
  const matrix = new Matrix4();
  mesh.getMatrixAt(index, matrix);
  return new Vector3().setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld);
}

describe('terrain conform', () => {
  it('projects individual trees and their canopy pieces onto rendered triangles, and restores the authored geometry', () => {
    const world = new Group();
    const terrainRoot = new Group();
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([
      -20, -8, -20, 20, 12, -20, -20, -8, 20, 20, 12, 20,
    ], 3));
    geometry.setIndex([0, 1, 2, 1, 3, 2]);
    const terrain = new Mesh(geometry);
    terrainRoot.position.set(8, 3, 2);
    terrainRoot.add(terrain);

    const root = new Group();
    const grove = makeGrove(61989, false);
    const [trunks, crowns] = grove.children as [InstancedMesh, InstancedMesh];
    const parent = new Group();
    parent.rotation.y = 0.45;
    parent.scale.set(1.2, 1.1, 0.8);
    parent.add(root);
    root.add(grove);
    world.add(terrainRoot, parent);

    const authored: SceneObject = {
      id: 'grove', assetId: 'grove', name: 'Grove', position: [7, -4, 4], rotation: [0, 0.5, 0], scale: [1, 1.25, 1], conformToTerrain: true,
    };
    const mounted = new Map([
      ['terrain', { root: terrainRoot, art: terrain, asset: record('terrain', true) }],
      ['grove', { root, art: grove, asset: record('grove') }],
    ]);
    const fitter = new TerrainConformer();
    const restoreRoot = () => {
      root.position.set(...authored.position);
      root.rotation.set(...authored.rotation);
      root.scale.set(...authored.scale);
      world.updateMatrixWorld(true);
    };
    restoreRoot();
    const before = [...Array(trunks.count).keys()].map((i) => ({ trunk: sampleInstance(trunks, i), crown: sampleInstance(crowns, i * 7) }));

    fitter.apply(world, [authored], mounted);
    const rises: number[] = [];
    for (const [i, { trunk, crown }] of before.entries()) {
      const fitted = sampleInstance(trunks, i);
      const fittedCrown = sampleInstance(crowns, i * 7);
      const matrix = new Matrix4();
      trunks.getMatrixAt(i, matrix);
      const trunkHeight = new Vector3().setFromMatrixScale(matrix).y;
      const worldScale = 1.1 * 1.25;
      const plantedHeight = fitted.y - trunkHeight * 0.46 / 1.13 * worldScale;
      expect(plantedHeight).toBeCloseTo(5 + (trunk.x - 8) * 0.5, 4);
      expect(fitted.x).toBeCloseTo(trunk.x, 5);
      expect(fitted.z).toBeCloseTo(trunk.z, 5);
      expect(fittedCrown.y - fitted.y).toBeCloseTo(crown.y - trunk.y, 4);
      rises.push(fitted.y - trunk.y);
    }
    expect(Math.max(...rises) - Math.min(...rises)).toBeGreaterThan(2);

    const previousHeight = sampleInstance(trunks, 0).y;
    restoreRoot();
    terrainRoot.position.y += 2;
    fitter.apply(world, [authored], mounted);
    expect(sampleInstance(trunks, 0).y).toBeCloseTo(previousHeight + 2, 4);

    restoreRoot();
    fitter.apply(world, [{ ...authored, conformToTerrain: undefined }], mounted);
    expect(sampleInstance(trunks, 0).distanceTo(before[0]!.trunk)).toBeLessThan(1e-5);
    expect(sampleInstance(crowns, 0).distanceTo(before[0]!.crown)).toBeLessThan(1e-5);
    geometry.dispose();
  });
});
