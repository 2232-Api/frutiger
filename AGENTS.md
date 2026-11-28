# Frutiger Aero project instructions

The project's current goal is a polished browser benchmark and a file-based world editor for an original Frutiger Aero game. Read [current state](docs/STATE.md) before work and record verified changes there. The user directs visual taste, world identity, and game design. Keep the benchmark usable during development.

## Engineering

- Use Three.js, strict TypeScript, Vite, and explicit dependencies. Keep `src/world/` usable from the browser and Node. Drive changes through the normal runtime and editor entry points.
- Treat scene JSON and the asset registry as the authoring interfaces. Preserve stable IDs and version compatibility. Update validators, reader, writer, and fixtures when the contract changes.
- Keep the editor, debug overlay, and automation harness out of the normal production build. Keep approved assets under `public/game-assets/` and editable sources or tools outside the shipped asset tree.
- Add architecture only when a working feature needs it. Dispose scene-owned GPU resources and event listeners. Keep credentials outside tracked files and client bundles.
- Use the lead session for cross-cutting interfaces and integration. When delegation is authorized, give editors, rendering, and assets disjoint write scopes. Keep independent documentation, visual QA, performance analysis, and review read-only where practical. Require reproduction commands and evidence in handoffs.

## Visual changes and completion

- Use [art direction](docs/ART-DIRECTION.md) for the visual rubric. Review new assets in the actual scene with current lighting and record provenance in the registry.
- Run `npm run check` and the relevant browser tests. For rendered changes, open the running app, exercise the behavior, inspect real screenshots, and read browser console output. Compare backend captures independently. Report an unavailable renderer or inspection tool as unverified.
- Use fixed camera, size, seed, and time when taking reference captures. Review a screenshot before approving an updated baseline. Record the machine, browser, render backend, and exact profile with every benchmark report.
- Update only the docs affected by the change. Keep the active milestone, known limits, run commands, and evidence in [current state](docs/STATE.md). Record permanent cross-module choices in [architecture](docs/ARCHITECTURE.md).
