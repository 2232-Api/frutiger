import { readdir, readFile } from 'node:fs/promises';
import { gameWorldFilename, parseRegistry, parseScene, validateSceneAssets } from '../src/world/scene.ts';

const content = new URL('../src/content/', import.meta.url);
const registry = parseRegistry(JSON.parse(await readFile(new URL('registry.json', content), 'utf8')));
const names = (await readdir(content)).filter((name) => name.endsWith('.scene.json')).sort();
if (names.length === 0) throw new Error('No scene files found in src/content.');

const sceneIds = new Set<string>();
for (const name of names) {
  try {
    const scene = parseScene(JSON.parse(await readFile(new URL(name, content), 'utf8')));
    validateSceneAssets(scene, registry);
    // The active game world can be a saved revision of an independently listed scene.
    if (name !== gameWorldFilename) {
      if (sceneIds.has(scene.id)) throw new Error(`Duplicate scene ID ${scene.id}.`);
      sceneIds.add(scene.id);
    }
    console.log(`${name} · ${scene.objects.length} objects`);
  } catch (error) {
    throw new Error(`Invalid scene ${name}`, { cause: error });
  }
}
