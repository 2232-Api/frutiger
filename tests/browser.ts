import { expect, type Page } from '@playwright/test';
import benchmarkScene from '../src/content/visual-benchmark.scene.json' with { type: 'json' };

export interface FrameState {
  frame: number;
  time: number;
  backend: string;
  camera: number[];
  objectCount: number;
  player?: { position: number[]; heading: number; gaitPhase: number };
}

interface RuntimeHarness {
  ready: boolean;
  backend: 'webgpu' | 'webgl2';
  setScenario(id: 'wide' | 'detail' | 'garden'): void;
  stepFrames(count: number): void;
  snapshot(): FrameState;
}

export function collectBrowserErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

export async function serveBenchmarkScene(page: Page): Promise<void> {
  await page.route('**/game.scene.json', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await route.fulfill({ json: benchmarkScene, headers: { ETag: '"benchmark-fixture"' } });
  });
}

export async function openBenchmark(page: Page, backend: 'auto' | 'webgl' = 'webgl', frozen = true): Promise<FrameState> {
  if (!frozen) await serveBenchmarkScene(page);
  await page.goto(`/?backend=${backend}${frozen ? '&test=1' : ''}`);
  await page.waitForFunction(() => {
    return Boolean((window as unknown as { __FRUTIGER_TEST__?: RuntimeHarness }).__FRUTIGER_TEST__?.ready);
  });
  await expect(page.locator('canvas').first()).toBeVisible();
  return snapshot(page);
}

export async function snapshot(page: Page): Promise<FrameState> {
  return page.evaluate(() => (window as unknown as { __FRUTIGER_TEST__: RuntimeHarness }).__FRUTIGER_TEST__.snapshot());
}

export async function selectScenario(page: Page, scenario: 'wide' | 'detail' | 'garden'): Promise<void> {
  await page.evaluate((id) => {
    const harness = (window as unknown as { __FRUTIGER_TEST__: RuntimeHarness }).__FRUTIGER_TEST__;
    harness.setScenario(id);
    harness.stepFrames(8);
  }, scenario);
}
