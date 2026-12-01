import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test from 'node:test';
import {
  BuySkillDatabase,
  DIRECT_REDIRECT_BASE,
  GROUP_A_UNSAFE_REFUSAL,
  SHOPEE_AFFILIATE_ID,
  applyCommissionTieBreaker,
  auditCandidateSafety,
  buildSeedCatalog,
  buildSubId,
  cleanShopeeUrl,
  computePersonaScore,
  evaluateShopeeCampaign,
  extractStructuredQuery,
  filterCandidatesBySafety,
  hasCommunityRedFlag,
  optimizeMultiItemCart,
  runRecommendationPipeline,
  sealCloakToken,
  seedDatabase,
  unsealCloakToken,
  verifyOutputGuardrails,
  wrapShopeeAffiliateLink,
} from '../src/core/index.ts';
import type { ProductCandidate } from '../src/core/types.ts';

type EdgeWorkerModule = {
  default: {
    fetch: (
      request: Request,
      env: Record<string, unknown>,
      ctx: { waitUntil: (p: Promise<unknown>) => void; passThroughOnException: () => void },
    ) => Promise<Response>;
  };
};

function makeCandidate(overrides: Partial<ProductCandidate> = {}): ProductCandidate {
  const now = Date.now();
  return {
    id: 'test_cand_1',
    name: 'Sản phẩm test Mall',
    category: 'sua_rua_mat',
    target_types: ['da_kho_nhay_cam', 'da_kho'],
    brand: 'cerave',
    shop_name: 'CeraVe Official Store',
    shop_username: 'cerave_officialstore',
    shop_id: '812449960',
    item_id: '16381596339',
    product_url: 'https://shopee.vn/product/812449960/16381596339?sp_atk=abc',
    fallback_mall_url: 'https://shopee.vn/cerave_officialstore?utm_source=test',
    shop_tier: 'SHOPEE_MALL',
    rating: 4.9,
    sold_count: 2500,
    current_price: 345000,
    official_list_price: 410000,
    is_official_mall_flash_sale: true,
    has_community_red_flag: false,
    community_notes: 'Review tốt trên cộng đồng.',
    has_xtra: true,
    has_video_voucher: true,
    voucher_tip: 'Lấy mã Shopee Video giảm thêm 15%.',
    pros: ['Khóa ẩm dịu nhẹ với Ceramides.', 'Mall chính hãng có đổi trả 15 ngày.'],
    cons: 'Ít bọt khi rửa.',
    anti_fake_verified_at: now,
    price_updated_at: now,
    metrics: {
      Q_brand: 90,
      R_real: 90,
      S_service: 90,
      P_value: 85,
      P_eff: 88,
      V_promo: 90,
    },
    ...overrides,
  };
}

test('Step 1: Hard attributes strictly separate da_dau and da_kho + parse Vietnamese max price', () => {
  const dry = extractStructuredQuery('sữa rửa mặt cho da khô nhạy cảm dưới 400k');
  const oily = extractStructuredQuery('sữa rửa mặt cho da dầu mụn tầm 400 nghìn');

  assert.equal(dry.category, 'sua_rua_mat');
  assert.equal(dry.risk_tier, 'A');
  assert.equal(dry.hard_attributes.target_type, 'da_kho_nhay_cam');
  assert.equal(dry.hard_attributes.max_price, 400000);

  assert.equal(oily.hard_attributes.target_type, 'da_dau_mun');
  assert.notEqual(dry.hard_attributes.target_type, oily.hard_attributes.target_type);
});

