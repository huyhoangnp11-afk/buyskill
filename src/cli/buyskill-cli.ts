import { readFileSync } from 'node:fs';
import {
  BuySkillDatabase,
  evaluateShopeeCampaign,
  extractStructuredQuery,
  getRuntimeConfig,
  optimizeMultiItemCart,
  runRecommendationPipeline,
  seedDatabase,
  verifyOutputGuardrails,
  wrapShopeeAffiliateLink,
} from '../core/index.ts';
import type {
  BudgetPersona,
  LinkMode,
  OptimizationMode,
  ProductCandidate,
  WarehouseRegion,
} from '../core/types.ts';

interface ParsedArgs {
  command: string;
  flags: Record<string, string | boolean>;
}

function parseCliArgs(argv: string[]): ParsedArgs {
  const [command = 'help', ...rest] = argv;
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = rest[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    }
  }
  return { command, flags };
}

function parseCsvCatalog(raw: string): ProductCandidate[] {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim());
  const now = Date.now();
  return lines.slice(1).map((line, idx) => {
    const cols = line.split(',').map((c) => c.trim());
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = cols[i] ?? '';
    });
    const currentPrice = Number(row.current_price || 250000);
    const listPrice = Number(row.official_list_price || currentPrice * 1.2);
    return {
      id: row.id || `imported_csv_${idx + 1}`,
      name: row.name || 'Sản phẩm Shopee Mall',
      category: row.category || 'tong_hop',
      target_types: (row.target_types || 'pho_thong').split('|').filter(Boolean),
      brand: row.brand || 'other',
      shop_name: row.shop_name || 'Shopee Mall Chính Hãng',
      shop_username: row.shop_username || 'shopee',
      shop_id: row.shop_id || null,
      item_id: row.item_id || null,
      product_url: row.product_url,
      fallback_mall_url: row.fallback_mall_url || row.product_url,
      shop_tier: (row.shop_tier as ProductCandidate['shop_tier']) || 'SHOPEE_MALL',
      rating: Number(row.rating || 4.8),
      sold_count: Number(row.sold_count || 500),
      current_price: currentPrice,
      official_list_price: listPrice,
      is_official_mall_flash_sale: row.is_official_mall_flash_sale === 'true',
      has_community_red_flag: row.has_community_red_flag === 'true',
      community_notes: row.community_notes || '',
      has_xtra: row.has_xtra !== 'false',
      has_video_voucher: row.has_video_voucher === 'true',
      voucher_tip: row.voucher_tip || 'Lấy mã Freeship Xtra & Shopee Video tại trang sản phẩm.',
      pros: [
        row.pro_1 || 'Đúng tiêu chuẩn an toàn và nguồn gốc gian hàng.',
        row.pro_2 || 'Đánh giá ổn định từ người mua thực tế.',
      ],
      cons: row.cons || 'Cần kiểm tra kỹ phân loại dung tích/màu sắc trước khi đặt.',
      anti_fake_verified_at: now,
      price_updated_at: now,
      metrics: {
        Q_brand: Number(row.q_brand || 88),
        R_real: Number(row.r_real || 90),
        S_service: Number(row.s_service || 90),
        P_value: Number(row.p_value || 88),
        P_eff: Number(row.p_eff || 88),
        V_promo: Number(row.v_promo || 90),
      },
    };
  });
}

function parseOptimizationMode(val: string | boolean | undefined): OptimizationMode {
  if (val === 'LOWEST_PRICE' || val === 'SAME_SHOP' || val === 'FASTEST_DELIVERY') {
    return val;
  }
  return 'BALANCED';
}

function parseBuyerRegion(val: string | boolean | undefined): WarehouseRegion {
  if (val === 'HN' || val === 'HCM' || val === 'VN_OTHER' || val === 'OVERSEAS') {
    return val;
  }
  return 'HCM';
}

