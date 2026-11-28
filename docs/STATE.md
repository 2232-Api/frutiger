# Current state

## Foundation milestones

| Milestone | Status |
| --- | --- |
| 0. Infrastructure | Locked Node tooling, local build, and documented workflow. |
| 1. Runtime | Shared runtime, renderer diagnostics, and browser test suite. |
| 2. Visual benchmark | Original garden with water, vegetation, and glass. Art direction review stays with the user. |
| 3. World editor | Placement, scene editing, play preview, and file exchange through the editor. |
| 4. Production readiness | Static build verified locally. M1 Max performance sign-off remains pending. |
| 5. Game direction | Awaiting an approved gameplay and world brief. |

## Verification

On Apple M4 with Node 24.22.3, `npm run check` passed type checking, four unit tests, scene validation, and the production build. The Luma path light GLB is 79 KiB with 4,096 triangles and passes the Khronos validator with zero errors or warnings. The static production bundle passes the development artifact exclusion check.

Headed Google Chrome 158.0.8127.37 passed all six Playwright behavior tests. The automatic path reported WebGPU and the forced path reported WebGL 2. The Chrome save test used a controlled file handle to exercise recovery from a file changed outside the editor. The local Codex app server discovered `visual-qa` at repository scope.

The final scene has 24 authored objects. The captured wide, detail, and garden views were inspected on both backends at 1440×900. Comparison captures are in [`tests/visual/__screenshots__/`](../tests/visual/__screenshots__/).

See [verification](VERIFICATION.md) for run commands and expected evidence. Record the machine, browser, backend, and outcomes with each milestone check.
