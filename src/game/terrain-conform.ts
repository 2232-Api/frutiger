import { Box3, InstancedMesh, Matrix4, Mesh, Object3D, Vector3 } from 'three/webgpu';
import type { AssetRecord, SceneObject } from '../world/scene.ts';

type InstanceSpan = { mesh: InstancedMesh; start: number; count?: number };
type TerrainAnchor = { point: Vector3; parts: InstanceSpan[] };
type MountedObject = { root: Object3D; art: Object3D; asset: AssetRecord };
type Triangle = {
  x: number; y: number; z: number;
  ux: number; uy: number; uz: number;
  vx: number; vy: number; vz: number;
  inverseDeterminant: number;
};

const anchorFactories = new WeakMap<Object3D, (() => TerrainAnchor[]) | undefined>();

export function registerTerrainPivot(art: Object3D): void {
  anchorFactories.set(art, undefined);
}

export function registerTerrainAnchors(art: Object3D, createAnchors: () => TerrainAnchor[]): void {
  anchorFactories.set(art, createAnchors);
}

export function instanceAnchor(mesh: InstancedMesh, index: number, heightOffset = 0): TerrainAnchor {
  const i = index * 16 + 12;
  const values = mesh.instanceMatrix.array;
  return { point: new Vector3(values[i]!, values[i + 1]! - heightOffset, values[i + 2]!), parts: [{ mesh, start: index }] };
}

// Index the rendered triangles in XZ so large planting assets can sample the exact terrain surface.
class TerrainSurface {
  private readonly bounds = new Box3();
  private readonly cells = new Map<number, Triangle[]>();
  private readonly columns = 36;

  constructor(mesh: Mesh) {
    const positions = mesh.geometry.getAttribute('position');
    if (!positions) return;
    const points = Array.from({ length: positions.count }, (_, index) =>
      new Vector3().fromBufferAttribute(positions, index).applyMatrix4(mesh.matrixWorld));
    this.bounds.setFromPoints(points);
    const indices = mesh.geometry.index;
    const count = indices?.count ?? points.length;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = points[indices?.getX(i) ?? i]!;
      const b = points[indices?.getX(i + 1) ?? i + 1]!;
      const c = points[indices?.getX(i + 2) ?? i + 2]!;
      const ux = b.x - a.x;
      const uz = b.z - a.z;
      const vx = c.x - a.x;
      const vz = c.z - a.z;
      const determinant = ux * vz - uz * vx;
      if (Math.abs(determinant) < 1e-9) continue;
      const triangle = {
        x: a.x, y: a.y, z: a.z, ux, uy: b.y - a.y, uz, vx, vy: c.y - a.y, vz,
        inverseDeterminant: 1 / determinant,
      };
      const bounds = this.bounds;
      const minX = this.cell(Math.min(a.x, b.x, c.x), bounds.min.x, bounds.max.x);
      const maxX = this.cell(Math.max(a.x, b.x, c.x), bounds.min.x, bounds.max.x);
      const minZ = this.cell(Math.min(a.z, b.z, c.z), bounds.min.z, bounds.max.z);
      const maxZ = this.cell(Math.max(a.z, b.z, c.z), bounds.min.z, bounds.max.z);
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const key = x + this.columns * z;
          const cell = this.cells.get(key);
          if (cell) cell.push(triangle);
          else this.cells.set(key, [triangle]);
        }
      }
    }
  }

  heightAt(x: number, z: number): number | undefined {
    const { min, max } = this.bounds;
    if (x < min.x || x > max.x || z < min.z || z > max.z) return;
    const key = this.cell(x, min.x, max.x) + this.columns * this.cell(z, min.z, max.z);
    let height: number | undefined;
    for (const face of this.cells.get(key) ?? []) {
      const dx = x - face.x;
      const dz = z - face.z;
      const u = (dx * face.vz - dz * face.vx) * face.inverseDeterminant;
      const v = (face.ux * dz - face.uz * dx) * face.inverseDeterminant;
      if (u < -1e-8 || v < -1e-8 || u + v > 1 + 1e-8) continue;
      const candidate = face.y + u * face.uy + v * face.vy;
      if (height === undefined || candidate > height) height = candidate;
    }
    return height;
  }

  private cell(value: number, min: number, max: number): number {
    return Math.min(this.columns - 1, Math.floor((value - min) / (max - min) * this.columns));
  }
}

function surfaceHeight(surfaces: TerrainSurface[], x: number, z: number): number | undefined {
  let height: number | undefined;
  for (const surface of surfaces) {
    const next = surface.heightAt(x, z);
    if (next !== undefined && (height === undefined || next > height)) height = next;
  }
  return height;
}

class InstanceFit {
  private readonly anchors: TerrainAnchor[];
  private readonly originals = new Map<InstancedMesh, Float32Array>();
  private readonly point = new Vector3();

  constructor(anchors: TerrainAnchor[]) {
    this.anchors = anchors;
    for (const { parts } of anchors) {
      for (const { mesh } of parts) {
        if (!this.originals.has(mesh)) this.originals.set(mesh, new Float32Array(mesh.instanceMatrix.array));
      }
    }
  }

