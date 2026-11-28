import { formatScene, type SceneData } from "../world/scene";

export class SceneHistory {
  private previous: SceneData[] = [];
  private following: SceneData[] = [];

  current: SceneData;

  constructor(scene: SceneData) {
    this.current = scene;
  }

  get canUndo() {
    return this.previous.length > 0;
  }

  get canRedo() {
    return this.following.length > 0;
  }

  peekUndo() {
    return this.previous.at(-1);
  }

  peekRedo() {
    return this.following.at(-1);
  }

  push(scene: SceneData) {
    if (formatScene(scene) === formatScene(this.current)) return false;
    this.previous.push(this.current);
    if (this.previous.length > 75) this.previous.shift();
    this.following = [];
    this.current = scene;
    return true;
  }

  undo() {
    const scene = this.previous.pop();
    if (!scene) return;
    this.following.push(this.current);
    this.current = scene;
  }

  redo() {
    const scene = this.following.pop();
    if (!scene) return;
    this.previous.push(this.current);
    this.current = scene;
  }

  reset(scene: SceneData) {
    this.current = scene;
    this.previous = [];
    this.following = [];
  }
}
