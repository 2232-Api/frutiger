import { GridHelper, MathUtils, Plane, Raycaster, Vector2, Vector3, type Object3D } from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import rawRegistry from "../content/registry.json";
import rawBenchmark from "../content/visual-benchmark.scene.json";
import { createRuntime, type GameRuntime } from "../game/runtime";
import {
  formatScene,
  parseRegistry,
  parseScene,
  validateSceneAssets,
  type AssetRecord,
  type EnvironmentSettings,
  type SceneData,
  type SceneObject,
  type Vector3Tuple,
} from "../world/scene";
import { canOpenFile, canSaveFile, downloadScene, openSceneFile, saveSceneFile, type SceneFile } from "./files";
import { SceneHistory } from "./history";
import { createInspector, type TransformProperty } from "./inspector";
import { AssetThumbnails } from "./asset-thumbnails";
import "./editor.css";

function element<Tag extends keyof HTMLElementTagNameMap>(id: string, tag: Tag): HTMLElementTagNameMap[Tag] {
  const match = document.querySelector(`${tag}#${id}`);
  if (!match) throw new Error(`Missing editor element: ${id}`);
  return match as HTMLElementTagNameMap[Tag];
}

const ui = {
  title: element("scene-title", "p"),
  viewport: element("editor-viewport", "div"),
  preview: element("play-viewport", "div"),
  message: element("viewport-message", "div"),
  hint: element("placement-hint", "p"),
  hierarchy: element("hierarchy", "ul"),
  count: element("object-count", "span"),
  assetSearch: element("search-assets", "input"),
  assets: element("asset-list", "div"),
  empty: element("selection-empty", "p"),
  objectFields: element("object-fields", "div"),
  objectName: element("object-name", "input"),
  transformFields: element("transform-fields", "div"),
  terrainOption: element("terrain-option", "div"),
  conform: element("conform-to-terrain", "input"),
  environmentFields: element("environment-fields", "div"),
  preset: element("environment-preset", "select"),
  open: element("open-file", "button"),
  save: element("save-file", "button"),
  saveAs: element("save-as", "button"),
  import: element("import-file", "button"),
  export: element("export-file", "button"),
  fileInput: element("file-input", "input"),
  play: element("play-toggle", "button"),
  translate: element("translate", "button"),
  rotate: element("rotate", "button"),
  scale: element("scale", "button"),
  snap: element("snap", "input"),
  undo: element("undo", "button"),
  redo: element("redo", "button"),
  duplicate: element("duplicate", "button"),
  delete: element("delete", "button"),
  mode: element("mode-status", "span"),
  backend: element("render-backend", "span"),
  file: element("file-status", "span"),
  feedback: element("feedback", "span"),
};

const transformModes = ["translate", "rotate", "scale"] as const;
type TransformMode = typeof transformModes[number];

const registry = parseRegistry(rawRegistry);
const benchmark = parseScene(rawBenchmark);
const history = new SceneHistory(benchmark);
const approvedAssets = registry.assets.filter((asset) => asset.status === "approved");
const assetsById = new Map(approvedAssets.map((asset) => [asset.id, asset]));
const thumbnails = new AssetThumbnails();
const thumbnailObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting || !(entry.target instanceof HTMLImageElement)) continue;
    const image = entry.target;
    const asset = image.dataset.assetId && assetsById.get(image.dataset.assetId);
    thumbnailObserver.unobserve(image);
    if (!asset) continue;
    const card = image.parentElement;
    void thumbnails.get(asset).then((src) => {
      if (!image.isConnected) return;
      image.onload = () => { if (card) card.dataset.thumbnail = "ready"; };
      image.onerror = () => { if (card) card.dataset.thumbnail = "unavailable"; };
      image.src = src;
    }).catch(() => { if (card) card.dataset.thumbnail = "unavailable"; });
  }
}, { root: ui.assets, rootMargin: "80px 0px" });
const ground = new Plane(new Vector3(0, 1, 0), 0);
const raycaster = new Raycaster();
const modes = Object.fromEntries(transformModes.map((mode) => [mode, ui[mode]]));
const presets = new Map<string, EnvironmentSettings>([
  [benchmark.environmentPreset ?? "Daylight", benchmark.environment],
  ["Overcast", {
    ...benchmark.environment,
    skyColor: "#789eaf", fogColor: "#c5d6dd", sunColor: "#e3edf1",
    sunIntensity: 1.15, fogNear: 22, fogFar: 112, exposure: 0.91, bloom: 0.06, reflections: 0.65,
  }],
  ["Golden hour", {
    ...benchmark.environment,
    skyColor: "#759ed9", fogColor: "#f3bf90", sunColor: "#ffd2a2",
    sunIntensity: 2.5, sunAzimuth: 252, sunElevation: 14, exposure: 0.93, reflections: 1.05,
  }],
]);