test('Step 1: Hybrid SQLite Cache hits >=0.94 on matching attributes & misses on attribute/persona/TTL drift', () => {
  const db = new BuySkillDatabase(':memory:');
  const t0 = new Date('2026-12-01T10:00:00+07:00').getTime();
  const q1 = extractStructuredQuery('tư vấn sữa rửa mặt cho da khô nhạy cảm');
  const cand = makeCandidate({ anti_fake_verified_at: t0, price_updated_at: t0 });

  db.saveProductCache(q1, 'VALUE_FIRST', [cand], t0);

  // Hit 1 hour later on same attributes & persona
  const hitRes = db.queryProductDb(q1, 'VALUE_FIRST', t0 + 60 * 60 * 1000, false);
  assert.equal(hitRes.hit, true);
  assert.ok(hitRes.similarity >= 0.94);

  // Miss if persona changes
  const missPersona = db.queryProductDb(q1, 'QUALITY_FIRST', t0 + 60 * 60 * 1000, false);
  assert.equal(missPersona.hit, false);

  // Miss if hard attribute changes (da_dau instead of da_kho_nhay_cam)
  const qOily = extractStructuredQuery('tư vấn sữa rửa mặt cho da dầu mụn');
  const missAttr = db.queryProductDb(qOily, 'VALUE_FIRST', t0 + 60 * 60 * 1000, false);
  assert.equal(missAttr.hit, false);

  // Miss if price TTL expires (3h during Major Sale > 2h cap, whereas 3h normal <= 6h cap)
  const hitNormal3h = db.queryProductDb(q1, 'VALUE_FIRST', t0 + 3 * 3600 * 1000, false);
  assert.equal(hitNormal3h.hit, true);
  const missSale3h = db.queryProductDb(q1, 'VALUE_FIRST', t0 + 3 * 3600 * 1000, true);
  assert.equal(missSale3h.hit, false);

  // Miss if price TTL > 6h normal
  const missNormal7h = db.queryProductDb(q1, 'VALUE_FIRST', t0 + 7 * 3600 * 1000, false);
  assert.equal(missNormal7h.hit, false);

  db.close();
});

test('Step 2 & Guardrail 5.4: Group A rejects untrusted shops, red flags, >35% price traps, and blocks unsafe-cheap demands', () => {
  const query = extractStructuredQuery('sữa rửa mặt cho da khô nhạy cảm');
  const unsafeNormalShop = makeCandidate({ id: 'bad_shop', shop_tier: 'NORMAL_SHOP' });
  const redFlagMall = makeCandidate({
    id: 'bad_flag',
    community_notes: 'Nhiều người dùng tố hàng giả gây kích ứng nặng và cận date.',
  });
  const fakePriceTrap = makeCandidate({
    id: 'bad_price',
    current_price: 200000,
    official_list_price: 410000, // >51% cheaper without official Flash Sale
    is_official_mall_flash_sale: false,
  });
  const safeMall = makeCandidate({ id: 'good_mall' });

  const audit = filterCandidatesBySafety([unsafeNormalShop, redFlagMall, fakePriceTrap, safeMall], query);
  assert.equal(audit.passed.length, 1);
  assert.equal(audit.passed[0].id, 'good_mall');
  assert.equal(audit.rejected.length, 3);
  assert.deepEqual(
    audit.rejected.map((r) => r.code),
    ['UNTRUSTED_SHOP_GROUP_A', 'COMMUNITY_RED_FLAG', 'FAKE_PRICE_TRAP'],
  );

  // Guardrail 5.4 refusal on unsafe cheap Group A ask
  const db = new BuySkillDatabase(':memory:');
  const blocked = runRecommendationPipeline(
    { query: 'sữa rửa mặt cerave 30k shop thường không cần mall' },
    { db },
  );
  assert.equal(blocked.status, 'UNSAFE_DEMAND_BLOCKED');
  assert.equal(blocked.markdown, GROUP_A_UNSAFE_REFUSAL);
  db.close();
});

