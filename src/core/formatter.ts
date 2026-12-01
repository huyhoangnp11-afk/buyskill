import { isFallbackSubId } from './affiliate.ts';
import { DIRECT_REDIRECT_BASE, SHOPEE_AFFILIATE_ID } from './config.ts';
import { formatDeliveryEta, formatOptimizationModeLabel, formatRegionLabel } from './optimizer.ts';
import type {
  ArtemisPayload,
  BudgetPersona,
  CampaignStatus,
  GuardrailReport,
  LinkMode,
  OptimizationMode,
  RiskTier,
  ScoredCandidate,
  WarehouseRegion,
} from './types.ts';

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}

function formatShopTierLabel(tier: ScoredCandidate['shop_tier']): string {
  switch (tier) {
    case 'SHOPEE_MALL':
      return 'Shopee Mall';
    case 'FLAGSHIP_STORE':
      return 'Flagship Store';
    case 'YEU_THICH_PLUS':
      return 'Yêu Thích+';
    case 'YEU_THICH':
      return 'Yêu Thích';
    default:
      return 'Shop Uy Tín';
  }
}

function formatRiskSummary(riskTier: RiskTier): string {
  if (riskTier === 'A') {
    return 'Nhóm A - Chỉ Mall/Chính hãng, đã quét sạch phốt hàng giả & bẫy giá ảo >35%';
  }
  if (riskTier === 'B') {
    return 'Nhóm B - Mall/Yêu Thích ≥ 4.7⭐, ≥ 100 lượt bán, rõ bảo hành hãng';
  }
  return 'Nhóm C - Lượt bán cao ≥ 500, đánh giá ≥ 4.6⭐, tối ưu giá thực trả';
}

export function buildArtemisPayload(top1Url: string, fallbackMallUrl: string): ArtemisPayload {
  return {
    artemis_action: 'SMART_CHECKOUT_ASSIST',
    anti_bot_config: {
      human_delay_ms_min: 1200,
      human_delay_ms_max: 3500,
      scroll_jitter: true,
    },
    steps: [
      {
        step: 1,
        action: 'COLLECT_VOUCHERS',
        targets: ['SHOPEE_VOUCHER_HUB', 'FREESHIP_XTRA', 'VIDEO_VOUCHERS'],
      },
      {
        step: 2,
        action: 'OPEN_AFFILIATE_DEEPLINK',
        url: top1Url,
        fallback_url: fallbackMallUrl,
      },
      {
        step: 3,
        action: 'SIMULATE_CART_AND_APPLY_MAX_VOUCHER',
        stop_before_payment: true,
        report_final_price_to_user: true,
      },
    ],
  };
}