let runtime: GameRuntime | undefined;
let playRuntime: GameRuntime | undefined;
let gizmo: TransformControls | undefined;
let grid: GridHelper | undefined;
let selectedId: string | undefined;
let placing: AssetRecord | undefined;
let pending = false;
let mode: TransformMode = "translate";
let activeFile: SceneFile | undefined;
let fileLabel = "Built-in benchmark";
let savedScene = formatScene(benchmark);
let pointerOrigin: { id: number; x: number; y: number; onGizmo: boolean } | undefined;
let dragChanged = false;

const inspector = createInspector(
  ui.transformFields,
  ui.environmentFields,
  updateTransform,
  updateEnvironment,
);

function selectedObject() {
  return history.current.objects.find((object) => object.id === selectedId);
}

function isDirty() {
  return savedScene !== formatScene(history.current);
}

function feedback(message: string, error = false) {
  ui.feedback.textContent = message;
  ui.feedback.title = message;
  ui.feedback.classList.toggle("error", error);
}

function formatError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function runEdit(action: () => void | Promise<void>) {
  if (pending || !runtime) return;
  pending = true;
  refreshButtons();
  try {
    await action();
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) {
      feedback(formatError(error), true);
    }
  } finally {
    pending = false;
    refresh();
  }
}

function refreshButtons() {
  const editing = !pending && Boolean(runtime) && !playRuntime;
  for (const control of [
    ui.open, ui.save, ui.saveAs, ui.import, ui.export, ui.snap,
    ui.assetSearch, ui.preset, ui.objectName, ...Object.values(modes),
  ]) {
    control.disabled = !editing;
  }
  ui.play.disabled = pending || !runtime;
  ui.undo.disabled = !editing || !history.canUndo;
  ui.redo.disabled = !editing || !history.canRedo;
  ui.duplicate.disabled = !editing || !selectedId;
  ui.delete.disabled = !editing || !selectedId;
  ui.conform.disabled = !editing || ui.terrainOption.hidden === true;
  ui.transformFields.inert = !editing;
  ui.environmentFields.inert = !editing;
  ui.hierarchy.inert = !editing;
  ui.assets.inert = !editing;
  if (gizmo) gizmo.enabled = editing;
}

function refreshSelection() {
  const selected = selectedObject();
  const node = selected && runtime?.objects.get(selected.id);
  ui.empty.hidden = Boolean(selected);
  ui.objectFields.hidden = !selected;
  ui.objectName.value = selected?.name ?? "";
  ui.terrainOption.hidden = !selected || Boolean(assetsById.get(selected.assetId)?.terrainSurface);
  ui.conform.checked = selected?.conformToTerrain === true;
  inspector.setObject(selected, node?.position.y);
  for (const button of ui.hierarchy.querySelectorAll("button")) {
    if (button.dataset.objectId === selectedId) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }

  const helper = gizmo?.getHelper();
  if (helper && runtime && helper.parent !== runtime.scene) runtime.scene.add(helper);
  if (grid && runtime && grid.parent !== runtime.scene) runtime.scene.add(grid);
  if (node && !playRuntime) gizmo?.attach(node);
  else gizmo?.detach();
  updateGizmoAxis();
  refreshButtons();
}

