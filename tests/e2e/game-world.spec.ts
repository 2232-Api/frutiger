import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { build, createServer, type ViteDevServer } from 'vite';
import { collectBrowserErrors, snapshot } from '../browser';

test('Save writes the game world for the editor, game, and production build', async ({ page }) => {
  const directory = await mkdtemp(join(tmpdir(), 'frutiger-game-world-'));
  const path = join(directory, 'game.scene.json');
  const previousPath = process.env.FRUTIGER_GAME_SCENE;
  process.env.FRUTIGER_GAME_SCENE = path;
  let server: ViteDevServer | undefined;
  try {
    server = await createServer({
      cacheDir: join(directory, 'vite-cache'),
      logLevel: 'error',
      server: { host: '127.0.0.1', port: 0, strictPort: true },
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('Test dev server has no TCP address.');
    const base = `http://127.0.0.1:${address.port}`;
    const baseline = await page.request.get(`${base}/game.scene.json`);
    const baselineScene = await baseline.json();
    const errors = collectBrowserErrors(page);

    await page.goto(`${base}/editor/?backend=webgl`);
    const tree = page.getByRole('list', { name: 'Scene hierarchy' });
    const objects = tree.getByRole('button');
    const originalCount = baselineScene.objects.length;
    await expect(objects).toHaveCount(originalCount);
    await objects.last().click();
    await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
    await expect(objects).toHaveCount(originalCount + 1);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.locator('#feedback')).toHaveText('Saved game world.');

    const saved = await readFile(path, 'utf8');
    expect(JSON.parse(saved).objects).toHaveLength(originalCount + 1);
    await page.getByRole('link', { name: 'Open Game' }).click();
    await page.waitForFunction(() => Boolean(window.__FRUTIGER_TEST__?.ready));
    expect((await snapshot(page)).objectCount).toBe(originalCount + 1);
    await page.goBack();
    await page.reload();
    await expect(objects).toHaveCount(originalCount + 1);
    expect(errors).toEqual([]);

    const conflict = await page.request.put(`${base}/game.scene.json`, {
      headers: { Origin: base, 'Content-Type': 'application/json', 'If-Match': baseline.headers().etag! },
      data: baselineScene,
    });
    expect(conflict.status()).toBe(409);
    expect(await readFile(path, 'utf8')).toBe(saved);

    const outDir = join(directory, 'build');
    await build({ build: { outDir }, logLevel: 'error' });
    expect(await readFile(join(outDir, 'game.scene.json'), 'utf8')).toBe(saved);
  } finally {
    if (previousPath === undefined) delete process.env.FRUTIGER_GAME_SCENE;
    else process.env.FRUTIGER_GAME_SCENE = previousPath;
    await server?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
