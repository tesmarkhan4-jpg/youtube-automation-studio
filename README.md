# Random stars | YouTube Automation Studio

End-to-end AI-integrated YouTube research, multi-visual slow-motion video editor, claim-free audio & guided voice Shorts engine, custom thumbnail generator, self-healing analytics studio, and automated YouTube publisher.

## Key Capabilities

- **Growth Control Dashboard (`dashboard-server.mjs` + `dashboard/index.html`)**: Live channel analytics, audience geo/devices breakdown, per-video daily deep-dives, weekly AI reports, self-healing actions, and background task progress tracking at `http://localhost:3847`.
- **Voice Comfort Shorts (`#voice-shorts`, `voice-shorts-autopilot.mjs`)**: Dedicated tab for close-mic female spoken Shorts (`Sulafat`, `Achernar`, `Aoede`, `Vindemiatrix`, plus optional `ELEVENLABS_API_KEY`) with 14-day emotional comfort & heartbreak topic rotation, inline video preview player, spoken transcript SEO embedding, up to 22 YouTube tags, and 1-click daily auto-publish.
- **6-Stage Automated Pipeline (`pipeline.mjs`)**:
  1. **Stage 1 (`lib/stage1-research.mjs`)**: YouTube search autocomplete and competitor tag/title research.
  2. **Stage 2 (`lib/stage2-seo-planner.mjs`)**: Gemini AI SEO title, description, spoken transcript injection, tags, hashtags, pinned comment, and playlist routing (`assertCleanCopy` enforced via `lib/sanitizer.mjs`).
  3. **Stage 3 (`lib/stage3-visuals.mjs`)**: Unique 1080p/4K stock footage retrieval via Pexels & Pixabay with deduplication tracking (`lib/asset-history.mjs`).
  4. **Stage 4 (`lib/stage4-audio.mjs`, `lib/voice-engine.mjs`)**: Content-ID-safe synthesized ambient stereo beds mixed with close-mic bedroom EQ spoken audio.
  5. **Stage 5 (`lib/stage5-editor.mjs`)**: Shuffled slow-motion FFmpeg scene transitions, soft bottom-safe caption overlays, and 1280x720 custom thumbnail generation.
  6. **Stage 6 (`lib/stage6-uploader.mjs`)**: Resumable YouTube upload with metadata, custom thumbnail, playlist assignment, and engagement comment posting.
- **Daily Autopilot (`daily-autopilot.mjs`) & Self-Healer (`self-heal.mjs`, `lib/self-healer.mjs`)**: 7-day long-form + Shorts rotation, analytics-driven pillar weights, automatic queued thumbnail uploads, and Windows Task Scheduler integration.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your API keys (`GEMINI_API_KEY`, `PEXELS_API_KEY`, `PIXABAY_API_KEY`, optional `FREESOUND_API_KEY` / `ELEVENLABS_API_KEY`).
3. Place your Google OAuth `client_secret.json` in the project root and run:
   ```bash
   node youtube-auth.mjs
   ```
   (Sensitive files `.env`, `client_secret*.json`, `token.json`, `assets/`, `jobs/`, `backups/`, and `node_modules/` are excluded via `.gitignore`.)
4. Start the studio dashboard:
   ```bash
   node dashboard-server.mjs
   ```
   Open `http://localhost:3847`.

## CLI Usage

```bash
# Run a custom guided voice Short locally
node pipeline.mjs --topic "healing words for women hurt by husband betrayal and cheating" --format short --duration 35 --visual-mode multi --clips 3 --voice-mode guided --voice-name Sulafat

# Check daily voice Shorts rotation status
node voice-shorts-autopilot.mjs --status --dry-run

# Check full channel daily autopilot status
node daily-autopilot.mjs --status --dry-run
```
