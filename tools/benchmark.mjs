import { spawn, spawnSync } from 'node:child_process';
import { cpus, platform, release, arch } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

const { values } = parseArgs({ options: {
  url: { type: 'string' },
  backend: { type: 'string', default: 'auto' },
  warmup: { type: 'string', default: '10000' },
  duration: { type: 'string', default: '60000' },
  runs: { type: 'string', default: '3' },
  headless: { type: 'boolean', default: false },
} });

const warmup = asInteger(values.warmup, 'warmup', 0);
const duration = asInteger(values.duration, 'duration', 1);
const runs = asInteger(values.runs, 'runs', 1);
if (!['auto', 'webgl'].includes(values.backend)) throw new Error('--backend must be auto or webgl.');

const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
if (!values.url) {
  const build = spawnSync(process.execPath, [vite, 'build', '--mode', 'benchmark'], { stdio: 'inherit' });
  if (build.error) throw build.error;
  if (build.status !== 0) throw new Error('Production-mode benchmark build failed.');
}
const server = values.url ? undefined : spawn(process.execPath, [
  vite, 'preview', '--mode', 'benchmark', '--host', '127.0.0.1', '--port', '5181', '--strictPort',
], { stdio: ['ignore', 'inherit', 'inherit'] });

const url = new URL(values.url ?? 'http://127.0.0.1:5181/');
url.searchParams.set('test', '1');
url.searchParams.set('backend', values.backend);
const viewport = { width: 1920, height: 1080 };

let browser;
try {
  for (let attempt = 0; ; attempt++) {
    const ready = await fetch(url, { signal: AbortSignal.timeout(1500) }).then((response) => response.ok).catch(() => false);
    if (ready) break;
    if (attempt >= 29 || server?.exitCode != null) throw new Error(`Benchmark server did not become ready at ${url.origin}.`);
    await wait(350);
  }

  browser = await chromium.launch({ channel: 'chrome', headless: values.headless });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const results = [];
  const browserErrors = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(message.text());
  });

  for (let run = 1; run <= runs; run++) {
    const navigationStarted = performance.now();
    await page.goto(url.href);
    await page.waitForFunction(() => window.__FRUTIGER_TEST__?.ready || document.querySelector('#runtime-status[role="alert"]'), undefined, { timeout: 30_000 });
    const startupError = await page.locator('#runtime-status[role="alert"]').count();
    if (startupError) throw new Error((await page.locator('#status-message').textContent()) ?? 'Benchmark renderer failed to start.');
    const readyInMs = Math.round(performance.now() - navigationStarted);
    await page.evaluate(() => window.__FRUTIGER_TEST__.beginBenchmark());
    await wait(warmup);

    const { intervals, start, end, pixels, resourceBytes, userAgent, deviceScaleFactor, gpu } = await page.evaluate(async (milliseconds) => {
      const harness = window.__FRUTIGER_TEST__;
      const intervals = [];
      const start = harness.snapshot();
      await new Promise((resolve, reject) => {
        let initialTime;
        let previousTime;
        const watchdog = setTimeout(() => reject(new Error('The browser stopped presenting benchmark frames.')), milliseconds * 2 + 10_000);
        function frame(time) {
          initialTime ??= time;
          if (previousTime !== undefined) intervals.push(time - previousTime);
          previousTime = time;
          if (time - initialTime >= milliseconds) {
            clearTimeout(watchdog);
            resolve();
          } else {
            requestAnimationFrame(frame);
          }
        }
        requestAnimationFrame(frame);
      });

      const end = harness.snapshot();
      const canvas = document.querySelector('canvas');
      let gpu = 'unavailable';
      if (end.backend === 'webgpu') {
        const info = (await navigator.gpu?.requestAdapter())?.info;
        if (info) gpu = [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' ') || gpu;
      } else {
        const gl = canvas?.getContext('webgl2');
        const extension = gl?.getExtension('WEBGL_debug_renderer_info');
        if (extension) gpu = gl.getParameter(extension.UNMASKED_RENDERER_WEBGL);
      }
      const resourceBytes = performance.getEntriesByType('resource').reduce((sum, entry) => sum + entry.transferSize, 0);
      return {
        intervals, start, end, gpu, resourceBytes,
        pixels: canvas ? [canvas.width, canvas.height] : null,
        deviceScaleFactor: devicePixelRatio,
        userAgent: navigator.userAgent,
      };
    }, duration);
    if (intervals.length === 0) throw new Error(`No presented frames in run ${run}.`);
    if (end.frame <= start.frame) throw new Error(`The game did not advance during run ${run}.`);

    intervals.sort((left, right) => left - right);
    const percentilesMs = {
      median: percentile(intervals, 0.5),
      p95: percentile(intervals, 0.95),
      p99: percentile(intervals, 0.99),
    };
    const result = { run, readyInMs, percentilesMs, presentedFrames: intervals.length, pixels, deviceScaleFactor, resourceBytes, gpu, userAgent, start, end };
    results.push(result);
    console.log(`Run ${run} · ${end.backend} · ${pixels?.join('x') ?? 'unknown size'} · median ${percentilesMs.median} ms, p95 ${percentilesMs.p95} ms, p99 ${percentilesMs.p99} ms`);
  }

  const report = { createdAt: new Date().toISOString(), host: { platform: platform(), release: release(), architecture: arch(), cpu: cpus()[0]?.model }, browser: browser.version(), headless: values.headless, warmupMs: warmup, durationMs: duration, requestedBackend: values.backend, route: 'benchmark', viewport, browserErrors, results };
  const output = new URL('../artifacts/benchmark/', import.meta.url);
  await mkdir(output, { recursive: true });
  const filename = `benchmark-${values.backend}.json`;
  await writeFile(new URL(filename, output), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Report saved to artifacts/benchmark/${filename}`);
  if (browserErrors.length > 0) {
    console.error(browserErrors.join('\n'));
    process.exitCode = 1;
  }
} finally {
  try {
    await browser?.close();
  } finally {
    server?.kill();
  }
}

function asInteger(value, name, minimum) {
  const parsed = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new Error(`--${name} must be an integer of at least ${minimum}.`);
  }
  return parsed;
}

function percentile(sorted, fraction) {
  return Math.round(sorted[Math.ceil(sorted.length * fraction) - 1] * 100) / 100;
}
