# Revamp brief: home page + modular page (branch `kristen`)

Work only on the git branch **`kristen`** in this folder (`hemisphereonev2`). Never commit to or push `main`. Commit on `kristen` when a step is done; push only when the owner asks.

## Working rules (from the owner)
- The token budget is tight. Do **one task at a time**. Run at most **one** subagent or background task at once, never several in parallel. Stop dev servers as soon as a check is finished.
- Check each change in the browser before calling it done, and report honestly what you verified.
- No voiceover and no music. Sound effects are optional and off by default.
- RTARIUM links externally to https://rtarium.com. Unfinished internal pages use the existing "under construction" page.

## Current state (commit `63fdb5f`)
`src/site/home/Home.tsx` runs: `FilmSection` s1 → `Modern` interlude → `FilmSection` s2 → `Why` interlude → `FilmSection` s3 → `Ecosystem` → `Footer`. The films are pre-rendered in `public/films/` (s1/s2/s3: 1080p, 720p, portrait, posters, and `*-anchors.json` label tracks). The copy lives in `src/site/content.ts`, and the routes in `src/site/sitemap.ts`.

## Task 1: Home page becomes "intro film → footer carousel"
The client does **not** like the sections between the videos (`Modern`, `Why`, and the long scroll between films).

1. **One intro film.**
   - Play s1 → s2 → s3 back to back as one continuous intro video. Either chain the three files seamlessly or concatenate them with ffmpeg into one `intro` file per format (1080p, 720p, portrait); pick whichever plays more smoothly.
   - Remove the `Modern` and `Why` interludes from the home page. Keep the files for now, but stop rendering them.
2. **Story text on the video.**
   - The explanatory copy (headlines, labels and lines from `content.ts` and the script) plays **over the video, timed to it**, so the viewer understands what is happening.
   - Reuse the timing and anchors in `*-anchors.json` where useful.
   - Keep the text readable (safe areas, contrast) and laid out separately for phones in portrait.
3. **Skip.** A clear, always-visible **"Skip intro"** control takes the user straight to the next section (the carousel/footer). Also:
   - Respect `prefers-reduced-motion`: show the poster with the copy, plus a play button.
   - Keyboard accessible, with a visible focus state.
   - When the film ends it moves on to the next section by itself, and offers **Replay**.
4. **Services carousel in the footer area.**
   - After the intro comes a **carousel of Hemisphere One's products and services**: H1-561 Series, JET Formwork, RTARIUM, Concrete (Premix and Chemicals), and the Solutions (Housing, Walling, Precast, Flooring, Infra), following `sitemap.ts`.
   - Each slide has a **small preview box**: an image or 3D/poster thumbnail, the name, and one or two lines on what it is.
   - **Clicking a slide goes to that service's page** (internal route, or rtarium.com for RTARIUM).
   - Swipe or drag, arrow keys and prev/next buttons. Accessible, smooth, and no layout shift.
   - Then the footer itself (keep the existing `Footer`, polished to match).
   - ⚠ The owner wrote "services rtarium does". Read it as **Hemisphere One's** services (RTARIUM is one of them) unless the owner says otherwise, and confirm with them before building.

## Task 2: The Modular page
- Build a **Modular** page by adapting the owner's **VeeBuild** "mod / modular" section files. The owner will attach them; put them unchanged in `docs/veebuild-source/` (read-only reference).
- Same layout and behaviour as VeeBuild's modular section, but **rebranded to Hemisphere One**:
  - rename every VeeBuild identifier, file name, class and string;
  - use the Hemisphere One logo, palette (Yellow `#FCD301`, Ink `#0F1A20`, Paper `#F7F4EB`, Green `#47C13C`) and fonts (Archivo / Manrope);
  - no VeeBuild names, logos or assets left anywhere.
- Make "a few changes" as directed by the owner. Ask them for the list before deviating from VeeBuild.
- **Route:** propose `/modular`, linked from the carousel and from Solutions → Housing (off-site modular), and confirm with the owner. Add it to `sitemap.ts`, replacing the under-construction page for that route.
- If the VeeBuild files aren't in `docs/veebuild-source/` yet, stop and ask the owner for them. Don't invent the page.

## Order of work
1. Confirm the two open questions with the owner: the carousel's scope, and the modular route plus "the few changes".
2. Task 1, steps 1–3 (intro film, text on video, skip). Browser check on desktop and phone, then commit.
3. Task 1, step 4 (carousel + footer). Check, then commit.
4. Task 2 (Modular page), once the VeeBuild files are in place. Check, then commit.