function renderHierarchy() {
  const objects = history.current.objects;
  const byParent = new Map<string | undefined, SceneObject[]>();
  for (const object of objects) {
    const siblings = byParent.get(object.parentId) ?? [];
    siblings.push(object);
    byParent.set(object.parentId, siblings);
  }

  const fragment = document.createDocumentFragment();
  const stack = (byParent.get(undefined) ?? []).toReversed().map((object) => ({ object, depth: 0 }));
  while (stack.length > 0) {
    const entry = stack.pop();
    if (!entry) break;
    const { object, depth } = entry;
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.objectId = object.id;
    button.style.paddingInlineStart = `${0.42 + Math.min(6, depth) * 0.68}rem`;
    const cube = document.createElement("span");
    cube.className = "item-icon";
    cube.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.className = "hierarchy-name";
    name.textContent = object.name;
    button.title = object.name;
    button.append(cube, name);
    button.addEventListener("click", () => {
      cancelPlacement();
      select(object.id);
    });
    row.append(button);
    fragment.append(row);
    for (const child of (byParent.get(object.id) ?? []).toReversed()) {
      stack.push({ object: child, depth: depth + 1 });
    }
  }

  ui.count.textContent = String(objects.length);
  ui.hierarchy.replaceChildren(fragment);
}

function renderAssets() {
  const search = ui.assetSearch.value.trim().toLowerCase();
  const matches = approvedAssets.filter((asset) =>
    `${asset.name} ${asset.category}`.toLowerCase().includes(search),
  );
  thumbnailObserver.disconnect();
  const images: HTMLImageElement[] = [];
  const fragment = document.createDocumentFragment();
  for (const asset of matches) {
    const button = document.createElement("button");
    button.type = "button";
    button.draggable = true;
    button.setAttribute("aria-label", `Place ${asset.name}`);
    button.setAttribute("aria-pressed", String(asset.id === placing?.id));
    button.dataset.assetId = asset.id;
    const preview = document.createElement("span");
    preview.className = "asset-preview";
    preview.dataset.thumbnail = "loading";
    preview.setAttribute("aria-hidden", "true");
    const image = document.createElement("img");
    image.alt = "";
    image.draggable = false;
    image.dataset.assetId = asset.id;
    preview.append(image);
    images.push(image);
    const label = document.createElement("span");
    label.className = "asset-label";
    const name = document.createElement("span");
    name.className = "asset-name";
    name.textContent = asset.name;
    const category = document.createElement("span");
    category.className = "asset-category";
    category.textContent = asset.category;
    label.append(name, category);
    const plus = document.createElement("span");
    plus.className = "asset-plus";
    plus.textContent = "+";
    plus.setAttribute("aria-hidden", "true");
    button.append(preview, label, plus);
    button.addEventListener("click", () => beginPlacement(asset));
    button.addEventListener("dragstart", (event) => {
      event.dataTransfer?.setData("application/x-frutiger-asset", asset.id);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "copy";
    });
    fragment.append(button);
  }
  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No matching assets.";
    fragment.append(empty);
  }
  ui.assets.replaceChildren(fragment);
  for (const image of images) thumbnailObserver.observe(image);
}

function refresh() {
  if (!selectedObject()) selectedId = undefined;
  const current = history.current;
  ui.title.textContent = current.title;
  ui.preset.querySelector("[data-imported-preset]")?.remove();
  if (current.environmentPreset && !presets.has(current.environmentPreset)) {
    const imported = new Option(current.environmentPreset, current.environmentPreset);
    imported.dataset.importedPreset = "true";
    ui.preset.append(imported);
  }
  ui.preset.value = current.environmentPreset ?? "";
  inspector.setEnvironment(current.environment);
  ui.file.textContent = `${fileLabel}${isDirty() ? " · Unsaved changes" : ""}`;
  document.title = `World Editor · ${current.title}`;
  renderHierarchy();
  refreshSelection();
}

