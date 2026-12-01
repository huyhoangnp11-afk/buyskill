import { GROUP_A_UNSAFE_REFUSAL } from './config.ts';
import { removeVietnameseAccents } from './attributes.ts';
import type { ProductCandidate, RejectedCandidate, RiskTier, StructuredQuery } from './types.ts';

const ACCENTED_RED_FLAG_PATTERN =
  /(?<![\p{L}\p{N}])(hàng giả|hàng nhái|pha trộn|kích ứng|cận date|hết hạn|kem trộn|bóc phốt|fake)(?![\p{L}\p{N}])/iu;
const NEGATED_ACCENTED_PATTERN =
  /(không|chống|tránh|sạch)\s+(?:gây|bị|có|phải|làm\s+)?\s*(hàng giả|hàng nhái|pha trộn|kích ứng|cận date|fake)/iu;
const ASCII_RED_FLAG_PATTERN =
  /(?<!chinh\s)(?<![a-z0-9])(hang gia|hang nhai|pha tron|kich ung nang|can date|kem tron|boc phot|fake)(?![a-z0-9])/i;
const NEGATED_ASCII_PATTERN =
  /(khong|chong|tranh|sach)\s+(?:gay|bi|co|phai|lam\s+)?\s*(hang gia|hang nhai|pha tron|kich ung|can date|fake)/i;

export function hasCommunityRedFlag(notes?: string): boolean {
  if (!notes) return false;
  const clauses = notes.split(/[,.;:!?()\n]+/).map((s) => s.trim()).filter(Boolean);
  const isPureAscii = notes === removeVietnameseAccents(notes);

  for (const clause of clauses) {
    const lower = clause.toLowerCase();
    if (!isPureAscii) {
      if (ACCENTED_RED_FLAG_PATTERN.test(lower) && !NEGATED_ACCENTED_PATTERN.test(lower)) {
        return true;
      }
    } else {
      if (ASCII_RED_FLAG_PATTERN.test(lower) && !NEGATED_ASCII_PATTERN.test(lower)) {
        return true;
      }
    }
  }
  return false;
}

const GROUP_A_ALLOWED_SHOPS = new Set(['SHOPEE_MALL', 'FLAGSHIP_STORE', 'YEU_THICH_PLUS']);

export interface AntiFakeAuditResult {
  passed: ProductCandidate[];
  rejected: RejectedCandidate[];
  unsafeDemandBlocked: boolean;
  refusalMessage: string | null;
}

export function isCleanShopeeHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return u.hostname === 'shopee.vn' || u.hostname === 'www.shopee.vn';
  } catch {
    return false;
  }
}

