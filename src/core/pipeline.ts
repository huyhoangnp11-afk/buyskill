import { filterCandidatesBySafety } from './antifake.ts';
import { monetizeTopCandidates } from './affiliate.ts';
import { extractStructuredQuery, inferOptimizationModeFromText } from './attributes.ts';
import { evaluateShopeeCampaign } from './campaign.ts';
import { GROUP_A_UNSAFE_REFUSAL, getRuntimeConfig } from './config.ts';
import { BuySkillDatabase } from './db.ts';
import { formatMobileFirstMarkdown, verifyOutputGuardrails } from './formatter.ts';
import { computeEffectiveDeliveryHours, scoreCandidateWithMode } from './optimizer.ts';
import { seedDatabase } from './seed.ts';
import type {
  OptimizationMode,
  ProductCandidate,
  RecommendationRequest,
  RecommendationResult,
  WarehouseRegion,
} from './types.ts';

export function runRecommendationPipeline(
  request: RecommendationRequest,
  options?: { db?: BuySkillDatabase; nowMs?: number; skipClarification?: boolean },
): RecommendationResult {
  const cfg = getRuntimeConfig({
    linkMode: request.link_mode,
    edgeDomain: request.edge_domain,
  });

  const ownDb = !options?.db;
  const db = options?.db ?? new BuySkillDatabase(cfg.dbPath);
  try {
    if (db.listCatalogProducts().length === 0) {
      seedDatabase(db, options?.nowMs ?? Date.now());
    }

    const persona = request.budget_persona ?? 'VALUE_FIRST';
    const optimizationMode: OptimizationMode =
      request.optimization_mode ?? inferOptimizationModeFromText(request.query) ?? 'BALANCED';
    const buyerRegion: WarehouseRegion = request.buyer_region ?? 'HCM';
    const useArtemis = request.use_artemis === true;
    const nowMs =
      request.current_date instanceof Date
        ? request.current_date.getTime()
        : request.current_date
          ? new Date(request.current_date).getTime()
          : options?.nowMs ?? Date.now();

    // Step 5 evaluated early so TTL (2h vs 6h) and sub_id campaign_tag stay accurate
    const campaign = evaluateShopeeCampaign(request.current_date ?? new Date(nowMs));

    // Step 1: Hard Attributes + Risk Classification + Hybrid Cache check
    const structuredQuery = extractStructuredQuery(request.query);

    if (structuredQuery.wants_unsafe_cheap_group_a) {
      const guardrailReport = verifyOutputGuardrails(GROUP_A_UNSAFE_REFUSAL, {
        useArtemis: false,
        linkMode: cfg.linkMode,
        edgeDomain: cfg.edgeDomain,
      });
      return {
        status: 'UNSAFE_DEMAND_BLOCKED',
        structured_query: structuredQuery,
        budget_persona: persona,
        optimization_mode: optimizationMode,
        buyer_region: buyerRegion,
        use_artemis: useArtemis,
        cache_hit: false,
        cache_reason: 'Bị chặn bởi quy tắc an toàn Nhóm A trước khi tra cứu.',
        campaign,
        top_picks: [],
        rejected: [],
        fallback_mall_url: '',
        markdown: GROUP_A_UNSAFE_REFUSAL,
        artemis_json: null,
        guardrail_report: guardrailReport,
      };
    }

    const cacheLookup = request.candidates
      ? {
          hit: false,
          reason: 'Sử dụng danh sách ứng viên truyền trực tiếp.',
          similarity: 0,
          candidates: request.candidates,
        }
      : db.queryProductDb(structuredQuery, persona, nowMs, campaign.is_major_sale_window);

    let sourceCandidates: ProductCandidate[] = [];
    if (cacheLookup.hit) {
      sourceCandidates = cacheLookup.candidates;
    } else if (request.candidates && request.candidates.length > 0) {
      sourceCandidates = request.candidates;
    } else {
      const catProducts = db.listCatalogProducts(structuredQuery.category);
      sourceCandidates = catProducts.length > 0 ? catProducts : db.listCatalogProducts();
    }

    // Step 2: 3-Tier Risk & Zero-Scraper Anti-Fake Filter
    const safetyAudit = filterCandidatesBySafety(sourceCandidates, structuredQuery);

    if (structuredQuery.needs_clarification && !options?.skipClarification && safetyAudit.passed.length === 0) {
      const qText = structuredQuery.clarification_questions.join('\n- ');
      const clarificationMd = `Để mình lọc đúng món chuẩn nhất, bạn cho mình xin thêm thông tin ngắn nhé:\n- ${qText}`;
      return {
        status: 'CLARIFICATION_NEEDED',
        structured_query: structuredQuery,
        budget_persona: persona,
        optimization_mode: optimizationMode,
        buyer_region: buyerRegion,
        use_artemis: useArtemis,
        cache_hit: false,
        cache_reason: cacheLookup.reason,
        campaign,
        top_picks: [],
        rejected: safetyAudit.rejected,
        fallback_mall_url: '',
        markdown: clarificationMd,
        artemis_json: null,
        guardrail_report: verifyOutputGuardrails(clarificationMd, {
          useArtemis: false,
          linkMode: cfg.linkMode,
          edgeDomain: cfg.edgeDomain,
        }),
      };
    }

    if (safetyAudit.passed.length === 0) {
      const malls = db.listVerifiedMalls();
      const matchedMall =
        malls.find((m) => m.categories.includes(structuredQuery.category)) ?? malls[0];
      const fallbackOnlyMd =
        'Chưa tìm thấy sản phẩm khớp 100% tiêu chí an toàn & ngân sách hiện tại trong kho nội bộ. Bạn có thể tham khảo trực tiếp tại gian hàng chính hãng hoặc điều chỉnh lại tầm giá.';
      return {
        status: 'NO_SAFE_MATCH',
        structured_query: structuredQuery,
        budget_persona: persona,
        optimization_mode: optimizationMode,
        buyer_region: buyerRegion,
        use_artemis: useArtemis,
        cache_hit: cacheLookup.hit,
        cache_reason: cacheLookup.reason,
        campaign,
        top_picks: [],
        rejected: safetyAudit.rejected,
        fallback_mall_url: matchedMall?.mall_url ?? '',
        markdown: fallbackOnlyMd,
        artemis_json: null,
        guardrail_report: verifyOutputGuardrails(fallbackOnlyMd, {
          useArtemis: false,
          linkMode: cfg.linkMode,
          edgeDomain: cfg.edgeDomain,
        }),
      };
    }

    // Save fresh validated pool into Hybrid Cache on Cache Miss (when not custom-overridden)
    if (!cacheLookup.hit && !request.candidates) {
      db.saveProductCache(structuredQuery, persona, safetyAudit.passed, nowMs);
    }

    // Step 3: Persona & Multi-Objective Scoring Engine
    const minPeerPrice = Math.min(...safetyAudit.passed.map((c) => c.current_price));
    const ranked = safetyAudit.passed
      .map((c) => ({
        ...c,
        score: scoreCandidateWithMode(c, persona, optimizationMode, {
          buyerRegion,
          preferredShops: request.preferred_shops,
          minPeerPrice,
        }),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    // Step 4: Monetization Layer (5% Xtra Tie-Breaker + an_redir / Edge + Fallback Mall)
    const { topPicks, fallbackMallUrl } = monetizeTopCandidates({
      ranked,
      category: structuredQuery.category,
      budgetPersona: persona,
      useArtemis,
      campaignTag: campaign.campaign_tag,
      linkMode: cfg.linkMode,
      edgeDomain: cfg.edgeDomain,
      registerEdgeClick: (clickId, targetUrl, subId) => {
        db.registerEdgeClick(clickId, targetUrl, subId, nowMs);
      },
    });

    for (const pick of topPicks) {
      pick.effective_delivery_hours = computeEffectiveDeliveryHours(pick, buyerRegion);
    }

    // Step 6 & Section 4/5: Mobile-First Output + Optional Artemis JSON + Guardrail Verification
    const { markdown, artemisJson } = formatMobileFirstMarkdown({
      persona,
      optimizationMode,
      buyerRegion,
      riskTier: structuredQuery.risk_tier,
      campaign,
      topPicks,
      fallbackMallUrl,
      useArtemis,
    });

    const guardrailReport = verifyOutputGuardrails(markdown, {
      useArtemis,
      linkMode: cfg.linkMode,
      edgeDomain: cfg.edgeDomain,
    });

    db.logSessionEvent({
      query: structuredQuery,
      persona,
      topPicks,
      cacheHit: cacheLookup.hit,
      useArtemis,
      nowMs,
    });

    return {
      status: 'OK',
      structured_query: structuredQuery,
      budget_persona: persona,
      optimization_mode: optimizationMode,
      buyer_region: buyerRegion,
      use_artemis: useArtemis,
      cache_hit: cacheLookup.hit,
      cache_reason: cacheLookup.reason,
      campaign,
      top_picks: topPicks,
      rejected: safetyAudit.rejected,
      fallback_mall_url: fallbackMallUrl,
      markdown,
      artemis_json: artemisJson,
      guardrail_report: guardrailReport,
    };
  } finally {
    if (ownDb) {
      db.close();
    }
  }
}
