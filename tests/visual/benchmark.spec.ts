import { expect, test } from '@playwright/test';
import { collectBrowserErrors, openBenchmark, selectScenario } from '../browser';

const views = ['wide', 'detail', 'garden'] as const;

for (const requested of ['webgl', 'auto'] as const) {
  test(`${requested} benchmark views are stable`, async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const state = await openBenchmark(page, requested);
    if (requested === 'auto') {
      if (process.env.FRUTIGER_EXPECT_WEBGPU === '1') expect(state.backend).toBe('webgpu');
      test.skip(state.backend !== 'webgpu', 'The active browser did not expose a WebGPU adapter.');
    }

    const canvas = page.locator('canvas').first();
    for (const view of views) {
      await selectScenario(page, view);
      await expect(canvas).toHaveScreenshot(`${state.backend}-${view}.png`, {
        animations: 'disabled',
        maxDiffPixelRatio: 0.0075,
        scale: 'css',
      });
    }
    expect(errors).toEqual([]);
  });
}
