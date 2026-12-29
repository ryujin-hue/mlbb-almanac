<div align="center">

<a href="https://mlbb-almanac.pages.dev">
  <img src="docs/brand/assets/readme-hero.svg" alt="MLBB Almanac — Patch Archive · Live Meta · 2016–2026" width="100%" />
</a>

<br />

<p>
  <strong>Ten years of balance patches. Today's ranked meta. One table.</strong>
</p>

<p>
  <a href="https://mlbb-almanac.pages.dev"><img src="https://img.shields.io/badge/LIVE-mlbb--almanac.pages.dev-E5B94B?style=flat-square&labelColor=080A0F" alt="Live Site" /></a>
  <a href="https://mlbb-data-workflow.mlvv.workers.dev"><img src="https://img.shields.io/badge/API-Cloudflare%20Worker-F4F1EA?style=flat-square&labelColor=080A0F" alt="Worker API" /></a>
  <a href="https://github.com/ryujin-hue/mlbb-almanac/actions"><img src="https://img.shields.io/github/actions/workflow/status/ryujin-hue/mlbb-almanac/qa-site.yml?style=flat-square&label=QA&labelColor=080A0F&color=E5B94B" alt="QA Status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/CODE-MIT-9B968B?style=flat-square&labelColor=080A0F" alt="MIT License" /></a>
  <a href="LICENSE-DATA"><img src="https://img.shields.io/badge/DATA-CC%20BY--SA%204.0-B68324?style=flat-square&labelColor=080A0F" alt="CC BY-SA 4.0" /></a>
</p>

<p>
  <a href="#highlights">Highlights</a> &nbsp;·&nbsp;
  <a href="#routes">Routes</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#quick-start">Quick Start</a> &nbsp;·&nbsp;
  <a href="#brand">Brand</a>
</p>

</div>

---

Most Mobile Legends references split historical patch notes from live ranked stats. **MLBB Almanac** keeps both in the same row: every hero carries its current win rate beside the patch that last touched it, and every balance diff links directly to the meta curve that followed.

| Layer | Dataset | Refresh | Runtime |
|---|---|---|---|
| **Archive** &nbsp;`archive/` | **89** patches (`1.1.23.109.1` → `2.2.38a`) · **351** hero diffs · **99** item diffs · **134** heroes · **104** items · **13** lookup tables · **735** images | `18:00 UTC` daily | Static JSON + 78-endpoint FastAPI |
| **Live** &nbsp;`live/` | **134** heroes with win / pick / ban rates, tier score, deltas & daily snapshots | `02:00 UTC` daily | Cloudflare Worker (KV) + Pages + React 19 |

---

## Highlights

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Live Meta &amp; Movers</strong><br />
      Sortable hero index, 50%-baseline role win-rate bars, daily/7d/30d movers, and live esports schedule from one edge-cached feed.
    </td>
    <td width="50%" valign="top">
      <strong>Semantic Patch Archive</strong><br />
      Clean <code>Old → New</code> diffs tagged by type (buff, nerf, adjust, rework), cross-linked to MLBB Hub articles and source URLs.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>5v5 Draft &amp; 6-Slot Builder</strong><br />
      Competitive 20-step ban/pick draft simulator with composition alerts, plus a 6-slot item calculator tracking the 40% CDR cap and unique passives.
    </td>
    <td width="50%" valign="top">
      <strong>Server-Side Share Cards</strong><br />
      Edge-rendered <code>1200×630</code> OpenGraph PNGs on <code>/heroes/&lt;slug&gt;/og</code>, <code>/draft/og</code>, <code>/builder/og</code>, and <code>/compare/og</code> for instant previews.
    </td>
  </tr>
</table>

---

## Routes

Clean History API routing with URL query state — every filter, draft board, build, and comparison is directly shareable.

| Group | Route | Purpose |
|---|---|---|
| **Live** | `/` · `/heroes` | Hero index — card grid & sortable table with rank, window, role, lane, and damage filters |
| | `/heroes/<slug>` | Hero profile — **Overview**, **Balance history**, and **Patch vs meta** timeline chart |
| | `/meta` · `/movers` | Patch strip, headline KPIs, role win rates, tournament panel & delta movers |
| **Archive** | `/patches` · `/patches/<version>` | Full patch index with per-hero, per-item & system `Old → New` diffs |
| | `/patch-notes` · `/items` · `/data` | Linked MLBB Hub notes, 104-item catalogue & dataset health/source explorer |
| **Tools** | `/draft` | 5v5 competitive draft simulator (`P1–P5` picks, `B1–B5` bans, counter hints) |
| | `/builder` | 6-slot loadout builder with combined stat bars, CDR cap meter & passive checks |
| | `/compare` | Dual-hero comparison matrix and two-version Patch Time-Machine |

---

## Architecture