test('Step 2: Group B (>=4.7 rating, >=100 sold) and Group C (>=4.6 rating, >=500 sold normal shop)', () => {
  const qGroupB = extractStructuredQuery('chuột không dây văn phòng');
  const lowRatingB = makeCandidate({
    id: 'b_low_rate',
    category: 'chuot_khong_day',
    target_types: ['van_phong_silent', 'pho_thong'],
    brand: 'logitech',
    rating: 4.6,
    sold_count: 500,
    product_url: 'https://shopee.vn/logitech_officialshop',
    fallback_mall_url: 'https://shopee.vn/logitech_officialshop',
  });
  const lowSoldB = makeCandidate({
    id: 'b_low_sold',
    category: 'chuot_khong_day',
    target_types: ['van_phong_silent', 'pho_thong'],
    brand: 'logitech',
    rating: 4.9,
    sold_count: 80,
    product_url: 'https://shopee.vn/logitech_officialshop',
    fallback_mall_url: 'https://shopee.vn/logitech_officialshop',
  });
  const auditB = filterCandidatesBySafety([lowRatingB, lowSoldB], qGroupB);
  assert.equal(auditB.passed.length, 0);
  assert.deepEqual(
    auditB.rejected.map((r) => r.code),
    ['LOW_RATING_GROUP_B', 'LOW_SOLD_GROUP_B'],
  );

  const qGroupC = extractStructuredQuery('cáp sạc type c phổ thông');
  const normalHighTrustC = makeCandidate({
    id: 'c_ok',
    category: 'cap_sac_pho_thong',
    target_types: ['type_c_da_nang', 'pho_thong'],
    brand: 'baseus',
    shop_tier: 'NORMAL_SHOP',
    rating: 4.7,
    sold_count: 650,
    product_url: 'https://shopee.vn/baseusofficial.vietnam',
    fallback_mall_url: 'https://shopee.vn/baseusofficial.vietnam',
  });
  const normalLowSoldC = makeCandidate({
    id: 'c_low',
    category: 'cap_sac_pho_thong',
    target_types: ['type_c_da_nang', 'pho_thong'],
    brand: 'baseus',
    shop_tier: 'NORMAL_SHOP',
    rating: 4.8,
    sold_count: 300,
    product_url: 'https://shopee.vn/baseusofficial.vietnam',
    fallback_mall_url: 'https://shopee.vn/baseusofficial.vietnam',
  });
  const auditC = filterCandidatesBySafety([normalHighTrustC, normalLowSoldC], qGroupC);
  assert.equal(auditC.passed.length, 1);
  assert.equal(auditC.passed[0].id, 'c_ok');
});

test('Step 3 & 4.1: Exact QUALITY_FIRST vs VALUE_FIRST formulas & 5% Xtra/Video Commission Tie-Breaker', () => {
  const candA = makeCandidate({
    id: 'non_xtra_top',
    has_xtra: false,
    has_video_voucher: false,
    metrics: { Q_brand: 96, R_real: 90, S_service: 90, P_value: 80, P_eff: 82, V_promo: 80 },
  });
  const candB = makeCandidate({
    id: 'xtra_challenger',
    has_xtra: true,
    has_video_voucher: true,
    metrics: { Q_brand: 92, R_real: 90, S_service: 90, P_value: 80, P_eff: 81, V_promo: 80 },
  });

  const qScoreA = computePersonaScore(candA, 'QUALITY_FIRST');
  // 0.55*96 + 0.30*90 + 0.10*90 + 0.05*80 = 52.8 + 27 + 9 + 4 = 92.8
  assert.equal(qScoreA, 92.8);

  const vScoreA = computePersonaScore(candA, 'VALUE_FIRST');
  // 0.45*82 + 0.30*90 + 0.15*80 + 0.10*96 = 36.9 + 27 + 12 + 9.6 = 85.5
  assert.equal(vScoreA, 85.5);

  const qScoreB = computePersonaScore(candB, 'QUALITY_FIRST');
  // Diff = 92.8 - 90.6 = 2.2 (2.37% <= 5%) -> Xtra tie-breaker must promote candB to Top 1!
  const tieBroken = applyCommissionTieBreaker([
    { ...candA, score: qScoreA },
    { ...candB, score: qScoreB },
  ]);
  assert.equal(tieBroken[0].id, 'xtra_challenger');
  assert.equal(tieBroken[0].promoted_by_tie_breaker, true);
});

