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
  const filename = 'benchmark-test.scene.json';
  await page.addInitScript((name) => {
    const handle = async (create: boolean) => (await navigator.storage.getDirectory()).getFileHandle(name, { create });
    Object.defineProperty(window, 'showOpenFilePicker', { value: async () => [await handle(false)] });
    Object.defineProperty(window, 'showSaveFilePicker', { value: () => handle(true) });
  }, filename);

  await page.goto('/editor/?backend=webgl');
  await expect(page.getByTestId('editor-viewport').locator('canvas').first()).toBeVisible();
  const tree = page.getByRole('list', { name: 'Scene hierarchy' });
  const saveAs = page.getByRole('button', { name: 'Save As', exact: true });
  await expect(saveAs).toBeEnabled();
  await saveAs.click();
  await expect(page.locator('#feedback')).toHaveText(`Saved ${filename}.`);
  const fileContents = () => page.evaluate(async (fileName) => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle(fileName);
    return (await handle.getFile()).text();
  }, filename);
  expect(JSON.parse(await fileContents()).version).toBe(1);

  await page.getByRole('button', { name: 'Open File', exact: true }).click();
  await expect(page.locator('#feedback')).toHaveText(`Opened ${filename}.`);

  await tree.getByRole('button').first().click();
  const name = page.locator('#object-name');
  await name.fill(fixtureName);
  await name.press('Tab');
  await page.evaluate(async (fileName) => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle(fileName);
    const stream = await handle.createWritable();
    await stream.write('external edit');
    await stream.close();
  }, filename);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#feedback')).toContainText(/changed outside|Save As/i);
  expect(await fileContents()).toBe('external edit');
  await expect(tree.getByRole('button', { name: fixtureName, exact: true })).toBeVisible();
});

test('browse model images and keep terrain conform through moving, history, and JSON', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await page.goto('/editor/?backend=webgl');
  const canvas = page.getByTestId('editor-viewport').locator('canvas').first();
  await expect(canvas).toBeVisible();
  const tree = page.getByRole('list', { name: 'Scene hierarchy' });
  const search = page.getByRole('searchbox', { name: 'Search assets' });
  await search.fill('grove');
  const groveAsset = page.getByRole('button', { name: 'Place Ornamental grove', exact: true });
  await expect(groveAsset.locator('[data-thumbnail="ready"] img')).toBeVisible();
  expect(await groveAsset.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(100);

  const conform = page.getByRole('checkbox', { name: 'Conform to Terrain', exact: true });
  await tree.getByRole('button', { name: 'Westbank grove', exact: true }).click();
  const height = page.getByRole('spinbutton', { name: 'Position Y', exact: true });
  const originalHeight = await height.inputValue();
  await expect(conform).not.toBeChecked();
  await conform.check();
  await expect(height).toHaveAttribute('readonly', '');
  const fittedHeight = Number(await height.inputValue());

  const horizontal = page.getByRole('spinbutton', { name: 'Position X', exact: true });
  await horizontal.fill('-38');
  await horizontal.press('Tab');
  await expect.poll(async () => Math.abs(Number(await height.inputValue()) - fittedHeight)).toBeGreaterThan(0.5);
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await expect(height).toHaveValue(String(fittedHeight));
  await undo.click();
  await expect(conform).not.toBeChecked();
  await expect(height).toHaveValue(originalHeight);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(conform).toBeChecked();

  await groveAsset.click();
  const bounds = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: bounds.width * 0.42, y: bounds.height * 0.64 } });
  await expect(tree.getByRole('button', { name: 'Ornamental grove', exact: true })).toBeVisible();
  await expect(conform).toBeChecked();

  const pendingExport = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON', exact: true }).click();
  const download = await pendingExport;
  const data = await readFile((await download.path())!);
  const exported = JSON.parse(data.toString('utf8'));
  expect(exported.objects.find((object: { id: string }) => object.id === 'westbank-grove').conformToTerrain).toBe(true);
  await page.reload();
  await expect(canvas).toBeVisible();
  await page.locator('#file-input').setInputFiles({ name: 'terrain.scene.json', mimeType: 'application/json', buffer: data });
  await tree.getByRole('button', { name: 'Westbank grove', exact: true }).click();
  await expect(conform).toBeChecked();
  expect(errors).toEqual([]);
});