function select(id: string | undefined) {
  selectedId = id;
  refreshSelection();
}

function sameStructure(before: SceneData, after: SceneData) {
  return before.seed === after.seed
    && before.objects.length === after.objects.length
    && before.objects.every((object, index) => {
      const next = after.objects[index];
      return next?.id === object.id && next.assetId === object.assetId && next.parentId === object.parentId;
    });
}

async function showScene(scene: SceneData) {
  if (!runtime) return;
  if (sameStructure(scene, history.current)) {
    runtime.applyTransforms(scene);
    runtime.setEnvironment(scene.environment);
  } else {
    gizmo?.detach();
    await runtime.setScene(scene);
  }
}

async function commit(changes: SceneData) {
  const scene = parseScene(changes);
  validateSceneAssets(scene, registry);
  if (formatScene(scene) === formatScene(history.current)) return;
  await showScene(scene);
  history.push(scene);
}

async function applyHistory(direction: "undo" | "redo") {
  const scene = direction === "undo" ? history.peekUndo() : history.peekRedo();
  if (!scene) return;
  await showScene(scene);
  if (direction === "undo") history.undo();
  else history.redo();
  feedback(direction === "undo" ? "Undid the last change." : "Redid the last change.");
}

async function updateObject(id: string, changes: Partial<SceneObject>) {
  await commit({
    ...history.current,
    objects: history.current.objects.map((object) => object.id === id ? { ...object, ...changes } : object),
  });
}

function updateTransform(key: TransformProperty, index: number, value: number) {
  const object = selectedObject();
  if (!object) return;
  const next = [...object[key]] as Vector3Tuple;
  if (!Number.isFinite(value) || (key === "scale" && value <= 0)) {
    inspector.setObject(object);
    feedback(key === "scale" ? "Scale values must be positive." : "Enter a finite transform value.", true);
    return;
  }
  next[index] = value;
  void runEdit(() => updateObject(object.id, { [key]: next }));
}

function updateEnvironment(key: keyof EnvironmentSettings, value: string | number, persist: boolean) {
  if (pending || playRuntime) return;
  const previous = history.current;
  if (persist && previous.environment[key] === value) return;
  const edited = {
    ...previous,
    environmentPreset: undefined,
    environment: { ...previous.environment, [key]: value },
  };
  if (persist) {
    void runEdit(async () => {
      try {
        await commit(edited);
      } catch (error) {
        runtime?.setEnvironment(previous.environment);
        throw error;
      }
    });
  } else {
    try {
      const preview = parseScene(edited);
      runtime?.setEnvironment(preview.environment);
    } catch {
      runtime?.setEnvironment(previous.environment);
    }
  }
}

function setMode(next: TransformMode) {
  mode = next;
  gizmo?.setMode(mode);
  updateGizmoAxis();
  for (const active of transformModes) ui[active].setAttribute("aria-pressed", String(active === mode));
}

function updateGizmoAxis() {
  if (gizmo) gizmo.showY = mode !== "translate" || !selectedObject()?.conformToTerrain;
}

function setSnap() {
  const enabled = ui.snap.checked;
  gizmo?.setTranslationSnap(enabled ? 0.5 : null);
  gizmo?.setRotationSnap(enabled ? MathUtils.degToRad(15) : null);
  gizmo?.setScaleSnap(enabled ? 0.1 : null);
  if (grid) grid.visible = enabled;
}

