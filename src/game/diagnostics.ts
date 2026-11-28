import type { GameRuntime } from './runtime.ts';
import type { Scenario } from './camera.ts';

type TestControls = {
  readonly ready: boolean;
  readonly backend: GameRuntime['backend'];
  setScenario(id: Scenario): void;
  stepFrames(count: number): void;
  snapshot(): ReturnType<GameRuntime['snapshot']>;
  beginBenchmark(): void;
};

declare global {
  interface Window { __FRUTIGER_TEST__?: TestControls }
}

export function enableDiagnostics(runtime: GameRuntime, game: HTMLElement, options: { overlay: boolean }): void {
  window.__FRUTIGER_TEST__ = {
    ready: true,
    backend: runtime.backend,
    setScenario(id) { runtime.setScenario(id); runtime.stepFrames(0); },
    stepFrames(count) { runtime.stepFrames(count); },
    snapshot() { return runtime.snapshot(); },
    beginBenchmark() { runtime.beginBenchmark(); },
  };

  if (!options.overlay) return;

  const toolbar = game.querySelector('.toolbar');
  const editor = document.createElement('a');
  editor.href = '/editor/';
  editor.textContent = 'Editor';
  editor.className = 'editor-link';
  toolbar?.append(editor);

  const panel = document.createElement('pre');
  panel.className = 'debug-overlay';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Rendering performance');
  game.append(panel);
  const footer = game.querySelector('.game-footer');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'stats-toggle';
  toggle.textContent = 'Performance';
  toggle.setAttribute('aria-pressed', 'false');
  footer?.append(toggle);

  function draw(): void {
    const { frameMs, drawMs, drawCalls, triangles, textureBytes, width, height, backend } = runtime.snapshot();
    const fps = frameMs ? Math.round(1000 / frameMs) : 0;
    panel.textContent = `${backend.toUpperCase()} ${width} × ${height}\n${fps} fps · ${frameMs.toFixed(1)} ms frame\n${drawMs.toFixed(1)} ms CPU render\n${drawCalls} draws · ${triangles.toLocaleString()} tris\n${(textureBytes / 1048576).toFixed(1)} MiB textures`;
  }

  let interval: number | undefined;
  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-pressed', String(!panel.hidden));
    if (panel.hidden) {
      window.clearInterval(interval);
    } else {
      draw();
      interval = window.setInterval(draw, 250);
    }
  });
  window.addEventListener('pagehide', () => window.clearInterval(interval));
}
