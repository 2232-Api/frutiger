# Current state

## Foundation milestones

| Milestone | Status |
| --- | --- |
| 0. Infrastructure | Locked Node tooling, local build, and documented workflow. |
| 1. Runtime | Shared runtime, renderer diagnostics, and browser test suite. |
| 2. Visual benchmark | Original garden with water, vegetation, and glass. Art direction review stays with the user. |
| 3. World editor | Placement, scene editing, play preview, and file exchange through the editor. |
| 4. Production readiness | Static production build, browser smoke, and M4 benchmark verified. M1 Max sign-off remains pending. |
| 5. Game direction | Awaiting an approved gameplay and world brief. |

## Player mode

The garden and editor Play preview start on the path with an original glossy blue avatar. It idles, walks, runs, and turns in third person. Its feet and contact shadow follow the rendered terrain and walkway. Movement stops at the pond edge where the ground dips below the water. General scenery collision is pending, so props can intersect the player or obscure the camera.

## Game world

Glasswater Garden has 70 placed objects. The west ridge has three glass spiral towers with planted terraces. Three cylindrical garden towers and their skybridges frame the east ridge. A walkable hillside promenade branches from the pond path past animated fountains, planted canopies, cedar benches, and flower planters. The eight new procedural assets are available in the editor's asset library. The player's starting view and the Guided Tour frame the expanded skyline. The skybridges and towers currently serve as scenery.

The towers, skybridge rails, pavilion walls and skylight, and Luma light lenses use transmissive glass. Clear tower façades reveal the floors and support cores. The glass sculpture and tower crowns use thicker materials for more visible refraction. Three woodland groups were moved away from tower façades once the interiors became visible.

The graphics pass adds branching trees with layered leaf clusters, denser grass that bends in the wind, and finer detail on turf, paving, benches, and shoreline stones. The pond uses viewing-angle-dependent reflections, layered ripples, and sun glints. The sky has softer cloud edges and the wider shadow filter softens the edges cast by the sun.

## Verification

The graphics pass passed `npm run check`, ten browser behavior tests, and six updated benchmark image comparisons on Apple M4, macOS 27.2, Node 24.22.3, and headed Chrome 158.0.8127.37. Expanded-world captures used 1440×900, DPR 1, seed 61989, and eight simulation frames per fixed view. The saved golden-hour scene, the wide, detail, and garden benchmark views, and close foliage and shoreline views were reviewed separately on WebGPU and WebGL 2. The editor placed and undid a tower and the production game ran the tour and reset on both renderers. Captures and image differences are under `artifacts/lighting-qa/`.

One benchmark run per backend at 1920×1080, DPR 1, on the same M4 and headed Chrome recorded a 16.7 ms median, 17.7 ms p95, and 17.7 ms p99 on WebGPU and WebGL 2. Each run used a 2-second warm-up and 4 seconds of sampling. Foliage and grass simplification brought the expanded tour sample from about 2.43 million to 1.71 million triangles across render passes while retaining the leaf texture and wind motion. Fixture reports are under `artifacts/lighting-qa/benchmark-after/`.

The expanded golden-hour world also ran on the production-mode benchmark build at 1920×1080, DPR 1, on the same machine and browser. Two runs per backend advanced the Guided Tour by 900 steps, warmed up for 2 seconds, and sampled for 4 seconds. All four runs recorded a 16.7 ms median and 17.7 ms p95 with zero browser errors. The two WebGPU p99s were 17.7 ms. WebGL 2 recorded p99s of 17.8 ms and 33.3 ms. The results are in `artifacts/lighting-qa/final/production-performance.json`.

The glass revision passed `npm run check` and all ten browser behavior tests on Apple M4, macOS 27.2, Node 24.22.3, and headed Chrome 158.0.8127.37. WebGPU and WebGL 2 captures used 1440×900, DPR 1, seed 61989, and fixed 60 Hz simulation steps. The two tower types, bridge rails, pavilion walls and sculpture, and path lights were inspected at matching close views. The six benchmark references were updated after reviewing the wide, detail, and garden differences on each backend, then passed comparison tests again. The editor placed and undid a tower and the production game ran the tour and reset on both backends. Headed Playwright WebKit 27.2 also rendered the expanded world and started and ended the tour on both backends with zero browser errors. The portable Luma rebuild matched the shipped GLB byte for byte, and both that file and the Blender 5.2.5 LTS export passed glTF validation with zero errors and warnings. Before and after captures are under `artifacts/glass-qa/`.

The updated game ran the 1920×1080, DPR 1 Guided Tour sample on the same machine and browser with one run per backend, a 2-second warm-up, and 4 seconds of sampling after advancing the tour by 900 simulation steps. Both WebGPU and WebGL 2 recorded 16.7 ms median, 18.6 ms p95, and 18.7 ms p99 with zero browser errors. The benchmark fixture produced the same rounded results at 1920×1080, DPR 1, with one run, a 2-second warm-up, and 4 seconds of sampling per backend. The game results are in `artifacts/glass-qa/after/live-verification.json` and the fixture reports are in `artifacts/glass-qa/benchmark-after/`.

The original world expansion passed `npm run check`, ten browser behavior tests, and six benchmark image comparisons on Apple M4, macOS 27.2, Node 24.22.3, and headed Chrome 158.0.8127.37. The game, production preview, and editor were exercised on WebGPU and WebGL 2. A tower was placed from its thumbnail and undone on both backends. Fixed expanded-world captures used the wide, detail, garden, skyline, tower district, and promenade views at 1440×900, DPR 1, seed 61989, and frame 8 at 60 Hz. The fixed views and live arrival were inspected separately on both backends. The browser reported zero console or network errors. Captures are under `artifacts/sky-garden-qa/`.

