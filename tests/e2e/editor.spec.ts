import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import registrySource from '../../src/content/registry.json' with { type: 'json' };
import { collectBrowserErrors } from '../browser';

const fixtureName = 'Verification fixture';

test('place, transform, undo, preview, and exchange a scene as JSON', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await page.goto('/editor/?backend=webgl');

  const canvas = page.getByTestId('editor-viewport').locator('canvas').first();
  await expect(canvas).toBeVisible();
  const tree = page.getByRole('list', { name: 'Scene hierarchy' });
  const original = await tree.getByRole('button').count();
  const assetName = registrySource.assets.find(({ kind }) => kind === 'glb')!.name;
  await page.getByRole('button', { name: `Place ${assetName}`, exact: true }).click();
  const bounds = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: bounds.width * 0.5, y: bounds.height * 0.7 } });
  await expect(tree.getByRole('button')).toHaveCount(original + 1);

  const name = page.locator('#object-name');
  await expect(name).toBeEnabled();
  await name.fill(fixtureName);
  await name.press('Tab');
  await expect(tree.getByRole('button', { name: fixtureName, exact: true })).toBeVisible();

  const position = page.getByRole('spinbutton', { name: 'Position X' });
  const before = await position.inputValue();
  await position.fill('5.25');
  await position.press('Tab');
  await expect(position).toHaveValue('5.25');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(position).toHaveValue(before);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(position).toHaveValue('5.25');

  const sunIntensity = page.getByLabel('Sun intensity', { exact: true });
  const initialSun = await sunIntensity.inputValue();
  await sunIntensity.press(Number(initialSun) > 0 ? 'ArrowLeft' : 'ArrowRight');
  const revisedSun = await sunIntensity.inputValue();
  expect(revisedSun).not.toBe(initialSun);

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('#mode-status')).toHaveText('Play mode');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.locator('#mode-status')).toHaveText('Edit mode');
  await expect(tree.getByRole('button', { name: fixtureName, exact: true })).toBeVisible();

  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON', exact: true }).click();
  const download = await pendingDownload;
  const path = await download.path();
  expect(path).toBeTruthy();
  const contents = await readFile(path!);
  const data = JSON.parse(contents.toString('utf8'));
  expect(data.environment.sunIntensity).toBe(Number(revisedSun));
  expect(data.objects.find((object: { name: string }) => object.name === fixtureName).position[0]).toBe(5.25);

  await page.reload();
  await expect(canvas).toBeVisible();
  await page.locator('#file-input').setInputFiles({ name: 'invalid.scene.json', mimeType: 'application/json', buffer: Buffer.from('{') });
  await expect(page.locator('#feedback')).toContainText(/error|invalid|could not|cannot|failed|JSON|unexpected|expected/i);
  await expect(tree.getByRole('button')).toHaveCount(original);
  await page.locator('#file-input').setInputFiles({ name: 'valid.scene.json', mimeType: 'application/json', buffer: contents });
  await expect(tree.getByRole('button', { name: fixtureName, exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('save an explicitly selected file and preserve edits when its contents change', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'test-editor-file';
    const handle = {
      name: 'benchmark-test.scene.json',
      async getFile() {
        return new File([sessionStorage.getItem(key) ?? ''], 'benchmark-test.scene.json', { type: 'application/json' });
      },
      async createWritable() {
        let contents = '';
        return {
          async write(value: string | Blob) { contents = typeof value === 'string' ? value : await value.text(); },
          async close() { sessionStorage.setItem(key, contents); },
        };
      },
    };
    Object.defineProperty(window, 'showOpenFilePicker', { value: async () => [handle] });
    Object.defineProperty(window, 'showSaveFilePicker', { value: async () => handle });
  });

  await page.goto('/editor/?backend=webgl');
  await expect(page.getByTestId('editor-viewport').locator('canvas').first()).toBeVisible();
  const tree = page.getByRole('list', { name: 'Scene hierarchy' });
  const saveAs = page.getByRole('button', { name: 'Save As', exact: true });
  await expect(saveAs).toBeEnabled();
  await saveAs.click();
  const fileContents = () => page.evaluate(() => sessionStorage.getItem('test-editor-file'));
  await expect.poll(fileContents).not.toBeNull();
  const firstSave = await fileContents();
  expect(JSON.parse(firstSave!).version).toBe(1);

  await tree.getByRole('button').first().click();
  const name = page.locator('#object-name');
  await name.fill(fixtureName);
  await name.press('Tab');
  await page.evaluate(() => sessionStorage.setItem('test-editor-file', 'external edit'));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#feedback')).toContainText(/changed outside|Save As/i);
  expect(await fileContents()).toBe('external edit');
  await expect(tree.getByRole('button', { name: fixtureName, exact: true })).toBeVisible();
});
