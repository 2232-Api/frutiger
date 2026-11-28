---
name: visual-qa
description: Verify rendered changes to the Frutiger garden or world editor using Playwright, both Three.js renderer backends, and reviewed reference captures.
---

# Visual QA

Read `docs/ART-DIRECTION.md` for the scene's acceptance criteria and `docs/VERIFICATION.md` for hardware commands. The normal game entry is `/`. The development editor is `/editor/`.

1. Reproduce the behavior in a real browser. Use the game or editor controls that a user would use. Keep the browser console and failing network requests available while reproducing.
2. Run `npm run test:e2e` for browser behavior and `npm run test:visual` for render changes. Use the installed Chrome profile documented for hardware WebGPU checks. `?backend=webgl` forces the compatible WebGL 2 backend.
3. Inspect the wide, detail, and garden captures. Check the visual rubric, the feature's acceptance criteria, and the difference image on the same renderer profile. Update comparison images only for reviewed changes. Preserve separate WebGPU and WebGL 2 references.
4. Record browser, actual backend, test outcomes, and any verification limits in `docs/STATE.md` or the task handoff. Use `npm run bench` when the change affects frame cost or asset loading.
