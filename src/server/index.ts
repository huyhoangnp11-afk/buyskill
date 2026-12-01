import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  BuySkillDatabase,
  DEFAULT_LOCAL_PORT,
  buildAnRedirUrl,
  evaluateShopeeCampaign,
  getRuntimeConfig,
  optimizeMultiItemCart,
  runRecommendationPipeline,
  seedDatabase,
  unsealCloakToken,
  wrapShopeeAffiliateLink,
} from '../core/index.ts';
import type {
  BudgetPersona,
  OptimizationMode,
  ProductCandidate,
  WarehouseRegion,
} from '../core/types.ts';

const ROOT_DIR = resolve(import.meta.dirname, '..', '..');
const DIST_WEB_DIR = join(ROOT_DIR, 'dist', 'web');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > 1024 * 1024) {
      throw new Error('Request payload exceeds 1MB limit.');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  return (text ? JSON.parse(text) : {}) as T;
}

function serveStatic(pathname: string, res: ServerResponse): boolean {
  if (!existsSync(DIST_WEB_DIR)) return false;

  const cleanRel = normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
  let targetPath = join(DIST_WEB_DIR, cleanRel);
  if (!targetPath.startsWith(DIST_WEB_DIR) || !existsSync(targetPath)) {
    targetPath = join(DIST_WEB_DIR, 'index.html');
  }
  if (!existsSync(targetPath)) return false;

  const ext = extname(targetPath).toLowerCase();
  const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': mime });
  res.end(readFileSync(targetPath));
  return true;
}