function setupGizmo(view: GameRuntime) {
  const controls = new TransformControls(view.camera, view.canvas);
  gizmo = controls;
  gizmo.setSize(0.86);
  view.scene.add(gizmo.getHelper());

  const guide = new GridHelper(100, 200, 0x7fcbdd, 0x56899a);
  guide.material.transparent = true;
  guide.material.opacity = 0.3;
  guide.material.depthWrite = false;
  guide.visible = false;
  grid = guide;
  view.scene.add(guide);

  controls.addEventListener("objectChange", () => {
    const current = selectedObject();
    const node = controls.object;
    if (!controls.dragging || !current || !node) return;
    dragChanged = true;
    inspector.setObject({
      ...current,
      position: [node.position.x, node.position.y, node.position.z],
      rotation: [node.rotation.x, node.rotation.y, node.rotation.z],
      scale: [node.scale.x, node.scale.y, node.scale.z],
    });
  });
  controls.addEventListener("dragging-changed", () => {
    if (view.controls) view.controls.enabled = !controls.dragging;
    if (controls.dragging) {
      dragChanged = false;
      return;
    }

    const node = controls.object;
    const id = selectedId;
    if (!dragChanged || !node || !id) return;
    dragChanged = false;
    void runEdit(async () => {
      const current = selectedObject();
      const y = current?.conformToTerrain ? current.position[1] : node.position.y;
      const position: Vector3Tuple = [node.position.x, y, node.position.z];
      const rotation: Vector3Tuple = [node.rotation.x, node.rotation.y, node.rotation.z];
      const scale: Vector3Tuple = [
        Math.max(0.001, node.scale.x),
        Math.max(0.001, node.scale.y),
        Math.max(0.001, node.scale.z),
      ];
      await updateObject(id, { position, rotation, scale });
      if (current?.conformToTerrain && position.every((value, index) => value === current.position[index])
        && rotation.every((value, index) => value === current.rotation[index])
        && scale.every((value, index) => value === current.scale[index])) view.applyTransforms(history.current);
    });
  });
  setMode(mode);
  setSnap();
}

function beginPlacement(asset: AssetRecord) {
  placing = asset;
  updateAssetSelection();
  select(undefined);
  ui.viewport.classList.add("placing");
  ui.hint.textContent = `Click the viewport to place ${asset.name}. Esc cancels.`;
  ui.hint.hidden = false;
}

function cancelPlacement() {
  placing = undefined;
  updateAssetSelection();
  ui.viewport.classList.remove("placing");
  ui.hint.hidden = true;
}

function updateAssetSelection() {
  for (const button of ui.assets.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.assetId === placing?.id));
  }
}

function workspaceHit(x: number, y: number) {
  if (!runtime) return;
  const bounds = runtime.canvas.getBoundingClientRect();
  if (bounds.width === 0 || bounds.height === 0) return;
  const motion = new Vector2(
    (x - bounds.left) / bounds.width * 2 - 1,
    -(y - bounds.top) / bounds.height * 2 + 1,
  );
  raycaster.setFromCamera(motion, runtime.camera);
  const roots = [...runtime.objects.values()].filter((node) => !node.parent?.userData.sceneObjectId);
  const hits = raycaster.intersectObjects(roots, true);
  return {
    node: hits[0]?.object,
    point: hits[0]?.point ?? raycaster.ray.intersectPlane(ground, new Vector3()),
  };
}

function objectIdFromNode(node: Object3D | undefined) {
  const ids = new Map([...runtime?.objects.entries() ?? []].map(([id, object]) => [object, id]));
  for (let cursor = node; cursor; cursor = cursor.parent ?? undefined) {
    const id = ids.get(cursor);
    if (id) return id;
  }
  return undefined;
}

function freshId(assetId: string) {
  return `${assetId.slice(0, 56)}-${crypto.randomUUID().slice(0, 12)}`;
}

