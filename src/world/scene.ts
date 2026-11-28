import { z } from 'zod';

export const gameWorldFilename = 'game.scene.json';

const identifier = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const title = z.string().trim().min(1).max(100);
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/).transform((value) => value.toLowerCase());
const vector = z.tuple([z.number(), z.number(), z.number()]);
const positiveVector = z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]);

const environmentSchema = z.strictObject({
  skyColor: color,
  fogColor: color,
  fogNear: z.number().nonnegative(),
  fogFar: z.number().positive(),
  sunColor: color,
  sunIntensity: z.number().min(0).max(8),
  sunAzimuth: z.number().min(-360).max(360),
  sunElevation: z.number().min(0).max(90),
  exposure: z.number().min(0.1).max(4),
  waterColor: color,
  waterMotion: z.number().min(0).max(3),
  reflections: z.number().min(0).max(2),
  vegetation: z.number().min(0).max(1),
  bloom: z.number().min(0).max(2),
}).refine(({ fogNear, fogFar }) => fogFar > fogNear, {
  path: ['fogFar'],
  message: 'Far fog distance must exceed near fog distance',
});

const objectSchema = z.strictObject({
  id: identifier,
  name: title,
  assetId: identifier,
  parentId: identifier.optional(),
  position: vector,
  rotation: vector,
  scale: positiveVector,
  conformToTerrain: z.boolean().optional(),
});

const sceneSchema = z.strictObject({
  version: z.literal(1),
  id: identifier,
  title,
  seed: z.number().int().min(0).max(0xffffffff),
  environmentPreset: title.optional(),
  environment: environmentSchema,
  objects: z.array(objectSchema),
});

const assetProvenance = {
  id: identifier,
  name: title,
  source: z.string().min(1),
  creator: z.string().min(1),
  license: z.string().min(1),
  attribution: z.string().min(1).optional(),
};

const assetSchema = z.strictObject({
  ...assetProvenance,
  kind: z.enum(['glb', 'procedural']),
  category: title,
  status: z.enum(['approved', 'draft']),
  terrainSurface: z.boolean().optional(),
  conformOnPlacement: z.boolean().optional(),
  path: z.string().regex(/^game-assets\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.glb$/).optional(),
}).refine(({ kind, path }) => kind === 'glb' ? path !== undefined : path === undefined, {
  path: ['path'],
  message: 'Only GLB assets have a local game-assets path',
});

const registrySchema = z.strictObject({
  version: z.literal(1),
  assets: z.array(assetSchema),
  runtimeAssets: z.array(z.strictObject(assetProvenance)).optional(),
});

export type Vector3Tuple = z.infer<typeof vector>;
export type EnvironmentSettings = z.infer<typeof environmentSchema>;
export type SceneObject = z.infer<typeof objectSchema>;
export type SceneData = z.infer<typeof sceneSchema>;
export type AssetRecord = z.infer<typeof assetSchema>;
export type AssetRegistry = z.infer<typeof registrySchema>;

export const defaultEnvironment: EnvironmentSettings = {
  skyColor: '#459ee7', fogColor: '#c8ebf5', fogNear: 30, fogFar: 175,
  sunColor: '#fff0d2', sunIntensity: 3.1, sunAzimuth: 38, sunElevation: 48,
  exposure: 1, waterColor: '#21a9c0', waterMotion: 1, reflections: 1,
  vegetation: 1, bloom: 0.16,
};

function parseDocument<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map(({ path, message }) => `${path.join('.') || 'Document'}: ${message}`);
    throw new Error(`${label} is invalid. ${details.join('. ')}`);
  }
  return result.data;
}

export function parseScene(value: unknown): SceneData {
  const scene = parseDocument(sceneSchema, value, 'Scene');
  const objects = new Map<string, SceneObject>();
  for (const object of scene.objects) {
    if (objects.has(object.id)) throw new Error(`Duplicate object ID: ${object.id}`);
    objects.set(object.id, object);
  }

  const visited = new Set<string>();
  for (const object of scene.objects) {
    const chain = new Set<string>();
    let cursor: SceneObject | undefined = object;
    while (cursor && !visited.has(cursor.id)) {
      if (chain.has(cursor.id)) throw new Error(`Hierarchy cycle at object ${cursor.id}`);
      chain.add(cursor.id);
      const parentId: string | undefined = cursor.parentId;
      cursor = parentId ? objects.get(parentId) : undefined;
      if (parentId && !cursor) throw new Error(`Missing parent ${parentId} for object ${object.id}`);
    }
    for (const id of chain) visited.add(id);
  }
  return scene;
}

export function formatScene(scene: SceneData): string {
  return `${JSON.stringify(parseScene(scene), null, 2)}\n`;
}

export function parseRegistry(value: unknown): AssetRegistry {
  const registry = parseDocument(registrySchema, value, 'Asset registry');
  const ids = new Set<string>();
  const paths = new Set<string>();
  for (const asset of registry.assets) {
    if (ids.has(asset.id)) throw new Error(`Duplicate asset ID: ${asset.id}`);
    if (asset.path && paths.has(asset.path)) throw new Error(`Duplicate asset path: ${asset.path}`);
    ids.add(asset.id);
    if (asset.path) paths.add(asset.path);
  }
  for (const asset of registry.runtimeAssets ?? []) {
    if (ids.has(asset.id)) throw new Error(`Duplicate asset ID: ${asset.id}`);
    ids.add(asset.id);
  }
  return registry;
}

export function validateSceneAssets(scene: SceneData, registry: AssetRegistry): void {
  const assets = new Map(registry.assets.map((asset) => [asset.id, asset]));
  for (const object of scene.objects) {
    const asset = assets.get(object.assetId);
    if (!asset) throw new Error(`Unknown asset ${object.assetId} on object ${object.id}`);
    if (asset.status !== 'approved') throw new Error(`Asset ${asset.id} is still in review`);
    if (object.conformToTerrain && asset.terrainSurface) throw new Error(`Terrain surface ${object.id} cannot conform to terrain`);
  }
}
