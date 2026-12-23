# Frosted tiles (V4 prototype)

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
