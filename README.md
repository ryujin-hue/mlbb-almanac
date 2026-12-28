<div align="center">

<img src="docs/brand/assets/mlbb-a.svg" alt="MLBB Almanac" width="460" />

<h3>Ten years of patches. Today's meta, same table.</h3>

<p>
  A source-backed <strong>Mobile Legends: Bang Bang</strong> reference that puts 87 patch versions since 2016 and today's live meta feed inside one almanac.
</p>

<p>
  <a href="https://mlbb-almanac.pages.dev">
    <img src="https://img.shields.io/badge/LIVE-mlbb--almanac.pages.dev-00E5FF?style=for-the-badge&labelColor=0B0F1A" alt="Live Site" />
  </a>
  <a href="https://mlbb-data-workflow.mlvv.workers.dev">
    <img src="https://img.shields.io/badge/API-Cloudflare%20Worker-F5C518?style=for-the-badge&labelColor=0B0F1A" alt="Cloudflare Worker API" />
  </a>
  <a href="https://github.com/ryujin-hue/mlbb-almanac/actions">
    <img src="https://img.shields.io/github/actions/workflow/status/ryujin-hue/mlbb-almanac/qa-site.yml?style=for-the-badge&label=QA%20SITE&labelColor=0B0F1A&color=3DDC97" alt="QA Site Status" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/CODE-MIT-CBD5E1?style=for-the-badge&labelColor=0B0F1A" alt="MIT License" />
  </a>
  <a href="LICENSE-DATA">
    <img src="https://img.shields.io/badge/DATA-CC%20BY--SA%204.0-3DDC97?style=for-the-badge&labelColor=0B0F1A" alt="CC BY-SA 4.0" />
  </a>
</p>

<p>
  <a href="#the-routes"><strong>Routes</strong></a> &nbsp;·&nbsp;
  <a href="#architecture"><strong>Architecture</strong></a> &nbsp;·&nbsp;
  <a href="#run-locally"><strong>Run Locally</strong></a> &nbsp;·&nbsp;
  <a href="#verification"><strong>Tests &amp; CI</strong></a> &nbsp;·&nbsp;
  <a href="#brand-identity"><strong>Brand</strong></a>
</p>

</div>

---

## At a Glance

Most MLBB tools split historical patch notes from live ranked stats. **MLBB Almanac** keeps both in the same row: every hero card shows its current win rate *alongside* the patch that last touched it, and every hero profile links live rates directly to its full buff/nerf timeline.

<table>
  <thead>
    <tr>
      <th align="left">Layer</th>
      <th align="left">Coverage</th>
      <th align="left">Cadence</th>
      <th align="left">Surface</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Then</strong> &nbsp;<code>archive/</code></td>
      <td><strong>87</strong> patch versions (<code>1.1.23.109.1</code> → <code>2.2.23</code>) · <strong>350</strong> hero changes · <strong>99</strong> item changes · <strong>133</strong> heroes · <strong>104</strong> items · <strong>13</strong> reference tables · <strong>5</strong> docs</td>
      <td>Daily <code>18:00 UTC</code></td>
      <td>Compiled static JSON + 78-endpoint FastAPI</td>
    </tr>
    <tr>
      <td><strong>Now</strong> &nbsp;<code>live/</code></td>
      <td><strong>133</strong> heroes with win / pick / ban rates, tier score, daily deltas &amp; snapshots</td>
      <td>Daily <code>02:00 UTC</code></td>
      <td>Cloudflare Worker (KV + Cron) + Pages + React</td>
    </tr>
  </tbody>
</table>