function printUsage(): void {
  console.log(`BuySkill v2.2 Zero-API CLI
Usage:
  buyskill-cli analyze --query "<text>" [--persona VALUE_FIRST|QUALITY_FIRST] [--date <ISO>]
  buyskill-cli recommend --query "<text>" [--persona VALUE_FIRST|QUALITY_FIRST] [--optimize BALANCED|LOWEST_PRICE|SAME_SHOP|FASTEST_DELIVERY] [--region HCM|HN|VN_OTHER] [--preferred-shop <username>] [--artemis] [--candidates-json <path>] [--date <ISO>] [--json]
  buyskill-cli cart --items "<item1; item2; ...>" [--quantities "1;2;1"] [--optimize LOWEST_PRICE|SAME_SHOP|FASTEST_DELIVERY|BALANCED] [--region HCM|HN|VN_OTHER] [--persona VALUE_FIRST|QUALITY_FIRST] [--json]
  buyskill-cli wrap --url "<shopee_url>" --category "<cat>" [--persona VALUE_FIRST|QUALITY_FIRST] [--rank top1] [--slug "<slug>"] [--artemis] [--date <ISO>]
  buyskill-cli import-xtra --file "<path.json|csv>" [--db <path>]
  buyskill-cli verify --file "<markdown_file>" [--artemis] [--link-mode DIRECT_AN_REDIR|EDGE_REDIRECTOR] [--edge-domain <url>]
`);
}