export function auditCandidateSafety(
  candidate: ProductCandidate,
  riskTier: RiskTier,
  query: StructuredQuery,
): RejectedCandidate | null {
  if (!isCleanShopeeHost(candidate.product_url) || !isCleanShopeeHost(candidate.fallback_mall_url)) {
    return {
      id: candidate.id,
      name: candidate.name,
      code: 'INVALID_URL',
      reason: 'Đường dẫn không thuộc tên miền hợp lệ shopee.vn.',
    };
  }

  // Strict attribute gate: never mix incompatible skin/usage types
  if (query.category !== 'tong_hop' && candidate.category !== query.category) {
    return {
      id: candidate.id,
      name: candidate.name,
      code: 'ATTRIBUTE_MISMATCH',
      reason: `Sai danh mục sản phẩm (${candidate.category} != ${query.category}).`,
    };
  }

  const reqTarget = query.hard_attributes.target_type;
  if (reqTarget !== 'pho_thong' && !candidate.target_types.includes(reqTarget)) {
    // Allow close parent skin types (e.g. da_kho_nhay_cam satisfies da_kho or da_nhay_cam), never cross da_dau vs da_kho!
    const compatible =
      (reqTarget === 'da_kho' && candidate.target_types.includes('da_kho_nhay_cam')) ||
      (reqTarget === 'da_nhay_cam' && candidate.target_types.includes('da_kho_nhay_cam')) ||
      (reqTarget === 'da_dau' && candidate.target_types.includes('da_dau_mun'));
    if (!compatible) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: 'ATTRIBUTE_MISMATCH',
        reason: `Không khớp thuộc tính cứng target_type=${reqTarget}.`,
      };
    }
  }

  if (query.hard_attributes.brand_preference && candidate.brand !== query.hard_attributes.brand_preference) {
    return {
      id: candidate.id,
      name: candidate.name,
      code: 'ATTRIBUTE_MISMATCH',
      reason: `Khác thương hiệu yêu cầu (${query.hard_attributes.brand_preference}).`,
    };
  }

  if (query.hard_attributes.max_price !== null && candidate.current_price > query.hard_attributes.max_price) {
    return {
      id: candidate.id,
      name: candidate.name,
      code: 'OVER_MAX_PRICE',
      reason: `Vượt ngân sách tối đa (${candidate.current_price}đ > ${query.hard_attributes.max_price}đ).`,
    };
  }

  // Group A: High Health Risk
  if (riskTier === 'A') {
    if (!GROUP_A_ALLOWED_SHOPS.has(candidate.shop_tier)) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: 'UNTRUSTED_SHOP_GROUP_A',
        reason: 'Nhóm A bắt buộc Shopee Mall, Flagship Store hoặc Yêu Thích+.',
      };
    }

    if (candidate.has_community_red_flag || hasCommunityRedFlag(candidate.community_notes)) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: 'COMMUNITY_RED_FLAG',
        reason: 'Phát hiện phốt hàng giả/kích ứng/pha trộn/cận date từ cộng đồng.',
      };
    }

    if (
      candidate.official_list_price > 0 &&
      candidate.current_price < candidate.official_list_price * 0.65 &&
      !candidate.is_official_mall_flash_sale
    ) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: 'FAKE_PRICE_TRAP',
        reason: 'Giá rẻ bất thường >35% so với giá hãng nhưng không phải Flash Sale Mall chính thức.',
      };
    }
  } else if (riskTier === 'B') {
    // Group B: Medium Risk
    if (candidate.rating < 4.7) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: 'LOW_RATING_GROUP_B',
        reason: `Đánh giá ${candidate.rating} < 4.7/5.0 tối thiểu của Nhóm B.`,
      };
    }
    if (candidate.sold_count < 100) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: 'LOW_SOLD_GROUP_B',
        reason: `Lượt bán ${candidate.sold_count} < 100 tối thiểu của Nhóm B.`,
      };
    }
  } else {
    // Group C: Low Risk — allow normal shops only if sold >= 500 & rating >= 4.6
    const isTrustedShop = GROUP_A_ALLOWED_SHOPS.has(candidate.shop_tier) || candidate.shop_tier === 'YEU_THICH';
    if (candidate.rating < 4.6 || (!isTrustedShop && candidate.sold_count < 500)) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: 'LOW_TRUST_GROUP_C',
        reason: 'Nhóm C shop thường phải đạt >= 500 lượt bán và >= 4.6 sao.',
      };
    }
  }

  return null;
}

export function filterCandidatesBySafety(
  candidates: ProductCandidate[],
  query: StructuredQuery,
): AntiFakeAuditResult {
  const passed: ProductCandidate[] = [];
  const rejected: RejectedCandidate[] = [];

  for (const cand of candidates) {
    const failure = auditCandidateSafety(cand, query.risk_tier, query);
    if (failure) {
      rejected.push(failure);
    } else {
      passed.push(cand);
    }
  }

  if (query.wants_unsafe_cheap_group_a) {
    return {
      passed: [],
      rejected,
      unsafeDemandBlocked: true,
      refusalMessage: GROUP_A_UNSAFE_REFUSAL,
    };
  }

  return {
    passed,
    rejected,
    unsafeDemandBlocked: false,
    refusalMessage: null,
  };
}