The expanded game ran a short Guided Tour sample on the same machine and browser at 1920×1080, DPR 1, with one run per backend, a 2-second warm-up, and 4 seconds of sampling after advancing the tour by 900 simulation steps. Both backends recorded a 16.7 ms median and a 17.7 ms p99. WebGPU recorded a 17.7 ms p95 and WebGL 2 recorded a 17.6 ms p95. The sample ended at 387 draws and 1,566,247 triangles across render passes on both backends. The original benchmark smoke runs used the same viewport, warm-up, and sample duration and recorded 16.7 ms median, 17.7 ms p95, and 17.7 ms p99 on both backends. Expanded-world results are in `artifacts/sky-garden-qa/live-verification.json` and the fixture reports are in `artifacts/benchmark/`.

The editor's **Save** writes the project game world. The regular garden and a reopened editor read it from disk, and production builds include it. The original benchmark scene remains the fixture for benchmark captures. On Apple M4 and macOS 27.2 with Node 24.13.0, `npm run check`, ten browser tests, and all six benchmark image comparisons passed. Headed Chrome 158.0.8127.37 rendered a saved Golden hour edit after restarting Vite and from the production build on both WebGPU and WebGL 2. The before-and-after captures used a 1440×900 viewport, DPR 1, seed 61989, and a fixed camera and frame clock. Console and network checks reported zero errors. The save test also verified that a stale editor cannot overwrite a newer game world. Local captures are under `artifacts/game-save-qa/`.

Third-person checks passed on Apple M4 and macOS 27.2 with Node 24.13.0 and headed Chrome 158.0.8127.37. `npm run check` passed with six unit tests. Nine browser behavior tests and the six wide, detail, and garden image comparisons passed. Player and editor Play captures were inspected separately on WebGPU and WebGL 2 at a 1440×900 browser viewport, DPR 1, and seed 61989. The garden checks used a fixed frame clock for idle, walk, run, and orbit. Both backends stopped the same run at the pond edge. The production build passed walk, orbit, and reset on both backends. The console and network checks reported no errors. Playwright WebKit 27.2 also rendered and walked the player with forced WebGL 2.

Short guided-tour benchmark checks ran on the same M4 and headed Chrome at 1920×1080, DPR 1, with one run per backend, a 2-second warm-up, and 4 seconds of sampling. Both had a 16.7 ms median and 17.7 ms p99. The p95 was 17.5 ms on WebGPU and 17.6 ms on WebGL 2. Both reported zero browser errors. Local captures are under `artifacts/player-qa/` and benchmark reports are under `artifacts/benchmark/`.

All editable numeric inspector fields now support live horizontal drags, direct entry, and single-step undo. The asset library has a scrollable category strip and a two-column thumbnail grid. On the M4, nine headed Chrome browser tests and six WebGPU/WebGL 2 benchmark image comparisons passed. The editor's drag, direct entry, undo, and category filtering were also verified in WebKit with WebGL 2.

The asset picker now shows model thumbnails, and scene objects can persist **Conform to Terrain** through undo, redo, and JSON exchange. New vegetation placements conform by default. On the M4, seven headed Chrome browser checks and all six benchmark image comparisons passed. The unit suite checks that a grove on a transformed slope moves each trunk and its crown together and restores the authored matrices when conform is disabled. Both Chrome rendering backends were inspected on the same placement, and the WebKit editor smoke check confirmed the thumbnail and fitted height.

On Apple M4 with Node 24.22.3, `npm ci` passed in a fresh dependency directory. `npm run check` passed type checking, four unit tests, scene validation, and the production build. The Luma path light GLB is 79 KiB with 4,096 triangles and passes the Khronos validator with zero errors or warnings. The portable asset builder reproduced the checked-in file byte for byte. Blender 5.2.5 LTS also exported a valid 4,096-triangle GLB with zero validator errors or warnings. The static production bundle passes the development artifact exclusion check.

Headed Google Chrome 158.0.8127.37 passed all six Playwright behavior tests. The automatic path reported WebGPU and the forced path reported WebGL 2. The Chrome save test substituted the chooser and used a real browser file handle to verify opening, writing, and external-change recovery. The operating-system file dialog could not be exercised through browser automation. The local Codex app server discovered `visual-qa` at repository scope.

The production Chrome smoke check loaded the GLB, rendered both requested paths, and passed guided tour and camera reset without browser errors. The production editor route returned HTTP 404. In installed Safari 27.2, both WebGPU and forced WebGL 2 displayed the garden. The guided tour ran and the editor opened on WebGPU. Playwright WebKit 27.2 also rendered the forced WebGL 2 editor and round-tripped all 24 scene objects through JSON without browser errors.

The benchmark fixture has 24 authored objects. All six fixed screenshot comparisons passed at 1440×900. The wide, detail, and garden captures were also inspected on both backends. Comparison images are in [`tests/visual/__screenshots__/`](../tests/visual/__screenshots__/).

In the full benchmark profile at 1920×1080, three headed Chrome WebGPU runs on the M4 each reported 16.7 ms median, 17.6 ms p95, and 17.7 ms p99 after 10 seconds of warm-up and 60 seconds of sampling. The end-of-run counters were 188 draws, 778,203 triangles across render passes, and about 78.8 MiB of estimated texture memory. The benchmark recorded zero browser errors.

See [verification](VERIFICATION.md) for run commands and expected evidence. Record the machine, browser, backend, and outcomes with each milestone check.