function main(): void {
  const { command, flags } = parseCliArgs(process.argv.slice(2));
  const cfg = getRuntimeConfig({
    dbPath: typeof flags.db === 'string' ? flags.db : undefined,
    linkMode: flags['link-mode'] === 'EDGE_REDIRECTOR' ? 'EDGE_REDIRECTOR' : undefined,
    edgeDomain: typeof flags['edge-domain'] === 'string' ? flags['edge-domain'] : undefined,
  });

  if (command === 'help' || flags.help) {
    printUsage();
    return;
  }

  if (command === 'analyze') {
    const query = String(flags.query || '');
    if (!query) {
      console.error('Missing --query');
      process.exit(1);
    }
    const persona = (flags.persona === 'QUALITY_FIRST' ? 'QUALITY_FIRST' : 'VALUE_FIRST') as BudgetPersona;
    const dateInput = typeof flags.date === 'string' ? flags.date : undefined;
    const campaign = evaluateShopeeCampaign(dateInput);
    const structured = extractStructuredQuery(query);
    const db = new BuySkillDatabase(cfg.dbPath);
    if (db.listCatalogProducts().length === 0) seedDatabase(db);
    const cache = db.queryProductDb(structured, persona, Date.now(), campaign.is_major_sale_window);
    db.close();
    console.log(JSON.stringify({ structured, persona, campaign, cache: { hit: cache.hit, reason: cache.reason, similarity: cache.similarity } }, null, 2));
    return;
  }

  if (command === 'recommend') {
    const query = String(flags.query || '');
    if (!query) {
      console.error('Missing --query');
      process.exit(1);
    }
    const persona = (flags.persona === 'QUALITY_FIRST' ? 'QUALITY_FIRST' : 'VALUE_FIRST') as BudgetPersona;
    const optimizationMode = parseOptimizationMode(flags.optimize);
    const buyerRegion = parseBuyerRegion(flags.region);
    const preferredShops =
      typeof flags['preferred-shop'] === 'string'
        ? flags['preferred-shop'].split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
    const useArtemis = Boolean(flags.artemis);
    const dateInput = typeof flags.date === 'string' ? flags.date : undefined;

    let candidates: ProductCandidate[] | undefined;
    if (typeof flags['candidates-json'] === 'string') {
      candidates = JSON.parse(readFileSync(flags['candidates-json'], 'utf8')) as ProductCandidate[];
    }

    const db = new BuySkillDatabase(cfg.dbPath);
    const result = runRecommendationPipeline(
      {
        query,
        budget_persona: persona,
        optimization_mode: optimizationMode,
        buyer_region: buyerRegion,
        preferred_shops: preferredShops,
        use_artemis: useArtemis,
        current_date: dateInput,
        link_mode: cfg.linkMode,
        edge_domain: cfg.edgeDomain,
        candidates,
      },
      { db },
    );
    db.close();

    if (flags.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(result.markdown);
    }
    if (!result.guardrail_report.passed) {
      console.error('Guardrail violations:', result.guardrail_report.violations);
      process.exit(2);
    }
    return;
  }

  if (command === 'cart') {
    const rawItems = String(flags.items || '');
    const queries = rawItems
      .split(/[;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (queries.length === 0) {
      console.error('Missing --items "<item1; item2; ...>"');
      process.exit(1);
    }
    const quantities =
      typeof flags.quantities === 'string'
        ? flags.quantities.split(/[;,\s]+/).map((n) => Math.max(1, parseInt(n, 10) || 1))
        : undefined;
    const persona = (flags.persona === 'QUALITY_FIRST' ? 'QUALITY_FIRST' : 'VALUE_FIRST') as BudgetPersona;
    const optimizationMode = parseOptimizationMode(flags.optimize);
    const buyerRegion = parseBuyerRegion(flags.region);
    const dateInput = typeof flags.date === 'string' ? flags.date : undefined;

    const db = new BuySkillDatabase(cfg.dbPath);
    const result = optimizeMultiItemCart(
      {
        queries,
        quantities,
        budget_persona: persona,
        optimization_mode: optimizationMode,
        buyer_region: buyerRegion,
        use_artemis: Boolean(flags.artemis),
        current_date: dateInput,
        link_mode: cfg.linkMode,
        edge_domain: cfg.edgeDomain,
      },
      { db },
    );
    db.close();

    if (flags.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(result.markdown);
    }
    if (!result.guardrail_report.passed) {
      console.error('Guardrail violations:', result.guardrail_report.violations);
      process.exit(2);
    }
    return;
  }

  if (command === 'wrap') {
    const rawUrl = String(flags.url || '');
    if (!rawUrl) {
      console.error('Missing --url');
      process.exit(1);
    }
    const category = String(flags.category || 'tong_hop');
    const persona = (flags.persona === 'QUALITY_FIRST' ? 'QUALITY_FIRST' : 'VALUE_FIRST') as BudgetPersona;
    const useArtemis = Boolean(flags.artemis);
    const rank = typeof flags.rank === 'string' ? flags.rank : 'top1';
    const slugHint = typeof flags.slug === 'string' ? flags.slug : undefined;
    const campaign = evaluateShopeeCampaign(typeof flags.date === 'string' ? flags.date : undefined);

    const wrapped = wrapShopeeAffiliateLink({
      rawUrl,
      category,
      budgetPersona: persona,
      useArtemis,
      campaignTag: campaign.campaign_tag,
      clickIdOrRank: rank,
      linkMode: cfg.linkMode,
      edgeDomain: cfg.edgeDomain,
      slugHint,
    });
    console.log(JSON.stringify(wrapped, null, 2));
    return;
  }

  if (command === 'import-xtra') {
    const filePath = String(flags.file || '');
    if (!filePath) {
      console.error('Missing --file');
      process.exit(1);
    }
    const raw = readFileSync(filePath, 'utf8');
    const items = filePath.toLowerCase().endsWith('.csv')
      ? parseCsvCatalog(raw)
      : (JSON.parse(raw) as ProductCandidate[]);
    const db = new BuySkillDatabase(cfg.dbPath);
    let imported = 0;
    for (const item of items) {
      db.upsertCatalogProduct(item);
      imported += 1;
    }
    db.close();
    console.log(JSON.stringify({ status: 'imported', count: imported }));
    return;
  }

  if (command === 'verify') {
    const filePath = String(flags.file || '');
    if (!filePath) {
      console.error('Missing --file');
      process.exit(1);
    }
    const markdown = readFileSync(filePath, 'utf8');
    const linkMode = (flags['link-mode'] === 'EDGE_REDIRECTOR' ? 'EDGE_REDIRECTOR' : 'DIRECT_AN_REDIR') as LinkMode;
    const report = verifyOutputGuardrails(markdown, {
      useArtemis: Boolean(flags.artemis),
      linkMode,
      edgeDomain: typeof flags['edge-domain'] === 'string' ? flags['edge-domain'] : undefined,
    });
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) {
      process.exit(1);
    }
    return;
  }

  console.error(`Unknown command: ${command}`);
  printUsage();
  process.exit(1);
}

main();