function placeAsset(asset: AssetRecord, x: number, y: number) {
  const destination = workspaceHit(x, y)?.point;
  if (!destination) {
    feedback("Choose a visible surface to place the asset.", true);
    return;
  }
  const { x: worldX, y: worldY, z: worldZ } = destination;
  const round = (value: number) => ui.snap.checked
    ? Math.round(value * 2) / 2
    : Math.round(value * 1000) / 1000;
  const id = freshId(asset.id);
  const object: SceneObject = {
    id, name: asset.name, assetId: asset.id,
    position: [round(worldX), Math.round(worldY * 1000) / 1000, round(worldZ)],
    rotation: [0, 0, 0], scale: [1, 1, 1],
    conformToTerrain: asset.conformOnPlacement ? true : undefined,
  };
  void runEdit(async () => {
    await commit({ ...history.current, objects: [...history.current.objects, object] });
    cancelPlacement();
    selectedId = id;
    feedback(`Placed ${asset.name}.`);
  });
}

function setupViewport(view: GameRuntime) {
  view.canvas.addEventListener("pointerdown", (event) => {
    if (pending || playRuntime || event.button !== 0) return;
    pointerOrigin = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      onGizmo: Boolean(gizmo?.dragging || gizmo?.axis),
    };
  });
  view.canvas.addEventListener("pointerup", (event) => {
    const start = pointerOrigin;
    pointerOrigin = undefined;
    if (pending || playRuntime || !start || start.id !== event.pointerId || start.onGizmo) return;
    if (Math.hypot(start.x - event.clientX, start.y - event.clientY) > 5) return;
    if (placing) placeAsset(placing, event.clientX, event.clientY);
    else select(objectIdFromNode(workspaceHit(event.clientX, event.clientY)?.node));
  });
  view.canvas.addEventListener("pointercancel", () => { pointerOrigin = undefined; });
  ui.viewport.addEventListener("dragover", (event) => {
    if (!pending && !playRuntime && event.dataTransfer?.types.includes("application/x-frutiger-asset")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  });
  ui.viewport.addEventListener("drop", (event) => {
    if (pending || playRuntime) return;
    const id = event.dataTransfer?.getData("application/x-frutiger-asset");
    const asset = id ? assetsById.get(id) : undefined;
    if (!asset) return;
    event.preventDefault();
    placeAsset(asset, event.clientX, event.clientY);
  });
}

function descendantIds(root: SceneObject) {
  const children = new Map<string, string[]>();
  for (const object of history.current.objects) {
    if (!object.parentId) continue;
    const siblings = children.get(object.parentId) ?? [];
    siblings.push(object.id);
    children.set(object.parentId, siblings);
  }

  const ids = new Set<string>();
  const stack = [root.id];
  while (stack.length) {
    const id = stack.pop();
    if (!id) continue;
    ids.add(id);
    for (const child of children.get(id) ?? []) stack.push(child);
  }
  return ids;
}

async function duplicateSelection() {
  const source = selectedObject();
  if (!source) return;
  const descendants = descendantIds(source);
  const copies = new Map(history.current.objects
    .filter((object) => descendants.has(object.id))
    .map((object) => [object.id, freshId(object.assetId)]));
  const copy = history.current.objects.flatMap((object) => {
    const id = copies.get(object.id);
    if (!id) return [];
    const root = object.id === source.id;
    const position: Vector3Tuple = root
      ? [object.position[0] + 0.75, object.position[1], object.position[2] + 0.75]
      : [...object.position];
    return [{
      ...object, id, position,
      name: root ? `${object.name.slice(0, 95)} copy` : object.name,
      parentId: object.parentId ? copies.get(object.parentId) ?? object.parentId : undefined,
    }];
  });
  await commit({ ...history.current, objects: [...history.current.objects, ...copy] });
  selectedId = copies.get(source.id);
  feedback(`Duplicated ${source.name}.`);
}

async function deleteSelection() {
  const object = selectedObject();
  if (!object) return;
  const descendants = descendantIds(object);
  await commit({
    ...history.current,
    objects: history.current.objects.filter(({ id }) => !descendants.has(id)),
  });
  selectedId = undefined;
  feedback(`Deleted ${object.name}.`);
}

