# Live 3D product showcase: reference findings and build plan

Plan approved by the owner on 2026-12-02: rebuild the home showcase (now scroll-scrubbed image sequences, `src/site/home/Showcase.tsx`) as a live three.js scene that scrolls like the Cartier *Watches & Wonders* page. Work on `kristen`, one step at a time; the image-sequence version stays as the fallback.

## How the reference works (inspected 2026-12-02, structure only; no assets copied)
- **Stack:** three.js r183 (one WebGL canvas), GSAP 3.14, Lenis 1.1 smooth scroll. The document is one screen tall: wheel/touch input is virtual and drives a timeline instead of moving the page.
- **One authored animation:** a single scene file (~10 MB, Draco meshes, WebP textures, clearcoat materials) carries one animation, `SCENE_01`, 24.3 s long, keyed in Blender. It moves the camera rig and the section empties (`SC00` … `SC06`). **Scroll scrubs the animation playhead**; Lenis smooths it. Camera paths are not code.
- **Two cameras, layered:** an animated camera travels the room; a separate *fixed* camera renders the hero product (`WATCH_null_alone`, `watch_bg`) as its own layer. That is why the product stays locked in the centre of the screen and turns on its own axis while the room orbits behind it.
- **Lighting is baked:** one lightmap per section (`LIGHTMAP_SC00` … `SC06`, 2K WebP); reflections from one octahedral environment map per section (EXR); soft ambient light from spherical-harmonics probes per section (JSON). Floor uses a metal/roughness map.
- **Products load per item** (one GLB each, desktop variants), each with its own colour grade (3D LUT).
- **Portals** (`PortalSC01`, `PortalSC02`) carry the transitions between spaces.
- **Post:** blue-noise / Bayer dithering, a flow map for transition distortion, MSDF shape masks for shape reveals.
- **Overlay:** HTML type over the canvas ("TAILORED CRAFTS SERVING ONE FORM", "EXPLORE"), sound toggle.

## Measured scroll rhythm (screen recording 2026-12-02, steady wheel input: 3 ticks every ~0.6 s)
Recording: `renders/reference/cartier_scroll.mp4` (git-ignored, desktop capture). Motion was measured per second as the mean frame-to-frame change.
- **Continuous scrub, no snapping.** One wheel tick moves the scene a little and it eases to rest; nothing plays on its own.
- **One product section ≈ 30 wheel ticks ≈ 3,000 px of virtual scroll.** Three sections in a row all matched.
- **Two phases per section:**
  - **Hold, the first ≈ 20 ticks (two thirds):** low image change. The product turns slowly on its own axis (face-on at the start, edge-on at the midpoint, about 90° by the middle) while the room orbits gently behind it.
  - **Transition, the last ≈ 8–10 ticks (one third):** a burst about 5× stronger as the camera travels sideways through the portal to the next station and the next product takes over.
- **Smoothing:** after input stops, motion glides to rest in about 1 s (Lenis-style lerp ≈ 0.1). It does not jump or snap.
- **Targets for ours:** 5 stations × 30 ticks (+ ~15 for the entry from the intro) ≈ 165 ticks in all. In the animation timeline each station gets 2/3 hold (orbit ±30°, product turn ≈ 180° across the hold) and 1/3 sideways travel, scrubbed with a lerp of 0.1.

## Interaction (tested 2026-12-02)
- **Pointer parallax, strong:** the pointer steers the room camera. Top-left versus bottom-right visibly shifts and turns the whole room (the rings and seated figures move a lot), and the product tilts slightly towards the pointer. Eased, never jumpy.
- **No drag in the room:** dragging in the main journey does nothing beyond the parallax. The cursor is a pointer hand everywhere.
- **Custom touch:** the canvas sets `touch-action: none`. All swipes are captured and fed to the same virtual scroll (no native page scroll on phones).
- **Explore opens a detail view in the same canvas:** the room fades to white and the product appears large and centred (the fixed product camera), with name and headline, an X to close, and a deep link (`#/shaping-movement`).
  - **Drag rotates the product freely** in the detail view (360°).
  - **Scrolling in the detail view** moves the product up and brings in an editorial story (large serif paragraphs) with a thin progress line on the left.
- **Our build follows this:** strong eased pointer parallax on the room camera plus a slight product tilt; scroll and swipe drive the journey; Explore opens an in-canvas detail view per product with free drag rotation and a short story below (our product copy and specs), deep-linked per product, with X back to the same point in the journey.

## How we build ours
1. **Blender (`tools/stage/`)**: one long gallery room holding the five product stations (H1-561, JET Formwork, RTARIUM, Premix, Chemicals) side by side. One camera animation (`SHOWCASE`) keyed through all five: sideways travel between stations, an orbit at each. Bake Cycles lighting to one lightmap per station; export `showcase.glb` (Draco, WebP) and per-station env maps. Products export as separate GLBs (the site's own models).
2. **Site (`src/site/home/Showcase3D.tsx`)**: React Three Fiber. Lenis drives a virtual progress 0..1 → `mixer.setTime(progress × duration)`. A second fixed camera renders the current product centred, turning with scroll and free drag (360°). Screens are video textures (film footage). HTML overlay as now.
3. **Fallbacks**: reduced motion and low-end devices keep the image-sequence `Showcase.tsx`. Pixel ratio capped; stations load as they near.
4. **Check** against the reference on desktop and phone (fps, feel), commit per step.