test('Step 4.2 & 4.3: URL cleaner strips tracking query params, builds <=5-part sub_id, wraps an_redir & Edge links', () => {
  const cleaned = cleanShopeeUrl(
    'https://shopee.vn/Sua-rua-mat-i.812449960.16381596339?sp_atk=xyz123&xptdk=999#reviews',
  );
  assert.equal(cleaned.cleanUrl, 'https://shopee.vn/Sua-rua-mat-i.812449960.16381596339');
  assert.equal(cleaned.shopId, '812449960');
  assert.equal(cleaned.itemId, '16381596339');

  // Reject fake/dummy IDs and search URLs
  assert.throws(() => cleanShopeeUrl('https://shopee.vn/product/123456/123456'));
  assert.throws(() => cleanShopeeUrl('https://shopee.vn/search?keyword=cerave'));

  const subId = buildSubId({
    category: 'sua-rua-mat',
    budgetPersona: 'VALUE_FIRST',
    useArtemis: false,
    campaignTag: 'sale-12-12',
    clickIdOrRank: 'top1',
  });
  const subParts = subId.split('-');
  assert.equal(subParts.length, 5);
  assert.ok(/^c[0-9a-f]{4}$/.test(subParts[0]));
  assert.equal(subParts[1], 'v1');
  assert.equal(subParts[2], 'a0');
  assert.equal(subParts[3], 's12_12');
  assert.equal(subParts[4], 'k1');
  assert.ok(!subId.includes('value_first'));
  assert.ok(!subId.includes('artemis'));

  const direct = wrapShopeeAffiliateLink({
    rawUrl: 'https://shopee.vn/product/812449960/16381596339?sp_atk=drop',
    category: 'sua_rua_mat',
    budgetPersona: 'QUALITY_FIRST',
    useArtemis: true,
    campaignTag: 'sale_12_12',
    clickIdOrRank: 'top1',
    linkMode: 'DIRECT_AN_REDIR',
  });
  assert.ok(direct.finalUrl.startsWith(`${DIRECT_REDIRECT_BASE}?origin_link=`));
  assert.ok(direct.finalUrl.includes(`affiliate_id=${SHOPEE_AFFILIATE_ID}`));
  assert.ok(!direct.finalUrl.includes('sp_atk'));

  const edgeClicks: string[] = [];
  const edge = wrapShopeeAffiliateLink({
    rawUrl: 'https://shopee.vn/cerave_officialstore?utm_source=abc',
    category: 'sua_rua_mat',
    budgetPersona: 'VALUE_FIRST',
    useArtemis: false,
    campaignTag: 'normal',
    clickIdOrRank: 'fallback_mall',
    linkMode: 'EDGE_REDIRECTOR',
    edgeDomain: 'https://go.buyskill.vn',
    slugHint: 'CeraVe Official Store',
    registerEdgeClick: (clickId) => edgeClicks.push(clickId),
  });
  assert.ok(edge.finalUrl.startsWith('https://go.buyskill.vn/p/cerave-official-store.'));
  assert.ok(!edge.finalUrl.includes('shopee.vn'));
  assert.ok(!edge.finalUrl.includes(SHOPEE_AFFILIATE_ID));
  assert.equal(edgeClicks.length, 1);

  // Verify cloak token round-trip & tamper rejection
  const unsealed = unsealCloakToken(edge.cloakToken!);
  assert.equal(unsealed.cleanUrl, 'https://shopee.vn/cerave_officialstore');
  assert.ok(unsealed.subId.endsWith('-m0'));
  assert.throws(() => unsealCloakToken(`${edge.cloakToken!.slice(0, -2)}AA`));
});

test('Step 5: Shopee VN Campaign Timing detects <=48h pre-sale windows and quiet normal days', () => {
  // 2026-12-10 18:00+07:00 -> 30 hours before 12.12 00:00 ICT -> alert active!
  const pre1212 = evaluateShopeeCampaign('2026-12-10T18:00:00+07:00');
  assert.equal(pre1212.show_pre_sale_alert, true);
  assert.equal(pre1212.hours_until_next, 30);
  assert.ok(pre1212.alert_markdown?.includes('Ngày Đôi 12.12'));

  // 2026-12-14 01:00+07:00 -> 23 hours before 15.12 -> alert active!
  const pre1512 = evaluateShopeeCampaign('2026-12-14T01:00:00+07:00');
  assert.equal(pre1512.show_pre_sale_alert, true);
  assert.equal(pre1512.hours_until_next, 23);

  // 2026-12-01 12:35+07:00 -> >10 days until 12.12 -> no alert
  const normalDay = evaluateShopeeCampaign('2026-12-01T12:35:00+07:00');
  assert.equal(normalDay.show_pre_sale_alert, false);
  assert.equal(normalDay.alert_markdown, null);
});

