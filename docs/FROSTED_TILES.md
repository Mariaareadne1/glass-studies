# Glazed ceramic, glass blocks and frosted tiles (V4 prototype)

## Glazed ceramic (current default)

Feedback on the glass blocks: they looked like clear plastic over a coloured backdrop that didn't match the rest of the page. The ask was for something that reads as real ceramic tile. The **Glazed ceramic** look (`shadeCeramic()` / `glazeShade()` in `shaders.ts`) is opaque:

- **Body:** each tile has a pillowed edge, and its face is never quite flat (a little handmade waviness), so reflections wobble the way they do on real glaze. Solar's track and Thermal's tower are **trays recessed into the wall**. The tiles slide inside them, rigid, on the same springs as before.
- **Glaze:** the colour is mottled, with the odd iron speck. It runs thin over the rounded edge, so the pale clay shows through, and pools richer at the foot of a tray's wall. Pale glazes show faint crazing.
- **Gloss:** a clear Fresnel coat reflects the room, a sharp lamp highlight and a **studio window with its cross-bar**. The window is fixed in the room, so it slides across a tile as the tile moves.
- **Pixels:** the layer's own pixel art is **glazed into** the tile surface and stands a hair proud of it, so the gloss and window pass over the icon. The pixels still morph cell to cell.
- **Light:** the state light falls on the glaze, and the travelling edge light glints along the rim.
- **Colour:** Solar's tile turns from a **cobalt glaze by night to honey by day**. Thermal's sliding tile carries the temperature colour.
- **Background:** the stage is now **a wall of the same handmade tiles** with grout (ivory on Pearl, ink on Midnight), so the controls belong to it instead of floating over an unrelated backdrop.

![Solar in glazed ceramic, night and day](media/v4-ceramic/solar-night-day.jpg)
![Thermal on Pearl, Solar on Midnight](media/v4-ceramic/thermal-and-midnight.jpg)

