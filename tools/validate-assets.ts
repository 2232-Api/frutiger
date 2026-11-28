import { readFile, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { relative, resolve, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRegistry } from '../src/world/scene.ts';

interface ValidationIssue {
  code: string;
  message: string;
  severity: number;
}

const gltfValidator = createRequire(import.meta.url)('gltf-validator') as {
  validateBytes(bytes: Uint8Array, options: {
    uri: string;
    externalResourceFunction(uri: string): Promise<Uint8Array>;
  }): Promise<{
    issues: { numErrors: number; numWarnings: number; messages: ValidationIssue[] };
    info?: { totalPrimitiveCount?: number; totalTriangleCount?: number };
  }>;
};

const registrySource = new URL('../src/content/registry.json', import.meta.url);
const registry = parseRegistry(JSON.parse(await readFile(registrySource, 'utf8')));
const assetsRoot = await realpath(fileURLToPath(new URL('../public/game-assets/', import.meta.url)));
let failed = false;

for (const asset of registry.assets) {
  if (asset.kind !== 'glb') continue;

  try {
    if (!asset.path || !/^game-assets\/[a-z0-9][a-z0-9/-]*\.glb$/.test(asset.path)) {
      throw new Error('Use a local, lowercase GLB path under game-assets.');
    }
    const filename = await realpath(resolve(assetsRoot, asset.path.slice('game-assets/'.length)));
    const pathInAssets = relative(assetsRoot, filename);
    if (!pathInAssets || isAbsolute(pathInAssets) || pathInAssets.split(sep)[0] === '..') {
      throw new Error('Asset must resolve inside public/game-assets.');
    }

    const binary = await readFile(filename);
    if (binary.subarray(0, 4).toString('ascii') !== 'glTF') throw new Error('Missing GLB signature.');
    const report = await gltfValidator.validateBytes(binary, {
      uri: asset.path,
      async externalResourceFunction(uri) {
        throw new Error(`External resource ${uri}. Embed resources in the GLB.`);
      },
    });
    const { numErrors, numWarnings, messages } = report.issues;
    const triangles = report.info?.totalTriangleCount;
    console.log(`${asset.id} · ${Math.ceil(binary.byteLength / 1024)} KiB${triangles !== undefined ? ` · ${triangles} triangles` : ''} · ${numErrors} errors, ${numWarnings} warnings`);
    for (const issue of messages.filter(({ severity }) => severity < 2)) {
      console.warn(`${issue.code} ${issue.message}`);
    }
    failed ||= numErrors !== 0;
  } catch (error) {
    failed = true;
    console.error(`${asset.id} · ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (failed) process.exitCode = 1;