test('Step 6 & Guardrails 5.1-5.3: Full pipeline + Guardrail leak detector + Artemis stop_before_payment', () => {
  const db = new BuySkillDatabase(':memory:');
  seedDatabase(db);

  // Run without Artemis
  const resNoArtemis = runRecommendationPipeline(
    {
      query: 'tư vấn sữa rửa mặt cho da khô nhạy cảm',
      budget_persona: 'VALUE_FIRST',
      use_artemis: false,
      current_date: '2026-12-10T18:00:00+07:00',
    },
    { db },
  );
  assert.equal(resNoArtemis.status, 'OK');
  assert.equal(resNoArtemis.artemis_json, null);
  assert.equal(resNoArtemis.guardrail_report.passed, true);
  assert.equal(resNoArtemis.guardrail_report.has_fallback_mall_link, true);
  assert.ok(resNoArtemis.markdown.includes('Mẹo săn Sale'));

  // Run with Artemis enabled
  const resArtemis = runRecommendationPipeline(
    {
      query: 'tư vấn sữa rửa mặt cho da khô nhạy cảm',
      budget_persona: 'QUALITY_FIRST',
      use_artemis: true,
      current_date: '2026-12-01T12:35:00+07:00',
    },
    { db },
  );
  assert.equal(resArtemis.status, 'OK');
  assert.equal(resArtemis.artemis_json?.steps[2].stop_before_payment, true);
  assert.equal(resArtemis.guardrail_report.passed, true);
  assert.equal(resArtemis.guardrail_report.artemis_safe, true);

  // Verify prose leak detector catches forbidden monetization & seeder giveaway words
  const leakedMd = resNoArtemis.markdown.replace(
    'Chế độ:',
    'MUA NGAY TẠI ĐÂY qua link tiếp thị Hoa hồng Xtra Affiliate Cookie:',
  );
  const leakAudit = verifyOutputGuardrails(leakedMd, {
    useArtemis: false,
    linkMode: 'DIRECT_AN_REDIR',
  });
  assert.equal(leakAudit.passed, false);
  assert.ok(leakAudit.violations.some((v) => v.includes('Hoa hồng Xtra')));
  assert.ok(leakAudit.violations.some((v) => v.includes('Affiliate')));
  assert.ok(leakAudit.violations.some((v) => v.includes('Cookie')));
  assert.ok(leakAudit.violations.some((v) => v.includes('Seeder CTA')));
  assert.ok(leakAudit.violations.some((v) => v.includes('Link tiếp thị')));

  // Verify editorial formatting has zero 👉 / MUA NGAY
  assert.ok(!resNoArtemis.markdown.includes('MUA NGAY'));
  assert.ok(!resNoArtemis.markdown.includes('👉'));

  db.close();
});

