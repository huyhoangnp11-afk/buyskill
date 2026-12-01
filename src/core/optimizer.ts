import { filterCandidatesBySafety } from './antifake.ts';
import { wrapShopeeAffiliateLink } from './affiliate.ts';
import { extractStructuredQuery } from './attributes.ts';
import { evaluateShopeeCampaign } from './campaign.ts';
import { getRuntimeConfig } from './config.ts';
import { BuySkillDatabase } from './db.ts';
import { verifyOutputGuardrails } from './formatter.ts';
import { computePersonaScore } from './scoring.ts';
import { seedDatabase } from './seed.ts';
import type {
  BudgetPersona,
  CartOptimizationRequest,
  CartOptimizationResult,
  CartSlotResult,
  OptimizationMode,
  ProductCandidate,
  ScoredCandidate,
  ShopGroupSummary,
  WarehouseRegion,
} from './types.ts';

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}

export function formatOptimizationModeLabel(mode: OptimizationMode): string {
  switch (mode) {
    case 'LOWEST_PRICE':
      return 'Tối ưu giá cuối thấp nhất';
    case 'SAME_SHOP':
      return 'Tối ưu gom chung shop (1 kiện / tiết kiệm ship)';
    case 'FASTEST_DELIVERY':
      return 'Tối ưu thời điểm giao hàng nhanh nhất';
    default:
      return 'Cân bằng tổng thể';
  }
}

export function formatRegionLabel(region: WarehouseRegion): string {
  switch (region) {
    case 'HN':
      return 'Hà Nội';
    case 'HCM':
      return 'TP.HCM';
    case 'OVERSEAS':
      return 'Kho Quốc tế';
    default:
      return 'Tỉnh thành khác';
  }
}

export function computeEffectiveDeliveryHours(
  cand: ProductCandidate,
  buyerRegion: WarehouseRegion = 'HCM',
): number {
  const wh = cand.warehouse_region ?? 'HCM';
  if (wh === 'OVERSEAS') {
    return Math.max(cand.estimated_delivery_hours ?? 132, 120);
  }
  if (wh === buyerRegion) {
    if (cand.supports_express_2h) {
      return Math.min(cand.estimated_delivery_hours ?? 4, 4);
    }
    return Math.min(cand.estimated_delivery_hours ?? 24, 24);
  }
  return Math.max(cand.estimated_delivery_hours ?? 48, 48);
}

export function formatDeliveryEta(hours: number): string {
  if (hours <= 4) return `~${hours} giờ (Hỏa Tốc)`;
  if (hours <= 24) return '~1 ngày (nội vùng)';
  const days = Math.ceil(hours / 24);
  return `~${days} ngày`;
}

export function scoreCandidateWithMode(
  cand: ProductCandidate,
  persona: BudgetPersona,
  mode: OptimizationMode = 'BALANCED',
  options?: {
    buyerRegion?: WarehouseRegion;
    preferredShops?: string[];
    minPeerPrice?: number;
  },
): number {
  if (mode === 'BALANCED') {
    return computePersonaScore(cand, persona);
  }

  const buyerRegion = options?.buyerRegion ?? 'HCM';

  if (mode === 'LOWEST_PRICE') {
    const base = 0.60 * cand.metrics.P_eff + 0.25 * cand.metrics.V_promo + 0.15 * cand.metrics.R_real;
    const minPeer = options?.minPeerPrice ?? cand.current_price;
    const ratioBonus = minPeer > 0 ? Math.min(12, (minPeer / Math.max(cand.current_price, 1)) * 12) : 0;
    return Math.round((base + ratioBonus) * 100) / 100;
  }

  if (mode === 'SAME_SHOP') {
    const base = computePersonaScore(cand, persona);
    const preferred = options?.preferredShops ?? [];
    const shopMatch = preferred.some(
      (s) =>
        s.toLowerCase() === cand.shop_username.toLowerCase() ||
        (cand.shop_id !== null && s === cand.shop_id),
    );
    const bundleBonus = shopMatch ? 22 : (cand.shop_bundle_discount ?? 0) > 0 ? 8 : 0;
    return Math.round((base + bundleBonus) * 100) / 100;
  }

  // FASTEST_DELIVERY
  const etaHours = computeEffectiveDeliveryHours(cand, buyerRegion);
  const base =
    0.45 * cand.metrics.S_service + 0.30 * cand.metrics.R_real + 0.25 * cand.metrics.Q_brand;
  const expressBonus = cand.supports_express_2h && cand.warehouse_region === buyerRegion ? 20 : 0;
  const overseasPenalty = cand.warehouse_region === 'OVERSEAS' ? 35 : 0;
  const raw = base + expressBonus - overseasPenalty - etaHours * 0.25;
  return Math.round(raw * 100) / 100;
}

