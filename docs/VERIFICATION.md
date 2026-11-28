# Verification

## Routine checks

```sh
npm ci
npm run check
npm run test:e2e
npm run test:visual
npm run scene:validate
npm run assets:validate
npm run dist:validate
```

Vite starts automatically during the Playwright run. To reuse a specific server, set `FRUTIGER_TEST_URL`. On macOS the suites use installed Google Chrome by default. Set `FRUTIGER_BROWSER=chromium` to select the Playwright Chromium profile instead. Other platforms default to bundled Chromium. Install bundled browsers with `npx playwright install chromium webkit`, adding `--with-deps` on Linux when system libraries are missing.

The browser suites check the forced WebGL 2 path, report the automatic renderer's active backend, and exercise scene state, asset-load errors, placement, transforms, lighting, undo, play mode, import and export, and save conflicts. The game-world test uses a temporary project file and checks that **Save** reaches the game, a reopened editor, and the production build. The file-handle test substitutes the picker and uses a real file handle in the test origin's private filesystem. For the native dialog check, open a disposable scene, change that file outside the editor, and click **Save File**. Confirm that the editor retains the edit and offers **Save As**.

## Hardware render and screenshots

Run on the reference macOS machine with hardware acceleration enabled and Chrome in the foreground.

```sh
FRUTIGER_BROWSER=chrome FRUTIGER_HEADED=1 FRUTIGER_EXPECT_WEBGPU=1 npm run test:e2e
FRUTIGER_BROWSER=chrome FRUTIGER_HEADED=1 FRUTIGER_EXPECT_WEBGPU=1 npm run test:visual
```

The visual suite defaults to headed mode and fixes the world, 1440×900 viewport, DPR, camera, and simulation frames. Review wide, detail, and garden images on both backends. A browser without a WebGPU adapter skips the WebGPU snapshot case by default. `FRUTIGER_EXPECT_WEBGPU=1` makes this a test failure on expected hardware. Baselines are specific to the macOS Chrome renderer profile that produced them. Store signed-off baselines under `tests/visual/__screenshots__/`. After reviewing new captures, update with `npm run test:visual -- --update-snapshots` under the same environment variables. Failing runs retain screenshots and traces under `test-results/`. [Playwright visual comparisons](https://playwright.dev/docs/test-snapshots)

Check `/` and `/?backend=webgl` in installed Safari on macOS. Exercise the camera and inspect the canvas, lighting, and console. Try `/editor/` with JSON import and download. Record the browser version and whether either backend was unavailable.

## Performance report

```sh
npm run bench
npm run bench -- --backend webgl
```

The script builds a production-mode benchmark variant, starts a local preview, and opens installed Chrome at a CSS and render size of 1920×1080 with DPR 1. Three runs use a 10-second warm-up and record 60 seconds of presented-frame intervals. The console summary and `artifacts/benchmark/benchmark-*.json` record the machine, OS, browser, renderer backend and GPU, canvas size, resource bytes, readiness time, draw calls, triangle counts, estimated texture memory, and frame-time percentiles. The M1 Max target is median ≤16.8 ms, p95 ≤20 ms, and p99 ≤33.4 ms. Use `--warmup`, `--duration`, or `--runs` for a shorter smoke run and identify that run accordingly in the evidence.

Use a separate profiler capture for CPU/GPU attribution or first-use shader compilation. Review asset transfer and decoding during a cold load. Compare low and full render resolution with the same camera route to isolate pixel cost. Revisit the scene several times to investigate resource growth. Keep optional instancing, LOD, compression, and adaptive settings tied to profiler evidence.
