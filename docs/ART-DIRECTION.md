# Art direction

The benchmark is an original daylight garden. A pool and translucent surfaces bring the optimistic consumer CGI materials into a physical place. The benchmark provides a lighting and composition target for future environments.

## Review the rendered scene

- Read a distinct foreground, a coherent path through the middle distance, and a clear horizon at the wide view.
- Keep bright blue sky, thick green vegetation, and warm highlights distinct. Check that exposure, shadows, and aerial perspective preserve material colors.
- Look for rounded organic forms, soft transitions where surfaces touch, deliberate spacing, and plausible scale. Vary foliage density, shape, and height with the seeded layout.
- Read glass through a combination of thickness, transparency, reflections, and surrounding context. Read water through edge shapes, coherent light, surface motion, and reflection cues.
- Use bloom and particles in moderation. Keep the focal forms readable and compare the look on WebGPU and WebGL 2. Capture the wide, detail, and garden cameras during a visual review.

Original references for luminous, translucent, and glass effects include [Apple Aqua](https://www.apple.com/newsroom/2000/01/05Apple-Unveils-Mac-OS-X/) and [Microsoft Windows Aero](https://news.microsoft.com/source/2006/02/26/microsoft-unveils-windows-vista-product-lineup/).

## Asset intake

Keep the editable origin alongside its authoring workflow. Normalize scale, pivots, UVs, and PBR texture channels before embedding GLB resources. Run `npm run assets:validate`, check the asset under benchmark lighting, and compare both backends for materials that rely on transmission or reflection. Record source, creator, license or permission, and attribution in the registry before an asset is approved. Confirm rights and privacy for any future external generation service before uploading references.
