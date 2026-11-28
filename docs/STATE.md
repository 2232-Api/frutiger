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

## Verification

The asset picker now shows model thumbnails, and scene objects can persist **Conform to Terrain** through undo, redo, and JSON exchange. New vegetation placements conform by default. On the M4, seven headed Chrome browser checks and all six benchmark image comparisons passed. The unit suite checks that a grove on a transformed slope moves each trunk and its crown together and restores the authored matrices when conform is disabled. Both Chrome rendering backends were inspected on the same placement, and the WebKit editor smoke check confirmed the thumbnail and fitted height.

On Apple M4 with Node 24.22.3, `npm ci` passed in a fresh dependency directory. `npm run check` passed type checking, four unit tests, scene validation, and the production build. The Luma path light GLB is 79 KiB with 4,096 triangles and passes the Khronos validator with zero errors or warnings. The portable asset builder reproduced the checked-in file byte for byte. Blender 5.2.5 LTS also exported a valid 4,096-triangle GLB with zero validator errors or warnings. The static production bundle passes the development artifact exclusion check.

Headed Google Chrome 158.0.8127.37 passed all six Playwright behavior tests. The automatic path reported WebGPU and the forced path reported WebGL 2. The Chrome save test substituted the chooser and used a real browser file handle to verify opening, writing, and external-change recovery. The operating-system file dialog could not be exercised through browser automation. The local Codex app server discovered `visual-qa` at repository scope.

The production Chrome smoke check loaded the GLB, rendered both requested paths, and passed guided tour and camera reset without browser errors. The production editor route returned HTTP 404. In installed Safari 27.2, both WebGPU and forced WebGL 2 displayed the garden. The guided tour ran and the editor opened on WebGPU. Playwright WebKit 27.2 also rendered the forced WebGL 2 editor and round-tripped all 24 scene objects through JSON without browser errors.

The final scene has 24 authored objects. All six fixed screenshot comparisons passed at 1440×900. The wide, detail, and garden captures were also inspected on both backends. Comparison images are in [`tests/visual/__screenshots__/`](../tests/visual/__screenshots__/).

At 1920×1080, three headed Chrome WebGPU runs on the M4 each reported 16.7 ms median, 17.6 ms p95, and 17.7 ms p99 after 10 seconds of warm-up and 60 seconds of sampling. The end-of-run counters were 188 draws, 778,203 triangles across render passes, and about 78.8 MiB of estimated texture memory. The benchmark recorded zero browser errors and writes its local report to `artifacts/benchmark/benchmark-auto.json`.

See [verification](VERIFICATION.md) for run commands and expected evidence. Record the machine, browser, backend, and outcomes with each milestone check.