function replacePrompt() {
  return !isDirty() || window.confirm("Replace the current scene and discard its unsaved changes?");
}

async function importScene(contents: string, name: string, file?: SceneFile) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    throw new Error("This file is not valid JSON.");
  }
  const scene = parseScene(parsed);
  validateSceneAssets(scene, registry);
  if (!replacePrompt()) return;
  await showScene(scene);
  history.reset(scene);
  savedScene = formatScene(scene);
  activeFile = file;
  fileLabel = name;
  selectedId = undefined;
  cancelPlacement();
  runtime?.setEditorCamera();
  feedback(`Opened ${name}.`);
}

function suggestedName() {
  return `${history.current.id}.scene.json`;
}

function exportFile() {
  const contents = formatScene(history.current);
  downloadScene(suggestedName(), contents);
  if (!activeFile) {
    fileLabel = suggestedName();
    savedScene = contents;
  }
  feedback(`Exported ${suggestedName()}.`);
}

async function saveFile(saveAs: boolean) {
  if (!canSaveFile && !activeFile) return exportFile();
  if (!canSaveFile && saveAs) return exportFile();
  const contents = formatScene(history.current);
  const file = await saveSceneFile(suggestedName(), contents, saveAs ? undefined : activeFile);
  if (!file) return;
  activeFile = file;
  fileLabel = file.handle.name;
  savedScene = contents;
  feedback(`Saved ${fileLabel}.`);
}

function updateModeLabels() {
  ui.play.textContent = playRuntime ? "Edit" : "Play";
  ui.mode.textContent = playRuntime ? "Play mode" : "Edit mode";
  const view = playRuntime ?? runtime;
  ui.backend.textContent = view?.backend === "webgpu" ? "WebGPU" : view ? "WebGL 2" : "";
}

async function togglePlay() {
  if (!runtime) return;
  if (playRuntime) {
    playRuntime.dispose();
    playRuntime = undefined;
    ui.preview.hidden = true;
    ui.viewport.hidden = false;
    ui.message.hidden = true;
    ui.hint.hidden = true;
    runtime.setActive(true);
    updateModeLabels();
    feedback("Returned to the editable scene.");
    return;
  }

  cancelPlacement();
  runtime.setEnvironment(history.current.environment);
  gizmo?.detach();
  ui.preview.hidden = false;
  ui.viewport.hidden = true;
  ui.message.textContent = "Loading play mode…";
  ui.message.hidden = false;
  runtime.setActive(false);
  try {
    playRuntime = await createRuntime(ui.preview, structuredClone(history.current), {
      mode: "game",
      backend: runtime.backend === "webgl2" ? "webgl" : "auto",
    });
    playRuntime.focusViewport();
    ui.hint.textContent = "WASD or arrows to move. Drag to look. Esc returns to editing.";
    ui.hint.hidden = false;
    updateModeLabels();
    feedback("Playing a copy of the scene.");
  } catch (error) {
    ui.preview.hidden = true;
    ui.viewport.hidden = false;
    runtime.setActive(true);
    throw error;
  } finally {
    ui.message.hidden = true;
  }
}

