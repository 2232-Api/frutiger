# Architecture

The game and development editor load `game.scene.json`. The local dev server reads the project copy in `src/content/`, with the tracked benchmark as the starting scene before the first save. A production build copies the effective game world into its static output. Development and benchmark test modes load the tracked benchmark directly for repeatable captures.

## World contract

- `src/world/scene.ts` owns validation for scenes and the asset registry. Node validation tools use the same contract as the browser.
- Scene version 1 contains a stable scene ID, title, seed, numeric environment settings, and objects. Objects have their own IDs, optional parent IDs, registry asset IDs, positions in metres, Euler rotations in radians, and scale. Renderer coordinates are Y-up. Canonical formatting keeps save diffs legible.
- The registry links a portable asset ID to either a scene-owned procedural model or a relative `game-assets/` GLB path. Approved GLBs are self-contained. Each scene asset identifies its source, creator, licensing, and review status. Optional `runtimeAssets` entries record provenance for models owned by the runtime, such as the player avatar.
- Scene objects can opt into `conformToTerrain`. The runtime recomputes vertical placement on load and when transforms change, using the projected triangles of registered terrain surfaces. It keeps authored transforms and each procedural instance's original matrix as the source data. Grove trunks and crown pieces share one planting point per tree. Models with buried foundations can register their ground-level pivot so their visible bases sit at grade.
- The scene file contains authored state. Browser file handles, selection, undo history, and play controls belong to the development editor. A play preview starts from a copy of the authored scene.
- The local editor saves the game world through Vite. The server validates the scene and asset IDs, checks the last-read revision, and atomically replaces the project file. **Save As**, **Save File**, and **Export JSON** work with separate scene files.

## Rendering and ownership

Use one Three.js scene and PBR material family through `WebGPURenderer`. Its WebGPU backend initializes where supported, and `?backend=webgl` forces its WebGL 2 backend for inspection. The runtime owns lifecycle, scene loading, light setup, user camera, renderer selection, and disposal. The environment art and reusable procedural content live under `src/game/visual/`. Closed or superseded scenes release their resources. An asset load error is visible in the running app and can be diagnosed with the browser console.

Procedural glass shares dielectric materials with an index of refraction of 1.5 and thickness suited to each shape. The Luma path light uses glTF transmission materials. Both renderer backends use the rendered view for refraction, so closely overlapping glass layers share the same scene sample.

The garden and editor Play preview share a third-person controller. The player and its contact shadow sample the rendered terrain and walkway triangles through the terrain index. The walk cycle advances with horizontal distance. Guided tour follows the authored garden's landmarks with the player hidden, then resumes the same player position and camera orbit. The benchmark uses its own fixed cameras and route.

When renderer feature work is necessary, implement the smallest compatible effect and verify both backends with the real scene. A material or pass that depends on features unavailable in the WebGL 2 backend needs a simpler treatment before it is used in the benchmark.

## Delivery boundaries

`npm run build` produces a static game in `dist/`. A browser needs local HTTP or an HTTPS host to load assets. `npm run dist:validate` checks the output for development code and source assets. The benchmark build uses the production game entry with a small test interface enabled. Source files, local tooling, the editor route, and benchmark output are separate from the normal distribution.

The asset picker renders its model thumbnails on demand in the development editor. It uses a shared preview renderer and caches each image for the editor session.