**Ceramic references:**
- [Realistic ceramic materials, Charlotte Dann](https://charlottedann-9wezyf5ui-pouretrebelle.vercel.app/article/realistic-ceramic-materials): glaze pooling in grooves and receding at sharp edges; the thin-edge/pooling idea here comes from it.
- [Codrops GLSL studies](https://tympanus.net/codrops/discover/glsl-studies/): the crackle-glaze study, behind the faint crazing network.
- [James Lee, Tiles](https://james.js.org/tiles): a wall of independently rotating tiles, a reference for future tile-wall motion.
- [Codrops interactive image grid in three.js](https://tympanus.net/codrops/2025/03/18/building-an-interactive-image-grid-with-three-js/) and the [three.js Switch Lab swap staging](https://discourse.threejs.org/t/switch-lab-a-3d-keyboard-toy-in-the-browser-with-100-switches-you-can-swap-and-type-on-three-js-mobile/95547.md): references for swapping tiles.

---


## Glass blocks (current default)

After the frosted round, the brief changed to *real tiles, as realistic as possible*, from photos of glass-block walls (green garden and koi behind pressed bricks, wavy / diamond / reeded faces, caustics on the floor). The **Glass block** look recreates that construction in the shader (`shadeBlock()`):

- **Body:** a pressed brick seen face-on, built from a height field with four parts: a rounded outer rim, a thick flat frame, a stepped recess and a moulded inner face. Refraction follows that field's gradient and is split into three wavelengths for slight dispersion.
- **Faces:** **Wave** (rippled cast glass), **Diamond** (45° prisms), **Reeds** (convex ribs) and **Clear**. Choose one under *Block face* in the focused view; tracks and towers use reeds.
- **Thick frame:** you look along the side walls, so the content behind is pulled toward the edge and repeated, the way real bricks mirror what is behind them. Thick glass is faintly green-grey, and the steep step turns dark, giving the pressed seam its pair of dark and bright lines. The outermost edge is a thin dark line of glass seen end-on.
- **Highlights:** sharp ones sit on the pattern crests. A rippling caustic falls in each block's shadow.
- **What's behind:** glass bricks are only alive with something behind them, so the blocks look onto an out-of-focus, backlit garden (`shared/backlight.ts`: daylight, dense leaves, sun specks, a few blossoms, and a sun patch that follows the state). The **pixel icon sits behind the block** and is distorted by its face like the koi in the reference; the pixels still hop cell to cell.

![Solar: glass blocks, night and day](media/v4-blocks/solar-night-day.jpg)
![The four faces: wave, diamond, reeds, clear](media/v4-blocks/faces.jpg)
![Thermal on Pearl, Solar on Midnight](media/v4-blocks/thermal-and-midnight.jpg)

**Glass-block references:**
- [felixturner/icon-reveal-webgpu](https://github.com/felixturner/icon-reveal-webgpu): an icon under a real 3D glass block, with multi-IOR spectral refraction. No licence is published, so it was studied, not copied; the three-wavelength refraction here borrows the idea.
- [HappyCool121/Fluted-Glass-Shader-Showcase](https://github.com/HappyCool121/Fluted-Glass-Shader-Showcase): reeded profiles and caustics.
- [GameDev.net screen-space refraction](https://gamedev.net/shaderlab/52-screen-space-refraction/): offsetting the background lookup by IOR, depth and thickness, which is the basis of the block's displacement.
- [Glass Block material (gamesartist.co.uk)](https://gamesartist.co.uk/glass-block/): the block-as-normal-map approach this replaces with a full height field.

---

# Frosted tiles (first V4 round)

Branch `v4/frosted-tiles`. The liquid-glass version is preserved at tag **`v3.0.0`**.

**Goal:** keep what works (the living pixel icons and the light) and move the material away from liquid glass, toward solid frosted tiles sliding around. The prototype covers **01 Solar** and **04 Thermal**. Their focused views have a *Surface* switch:

| Look | What it is |
| --- | --- |
| **Frosted tile** (Option A, default) | Solid acrylic. An evenly frosted, flat face, a narrow polished quarter-round edge that bends light only at the rim, fine sandblasted grain, and a studio reflection fixed in the room, so it slides across a tile as the tile moves. |
| **Reeded tile** (Option B) | Vertical ribs that move with the tile; each rib is a small convex lens, so whatever is behind (the icon sits *under* the glass in this look) is sliced into shifting bands. Rib crests catch the light. |
| **Clear window** (Option D) | A frosted tile with a polished clear window over its icon only, with a lit and shaded rim. |
| **Liquid (v3)** | The original material, for comparison. |

![All four looks on Solar and Thermal](media/v4-tiles/all-looks.jpg)

## What changes with the tile looks

- **Motion:** tiles are rigid. They slide on the same springs and settle, but never stretch, squash or lean (tested).
- **Corners:** the Solar track and thumb take the rounded-square family (radii 34 / 22) instead of a pill.
- **Pixels:** the pixels live in a dot-matrix. A faint 12×12 cell grid is etched into the tile face, and during a morph each square **hops from cell to cell** instead of gliding, like a real LED matrix behind a diffuser.
- **Light:**
  - State light is painted behind the tile, so it glows through the frost: cool on the moon side, warm on the sun side, and the temperature colour behind Thermal's card.
  - The travelling edge light and coloured halos are unchanged.
- **Thermal ticks:** etched on the frosted housing face so they stay legible.

![Solar, frosted: night, moving, day](media/v4-tiles/solar-frosted-sequence.jpg)
![Midnight: frosted Solar and reeded Thermal](media/v4-tiles/midnight.jpg)

## How it's built

- **Shader:** `shadeTile()` in `src/glass/shaders.ts`. It is a separate path selected by a `uLook` uniform, so the liquid `shade()` and every other study render exactly as before (pixel regression against the pre-V3 build: unchanged).
- **Frost:**
  - A 24-tap golden-angle blur with a per-pixel rotation, so large radii show no rings or banding.
  - Per-shape windows come from `GlassShape.window`.
- **Pixels:** `drawPixels({ snap: true })` and `drawCellGrid()` in `src/pixels/PixelMorph.ts`.
- **Switch:** `src/glass/looks.ts` holds the `lookStore`, which is persisted. Studies opt in with `looks: true` in the registry.

## References

Techniques were borrowed; no code was copied.

- **Frost:**
  - [WebLG](https://github.com/KhanUnix/WebLG): golden-angle spiral blur with per-pixel dithering (the frost technique used here).
  - [RefractGL](https://github.com/cadmium228/RefractGL): frosted preset with a blurred centre and sharp rim.
  - [LiquidGlassSlab](https://github.com/Anurodh1122/LiquidGlassSlab): frost without heavy refraction.
  - [liquidGL](https://github.com/naughtyduk/liquidGL): frost radius option; already a reference since V1.
- **Reeded glass:**
  - [Paper Design shaders](https://shaders.paper.design/llms.txt) (MIT), via [Cult UI Fluted Glass](https://www.cult-ui.com/docs/components/fluted-glass).
  - [Fluted-Glass-Shader-Showcase](https://github.com/HappyCool121/Fluted-Glass-Shader-Showcase), [reedline](https://github.com/Danzo2/reedline) and [glassdistortion](https://github.com/michaelsurfer/glassdistortion): rib profiles and per-rib lensing.
- **Dot-matrix pixels:**
  - [ledding](https://github.com/eddndev/ledding).
  - The [21st.dev LED matrix](https://21st.dev/@aadixc0de/components/led-matrix): only changed dots fade.
  - Nothing's [Glyph Matrix](https://www.androidauthority.com/nothing-glyph-matrix-gimmick-3602057).
- **Sliding frosted controls:** [frosted_ui_kit](https://github.com/abdulrasol/frosted_ui_kit).

## Tests

- **Unit** (`src/tests/looks.test.ts`): look validation; rigid tiles versus a stretching liquid thumb; the look carried in scenes; windows only on icon tiles.
- **E2E** (`e2e/looks.spec.ts`):
  - Each look renders differently.
  - The switch still works in a tile look.
  - The choice persists to Thermal.
  - Other studies have no switch.
  - The existing Solar and Thermal interaction tests pass in the frosted look.

## Not done yet

- The looks apply to 01 and 04 only.
- The canvas fallback still draws the frosted fallback for every look.
- No physical-device check.
