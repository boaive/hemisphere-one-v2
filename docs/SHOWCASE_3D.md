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

## How we build ours
1. **Blender (`tools/stage/`)**: one long gallery room holding the five product stations (H1-561, JET Formwork, RTARIUM, Premix, Chemicals) side by side. One camera animation (`SHOWCASE`) keyed through all five: sideways travel between stations, an orbit at each. Bake Cycles lighting to one lightmap per station; export `showcase.glb` (Draco, WebP) and per-station env maps. Products export as separate GLBs (the site's own models).
2. **Site (`src/site/home/Showcase3D.tsx`)**: React Three Fiber. Lenis drives a virtual progress 0..1 → `mixer.setTime(progress × duration)`. A second fixed camera renders the current product centred, turning with scroll and free drag (360°). Screens are video textures (film footage). HTML overlay as now.
3. **Fallbacks**: reduced motion and low-end devices keep the image-sequence `Showcase.tsx`. Pixel ratio capped; stations load as they near.
4. **Check** against the reference on desktop and phone (fps, feel), commit per step.
