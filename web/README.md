# TubeScope web

Next.js 16 (App Router) + TypeScript + Tailwind 4. All data comes from the daily snapshot file,
downloaded and verified at build time and bundled with the server code. **The site never connects
to the database**, so visitors can't use up its free allowance and an outage can't break a page.
Motion with GSAP (scroll reveals, page transitions, count-ups,
chart draw-ins, Flip re-ordering), Lenis smooth scrolling, and three.js (the home banner's
particle field). Everything respects `prefers-reduced-motion`.

Laid out like a video site: a top bar with search, a collapsible sidebar (pages plus the top
channels), topic chips, and a thumbnail feed where every video opens its own analytics page.

| Page | What it shows | Reads |
|---|---|---|
| `/` | Feed of charted videos with topic chips (categories), sort chips, search and per-channel views; particle banner and an insights shelf | `video_lifecycle`, `channel_performance`, `category_benchmarks` |
| `/videos/[id]` | Watch-style page: outcome, day-one prediction, chart-run calendar, views over time, Up next | `video_lifecycle`, `video_daily_deltas`, `snapshot_coverage`, `ml.prediction` |
| `/categories` | Daily category mix, share vs. staying rate with Wilson CIs, length within category, publish timing | `daily_category_share`, `category_benchmarks`, `duration_by_category`, `publish_timing` |
| `/channels` | Smoothed leaderboard with search, sort and filters | `channel_performance` |
| `/model` | Both models' held-out evaluation: baselines, calibration, importance | `ml/models/*/report.json` |
| `/simulator` | What-if form backed by the prediction API | `/api/predict` → `tubescope.api` |
| `/sql` | Every analytics view's SQL in build order, plus every query the site runs | `db/views/*.sql` |

Every chart card has a **SQL** button with the query (`db/site/*.sql`) that produced its data.

## Staying within the free plans

| Resource | How |
|---|---|
| Neon compute | Only the daily job connects. Pages read the snapshot. |
| Vercel image transformations | `images.unoptimized`: thumbnails load straight from YouTube at 320x180, the size they already are. |
| Vercel functions | Analytics pages are static; video pages are built once per deploy; the feed renders from memory (about 10 ms). Links to data pages aren't prefetched, and `robots.ts` keeps crawlers on the main pages. |
| Vercel builds | `vercel.json` skips commits that only add a raw chart file, so there is one build a day. |

The badge on the home page shows how old the data is. After 36 hours it changes from "Live" to
"Delayed" and a notice appears on every page (`lib/freshness.ts`).

## Run locally

```bash
cp .env.example .env.local
npm install
npm run dev                     # http://localhost:3000
```

`npm run dev` and `npm run build` first run `scripts/sync-data.mjs`, which downloads the snapshot
pinned by `data/snapshot/manifest.json` and copies the SQL and model reports into
`web/generated/`. To use your local warehouse instead, from the repo root:

```bash
uv run tubescope sync && uv run tubescope snapshot --manifest build/manifest.json
SNAPSHOT_FILE=$(ls -t "$PWD"/build/snapshot/*.gz | head -1) npm --prefix web run dev
```

The simulator needs the prediction API (from the repo root):

```bash
uv run --extra api uvicorn tubescope.api:app --port 8000
```

Tests: `npm test` (feed logic) and, after `npm run build`, `npm run test:smoke` (serves every page
with no database).

## Deploy

- **Site (Vercel):** import the repo, set the root directory to `web`, and add `PREDICT_API_URL`.
  No database URL is needed. The daily job's commit redeploys the site with fresh data; if a build
  fails, the previous version stays up.
- **Prediction API (Render, free):** `render.yaml` at the repo root is a Render Blueprint
  for `Dockerfile.api`. In Render choose **New → Blueprint**, pick the repository, and deploy.
  Then set `PREDICT_API_URL` in Vercel to the service URL and redeploy. Free instances sleep
  when idle; the simulator wakes it on page load and shows a message while it starts.
