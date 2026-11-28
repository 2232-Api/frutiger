import { describe, expect, it } from 'vitest';
import sceneSource from '../../src/content/visual-benchmark.scene.json';
import { SceneHistory } from '../../src/editor/history';
import { parseScene } from '../../src/world/scene';

describe('editor history', () => {
  it('keeps undo and redo deterministic when replacing a branch of edits', () => {
    const original = parseScene(sceneSource);
    const history = new SceneHistory(original);
    const first = { ...original, title: 'First edit' };
    const next = { ...original, title: 'Replacement edit' };

    expect(history.push(structuredClone(original))).toBe(false);
    expect(history.canUndo).toBe(false);
    expect(history.push(first)).toBe(true);
    history.undo();
    expect(history.current).toEqual(original);
    history.redo();
    expect(history.current).toEqual(first);

    history.undo();
    history.push(next);
    expect(history.current).toEqual(next);
    expect(history.canRedo).toBe(false);
  });
});