function setupActions() {
  for (const name of presets.keys()) ui.preset.append(new Option(name, name));
  for (const viewport of [ui.viewport, ui.preview]) {
    viewport.addEventListener("frutiger:error", (event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      ui.message.textContent = "The viewport stopped rendering.";
      ui.message.hidden = false;
      feedback(formatError(detail), true);
    });
  }
  ui.assetSearch.addEventListener("input", renderAssets);
  ui.snap.addEventListener("change", setSnap);
  for (const active of transformModes) ui[active].addEventListener("click", () => setMode(active));
  ui.objectName.addEventListener("change", () => {
    const id = selectedId;
    if (id) void runEdit(() => updateObject(id, { name: ui.objectName.value.trim() }));
  });
  ui.conform.addEventListener("change", () => {
    const object = selectedObject();
    if (!object) return;
    const checked = ui.conform.checked;
    void runEdit(async () => {
      await updateObject(object.id, { conformToTerrain: checked ? true : undefined });
      if (checked && !history.current.objects.some(({ assetId }) => assetsById.get(assetId)?.terrainSurface)) {
        feedback("Conform is on. Add a terrain surface for this asset to follow.");
      } else feedback(checked ? "Asset conforms to the terrain." : "Restored the authored height.");
    });
  });
  ui.preset.addEventListener("change", () => {
    const value = ui.preset.value;
    const preset = presets.get(value);
    void runEdit(() => commit({
      ...history.current,
      environment: preset ?? history.current.environment,
      environmentPreset: preset ? value : undefined,
    }));
  });
  ui.undo.addEventListener("click", () => void runEdit(() => applyHistory("undo")));
  ui.redo.addEventListener("click", () => void runEdit(() => applyHistory("redo")));
  ui.duplicate.addEventListener("click", () => void runEdit(duplicateSelection));
  ui.delete.addEventListener("click", () => void runEdit(deleteSelection));
  ui.play.addEventListener("click", () => void runEdit(togglePlay));
  ui.import.addEventListener("click", () => ui.fileInput.click());
  ui.fileInput.addEventListener("change", () => {
    const file = ui.fileInput.files?.[0];
    ui.fileInput.value = "";
    if (file) void runEdit(async () => importScene(await file.text(), file.name));
  });
  ui.open.addEventListener("click", () => {
    if (!canOpenFile) {
      ui.fileInput.click();
      return;
    }
    void runEdit(async () => {
      const file = await openSceneFile();
      if (file) await importScene(file.lastContents, file.handle.name, file);
    });
  });
  ui.save.addEventListener("click", () => void runEdit(() => saveFile(false)));
  ui.saveAs.addEventListener("click", () => void runEdit(() => saveFile(true)));
  ui.export.addEventListener("click", () => void runEdit(exportFile));
  window.addEventListener("keydown", (event) => {
    if (pending || !runtime) return;
    if (playRuntime) {
      if (event.key === "Escape" && !document.pointerLockElement) void runEdit(togglePlay);
      return;
    }
    if (event.target instanceof HTMLElement && event.target.closest("input, select, textarea, [contenteditable]")) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === "escape") {
      cancelPlacement();
      select(undefined);
    } else if ((event.metaKey || event.ctrlKey) && key === "z") {
      event.preventDefault();
      void runEdit(() => applyHistory(event.shiftKey ? "redo" : "undo"));
    } else if ((event.metaKey || event.ctrlKey) && key === "s") {
      event.preventDefault();
      void runEdit(() => saveFile(event.shiftKey));
    } else if (key === "delete" || key === "backspace") {
      event.preventDefault();
      void runEdit(deleteSelection);
    } else if (!event.metaKey && !event.ctrlKey && !event.altKey) {
      if (key === "w") setMode("translate");
      if (key === "e") setMode("rotate");
      if (key === "r") setMode("scale");
    }
  });
  window.addEventListener("beforeunload", (event) => {
    if (isDirty()) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    thumbnailObserver.disconnect();
    thumbnails.dispose();
    gizmo?.dispose();
    grid?.dispose();
    playRuntime?.dispose();
    runtime?.dispose();
  });
}

async function start() {
  setupActions();
  renderAssets();
  refresh();
  try {
    const backend = new URLSearchParams(location.search).get("backend") === "webgl" ? "webgl" : "auto";
    runtime = await createRuntime(ui.viewport, history.current, { mode: "editor", backend });
    setupGizmo(runtime);
    setupViewport(runtime);
    ui.message.hidden = true;
    ui.viewport.dataset.ready = "true";
    updateModeLabels();
    refresh();
  } catch (error) {
    ui.message.textContent = "The editor viewport could not start.";
    feedback(formatError(error), true);
  }
}

void start();
