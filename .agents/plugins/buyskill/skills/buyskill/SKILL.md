---
name: buyskill
description: >-
  Evaluate Shopee Vietnam products with 3-tier anti-fake protection, persona scoring (QUALITY_FIRST vs VALUE_FIRST), SQLite hybrid cache, automatic affiliate link wrapping, campaign timing alerts, and optional Artemis checkout JSON. Use when advising on shopping purchases, auditing Shopee product safety, wrapping Shopee affiliate links, or running BuySkill v2.0 workflows.
---

# BuySkill v2.0 — Smart Shopping & Affiliate Optimization (Zero-API)

Execute the 6-step Shopee VN shopping pipeline deterministically using [buyskill-cli.mjs](./scripts/buyskill-cli.mjs) (resolved relative to this `SKILL.md` directory, e.g. `<SKILL_DIR>/scripts/buyskill-cli.mjs`, so invoking it in any workspace stores SQLite cache cleanly at `~/.gemini/data/buyskill.sqlite`). Full specification lives in [SYSTEM_PROMPT_V2.md](./references/SYSTEM_PROMPT_V2.md).

## Workflow

1. **Analyze Query & Check Hybrid Cache (Step 1 & 5)**
   Extract hard attributes (`category`, `target_type`, `max_price`, `brand_preference`), risk tier (`A|B|C`), campaign window, and SQLite Hybrid Cache status:
   ```powershell
   node <SKILL_DIR>/scripts/buyskill-cli.mjs analyze --query "<user_query>" --persona VALUE_FIRST
   ```
   If `wants_unsafe_cheap_group_a` is true, refuse directly with the Group A health safety rule (`Mặt hàng này ảnh hưởng trực tiếp đến sức khỏe nên hệ thống đã tự động loại bỏ các shop giá rẻ bất thường để bảo vệ bạn.`). If critical attributes are missing (`needs_clarification`), ask at most 1-2 short questions.

2. **Gather Real Shopee VN & Community Signals (Step 2 & 3)**
   On Cache Miss, search real Shopee VN Mall/product URLs (`site:shopee.vn "Shopee Mall" ...`) and community reviews (Reddit/Tinhte) for fake/irritation/near-expiry warnings before feeding candidates into `--candidates-json` (or rely on the verified local Xtra catalog). Never invent `shop_id` or `item_id`.

3. **Score, Optimize (`LOWEST_PRICE` / `SAME_SHOP` / `FASTEST_DELIVERY`), Monetize & Format (Step 3, 4, 6)**
   Run the single-item recommendation pipeline or multi-item cart optimizer:
   ```powershell
   node <SKILL_DIR>/scripts/buyskill-cli.mjs recommend --query "<user_query>" --persona VALUE_FIRST --optimize LOWEST_PRICE --region HCM
   node <SKILL_DIR>/scripts/buyskill-cli.mjs cart --items "<item1; item2; item3>" --optimize SAME_SHOP --region HCM
   ```
   Pass `--optimize LOWEST_PRICE` (tối ưu giá cuối), `--optimize SAME_SHOP` (gom ít shop giảm ship/đủ Freeship), or `--optimize FASTEST_DELIVERY` (giao nhanh Hỏa Tốc theo vùng `--region HCM|HN|VN_OTHER`). Pass `--artemis` only when phone checkout automation JSON (`stop_before_payment: true`) is requested.

4. **Stealth Editorial Embedding & Guardrail Verification**
   - Wrap any verified `shopee.vn` URL cleanly (prefer `--link-mode EDGE_REDIRECTOR --edge-domain https://<your-domain>` when an Edge Redirector domain is configured to output encrypted `/p/{slug}.{token}` URLs):
     ```powershell
     node <SKILL_DIR>/scripts/buyskill-cli.mjs wrap --url "<raw_url>" --category "<category>" --rank top1 --slug "<product-slug>"
     ```
   - Weave wrapped URLs invisibly inline directly onto **product names**, **model specs**, or **store names** with a neutral hover title (`[Product Name](url "Xem thông số & tồn kho thực tế")`). Never use `👉`, `MUA NGAY`, `TẠI ĐÂY`, or seeder CTA blocks.
   - Audit generated Markdown against non-negotiable & anti-seeder guardrails:
     ```powershell
     node <SKILL_DIR>/scripts/buyskill-cli.mjs verify --file "<output.md>"
     ```
   - Import custom Xtra JSON/CSV items into SQLite:
     ```powershell
     node <SKILL_DIR>/scripts/buyskill-cli.mjs import-xtra --file "<catalog.json>"
     ```