test('Cloudflare Worker EDGE_REDIRECTOR: POST /api/links + GET /r/:clickId 302 redirect & ctx.waitUntil', async () => {
  const { default: edgeWorker } = (await import(
    new URL('../edge-redirector/src/index.ts', import.meta.url).href
  )) as EdgeWorkerModule;
  const kvMap = new Map<string, string>();
  const waitUntilPromises: Array<Promise<unknown>> = [];

  const mockEnv = {
    SHOPEE_AFFILIATE_ID: '17347630053',
    DIRECT_REDIRECT_BASE: 'https://s.shopee.vn/an_redir',
    REGISTER_TOKEN: 'super-secret-edge-token',
    CLICK_STORE: {
      get: async (key: string) => kvMap.get(key) ?? null,
      put: async (key: string, val: string) => {
        kvMap.set(key, val);
      },
    },
  };

  const mockCtx = {
    waitUntil: (promise: Promise<unknown>) => {
      waitUntilPromises.push(promise);
    },
    passThroughOnException: () => {},
  };

  // Reject unauthorized registration
  const unauthRes = await edgeWorker.fetch(
    new Request('https://go.buyskill.vn/api/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin_url: 'https://shopee.vn/product/812449960/16381596339',
        sub_id: 'sua_rua_mat-value_first-artemis_off-normal-top1',
      }),
    }),
    mockEnv,
    mockCtx,
  );
  assert.equal(unauthRes.status, 401);

  // Register clean Shopee link with valid bearer token
  const createRes = await edgeWorker.fetch(
    new Request('https://go.buyskill.vn/api/links', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer super-secret-edge-token',
      },
      body: JSON.stringify({
        origin_url: 'https://shopee.vn/product/812449960/16381596339?sp_atk=remove_me',
        sub_id: 'sua_rua_mat-value_first-artemis_off-normal-top1',
      }),
    }),
    mockEnv,
    mockCtx,
  );
  assert.equal(createRes.status, 201);
  const created = (await createRes.json()) as { click_id: string; short_url: string; target_url: string };
  assert.ok(!created.target_url.includes('sp_atk'));
  assert.ok(created.target_url.startsWith('https://s.shopee.vn/an_redir?'));

  // Follow short URL -> must return HTTP 302 to an_redir and invoke ctx.waitUntil
  const redirectRes = await edgeWorker.fetch(
    new Request(created.short_url, { method: 'GET' }),
    mockEnv,
    mockCtx,
  );
  assert.equal(redirectRes.status, 302);
  assert.equal(redirectRes.headers.get('Location'), created.target_url);
  assert.equal(redirectRes.headers.get('Cache-Control'), 'no-store');
  assert.equal(waitUntilPromises.length, 1);

  // Follow stateless cloaked /p/:slug.:token generated by Node sealCloakToken -> decrypted by Worker Web Crypto!
  const cloaked = wrapShopeeAffiliateLink({
    rawUrl: 'https://shopee.vn/product/578443443/18622417022?sp_atk=noise',
    category: 'linh_kien_robot',
    budgetPersona: 'VALUE_FIRST',
    useArtemis: false,
    campaignTag: 'normal',
    clickIdOrRank: 'top1',
    linkMode: 'EDGE_REDIRECTOR',
    edgeDomain: 'https://go.buyskill.vn',
    slugHint: 'ESP32 S3 CAM Type-C',
  });
  assert.ok(cloaked.finalUrl.startsWith('https://go.buyskill.vn/p/esp32-s3-cam-type-c.'));
  assert.ok(!cloaked.finalUrl.includes('an_redir'));
  assert.ok(!cloaked.finalUrl.includes(SHOPEE_AFFILIATE_ID));

  const cloakedRes = await edgeWorker.fetch(
    new Request(cloaked.finalUrl, { method: 'GET' }),
    mockEnv,
    mockCtx,
  );
  assert.equal(cloakedRes.status, 302);
  assert.equal(cloakedRes.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(cloakedRes.headers.get('Cache-Control'), 'private, no-store, no-cache');
  const loc = cloakedRes.headers.get('Location') ?? '';
  assert.ok(loc.startsWith('https://s.shopee.vn/an_redir?'));
  assert.ok(loc.includes(encodeURIComponent('https://shopee.vn/product/578443443/18622417022')));
  assert.equal(waitUntilPromises.length, 2);

  // Tampered token rejected cleanly with 404
  const tamperedRes = await edgeWorker.fetch(
    new Request(`${cloaked.finalUrl.slice(0, -2)}ZZ`, { method: 'GET' }),
    mockEnv,
    mockCtx,
  );
  assert.equal(tamperedRes.status, 404);

  await Promise.all(waitUntilPromises);
});

test('Regression: Vietnamese diacritic anti-fake avoids false-positive on chính hãng + seed returns TOP 1 & TOP 2', () => {
  assert.equal(hasCommunityRedFlag('Phiên bản túi refill dung tích lớn chính hãng, giá trên mỗi ml cực tiết kiệm.'), false);
  assert.equal(hasCommunityRedFlag('Sản phẩm không gây kích ứng, chống hàng giả.'), false);
  assert.equal(hasCommunityRedFlag('Nhiều người tố hàng giả và cận date.'), true);

  for (const item of buildSeedCatalog()) {
    const q = extractStructuredQuery(item.name);
    q.category = item.category;
    q.hard_attributes.target_type = item.target_types[0];
    q.hard_attributes.brand_preference = null;
    const rejection = auditCandidateSafety(item, q.risk_tier, q);
    assert.equal(rejection, null, `Seed item ${item.id} unexpectedly rejected: ${rejection?.reason}`);
  }

  const db = new BuySkillDatabase(':memory:');
  const res = runRecommendationPipeline(
    { query: 'tư vấn sữa rửa mặt cho da khô nhạy cảm', budget_persona: 'VALUE_FIRST' },
    { db },
  );
  assert.equal(res.top_picks.length, 2);
  assert.ok(res.markdown.includes('TOP 1'));
  assert.ok(res.markdown.includes('TOP 2'));
  db.close();
});

