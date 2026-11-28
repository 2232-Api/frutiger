import './style.css';
import benchmark from '../content/visual-benchmark.scene.json';
import { parseScene } from '../world/scene.ts';
import { createRuntime, type GameRuntime } from './runtime.ts';
import { loadGameWorld } from './world-file.ts';

const view = window.document;
const game = view.querySelector<HTMLElement>('#game')!;
const viewport = view.querySelector<HTMLElement>('#game-viewport')!;
const status = view.querySelector<HTMLElement>('#runtime-status')!;
const message = view.querySelector<HTMLElement>('#status-message')!;
const tour = view.querySelector<HTMLButtonElement>('#tour')!;
const reset = view.querySelector<HTMLButtonElement>('#reset')!;
const fullscreen = view.querySelector<HTMLButtonElement>('#fullscreen')!;
const retry = view.querySelector<HTMLButtonElement>('#retry')!;
const query = new URLSearchParams(window.location.search);
const testMode = (import.meta.env.DEV || import.meta.env.MODE === 'benchmark') && query.get('test') === '1';
const backend = query.get('backend') === 'webgl' ? 'webgl' : 'auto';

if (testMode) game.classList.add('test-view');

function showFailure(error: unknown): void {
  status.hidden = false;
  status.setAttribute('role', 'alert');
  message.textContent = error instanceof Error ? error.message : 'The garden could not be loaded.';
  retry.hidden = false;
  tour.disabled = true;
  reset.disabled = true;
}

function updateTour(runtime: GameRuntime): void {
  tour.textContent = runtime.touring ? 'End tour' : 'Guided tour';
  tour.setAttribute('aria-pressed', String(runtime.touring));
}

retry.addEventListener('click', () => window.location.reload());
game.addEventListener('frutiger:error', (event) => showFailure((event as CustomEvent<unknown>).detail));
if (view.fullscreenEnabled) {
  fullscreen.hidden = false;
  fullscreen.addEventListener('click', async () => {
    try {
      if (view.fullscreenElement) await view.exitFullscreen();
      else await game.requestFullscreen();
    } catch {
      fullscreen.hidden = true;
    }
  });
  view.addEventListener('fullscreenchange', () => {
    const label = view.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';
    fullscreen.setAttribute('aria-label', label);
    fullscreen.title = label;
  });
}

try {
  const scene = testMode ? parseScene(benchmark) : (await loadGameWorld()).scene;
  const runtime = await createRuntime(viewport, scene, { backend, paused: testMode });
  tour.disabled = false;
  reset.disabled = false;
  status.hidden = true;
  tour.addEventListener('click', () => {
    runtime.toggleTour();
    updateTour(runtime);
    if (!runtime.touring) runtime.focusViewport();
  });
  reset.addEventListener('click', () => {
    runtime.resetPlayer();
    updateTour(runtime);
    runtime.focusViewport();
  });
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) runtime.dispose();
  });

  if (import.meta.env.DEV || import.meta.env.MODE === 'benchmark') {
    const { enableDiagnostics } = await import('./diagnostics.ts');
    enableDiagnostics(runtime, game, { overlay: import.meta.env.DEV && !testMode });
  }
} catch (error) {
  showFailure(error);
}
