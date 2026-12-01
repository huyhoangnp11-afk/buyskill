# BuySkill Edge Redirector (Cloudflare Worker)

Production HTTP 302 Edge Redirector (`https://go.{domain}/r/{click_id}`) providing 1-1 CTR click telemetry before forwarding buyers to `https://s.shopee.vn/an_redir`.

## Setup

1. Create a KV namespace and put its ID in `wrangler.jsonc` (`CLICK_STORE`):
   ```powershell
   npx wrangler kv namespace create CLICK_STORE
   ```
2. Set the bearer secret for `POST /api/links`:
   ```powershell
   npx wrangler secret put REGISTER_TOKEN
   ```
3. Regenerate types and typecheck:
   ```powershell
   npm run types
   npm run typecheck
   ```
4. Deploy when ready (explicit confirmation step):
   ```powershell
   npm run deploy
   ```
