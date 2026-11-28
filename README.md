# Frutiger Aero game foundation

Explore the garden benchmark at `/` or create a new scene variant in `/editor/`. The world, environment controls, and versioned scene data are shared between the two entries.

## Run locally

Use Node `24.22.3`, then run the following from the repository root. On macOS, the Homebrew `node@24` binary lives under `$(brew --prefix node@24)/bin`. If this checkout was prepared with a workspace-local Node install, add `.tools/node-v24.22.3-darwin-arm64/bin` to your `PATH`.

```sh
npm ci
npm run dev
```

Open [the garden](http://127.0.0.1:5178/) or [the editor](http://127.0.0.1:5178/editor/). Walk with WASD or the arrow keys, hold Shift to run, drag to orbit the avatar, and scroll to zoom. **Guided tour** takes you around the garden. In the editor, use the scrollable category strip or search to filter the thumbnail grid. Click or drag a thumbnail to place its asset. Groves and other vegetation conform to terrain on placement. Select an existing object and use **Conform to Terrain** in the Inspector to enable the same behavior. Each tree keeps its original rotation and follows the ground at its own position. Use **Play** to preview edits with the avatar.

**Save** writes the game world to `src/content/game.scene.json`. Use **Open Game** or reload an open game tab to see the saved world. The next production build includes that world. **Save As** and **Export JSON** create separate files. To use an existing scene file in the game, open it in the editor and click **Save**.

Drag a numeric field left or right to adjust it live. Hold **Shift** for larger steps or **Alt/Option** for finer ones. Click a field to type a value. Release to commit one undo step, or press **Esc** during a drag to cancel.

**Open File**, **Save**, and **Save As** work in Chrome with a user-selected file. **Import JSON** and **Export JSON** are available in other supported browsers. Save a scene under `src/content/` when you want its changes in Git.

## Verify the project

```sh
npm run check
npm run test:e2e
npm run test:visual
npm run scene:validate
npm run assets:validate
npm run preview
```

The production build is a static game under `dist/`. Run the development server for the editor. See [verification](docs/VERIFICATION.md) for hardware Chrome, Safari, screenshots, and benchmark reporting. See [current state](docs/STATE.md) for verified results and open work.

Run `npm run assets:build` to export the path light through Blender 5.2 LTS. Set `BLENDER_BIN` if the executable is outside `PATH` and the standard macOS application location. The checked-in GLB can also be regenerated with `npm run assets:build -- --portable` using Python 3. Pass `--output <directory>` to compare an export before replacing the shipped file, and run `npm run assets:validate` after updating the shipped asset.