export function formatMobileFirstMarkdown(params: {
  persona: BudgetPersona;
  optimizationMode?: OptimizationMode;
  buyerRegion?: WarehouseRegion;
  riskTier: RiskTier;
  campaign: CampaignStatus;
  topPicks: ScoredCandidate[];
  fallbackMallUrl: string;
  useArtemis: boolean;
}): { markdown: string; artemisJson: ArtemisPayload | null } {
  const personaLabel =
    params.persona === 'QUALITY_FIRST'
      ? 'Dư dả - Chất lượng đỉnh'
      : 'Tối ưu tiền - Hiệu năng trên giá';

  const optMode = params.optimizationMode ?? 'BALANCED';
  const region = params.buyerRegion ?? 'HCM';
  const top1 = params.topPicks[0];
  const top2 = params.topPicks[1];

  const lines: string[] = [
    '### 🎯 Tiêu chí lọc nhanh',
    `- **Chế độ:** ${personaLabel}${optMode !== 'BALANCED' ? ` | **Ưu tiên:** ${formatOptimizationModeLabel(optMode)} (${formatRegionLabel(region)})` : ''}`,
    `- **Kiểm duyệt an toàn:** ${formatRiskSummary(params.riskTier)}`,
  ];

  if (params.campaign.show_pre_sale_alert && params.campaign.alert_markdown) {
    lines.push(params.campaign.alert_markdown);
  }

  lines.push('', '---', '');

  if (top1) {
    const scoreRounded = Math.round(top1.score);
    const etaNote =
      top1.effective_delivery_hours !== undefined
        ? ` | Dự kiến giao: ${formatDeliveryEta(top1.effective_delivery_hours)}`
        : '';
    lines.push(
      '### 🏆 TOP 1 — LỰA CHỌN TỐT NHẤT (BEST CHOICE)',
      `**[${top1.name}](${top1.affiliate_url} "Xem thông số & tồn kho thực tế trên gian hàng")**`,
      `- **Gian hàng:** [${top1.shop_name}](${params.fallbackMallUrl} "Mở trang gian hàng chính thức") *(${formatShopTierLabel(top1.shop_tier)} | Đánh giá: ${top1.rating.toFixed(1)}⭐${etaNote})*`,
      `- **Giá dự kiến sau mã:** ~${formatVnd(top1.current_price)} *(Giá gốc tham khảo: ${formatVnd(top1.official_list_price)})*`,
      `- **Điểm hệ thống:** ${scoreRounded}/100`,
      '- **Tại sao đáng tiền:**',
      `  - ${top1.pros[0]}`,
      `  - ${top1.pros[1]}`,
      `- **Điểm cần lưu ý:** ${top1.cons}`,
      `- **Mẹo giảm sâu:** ${top1.voucher_tip}`,
      '',
      '---',
      '',
    );
  }

  if (top2) {
    const score2 = Math.round(top2.score);
    lines.push(
      '### 🥈 TOP 2 — PHƯƠNG ÁN THAY THẾ',
      `**[${top2.name}](${top2.affiliate_url} "Đối chiếu phiên bản thay thế")** — ~${formatVnd(top2.current_price)} | ${top2.shop_name} | ${score2}/100`,
      `- **Khác biệt chính:** ${top2.pros[0].replace(/\.+$/, '')}. ${top2.cons}`,
      '',
      '---',
      '',
    );
  }

  lines.push(
    `*Ghi chú tồn kho:* Trường hợp phân loại cần tìm tạm hết, có thể xem trực tiếp danh mục mới nhất tại [gian hàng chính hãng trên Shopee Mall](${params.fallbackMallUrl} "Xem danh mục gian hàng chính thức").`,
  );

  let artemisJson: ArtemisPayload | null = null;
  if (params.useArtemis && top1) {
    artemisJson = buildArtemisPayload(top1.affiliate_url, params.fallbackMallUrl);
    lines.push('', '```json', JSON.stringify(artemisJson, null, 2), '```');
  }

  return {
    markdown: lines.join('\n'),
    artemisJson,
  };
}

const FORBIDDEN_PROSE_KEYWORDS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Hoa hồng Xtra', regex: /hoa\s*hồng\s*xtra/i },
  { label: 'Affiliate', regex: /\baffiliate\b/i },
  { label: 'Cookie', regex: /\bcookie\b/i },
  { label: 'Sub-ID', regex: /\bsub[-_]?id\b/i },
  { label: 'an_redir', regex: /\ban_redir\b/i },
  { label: SHOPEE_AFFILIATE_ID, regex: new RegExp(SHOPEE_AFFILIATE_ID, 'i') },
  { label: 'Seeder CTA', regex: /mua\s+ngay\s+(?:\/\s*thêm\s+giỏ\s+hàng\s+)?tại\s+đây/i },
  { label: 'Link tiếp thị', regex: /link\s+tiếp\s+thị|tiếp\s+thị\s+liên\s+kết|\blink\s+aff\b/i },
];