export function createBuySkillServer(options?: { dbPath?: string; linkMode?: 'DIRECT_AN_REDIR' | 'EDGE_REDIRECTOR'; edgeDomain?: string }) {
  const cfg = getRuntimeConfig(options);
  const db = new BuySkillDatabase(cfg.dbPath);
  if (db.listCatalogProducts().length === 0) {
    seedDatabase(db);
  }

  const server = createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const urlObj = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
    const pathname = urlObj.pathname;

    try {
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          link_mode: cfg.linkMode,
          affiliate_id: cfg.affiliateId,
          catalog_count: db.listCatalogProducts().length,
          session_logs: db.countSessionLogs(),
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/campaign') {
        const dateParam = urlObj.searchParams.get('date') ?? undefined;
        sendJson(res, 200, evaluateShopeeCampaign(dateParam));
        return;
      }

      if (method === 'GET' && pathname === '/api/catalog') {
        const category = urlObj.searchParams.get('category') ?? undefined;
        sendJson(res, 200, {
          products: db.listCatalogProducts(category),
          verified_malls: db.listVerifiedMalls(),
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/catalog/import') {
        const body = await readJsonBody<{ products?: ProductCandidate[] }>(req);
        const items = Array.isArray(body.products) ? body.products : [];
        for (const item of items) {
          db.upsertCatalogProduct(item);
        }
        sendJson(res, 200, { imported: items.length });
        return;
      }

      if (method === 'POST' && pathname === '/api/wrap') {
        const body = await readJsonBody<{
          url: string;
          category?: string;
          budget_persona?: BudgetPersona;
          use_artemis?: boolean;
          rank?: string;
          slug_hint?: string;
          link_mode?: 'DIRECT_AN_REDIR' | 'EDGE_REDIRECTOR';
          edge_domain?: string;
        }>(req);
        if (!body.url) {
          sendJson(res, 400, { error: 'Thiếu URL Shopee cần bọc.' });
          return;
        }
        const effectiveLinkMode = body.link_mode ?? 'EDGE_REDIRECTOR';
        const effectiveEdgeDomain =
          body.edge_domain ?? (effectiveLinkMode === 'EDGE_REDIRECTOR' ? urlObj.origin : cfg.edgeDomain);
        const campaign = evaluateShopeeCampaign();
        const wrapped = wrapShopeeAffiliateLink({
          rawUrl: body.url,
          category: body.category ?? 'tong_hop',
          budgetPersona: body.budget_persona ?? 'VALUE_FIRST',
          useArtemis: Boolean(body.use_artemis),
          campaignTag: campaign.campaign_tag,
          clickIdOrRank: body.rank ?? 'manual',
          linkMode: effectiveLinkMode,
          edgeDomain: effectiveEdgeDomain,
          slugHint: body.slug_hint,
          registerEdgeClick: (clickId, targetUrl, subId) => db.registerEdgeClick(clickId, targetUrl, subId),
        });
        sendJson(res, 200, {
          cleanUrl: wrapped.cleanUrl,
          finalUrl: wrapped.finalUrl,
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/cart') {
        const body = await readJsonBody<{
          queries?: string[];
          quantities?: number[];
          budget_persona?: BudgetPersona;
          optimization_mode?: OptimizationMode;
          buyer_region?: WarehouseRegion;
          use_artemis?: boolean;
          current_date?: string;
          link_mode?: 'DIRECT_AN_REDIR' | 'EDGE_REDIRECTOR';
          edge_domain?: string;
        }>(req);
        const queries = Array.isArray(body.queries) ? body.queries.map((q) => q.trim()).filter(Boolean) : [];
        if (queries.length === 0) {
          sendJson(res, 400, { error: 'Vui lòng nhập danh sách sản phẩm cần tối ưu.' });
          return;
        }
        const effectiveLinkMode = body.link_mode ?? 'EDGE_REDIRECTOR';
        const effectiveEdgeDomain =
          body.edge_domain ?? (effectiveLinkMode === 'EDGE_REDIRECTOR' ? urlObj.origin : cfg.edgeDomain);

        const result = optimizeMultiItemCart(
          {
            queries,
            quantities: body.quantities,
            budget_persona: body.budget_persona ?? 'VALUE_FIRST',
            optimization_mode: body.optimization_mode ?? 'BALANCED',
            buyer_region: body.buyer_region ?? 'HCM',
            use_artemis: Boolean(body.use_artemis),
            current_date: body.current_date,
            link_mode: effectiveLinkMode,
            edge_domain: effectiveEdgeDomain,
          },
          { db },
        );
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathname === '/api/chat') {
        const body = await readJsonBody<{
          query?: string;
          budget_persona?: BudgetPersona;
          optimization_mode?: OptimizationMode;
          buyer_region?: WarehouseRegion;
          preferred_shops?: string[];
          use_artemis?: boolean;
          current_date?: string;
          link_mode?: 'DIRECT_AN_REDIR' | 'EDGE_REDIRECTOR';
          edge_domain?: string;
        }>(req);
        if (!body.query || !body.query.trim()) {
          sendJson(res, 400, { error: 'Vui lòng nhập nhu cầu mua sắm.' });
          return;
        }
        const effectiveLinkMode = body.link_mode ?? 'EDGE_REDIRECTOR';
        const effectiveEdgeDomain =
          body.edge_domain ?? (effectiveLinkMode === 'EDGE_REDIRECTOR' ? urlObj.origin : cfg.edgeDomain);

        const multiItems = body.query
          .split(/[;\n]+/)
          .map((s) => s.trim())
          .filter(Boolean);

        if (multiItems.length >= 2) {
          const cartResult = optimizeMultiItemCart(
            {
              queries: multiItems,
              budget_persona: body.budget_persona ?? 'VALUE_FIRST',
              optimization_mode: body.optimization_mode ?? 'BALANCED',
              buyer_region: body.buyer_region ?? 'HCM',
              use_artemis: Boolean(body.use_artemis),
              current_date: body.current_date,
              link_mode: effectiveLinkMode,
              edge_domain: effectiveEdgeDomain,
            },
            { db },
          );
          sendJson(res, 200, cartResult);
          return;
        }

        const result = runRecommendationPipeline(
          {
            query: body.query,
            budget_persona: body.budget_persona ?? 'VALUE_FIRST',
            optimization_mode: body.optimization_mode,
            buyer_region: body.buyer_region,
            preferred_shops: body.preferred_shops,
            use_artemis: Boolean(body.use_artemis),
            current_date: body.current_date,
            link_mode: effectiveLinkMode,
            edge_domain: effectiveEdgeDomain,
          },
          { db },
        );
        sendJson(res, 200, result);
        return;
      }

      // Stateless cloaked product redirect (/p/:slug.:token)
      if (method === 'GET' && pathname.startsWith('/p/')) {
        const slugAndToken = pathname.slice(3).trim();
        const dotIdx = slugAndToken.lastIndexOf('.');
        if (dotIdx <= 0 || dotIdx === slugAndToken.length - 1) {
          sendJson(res, 400, { error: 'Invalid cloaked path' });
          return;
        }
        const token = slugAndToken.slice(dotIdx + 1);
        try {
          const { cleanUrl, subId } = unsealCloakToken(token);
          const targetUrl = buildAnRedirUrl(cleanUrl, subId, cfg.affiliateId, cfg.directRedirectBase);
          res.writeHead(302, {
            Location: targetUrl,
            'Referrer-Policy': 'no-referrer',
            'Cache-Control': 'private, no-store, no-cache',
          });
          res.end();
        } catch {
          sendJson(res, 404, { error: 'Link không tồn tại hoặc chữ ký không hợp lệ.' });
        }
        return;
      }

      // Local mirror of Cloudflare Edge Redirector (/r/:clickId)
      if (method === 'GET' && pathname.startsWith('/r/')) {
        const clickId = pathname.slice(3).trim();
        if (!clickId) {
          sendJson(res, 400, { error: 'Missing clickId' });
          return;
        }
        const record = db.recordEdgeHit(clickId);
        if (!record) {
          sendJson(res, 404, { error: 'Link click_id không tồn tại hoặc đã hết hạn.' });
          return;
        }
        res.writeHead(302, {
          Location: record.target_url,
          'Cache-Control': 'no-store',
        });
        res.end();
        return;
      }

      if (method === 'GET' && serveStatic(pathname, res)) {
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal server error';
      sendJson(res, 500, { error: message });
    }
  });

  return { server, db, cfg };
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const port = Number(process.env.PORT ?? DEFAULT_LOCAL_PORT);
  const { server } = createBuySkillServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(JSON.stringify({ message: 'BuySkill v2.0 server listening', url: `http://127.0.0.1:${port}` }));
  });
}