```mermaid
flowchart LR
  A["archive/*.csv<br/>89 patches · 134 heroes"] --> B["build_archive.py<br/>Static JSON"]
  C["MLBBDex · MLBB Hub<br/>PandaScore"] --> D["Cloudflare Worker<br/>KV + 02:00 UTC Cron"]
  E["packages/shared<br/>Tier maths & keys"] --> D
  E --> F["Cloudflare Pages<br/>React 19 + OG Middleware"]
  B --> F
  D --> F
```

```text
archive/            Historical CSVs, 13 reference tables, 735 images, FastAPI (78 endpoints)
live/web/           React 19 + TypeScript + Vite 7 + Tailwind v4 frontend
live/worker/        Cloudflare Worker — KV snapshots, REST API, daily 02:00 UTC cron
live/pages/         Pages Functions — /api/* proxy, SEO injection, server-side OG PNGs
live/tools/         Local mock API server & CSV → JSON archive compiler
packages/shared/    Shared TypeScript types, tier formulas & canonical hero keys
docs/brand/         Visual identity, board, and vector logo assets
```

### Daily Clocks (UTC)

| Time | Runner | Action |
|---|---|---|
| `18:00` | GitHub Actions (`auto-update`) | Scrapes archive updates and commits `[auto-update]` |
| `02:00` | Cloudflare Worker Cron | Refreshes live hero stats in KV and saves snapshot |
| `03:00` | GitHub Actions (`QA Production`) | Probes live production endpoints in headless Chromium |

---

## Quick Start

```bash
# 1. Compile archive CSVs into static JSON
cd live && python3 tools/build_archive.py

# 2. Install & build the web client
cd web && npm ci && npm run build

# 3. Serve locally with the mock Worker API (no Cloudflare account required)
cd .. && node --experimental-strip-types --import ./worker/tests/register-ts.mjs \
  tools/dev-server.mjs 5178
```

### Verification

```bash
cd live/web && npm test          # Web unit & DOM suite (vitest — 133 tests)
npm test                         # Shared packages & Pages Functions (vitest)
cd live/worker && npm test       # Worker API tests (node --test)
cd archive && python3 -m pytest  # Archive dataset tests (pytest)
cd live && python3 tests/smoke_test_v2.py  # Playwright end-to-end smoke test
```

> **CI & Secrets:** `QA Site` runs on every push; `Deploy Pages` and `Deploy Worker + Site` share the `cloudflare-deploy` concurrency group. Required secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, optional `PANDASCORE_API_TOKEN` & `REFRESH_API_TOKEN`.

---

## Brand

The **Shield-Codex `A`** emblem pairs an architectural bevelled crest with a faceted geometric `A`, split at the spine like an open almanac and pinned by a centered diamond keystone. Rendered in **Gold & Obsidian** across all README, web header, favicon, and PWA surfaces.

<div align="center">

| Primary Lockup | Dark Mark | Light Mark | Monochrome |
|:---:|:---:|:---:|:---:|
| <img src="docs/brand/assets/mlbb-a.svg" alt="MLBB Almanac Lockup" height="44" /> | <img src="docs/brand/assets/mark.svg" alt="Gold Shield-Codex Mark" width="36" /> | <img src="docs/brand/assets/mark-light.svg" alt="Light Shield-Codex Mark" width="36" /> | <img src="docs/brand/assets/mark-mono.svg" alt="Monochrome Shield-Codex Mark" width="36" /> |

</div>

| Token | Hex | Role |
|---|---|---|
| **Obsidian** | `#080A0F` | Primary canvas & badge ground |
| **Gold Highlight** | `#FCE59C` | Specular crest facet & apex diamond |
| **Gold Primary** | `#E5B94B` | Emblem body, rules & `ALMANAC` wordmark |
| **Gold Deep** | `#B68324` / `#7C5614` | Shaded bevel facets & contrast accents |
| **Ivory** | `#F4F1EA` | Primary `MLBB` display wordmark |

---

## Data Integrity & License

- Ranked metrics originate from the [MLBBDex mirror](https://github.com/achedon12/mlbb) (`CC BY-SA 4.0`, via Mobile Legends Wiki).
- Archive entries cite their original source URLs; unverifiable rows carry an explicit `UNVERIFIED` tag, and missing feeds render `Data unavailable` instead of placeholder figures.
- Legacy single-purpose repositories ([`mlbb-data-workflow`](https://github.com/ryujin-hue/mlbb-data-workflow) → `live/`, [`mlbb-historical-database`](https://github.com/ryujin-hue/mlbb-historical-database) → `archive/`) are archived read-only.
- **Not affiliated with Moonton.**

**Code:** [MIT License](LICENSE) &nbsp;·&nbsp; **Datasets & Docs:** [CC BY-SA 4.0](LICENSE-DATA)
