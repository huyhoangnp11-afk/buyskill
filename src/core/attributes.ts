import type { HardAttributes, OptimizationMode, RiskTier, StructuredQuery } from './types.ts';

export function removeVietnameseAccents(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function normalizeText(input: string): string {
  return removeVietnameseAccents(input)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function toSnakeSlug(input: string): string {
  return removeVietnameseAccents(input)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

interface CategoryRule {
  category: string;
  riskTier: RiskTier;
  patterns: RegExp[];
}

const CATEGORY_RULES: CategoryRule[] = [
  {
    category: 'sua_rua_mat',
    riskTier: 'A',
    patterns: [/sua rua mat/, /cleanser/, /gel rua mat/, /cerave/, /effaclar/],
  },
  {
    category: 'kem_chong_nang',
    riskTier: 'A',
    patterns: [/kem chong nang/, /chong nang/, /sunscreen/, /anthelios/],
  },
  {
    category: 'my_pham_skincare',
    riskTier: 'A',
    patterns: [/serum/, /kem duong/, /toner/, /tay trang/, /my pham/, /skincare/, /retinol/, /bha/],
  },
  {
    category: 'sua_dinh_duong',
    riskTier: 'A',
    patterns: [/sua bot/, /sua nuoc/, /ensure/, /sua cong thuc/, /sua cho be/, /sua nguoi gia/],
  },
  {
    category: 'thuc_pham_chuc_nang',
    riskTier: 'A',
    patterns: [/thuc pham chuc nang/, /tpcn/, /vitamin/, /omega/, /collagen/, /thuoc bo/, /men vi sinh/],
  },
  {
    category: 'me_va_be',
    riskTier: 'A',
    patterns: [/ta bim/, /tre so sinh/, /binh sua/, /me va be/, /an dam/],
  },
  {
    category: 'tay_rua_hoa_chat',
    riskTier: 'A',
    patterns: [/nuoc giat/, /nuoc rua chen/, /tay rua/, /nuoc lau san/],
  },
  {
    category: 'chuot_khong_day',
    riskTier: 'B',
    patterns: [/chuot khong day/, /chuot silent/, /chuot van phong/, /chuot gaming/, /logitech m\d+/, /chuot may tinh/],
  },
  {
    category: 'tai_nghe_bluetooth',
    riskTier: 'B',
    patterns: [/tai nghe/, /earbuds/, /tws/, /soundcore/, /airpods/, /headphone/],
  },
  {
    category: 'cu_sac_nhanh',
    riskTier: 'B',
    patterns: [/cu sac/, /coc sac/, /sac nhanh/, /sac gan/, /sac 20w/, /sac 30w/, /sac 65w/, /pin du phong/],
  },
  {
    category: 'gia_dung_dien',
    riskTier: 'B',
    patterns: [/noi chien/, /may say/, /am sieu toc/, /ban ui/, /may hut bui/, /locknlock/, /lock lock/, /binh giu nhiet/],
  },
  {
    category: 'laptop_dien_thoai',
    riskTier: 'B',
    patterns: [/laptop/, /may tinh xach tay/, /dien thoai/, /tablet/, /ipad/],
  },
  {
    category: 'vi_dieu_khien_esp32',
    riskTier: 'B',
    patterns: [/esp32/, /wroom\s*32/, /devkit/, /esp32\s*s3/],
  },
  {
    category: 'mach_cau_h_motor',
    riskTier: 'C',
    patterns: [/drv8833/, /tb6612/, /l298n/, /mach cau h/, /driver dong co/, /dieu khien dong co/],
  },
  {
    category: 'khung_xe_robot',
    riskTier: 'C',
    patterns: [/khung xe/, /xe robot/, /2wd/, /4wd/, /dong co giam toc/],
  },
  {
    category: 'cam_bien_sieu_am',
    riskTier: 'C',
    patterns: [/hc\s*sr04/, /sieu am/, /tcrt5000/, /do line/, /cam bien/],
  },
  {
    category: 'cap_sac_pho_thong',
    riskTier: 'C',
    patterns: [/cap sac/, /day sac/, /type c/, /lightning/, /hub chuyen doi/],
  },
  {
    category: 'op_lung_phu_kien',
    riskTier: 'C',
    patterns: [/op lung/, /cuong luc/, /gia do dien thoai/, /decor/, /tui chong soc/, /lot chuot/],
  },
];

const BRAND_RULES: Array<{ slug: string; pattern: RegExp }> = [
  { slug: 'cerave', pattern: /\bcerave\b/ },
  { slug: 'la_roche_posay', pattern: /\bla roche posay\b|\blrp\b|\beffaclar\b|\banthelios\b/ },
  { slug: 'ensure', pattern: /\bensure\b|\babbott\b/ },
  { slug: 'anker', pattern: /\banker\b|\bsoundcore\b/ },
  { slug: 'baseus', pattern: /\bbaseus\b/ },
  { slug: 'logitech', pattern: /\blogitech\b/ },
  { slug: 'locknlock', pattern: /\block\s*&?\s*lock\b|\blocknlock\b/ },
];

export function extractMaxPriceVnd(rawQuery: string): number | null {
  const norm = normalizeText(rawQuery);

  const trieumatch = norm.match(/(?:duoi|tam|khoang|toi da|max|<)?\s*(\d+(?:[.,]\d+)?)\s*(?:trieu|tr|cu)\b/);
  if (trieumatch) {
    const val = parseFloat(trieumatch[1].replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1_000_000);
  }

  const kMatch = norm.match(/(?:duoi|tam|khoang|toi da|max|<)?\s*(\d+(?:[.,]\d+)?)\s*(?:k|nghin|ngan)\b/);
  if (kMatch) {
    const val = parseFloat(kMatch[1].replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1_000);
  }

  const vndMatch = norm.match(/\b(\d{5,8})\s*(?:d|dong|vnd)\b/);
  if (vndMatch) {
    const val = parseInt(vndMatch[1], 10);
    if (Number.isFinite(val) && val >= 10_000) return val;
  }

  return null;
}

function inferTargetType(norm: string, category: string): string {
  if (norm.includes('da kho') && norm.includes('nhay cam')) return 'da_kho_nhay_cam';
  if (norm.includes('da kho')) return 'da_kho';
  if (norm.includes('da dau') && norm.includes('mun')) return 'da_dau_mun';
  if (norm.includes('da dau')) return 'da_dau';
  if (norm.includes('da nhay cam')) return 'da_nhay_cam';
  if (norm.includes('da hon hop')) return 'da_hon_hop';

  if (norm.includes('tre so sinh')) return 'tre_so_sinh';
  if (norm.includes('nguoi gia') || norm.includes('nguoi lon tuoi') || norm.includes('bo me')) return 'nguoi_lon_tuoi';

  if (norm.includes('gaming')) return 'gaming';
  if (norm.includes('silent') || norm.includes('van phong') || norm.includes('yen tinh') || norm.includes('chong on')) {
    return 'van_phong_silent';
  }
  if (norm.includes('iphone') || norm.includes('ios') || norm.includes('pd 20w')) return 'sac_nhanh_iphone_pd';
  if (norm.includes('type c') || norm.includes('android') || norm.includes('laptop')) return 'type_c_da_nang';

  if (category === 'sua_dinh_duong') return 'phuc_hoi_suc_khoe';
  if (category === 'gia_dung_dien') return 'gia_dinh_hang_ngay';
  return 'pho_thong';
}

export function inferOptimizationModeFromText(rawText: string): OptimizationMode | null {
  const norm = normalizeText(rawText);
  if (/(chung shop|cung shop|gom don|gop don|1 shop|mot shop)/.test(norm)) {
    return 'SAME_SHOP';
  }
  if (/(giao nhanh|hoa toc|can gap|nhan ngay|trong ngay|som nhat)/.test(norm)) {
    return 'FASTEST_DELIVERY';
  }
  if (/(gia re nhat|re nhat|tiet kiem nhat|toi uu gia|gia thap nhat)/.test(norm)) {
    return 'LOWEST_PRICE';
  }
  return null;
}

function detectUnsafeCheapGroupA(norm: string, riskTier: RiskTier, maxPrice: number | null): boolean {
  if (riskTier !== 'A') return false;
  const suspiciousPhrase =
    /(khong can mall|shop thuong|gia re nhat|re beo|troi noi|hang fake|xach tay sieu re|sieu re vai chuc|gia si re|mua cho re)/.test(
      norm,
    );
  const suspiciousLowPrice = maxPrice !== null && maxPrice <= 60_000;
  return suspiciousPhrase || suspiciousLowPrice;
}

export function extractStructuredQuery(rawQuery: string): StructuredQuery {
  const normalized = normalizeText(rawQuery);

  let category = 'tong_hop';
  let riskTier: RiskTier = 'B';

  for (const rule of CATEGORY_RULES) {
    if (rule.patterns.some((p) => p.test(normalized))) {
      category = rule.category;
      riskTier = rule.riskTier;
      break;
    }
  }

  let brandPreference: string | null = null;
  for (const b of BRAND_RULES) {
    if (b.pattern.test(normalized)) {
      brandPreference = b.slug;
      break;
    }
  }

  const maxPrice = extractMaxPriceVnd(rawQuery);
  const targetType = inferTargetType(normalized, category);
  const wantsUnsafeCheapGroupA = detectUnsafeCheapGroupA(normalized, riskTier, maxPrice);

  const hardAttributes: HardAttributes = {
    target_type: targetType,
    max_price: maxPrice,
    brand_preference: brandPreference,
  };

  const clarificationQuestions: string[] = [];
  if (category === 'tong_hop' || normalized.split(' ').length <= 2) {
    if (category === 'sua_rua_mat' && targetType === 'pho_thong') {
      clarificationQuestions.push(
        'Da bạn thuộc loại nào (da dầu mụn, da khô hay da nhạy cảm) và ngân sách tầm bao nhiêu?',
      );
    } else if (category === 'laptop_dien_thoai' && targetType === 'pho_thong' && !maxPrice) {
      clarificationQuestions.push('Bạn ưu tiên dùng cho nhu cầu gì (văn phòng, học tập hay gaming) và tầm giá tối đa bao nhiêu?');
    } else if (category === 'tong_hop') {
      clarificationQuestions.push('Bạn đang tìm cụ thể mặt hàng gì và mức ngân sách dự kiến tầm bao nhiêu?');
    }
  } else if (
    (category === 'sua_rua_mat' || category === 'kem_chong_nang' || category === 'my_pham_skincare') &&
    targetType === 'pho_thong' &&
    !brandPreference
  ) {
    clarificationQuestions.push('Da bạn là da dầu/mụn, da khô hay da nhạy cảm để mình lọc đúng hoạt chất an toàn?');
  }

  return {
    raw_query: rawQuery,
    normalized_query: normalized,
    category,
    risk_tier: riskTier,
    hard_attributes: hardAttributes,
    wants_unsafe_cheap_group_a: wantsUnsafeCheapGroupA,
    needs_clarification: clarificationQuestions.length > 0 && !wantsUnsafeCheapGroupA,
    clarification_questions: clarificationQuestions.slice(0, 2),
  };
}