| Quick Link | URL |
|---|---|
| **Live Web App** | [mlbb-almanac.pages.dev](https://mlbb-almanac.pages.dev) |
| **Worker API &amp; KV** | [mlbb-data-workflow.mlvv.workers.dev](https://mlbb-data-workflow.mlvv.workers.dev) |
| **Archive API Docs** | 78 REST endpoints — run locally via `archive/API.md` |
| **Brand System** | [`docs/brand/identity.md`](docs/brand/identity.md) · [`docs/brand/board.html`](docs/brand/board.html) |

---

## The Routes

Navigation follows daily workflow priority: **Heroes first, Meta second**. Routing uses clean History API paths (no `#` hashes), and filter, sort, search, draft, loadout, and compare states live directly inside URL query parameters so every view is shareable.

### Live Meta

| Route | Purpose |
|---|---|
| `/` &nbsp;`/heroes` | **Hero Index** — Win/pick/ban rate, tier, delta, and latest patch tag. Uniform card grid or sortable table with compact rank, window, role, lane, and damage filters. |
| `/heroes/<slug>` | **Hero Profile** — Three tabs: **Overview** (KPIs, rank breakdown, skills), **Balance history** (semantic buff/nerf diff + `UNVERIFIED` flags), and **Patch vs meta** (timeline chart). |
| `/meta` | **Meta Snapshot** — Current patch strip, four headline KPIs, role win-rate bars with a `50%` baseline marker, rising/falling movers, latest balance changes, and esports schedule. |
| `/movers` | **Meta Movers** — Daily/7d/30d risers and fallers with a configurable delta threshold and summary counts. |

### Archive &amp; Database

| Route | Purpose |
|---|---|
| `/patches` | **Patch Index** — Latest patch pinned on top with all 87+ historical versions and change-type breakdowns. |
| `/patches/<version>` | **Patch Detail** — Per-hero, per-item, and system changes with semantic `Old → New` diffs (buff green, nerf red, rework/adjust gold) plus linked MLBB Hub articles. |
| `/patch-notes` | **Patch Notes** — External context articles from MLBB Hub mapped back to archive versions. |
| `/items` | **Item Catalogue** — All 104 items in cards or sortable table: gold cost, build-path chips, unique passives, and per-item patch history. |
| `/data` | **Dataset &amp; API Status** — Live crawl status, licenses, snapshot history, archive stats, 13 reference lookup tables, 5 documents, and grouped API catalogue. |

### Interactive Tools

| Route | Purpose |
|---|---|
| `/draft` | **5v5 Draft Simulator** — Competitive 20-step order (`Ban 1 → Pick 1 → Ban 2 → Pick 2`), numbered `P1–P5` picks &amp; `B1–B5` bans per team, composition warnings, and counter suggestions. |
| `/builder` | **6-Slot Build Calculator** — Hero, 6 items, battle spell &amp; emblem set with combined stat bars, visual **40% CDR cap meter**, gold breakdown, and unique-passive overlap warnings. |
| `/compare` | **Hero &amp; Patch Compare** — Dual-bar **Hero A (Cyan) vs Hero B (Gold)** comparison matrix with counter lookup, or **Patch Time-Machine** between any two versions. |

> **Server-Side Share Cards (`1200×630 PNG`)**
> Shareable routes expose real PNG previews at `/og/site`, `/heroes/<slug>/og`, `/draft/og`, `/builder/og`, and `/compare/og`. Meta tags (`og:*` / `twitter:*`) are injected server-side by Pages middleware so WhatsApp, Telegram, and Discord render crisp cards without running JavaScript.

---

## Architecture

```mermaid
flowchart LR
  subgraph Sources["Sources"]
    A["archive/*.csv<br/>(87 patches, 133 heroes, 104 items)"]
    B["MLBBDex Mirror<br/>(CC BY-SA 4.0)"]
    C["MLBB Hub & PandaScore"]
  end

  subgraph Pipeline["Build & Edge Pipeline"]
    D["live/tools/build_archive.py<br/>Static JSON compiler"]
    E["Cloudflare Worker<br/>KV + Daily Cron (02:00 UTC)"]
    F["packages/shared<br/>Tier maths & hero keys"]
  end

  subgraph Edge["Delivery"]
    G["Cloudflare Pages<br/>React 19 + Vite + OG Middleware"]
  end

  A --> D --> G
  B --> E
  C --> E
  F --> E
  F --> G
  E --> G
```

### Repository Layout

```text
archive/            Patch history, heroes, items, references (formerly mlbb-historical-database)
  api/              FastAPI service — 78 endpoints + static JSON mirror
  scripts/          update_data.py (daily updater), build_api_artifacts.py
  tests/            pytest suite
  *.csv             patch_index, hero_changes, item_changes, hero_master, items_master
  references/       13 static lookup tables
  images/           734 sourced images

live/               Worker + web client (formerly mlbb-data-workflow)
  web/              React 19 + TypeScript + Vite 7 + Tailwind v4
  worker/           Cloudflare Worker: KV storage, API, daily 02:00 UTC cron
  pages/            Pages Functions: /api/* proxy, /audio/*, server-side SEO & OG PNGs
  tools/            dev-server.mjs (mock API), build_archive.py (CSV → static JSON)
  tests/            smoke_test_v2.py (Playwright E2E), production_check.py (live probe)

packages/shared/    Shared tier formulas, types, and canonical hero-key logic
docs/               Brand identity, visual board, and architecture notes
```

---

## Daily Schedules

Three staggered UTC clocks run independently so issues are caught before readers see them:

| Clock | Time (UTC) | Responsibility |
|---|---|---|
| `auto-update` (GitHub Actions) | `18:00` daily | Re-scrapes archive datasets and commits `[auto-update]` |
| Cloudflare Worker Cron | `02:00` daily | Refreshes live hero stats in KV and records the daily snapshot |
| `QA Production` (GitHub Actions) | `03:00` daily | Probes both live URLs in headless Chromium one hour after refresh |

---

## Run Locally

```bash
# 1. Compile archive CSVs into static JSON for the web app
cd live && python3 tools/build_archive.py

# 2. Install dependencies and build the frontend
cd web && npm ci && npm run build

# 3. Serve the built site with the local mock Worker API (no Cloudflare account needed)
cd .. && node --experimental-strip-types --import ./worker/tests/register-ts.mjs \
  tools/dev-server.mjs 5178
```

---

## Verification

Every layer uses the test runner built for it:

```bash
# Web unit & DOM tests (vitest + jsdom — 133 checks)
cd live/web && npm test

# Shared packages & Pages Functions (vitest — root)
npm test

# Cloudflare Worker (node --test)
cd live/worker && npm test

# Archive Python test suite (pytest)
cd archive && python3 -m pytest tests/ -q

# End-to-end browser smoke test (Playwright + Chromium)
cd live && python3 tests/smoke_test_v2.py

# Live production probe
cd live && QA_BASE=https://mlbb-almanac.pages.dev python3 tests/production_check.py
```

### CI Workflows

| Workflow | Trigger | Purpose |
|---|---|---|
| `auto-update` | Daily `18:00 UTC` | Refresh archive datasets and push `[auto-update]` |
| `QA Site` | Every push | Worker, web, shared/pages tests, typecheck, build, and Playwright smoke test |
| `QA Production` | Daily `03:00 UTC` &amp; push | End-to-end checks against live Cloudflare URLs |
| `Deploy Pages` | Push to `main` | Deploy `live/` to Cloudflare Pages (Functions + assets) |
| `Deploy Worker + Site` | Push to `main` | Deploy `live/worker` to Cloudflare Workers |

**Repository secrets:** `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `PANDASCORE_API_TOKEN` (optional tournament feed), and `REFRESH_API_TOKEN` (guards `POST /api/refresh`; returns `503` if unset). Both Cloudflare deploy workflows share one concurrency group (`cloudflare-deploy`) to avoid API rate-limit collisions (`10429`).

---

## Brand Identity

<img src="docs/brand/assets/mark.svg" alt="Almanac 12-cell mark" width="28" align="left" />

The primary **origami `MLBB-A` wordmark** pairs gold (`#F3C65F` / `#D49B27` / `#B47B14`) and silver (`#F8FAFC` / `#E2E8F0` / `#CBD5E1` / `#94A3B8`) folded polygons. For small sizes (favicon, PWA icon, app tile), the **12-cell almanac table mark** keeps one bottom-right cell lit in electric cyan (`#00E5FF`) to represent *"the latest entry"*.

| Token | Hex | Role |
|---|---|---|
| Base | `#0B0F1A` | Primary background |
| Surface 1 / 2 | `#111726` / `#1A2236` | Cards, panels, table headers |
| Hairline | `#222C42` / `#2F3C57` | Structural borders &amp; dividers |
| Cyan | `#00E5FF` | Live data, active state, Hero A |
| Gold | `#F5C518` | Tier badges, patch tags, decisions, Hero B |
| Emerald / Coral | `#3DDC97` / `#FF5C6C` | Buff &amp; rising / Nerf &amp; falling |

Full specification: [`docs/brand/identity.md`](docs/brand/identity.md) · Interactive board: [`docs/brand/board.html`](docs/brand/board.html).

---

## Data, Honesty &amp; Disclaimer

- Live ranked metrics are sourced from the [MLBBDex mirror](https://github.com/achedon12/mlbb) (`CC BY-SA 4.0` via Mobile Legends Wiki).
- Every archive row links to its original source URL; values that could not be cross-verified are explicitly tagged `UNVERIFIED` rather than smoothed over.
- Missing upstream data is surfaced honestly (`Data unavailable`) instead of displaying placeholder numbers.
- **Not affiliated with Moonton.**

## Related Repositories

Both legacy repositories were consolidated into this monorepo and are now **archived (read-only)**:

- [`mlbb-data-workflow`](https://github.com/ryujin-hue/mlbb-data-workflow) → now `live/`
- [`mlbb-historical-database`](https://github.com/ryujin-hue/mlbb-historical-database) → now `archive/`

## License

- **Source code:** [MIT License](LICENSE)
- **Datasets &amp; documentation (`archive/`, `docs/`):** [CC BY-SA 4.0](LICENSE-DATA)