interface CartPickNode {
  query: string;
  category: string;
  quantity: number;
  candidate: ProductCandidate;
  unitScore: number;
  effectiveDeliveryHours: number;
}

interface EvaluatedCombo {
  nodes: CartPickNode[];
  distinctShopCount: number;
  itemsSubtotalVnd: number;
  totalShippingVnd: number;
  totalDiscountVnd: number;
  totalPayableVnd: number;
  estimatedFullArrivalHours: number;
  sumDeliveryHours: number;
  avgScore: number;
}

function getShopKey(cand: ProductCandidate): string {
  return (cand.shop_username || cand.shop_id || cand.shop_name).toLowerCase();
}

function evaluateCombination(nodes: CartPickNode[]): EvaluatedCombo {
  const byShop = new Map<string, CartPickNode[]>();
  let itemsSubtotalVnd = 0;
  let maxEta = 0;
  let sumEta = 0;
  let sumScore = 0;

  for (const node of nodes) {
    const key = getShopKey(node.candidate);
    const list = byShop.get(key) ?? [];
    list.push(node);
    byShop.set(key, list);

    itemsSubtotalVnd += node.candidate.current_price * node.quantity;
    if (node.effectiveDeliveryHours > maxEta) {
      maxEta = node.effectiveDeliveryHours;
    }
    sumEta += node.effectiveDeliveryHours;
    sumScore += node.unitScore;
  }

  let totalShippingVnd = 0;
  let totalDiscountVnd = 0;

  for (const shopNodes of byShop.values()) {
    const shopSubtotal = shopNodes.reduce((acc, n) => acc + n.candidate.current_price * n.quantity, 0);
    const freeThreshold = Math.min(...shopNodes.map((n) => n.candidate.free_ship_min_order ?? 150000));
    const baseShip = Math.min(...shopNodes.map((n) => n.candidate.shipping_fee_estimate ?? 18000));
    if (shopSubtotal < freeThreshold) {
      totalShippingVnd += baseShip;
    }

    if (shopNodes.length >= 2 && shopSubtotal >= 100000) {
      const maxDiscount = Math.max(...shopNodes.map((n) => n.candidate.shop_bundle_discount ?? 0));
      totalDiscountVnd += Math.min(maxDiscount, Math.floor(shopSubtotal * 0.2));
    }
  }

  return {
    nodes,
    distinctShopCount: byShop.size,
    itemsSubtotalVnd,
    totalShippingVnd,
    totalDiscountVnd,
    totalPayableVnd: Math.max(0, itemsSubtotalVnd + totalShippingVnd - totalDiscountVnd),
    estimatedFullArrivalHours: maxEta,
    sumDeliveryHours: sumEta,
    avgScore: nodes.length > 0 ? sumScore / nodes.length : 0,
  };
}