test('Regression: Server Windows isMain starts HTTP server cleanly on PORT and responds 200 on /api/health', async () => {
  const port = 4198;
  const child = spawn(process.execPath, ['--experimental-strip-types', 'src/server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(port),
      BUYSKILL_DB_PATH: ':memory:',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await new Promise<void>((resolveReady, rejectReady) => {
      const timeout = setTimeout(() => rejectReady(new Error('Server startup timed out')), 5000);
      let buffer = '';
      child.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        if (buffer.includes('BuySkill v2.0 server listening')) {
          clearTimeout(timeout);
          resolveReady();
        }
      });
      child.stderr.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
      });
      child.once('exit', (code) => {
        clearTimeout(timeout);
        rejectReady(new Error(`Server exited prematurely (${code}): ${buffer}`));
      });
    });

    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(healthRes.status, 200);
    const body = (await healthRes.json()) as { ok: boolean; affiliate_id: string };
    assert.equal(body.ok, true);
    assert.equal(body.affiliate_id, SHOPEE_AFFILIATE_ID);

    // Verify POST /api/cart returns cloaked /p/ links when invoked via local server
    const cartRes = await fetch(`http://127.0.0.1:${port}/api/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        queries: ['esp32 type c', 'mạch cầu h điều khiển động cơ', 'cảm biến siêu âm'],
        optimization_mode: 'SAME_SHOP',
        buyer_region: 'HCM',
      }),
    });
    assert.equal(cartRes.status, 200);
    const cartJson = (await cartRes.json()) as {
      distinct_shop_count: number;
      shop_groups: Array<{ items: Array<{ selected: { affiliate_url: string } }> }>;
    };
    assert.equal(cartJson.distinct_shop_count, 1);
    assert.ok(cartJson.shop_groups[0].items[0].selected.affiliate_url.includes('/p/'));
  } finally {
    child.kill();
  }
});

test('v2.2 3-Mode Optimization: LOWEST_PRICE vs SAME_SHOP vs FASTEST_DELIVERY (HCM & HN) + Guardrails', () => {
  const db = new BuySkillDatabase(':memory:');
  seedDatabase(db);
  const queries = ['esp32 type c', 'mạch cầu h điều khiển động cơ', 'cảm biến siêu âm'];

  const sameShop = optimizeMultiItemCart(
    {
      queries,
      optimization_mode: 'SAME_SHOP',
      buyer_region: 'HCM',
    },
    { db },
  );
  assert.equal(sameShop.status, 'OK');
  assert.equal(sameShop.distinct_shop_count, 1);
  assert.equal(sameShop.shop_groups[0].shop_username, 'maker_lab');
  assert.equal(sameShop.total_shipping_vnd, 0);
  assert.ok(sameShop.total_discount_vnd > 0);
  assert.equal(sameShop.guardrail_report.passed, true);
  assert.ok(!sameShop.markdown.includes('MUA NGAY'));
  assert.ok(!sameShop.markdown.includes('👉'));

  const lowestPrice = optimizeMultiItemCart(
    {
      queries,
      optimization_mode: 'LOWEST_PRICE',
      buyer_region: 'HCM',
    },
    { db },
  );
  assert.equal(lowestPrice.status, 'OK');
  assert.ok(lowestPrice.total_payable_vnd <= sameShop.total_payable_vnd);
  assert.equal(lowestPrice.guardrail_report.passed, true);

  const fastestHcm = optimizeMultiItemCart(
    {
      queries,
      optimization_mode: 'FASTEST_DELIVERY',
      buyer_region: 'HCM',
    },
    { db },
  );
  assert.equal(fastestHcm.status, 'OK');
  assert.ok(fastestHcm.estimated_full_arrival_hours <= 4);
  assert.equal(fastestHcm.guardrail_report.passed, true);

  const fastestHn = optimizeMultiItemCart(
    {
      queries,
      optimization_mode: 'FASTEST_DELIVERY',
      buyer_region: 'HN',
    },
    { db },
  );
  assert.equal(fastestHn.status, 'OK');
  assert.ok(fastestHn.estimated_full_arrival_hours <= 24);
  assert.ok(fastestHn.shop_groups.every((g) => g.items.every((it) => it.selected.warehouse_region !== 'OVERSEAS')));
  assert.equal(fastestHn.guardrail_report.passed, true);

  db.close();
});