  project(art: Object3D, heightAt: (x: number, z: number) => number | undefined, pivotLift: number): void {
    const localUp = new Map<InstancedMesh, Vector3>();
    for (const mesh of this.originals.keys()) {
      const matrix = new Matrix4().copy(mesh.matrixWorld).invert().elements;
      localUp.set(mesh, new Vector3(matrix[4], matrix[5], matrix[6]));
    }
    for (const anchor of this.anchors) {
      this.point.copy(anchor.point).applyMatrix4(art.matrixWorld);
      const height = heightAt(this.point.x, this.point.z);
      const delta = height === undefined ? -pivotLift : height - this.point.y;
      for (const { mesh, start, count = 1 } of anchor.parts) {
        const original = this.originals.get(mesh)!;
        const up = localUp.get(mesh)!;
        const target = mesh.instanceMatrix.array;
        for (let index = start; index < start + count; index += 1) {
          const i = index * 16 + 12;
          target[i] = original[i]! + up.x * delta;
          target[i + 1] = original[i + 1]! + up.y * delta;
          target[i + 2] = original[i + 2]! + up.z * delta;
        }
      }
    }
    this.invalidateInstances();
  }

  restore(): void {
    for (const [mesh, original] of this.originals) mesh.instanceMatrix.array.set(original);
    this.invalidateInstances();
  }

  private invalidateInstances(): void {
    for (const mesh of this.originals.keys()) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingBox = null;
      mesh.boundingSphere = null;
    }
  }
}

export class TerrainConformer {
  private readonly surfaces = new WeakMap<Mesh, { matrix: Matrix4; surface: TerrainSurface }>();
  private readonly instanceFits = new WeakMap<Object3D, InstanceFit>();
  private activeFits = new Set<InstanceFit>();
  private ground: TerrainSurface[] = [];
  private water: TerrainSurface[] = [];

  updatePlayerSurfaces(world: Object3D, mounted: ReadonlyMap<string, MountedObject>): void {
    world.updateMatrixWorld(true);
    this.ground = [];
    this.water = [];
    for (const { art, asset } of mounted.values()) {
      if (asset.terrainSurface || asset.id === 'garden-walkway' || asset.id === 'garden-promenade') {
        this.collectSurfaces(art, this.ground);
      }
      if (asset.id === 'clearwater-pond') this.collectSurfaces(art, this.water);
    }
  }

  groundHeight = (x: number, z: number): number | undefined => surfaceHeight(this.ground, x, z);

  waterHeight = (x: number, z: number): number | undefined => surfaceHeight(this.water, x, z);

  apply(world: Object3D, authored: SceneObject[], mounted: ReadonlyMap<string, MountedObject>): void {
    const enabled = new Map<Object3D, Object3D>();
    for (const object of authored) {
      const model = mounted.get(object.id);
      if (model && object.conformToTerrain && !model.asset.terrainSurface) enabled.set(model.root, model.art);
    }
    if (enabled.size === 0) {
      for (const fit of this.activeFits) fit.restore();
      this.activeFits.clear();
      return;
    }

    world.updateMatrixWorld(true);
    const surfaces: TerrainSurface[] = [];
    for (const model of mounted.values()) {
      if (!model.asset.terrainSurface) continue;
      let parent = model.root.parent;
      while (parent && !enabled.has(parent)) parent = parent.parent;
      if (parent) continue; // A target may not depend on terrain it carries with it.
      this.collectSurfaces(model.art, surfaces);
    }
    const heightAt = (x: number, z: number) => surfaceHeight(surfaces, x, z);

    const nextFits = new Set<InstanceFit>();
    const pivot = new Vector3();
    const bounds = new Box3();
    if (surfaces.length > 0) world.traverse((root) => {
      const art = enabled.get(root);
      if (!art || !root.parent) return;
      const getAnchors = anchorFactories.get(art);
      if (anchorFactories.has(art)) root.getWorldPosition(pivot);
      else {
        bounds.setFromObject(art);
        if (bounds.isEmpty()) return;
        bounds.getCenter(pivot);
        pivot.y = bounds.min.y;
      }
      const height = heightAt(pivot.x, pivot.z);
      const lift = height === undefined ? 0 : height - pivot.y;
      if (lift !== 0) {
        root.getWorldPosition(pivot).y += lift;
        root.position.copy(root.parent.worldToLocal(pivot));
        root.updateMatrixWorld(true);
      }
      if (getAnchors) {
        let fit = this.instanceFits.get(art);
        if (!fit) {
          fit = new InstanceFit(getAnchors());
          this.instanceFits.set(art, fit);
        }
        fit.project(art, heightAt, lift);
        nextFits.add(fit);
      }
    });
    for (const fit of this.activeFits) if (!nextFits.has(fit)) fit.restore();
    this.activeFits = nextFits;
  }

  private collectSurfaces(art: Object3D, surfaces: TerrainSurface[]): void {
    art.traverse((mesh) => {
      if (!(mesh instanceof Mesh) || mesh instanceof InstancedMesh) return;
      let cached = this.surfaces.get(mesh);
      if (!cached?.matrix.equals(mesh.matrixWorld)) {
        cached = { matrix: mesh.matrixWorld.clone(), surface: new TerrainSurface(mesh) };
        this.surfaces.set(mesh, cached);
      }
      surfaces.push(cached.surface);
    });
  }
}