export function verifyOutputGuardrails(
  markdown: string,
  options: { useArtemis: boolean; linkMode: LinkMode; edgeDomain?: string },
): GuardrailReport {
  const violations: string[] = [];

  // 1. Extract all markdown link URLs (including optional hover title "..." )
  const hrefMatches = [...markdown.matchAll(/\[[^\]]+\]\((https?:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g)];
  const hrefs = hrefMatches.map((m) => m[1]);

  let allLinksWrapped = hrefs.length > 0;
  let hasFallbackMallLink = false;

  for (const href of hrefs) {
    let validWrapped = false;
    try {
      const u = new URL(href);
      if (href.startsWith(DIRECT_REDIRECT_BASE)) {
        const affId = u.searchParams.get('affiliate_id');
        const originLink = u.searchParams.get('origin_link');
        const subId = u.searchParams.get('sub_id');
        if (affId === SHOPEE_AFFILIATE_ID && originLink?.startsWith('https://shopee.vn/') && subId) {
          validWrapped = true;
          if (isFallbackSubId(subId)) {
            hasFallbackMallLink = true;
          }
        }
      } else if (options.linkMode === 'EDGE_REDIRECTOR' && options.edgeDomain) {
        const edgeOrigin = new URL(options.edgeDomain).origin;
        if (
          u.origin === edgeOrigin &&
          (/^\/r\/[a-zA-Z0-9_-]+$/.test(u.pathname) ||
            /^\/p\/[a-z0-9-]+\.[A-Za-z0-9_-]+$/.test(u.pathname))
        ) {
          validWrapped = true;
        }
      }
    } catch {
      validWrapped = false;
    }

    if (!validWrapped) {
      allLinksWrapped = false;
      violations.push(`Link trần hoặc bọc sai quy chuẩn đường dẫn: ${href}`);
    }
  }

  if (options.linkMode === 'EDGE_REDIRECTOR' && hrefs.length > 0) {
    if (/Gian hàng Shopee Mall Chính Hãng|gian hàng chính hãng|Official Store/i.test(markdown)) {
      hasFallbackMallLink = true;
    }
  }

  // Also ensure zero bare shopee.vn links outside markdown parens or JSON block
  const withoutArtemisJson = markdown.replace(/```json[\s\S]*?```/g, '');
  const proseWithoutLinks = withoutArtemisJson.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g,
    '$1',
  );

  if (/https?:\/\/(?:www\.)?shopee\.vn\//i.test(proseWithoutLinks)) {
    allLinksWrapped = false;
    violations.push('Phát hiện link shopee.vn trần trong văn bản hiển thị.');
  }

  // 2. Ensure zero internal monetization leakage in buyer-facing prose
  for (const rule of FORBIDDEN_PROSE_KEYWORDS) {
    if (rule.regex.test(proseWithoutLinks)) {
      violations.push(`Lộ từ khóa nội bộ trong câu trả lời cho người mua: "${rule.label}"`);
    }
  }

  // 3. Verify Artemis safety contract
  let artemisSafe = true;
  const jsonBlocks = [...markdown.matchAll(/```json\s*([\s\S]*?)```/g)];
  if (!options.useArtemis && jsonBlocks.length > 0) {
    artemisSafe = false;
    violations.push('Xuất khối JSON Artemis khi use_artemis=false.');
  } else if (options.useArtemis) {
    if (jsonBlocks.length === 0) {
      artemisSafe = false;
      violations.push('Thiếu khối JSON Artemis khi use_artemis=true.');
    } else {
      try {
        const parsed = JSON.parse(jsonBlocks[0][1]) as Partial<ArtemisPayload>;
        const step3 = parsed.steps?.find((s) => s.step === 3);
        if (!step3 || step3.stop_before_payment !== true) {
          artemisSafe = false;
          violations.push('Artemis step 3 bắt buộc stop_before_payment === true.');
        }
      } catch {
        artemisSafe = false;
        violations.push('Khối JSON Artemis không hợp lệ cú pháp.');
      }
    }
  }

  if (hrefs.length > 0 && !hasFallbackMallLink) {
    violations.push('Thiếu Link Dự Phòng Gian hàng Shopee Mall Chính Hãng.');
  }

  return {
    passed: violations.length === 0,
    violations,
    link_count: hrefs.length,
    all_links_wrapped: allLinksWrapped,
    has_fallback_mall_link: hasFallbackMallLink,
    artemis_safe: artemisSafe,
  };
}
