import { expect, test } from '@playwright/test';
import { collectBrowserErrors, openBenchmark, selectScenario, snapshot } from '../browser';

test('the forced WebGL renderer loads the benchmark and advances a deterministic camera', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  const first = await openBenchmark(page);
  expect(first.backend).toBe('webgl2');
  expect(first.objectCount).toBeGreaterThan(2);

  await selectScenario(page, 'detail');
  const detail = await snapshot(page);
  expect(detail.frame).toBeGreaterThan(first.frame);
  expect(detail.camera).not.toEqual(first.camera);

  await page.reload();
  await page.waitForFunction(() => Boolean((window as unknown as { __FRUTIGER_TEST__?: { ready: boolean } }).__FRUTIGER_TEST__?.ready));
  expect((await snapshot(page)).objectCount).toBe(first.objectCount);
  expect(errors).toEqual([]);
});

test('the automatic renderer runs the real scene and reports its active backend', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  const result = await openBenchmark(page, 'auto');
  const expectedBackend = process.env.FRUTIGER_EXPECT_WEBGPU === '1' ? ['webgpu'] : ['webgpu', 'webgl2'];
  expect(expectedBackend).toContain(result.backend);
  expect(result.objectCount).toBeGreaterThan(2);
  expect(errors).toEqual([]);
});

test('a failed GLB request is presented as a recoverable startup error', async ({ page }) => {
  await page.route('**/game-assets/*.glb', (route) => route.abort('failed'));
  await page.goto('/?test=1&backend=webgl');
  await expect(page.getByRole('alert')).toContainText('Could not load');
});

test('explore, reset the view, and resize through the regular game controls', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  const first = await openBenchmark(page, 'webgl', false);
  const canvas = page.getByLabel('Garden viewport', { exact: true });
  await canvas.focus();
  await page.keyboard.down('w');
  await expect.poll(async () => (await snapshot(page)).camera).not.toEqual(first.camera);
  await page.keyboard.up('w');

  await page.getByRole('button', { name: 'Reset view', exact: true }).click();
  expect((await snapshot(page)).camera).toEqual(first.camera);
  await page.setViewportSize({ width: 1100, height: 720 });
  await expect.poll(async () => Math.round((await canvas.boundingBox())?.width ?? 0)).toBe(1100);
  expect(errors).toEqual([]);
});
