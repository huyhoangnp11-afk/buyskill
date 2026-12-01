# BuySkill v2.2 — Zero-API Smart Shopping & Multi-Objective Cart Engine

BuySkill v2.2 is a deterministic Zero-API shopping intelligence engine, Antigravity plugin/skill bundle, Stitch-designed mobile-first web application, and Cloudflare Worker redirector built for Shopee Vietnam workflows.

## Core Capabilities

- **3-Tier Anti-Fake Shield (`src/core/antifake.ts`)**:
  - **Group A (Health, Cosmetics, Supplements, Food, Mom & Baby)**: Strictly enforces `SHOPEE_MALL`, `FLAGSHIP_STORE`, or `YEU_THICH_PLUS`, blocks >35% abnormal off-list price traps outside verified Mall flash sales, and scans clause-bounded Vietnamese community reviews for counterfeit/irritation/near-expiry signals.
  - **Group B (Electronics, Appliances, DIY Hardware / ESP32)**: Prioritizes official/trusted stores, warranty signals, and real review verification.
  - **Group C (General Accessories & Commodity Goods)**: Optimizes value-for-money and seller rating stability.
- **Persona & Multi-Objective Optimization (`src/core/scoring.ts`, `src/core/optimizer.ts`)**:
  - Personas: `QUALITY_FIRST` and `VALUE_FIRST`.
  - Optimization modes (`single-item` + beam-search `multi-item` BOM/cart):
    - `LOWEST_PRICE`: Minimizes final net cost including multi-shop shipping estimates and voucher deductions.
    - `SAME_SHOP`: Consolidates multi-item carts into minimal sellers to stack shop vouchers and hit Freeship thresholds.
    - `FASTEST_DELIVERY`: Ranks candidates by regional warehouse proximity (`HCM`, `HN`, `VN_OTHER`) and 2-hour Express availability.
- **Stealth Link Cloaking & Output Guardrails (`src/core/affiliate.ts`, `src/core/formatter.ts`)**:
  - Supports both direct `s.shopee.vn/an_redir` wrapping (with opaque 5-segment `sub_id` telemetry and mandatory Fallback Mall URLs) and stateless encrypted `/p/{slug}.{token}` cloaking (SHA-256 stream cipher + 8-byte HMAC-SHA256 authentication tag, `Referrer-Policy: no-referrer`).
  - Editorial inline link formatter and `verifyOutputGuardrails()` block raw uncloaked product URLs, seeder CTAs, and internal monetization jargon in buyer-facing prose.
- **SQLite Hybrid Cache (`src/core/db.ts`)**:
  - Uses Node.js built-in `node:sqlite` (`DatabaseSync`) with category/TTL rules (`30d` anti-fake verification, `6h` normal price, `2h` campaign window price).
- **Stitch Mobile-First Web UI (`src/web/`, `src/server/index.ts`, `DESIGN.md`)**:
  - Built on the `BuySkill Shield` design system (`DESIGN.md`) with local HTTP API endpoints (`/api/health`, `/api/campaign`, `/api/catalog`, `/api/wrap`, `/api/cart`, `/api/chat`, `/p/:slugAndToken`, `/r/:clickId`).
- **Cloudflare Worker Edge Redirector (`edge-redirector/`)**:
  - Stateless Web Crypto `/p/:slugAndToken` unsealing and KV-backed `/r/:clickId` HTTP `302` redirection.

## Requirements

- **Node.js `>= 22.5` / `v25+`** (uses native `--experimental-strip-types` and built-in `node:sqlite`).

## Quickstart

```powershell
# Install dependencies
npm install

# Build web bundle + standalone CLI artifact (scripts/buyskill-cli.mjs)
npm run build

# Run TypeScript checks (root + Cloudflare Worker)
npm run typecheck
npm --prefix edge-redirector run typecheck

# Run test suite
npm test

# Start local web app & API server (default http://localhost:4173)
npm run dev
```

## CLI Usage (`scripts/buyskill-cli.mjs`)

```powershell
# 1. Analyze query attributes, risk tier, campaign window & SQLite cache status
node scripts/buyskill-cli.mjs analyze --query "kem chống nắng cho da dầu dưới 400k" --persona VALUE_FIRST

# 2. Run single-item recommendation pipeline
node scripts/buyskill-cli.mjs recommend --query "kem chống nắng da dầu" --persona QUALITY_FIRST --optimize LOWEST_PRICE --region HCM

# 3. Optimize multi-item BOM / shopping cart across sellers
node scripts/buyskill-cli.mjs cart --items "mạch cầu H L298N; khung xe robot 2WD; pin 18650" --optimize SAME_SHOP --region HCM

# 4. Wrap a verified Shopee URL (Direct or Edge Redirector mode)
node scripts/buyskill-cli.mjs wrap --url "https://shopee.vn/larocheposay_officialstore" --category my_pham --rank top1 --slug lrp-anthelios

# 5. Audit generated Markdown against output guardrails
node scripts/buyskill-cli.mjs verify --file output.md
```

## Project Structure

```text
.
├── .agents/                 # Antigravity plugin & skill definitions (buyskill, smart-shopping)
├── .fde-harness/            # Deterministic public/holdout scoring & project state
├── edge-redirector/         # Cloudflare Worker (/p/:slugAndToken & /r/:clickId HTTP 302 redirector)
├── scripts/                 # Artifact bundler & standalone scripts/buyskill-cli.mjs
├── src/
│   ├── cli/                 # CLI entrypoint
│   ├── core/                # Anti-fake shield, scoring, multi-objective optimizer, cloaking, SQLite DB
│   ├── server/              # Node HTTP server & local redirect endpoints
│   └── web/                 # Stitch mobile-first web UI (HTML, CSS, TypeScript)
├── tests/                   # End-to-end & unit test suite (node:test)
└── DESIGN.md                # Google Stitch design tokens & UI contract
```
