import { describe, expect, it } from 'vitest';
import sceneSource from '../../src/content/visual-benchmark.scene.json';
import registrySource from '../../src/content/registry.json';
import { formatScene, parseRegistry, parseScene, validateSceneAssets } from '../../src/world/scene';

describe('world data', () => {
  it('parses the benchmark scene, resolves assets, and round trips canonical JSON', () => {
    const world = parseScene(sceneSource);
    const registry = parseRegistry(registrySource);
    expect(() => validateSceneAssets(world, registry)).not.toThrow();
    const encoded = formatScene(world);
    expect(parseScene(JSON.parse(encoded))).toEqual(world);
    expect(formatScene(parseScene(JSON.parse(encoded)))).toBe(encoded);
  });

  it('rejects unsupported versions, invalid transforms, and duplicate IDs', () => {
    const scene = parseScene(sceneSource);
    expect(() => parseScene({ ...scene, version: 999 })).toThrow();
    const first = scene.objects[0]!;
    expect(() => parseScene({ ...scene, objects: [{ ...first, position: [1, 2] }] })).toThrow();
    expect(() => parseScene({ ...scene, objects: [first, first] })).toThrow();
  });

  it('rejects dangling parent references, parent cycles, and unknown asset IDs', () => {
    const scene = parseScene(sceneSource);
    const first = scene.objects[0]!;
    const second = { ...first, id: 'other-test-object', parentId: first.id };
    expect(() => parseScene({ ...scene, objects: [{ ...first, parentId: 'missing-parent' }] })).toThrow();
    expect(() => parseScene({ ...scene, objects: [{ ...first, parentId: second.id }, second] })).toThrow();
    const unknownAsset = parseScene({ ...scene, objects: [{ ...first, assetId: 'unknown-test-asset' }] });
    expect(() => validateSceneAssets(unknownAsset, parseRegistry(registrySource))).toThrow();
  });
});