function compareCombos(a: EvaluatedCombo, b: EvaluatedCombo, mode: OptimizationMode): number {
  if (mode === 'LOWEST_PRICE') {
    return (
      a.totalPayableVnd - b.totalPayableVnd ||
      a.estimatedFullArrivalHours - b.estimatedFullArrivalHours ||
      b.avgScore - a.avgScore
    );
  }
  if (mode === 'SAME_SHOP') {
    return (
      a.distinctShopCount - b.distinctShopCount ||
      a.totalPayableVnd - b.totalPayableVnd ||
      a.estimatedFullArrivalHours - b.estimatedFullArrivalHours
    );
  }
  if (mode === 'FASTEST_DELIVERY') {
    return (
      a.estimatedFullArrivalHours - b.estimatedFullArrivalHours ||
      a.sumDeliveryHours - b.sumDeliveryHours ||
      a.totalPayableVnd - b.totalPayableVnd
    );
  }
  return b.avgScore - a.avgScore || a.totalPayableVnd - b.totalPayableVnd;
}

export function optimizeMultiItemCart(
  request: CartOptimizationRequest,
  options?: { db?: BuySkillDatabase; nowMs?: number },
): CartOptimizationResult {
  const cfg = getRuntimeConfig({
    linkMode: request.link_mode,
    edgeDomain: request.edge_domain,
  });
  const persona: BudgetPersona = request.budget_persona ?? 'VALUE_FIRST';
  const mode: OptimizationMode = request.optimization_mode;
  const buyerRegion: WarehouseRegion = request.buyer_region ?? 'HCM';
  const useArtemis = request.use_artemis === true;
  const nowMs =
    request.current_date instanceof Date
      ? request.current_date.getTime()
      : request.current_date
        ? new Date(request.current_date).getTime()
        : options?.nowMs ?? Date.now();

  const campaign = evaluateShopeeCampaign(request.current_date ?? new Date(nowMs));
  const ownDb = !options?.db;
  const db = options?.db ?? new BuySkillDatabase(cfg.dbPath);

  try {
    if (db.listCatalogProducts().length === 0) {
      seedDatabase(db, nowMs);
    }

    const slotPools: CartPickNode[][] = [];

    for (let i = 0; i < request.queries.length; i++) {
      const rawQuery = request.queries[i].trim();
      if (!rawQuery) continue;
      const quantity = Math.max(1, request.quantities?.[i] ?? 1);
      const structured = extractStructuredQuery(rawQuery);
      const source = request.candidates_by_slot?.[i]
        ? request.candidates_by_slot[i]
        : db.listCatalogProducts(structured.category);
      const pool = source.length > 0 ? source : db.listCatalogProducts();
      const safety = filterCandidatesBySafety(pool, structured);

      if (safety.passed.length === 0) continue;

      const minPeerPrice = Math.min(...safety.passed.map((c) => c.current_price));
      const nodes: CartPickNode[] = safety.passed
        .map((c) => ({
          query: rawQuery,
          category: structured.category,
          quantity,
          candidate: c,
          unitScore: scoreCandidateWithMode(c, persona, mode, {
            buyerRegion,
            minPeerPrice,
          }),
          effectiveDeliveryHours: computeEffectiveDeliveryHours(c, buyerRegion),
        }))
        .sort((a, b) => b.unitScore - a.unitScore)
        .slice(0, 6);

      slotPools.push(nodes);
    }

    if (slotPools.length === 0) {
      const emptyMd =
        'Chưa tìm thấy tổ hợp linh kiện/sản phẩm an toàn khớp yêu cầu hiện tại. Hãy bổ sung thêm ứng viên vào kho nội bộ hoặc điều chỉnh tiêu chí tìm kiếm.';
      return {
        status: 'PARTIAL_OR_EMPTY',
        optimization_mode: mode,
        buyer_region: buyerRegion,
        budget_persona: persona,
        distinct_shop_count: 0,
        items_subtotal_vnd: 0,
        total_shipping_vnd: 0,
        total_discount_vnd: 0,
        total_payable_vnd: 0,
        estimated_full_arrival_hours: 0,
        shop_groups: [],
        fallback_mall_url: '',
        markdown: emptyMd,
        guardrail_report: verifyOutputGuardrails(emptyMd, {
          useArtemis: false,
          linkMode: cfg.linkMode,
          edgeDomain: cfg.edgeDomain,
        }),
      };
    }

    // Beam search across slots (width 80 keeps runtime <1ms while keeping shop consolidation optimal)
    let beam: EvaluatedCombo[] = slotPools[0].map((node) => evaluateCombination([node]));
    for (let slotIdx = 1; slotIdx < slotPools.length; slotIdx++) {
      const nextCombos: EvaluatedCombo[] = [];
      for (const prev of beam) {
        for (const candNode of slotPools[slotIdx]) {
          nextCombos.push(evaluateCombination([...prev.nodes, candNode]));
        }
      }
      nextCombos.sort((a, b) => compareCombos(a, b, mode));
      beam = nextCombos.slice(0, 80);
    }

    beam.sort((a, b) => compareCombos(a, b, mode));
    const best = beam[0];

    // Wrap every selected candidate + build ShopGroupSummary
    const groupMap = new Map<string, ShopGroupSummary>();

    best.nodes.forEach((node, idx) => {
      const wrapped = wrapShopeeAffiliateLink({
        rawUrl: node.candidate.product_url,
        category: node.category,
        budgetPersona: persona,
        useArtemis,
        campaignTag: campaign.campaign_tag,
        clickIdOrRank: `slot${idx + 1}`,
        linkMode: cfg.linkMode,
        edgeDomain: cfg.edgeDomain,
        slugHint: node.candidate.name,
        registerEdgeClick: (clickId, targetUrl, subId) => {
          db.registerEdgeClick(clickId, targetUrl, subId, nowMs);
        },
      });

      const scored: ScoredCandidate = {
        ...node.candidate,
        score: node.unitScore,
        rank: idx + 1,
        promoted_by_tie_breaker: false,
        effective_delivery_hours: node.effectiveDeliveryHours,
        clean_url: wrapped.cleanUrl,
        sub_id: wrapped.subId,
        affiliate_url: wrapped.finalUrl,
        direct_an_redir_url: wrapped.directAnRedirUrl,
      };

      const slotResult: CartSlotResult = {
        query: node.query,
        category: node.category,
        quantity: node.quantity,
        selected: scored,
        effective_delivery_hours: node.effectiveDeliveryHours,
      };

      const shopKey = getShopKey(node.candidate);
      const existing = groupMap.get(shopKey);
      if (existing) {
        existing.items.push(slotResult);
        existing.subtotal_vnd += node.candidate.current_price * node.quantity;
        existing.max_delivery_hours = Math.max(
          existing.max_delivery_hours,
          node.effectiveDeliveryHours,
        );
      } else {
        groupMap.set(shopKey, {
          shop_key: shopKey,
          shop_name: node.candidate.shop_name,
          shop_username: node.candidate.shop_username,
          items: [slotResult],
          subtotal_vnd: node.candidate.current_price * node.quantity,
          shipping_fee_vnd: 0,
          bundle_discount_vnd: 0,
          max_delivery_hours: node.effectiveDeliveryHours,
        });
      }
    });

    const shopGroups = [...groupMap.values()];
    for (const grp of shopGroups) {
      const freeThresh = Math.min(
        ...grp.items.map((it) => it.selected.free_ship_min_order ?? 150000),
      );
      const baseShip = Math.min(
        ...grp.items.map((it) => it.selected.shipping_fee_estimate ?? 18000),
      );
      grp.shipping_fee_vnd = grp.subtotal_vnd >= freeThresh ? 0 : baseShip;
      if (grp.items.length >= 2 && grp.subtotal_vnd >= 100000) {
        const maxDisc = Math.max(...grp.items.map((it) => it.selected.shop_bundle_discount ?? 0));
        grp.bundle_discount_vnd = Math.min(maxDisc, Math.floor(grp.subtotal_vnd * 0.2));
      }
    }

    const primaryFallbackRaw =
      shopGroups[0]?.items[0]?.selected.fallback_mall_url ?? 'https://shopee.vn/maker_lab';
    const fallbackWrapped = wrapShopeeAffiliateLink({
      rawUrl: primaryFallbackRaw,
      category: shopGroups[0]?.items[0]?.category ?? 'tong_hop',
      budgetPersona: persona,
      useArtemis,
      campaignTag: campaign.campaign_tag,
      clickIdOrRank: 'fallback_mall',
      linkMode: cfg.linkMode,
      edgeDomain: cfg.edgeDomain,
      slugHint: shopGroups[0]?.shop_name ?? 'shopee-mall',
      registerEdgeClick: (clickId, targetUrl, subId) => {
        db.registerEdgeClick(clickId, targetUrl, subId, nowMs);
      },
    });

    const lines: string[] = [
      '### 🎯 Tối ưu giỏ hàng đa món',
      `- **Chiến lược ưu tiên:** ${formatOptimizationModeLabel(mode)}`,
      `- **Khu vực nhận hàng:** ${formatRegionLabel(buyerRegion)}`,
      `- **Tổng kết kiện hàng:** **${best.distinctShopCount} gian hàng** | Tiền hàng: **${formatVnd(best.itemsSubtotalVnd)}** | Phí ship dự kiến: **${formatVnd(best.totalShippingVnd)}**${best.totalDiscountVnd > 0 ? ` | Giảm gộp đơn: **-${formatVnd(best.totalDiscountVnd)}**` : ''}`,
      `- **Tổng thanh toán dự kiến:** **${formatVnd(best.totalPayableVnd)}** *(Nhận đủ trọn bộ sau ${formatDeliveryEta(best.estimatedFullArrivalHours)})*`,
      '',
      '---',
      '',
    ];

    shopGroups.forEach((grp, idx) => {
      lines.push(
        `#### Kiện ${idx + 1}: [${grp.shop_name}](${grp.items[0].selected.affiliate_url} "Xem gian hàng & sản phẩm") *(Tạm tính ${formatVnd(grp.subtotal_vnd)} • Ship ${grp.shipping_fee_vnd === 0 ? '0đ (đạt mốc Freeship)' : formatVnd(grp.shipping_fee_vnd)} • Giao ${formatDeliveryEta(grp.max_delivery_hours)})*`,
      );
      for (const item of grp.items) {
        lines.push(
          `- **[${item.selected.name}](${item.selected.affiliate_url} "Xem thông số & tồn kho thực tế")** × ${item.quantity} — **${formatVnd(item.selected.current_price)}** *(Kho ${formatRegionLabel(item.selected.warehouse_region ?? 'HCM')}, giao ${formatDeliveryEta(item.effective_delivery_hours)})*`,
        );
      }
      lines.push('');
    });

    lines.push(
      `*Ghi chú tồn kho:* Trường hợp hết phân loại tại kiện trên, có thể xem nhanh danh mục chính hãng tại [gian hàng chính hãng trên Shopee Mall](${fallbackWrapped.finalUrl} "Mở gian hàng Shopee Mall chính hãng").`,
    );

    const markdown = lines.join('\n');
    const guardrailReport = verifyOutputGuardrails(markdown, {
      useArtemis: false,
      linkMode: cfg.linkMode,
      edgeDomain: cfg.edgeDomain,
    });

    return {
      status: slotPools.length === request.queries.filter(Boolean).length ? 'OK' : 'PARTIAL_OR_EMPTY',
      optimization_mode: mode,
      buyer_region: buyerRegion,
      budget_persona: persona,
      distinct_shop_count: best.distinctShopCount,
      items_subtotal_vnd: best.itemsSubtotalVnd,
      total_shipping_vnd: best.totalShippingVnd,
      total_discount_vnd: best.totalDiscountVnd,
      total_payable_vnd: best.totalPayableVnd,
      estimated_full_arrival_hours: best.estimatedFullArrivalHours,
      shop_groups: shopGroups,
      fallback_mall_url: fallbackWrapped.finalUrl,
      markdown,
      guardrail_report: guardrailReport,
    };
  } finally {
    if (ownDb) {
      db.close();
    }
  }
}
