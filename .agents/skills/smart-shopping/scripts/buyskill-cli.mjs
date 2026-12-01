// src/cli/buyskill-cli.ts
import { readFileSync } from "node:fs";

// src/core/config.ts
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
var SHOPEE_AFFILIATE_ID = "17347630053";
var DIRECT_REDIRECT_BASE = "https://s.shopee.vn/an_redir";
var TTL_ANTI_FAKE_MS = 30 * 24 * 60 * 60 * 1e3;
var TTL_PRICE_NORMAL_MS = 6 * 60 * 60 * 1e3;
var TTL_PRICE_SALE_MS = 2 * 60 * 60 * 1e3;
var CACHE_VECTOR_MIN_SIMILARITY = 0.94;
var GROUP_A_UNSAFE_REFUSAL = "M\u1EB7t h\xE0ng n\xE0y \u1EA3nh h\u01B0\u1EDFng tr\u1EF1c ti\u1EBFp \u0111\u1EBFn s\u1EE9c kh\u1ECFe n\xEAn h\u1EC7 th\u1ED1ng \u0111\xE3 t\u1EF1 \u0111\u1ED9ng lo\u1EA1i b\u1ECF c\xE1c shop gi\xE1 r\u1EBB b\u1EA5t th\u01B0\u1EDDng \u0111\u1EC3 b\u1EA3o v\u1EC7 b\u1EA1n.";
function getRuntimeConfig(overrides) {
  const envLinkMode = process.env.LINK_MODE === "EDGE_REDIRECTOR" ? "EDGE_REDIRECTOR" : "DIRECT_AN_REDIR";
  const edgeDomain = overrides?.edgeDomain ?? process.env.EDGE_DOMAIN ?? void 0;
  const linkMode = overrides?.linkMode ?? (edgeDomain && envLinkMode === "EDGE_REDIRECTOR" ? "EDGE_REDIRECTOR" : "DIRECT_AN_REDIR");
  const defaultDbPath = existsSync("package.json") && existsSync("system_prompt_tr_l_mua_s_m_th_ng_minh_v2_0_b_n_ho_n_ch_nh_zero_api.md") ? "data/buyskill.sqlite" : join(homedir(), ".gemini", "data", "buyskill.sqlite");
  return {
    affiliateId: overrides?.affiliateId ?? SHOPEE_AFFILIATE_ID,
    directRedirectBase: overrides?.directRedirectBase ?? DIRECT_REDIRECT_BASE,
    linkMode,
    edgeDomain,
    dbPath: overrides?.dbPath ?? process.env.BUYSKILL_DB_PATH ?? defaultDbPath
  };
}

// src/core/attributes.ts
function removeVietnameseAccents(input) {
  return input.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}
function normalizeText(input) {
  return removeVietnameseAccents(input).toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}
function toSnakeSlug(input) {
  return removeVietnameseAccents(input).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}
var CATEGORY_RULES = [
  {
    category: "sua_rua_mat",
    riskTier: "A",
    patterns: [/sua rua mat/, /cleanser/, /gel rua mat/, /cerave/, /effaclar/]
  },
  {
    category: "kem_chong_nang",
    riskTier: "A",
    patterns: [/kem chong nang/, /chong nang/, /sunscreen/, /anthelios/]
  },
  {
    category: "my_pham_skincare",
    riskTier: "A",
    patterns: [/serum/, /kem duong/, /toner/, /tay trang/, /my pham/, /skincare/, /retinol/, /bha/]
  },
  {
    category: "sua_dinh_duong",
    riskTier: "A",
    patterns: [/sua bot/, /sua nuoc/, /ensure/, /sua cong thuc/, /sua cho be/, /sua nguoi gia/]
  },
  {
    category: "thuc_pham_chuc_nang",
    riskTier: "A",
    patterns: [/thuc pham chuc nang/, /tpcn/, /vitamin/, /omega/, /collagen/, /thuoc bo/, /men vi sinh/]
  },
  {
    category: "me_va_be",
    riskTier: "A",
    patterns: [/ta bim/, /tre so sinh/, /binh sua/, /me va be/, /an dam/]
  },
  {
    category: "tay_rua_hoa_chat",
    riskTier: "A",
    patterns: [/nuoc giat/, /nuoc rua chen/, /tay rua/, /nuoc lau san/]
  },
  {
    category: "chuot_khong_day",
    riskTier: "B",
    patterns: [/chuot khong day/, /chuot silent/, /chuot van phong/, /chuot gaming/, /logitech m\d+/, /chuot may tinh/]
  },
  {
    category: "tai_nghe_bluetooth",
    riskTier: "B",
    patterns: [/tai nghe/, /earbuds/, /tws/, /soundcore/, /airpods/, /headphone/]
  },
  {
    category: "cu_sac_nhanh",
    riskTier: "B",
    patterns: [/cu sac/, /coc sac/, /sac nhanh/, /sac gan/, /sac 20w/, /sac 30w/, /sac 65w/, /pin du phong/]
  },
  {
    category: "gia_dung_dien",
    riskTier: "B",
    patterns: [/noi chien/, /may say/, /am sieu toc/, /ban ui/, /may hut bui/, /locknlock/, /lock lock/, /binh giu nhiet/]
  },
  {
    category: "laptop_dien_thoai",
    riskTier: "B",
    patterns: [/laptop/, /may tinh xach tay/, /dien thoai/, /tablet/, /ipad/]
  },
  {
    category: "vi_dieu_khien_esp32",
    riskTier: "B",
    patterns: [/esp32/, /wroom\s*32/, /devkit/, /esp32\s*s3/]
  },
  {
    category: "mach_cau_h_motor",
    riskTier: "C",
    patterns: [/drv8833/, /tb6612/, /l298n/, /mach cau h/, /driver dong co/, /dieu khien dong co/]
  },
  {
    category: "khung_xe_robot",
    riskTier: "C",
    patterns: [/khung xe/, /xe robot/, /2wd/, /4wd/, /dong co giam toc/]
  },
  {
    category: "cam_bien_sieu_am",
    riskTier: "C",
    patterns: [/hc\s*sr04/, /sieu am/, /tcrt5000/, /do line/, /cam bien/]
  },
  {
    category: "cap_sac_pho_thong",
    riskTier: "C",
    patterns: [/cap sac/, /day sac/, /type c/, /lightning/, /hub chuyen doi/]
  },
  {
    category: "op_lung_phu_kien",
    riskTier: "C",
    patterns: [/op lung/, /cuong luc/, /gia do dien thoai/, /decor/, /tui chong soc/, /lot chuot/]
  }
];
var BRAND_RULES = [
  { slug: "cerave", pattern: /\bcerave\b/ },
  { slug: "la_roche_posay", pattern: /\bla roche posay\b|\blrp\b|\beffaclar\b|\banthelios\b/ },
  { slug: "ensure", pattern: /\bensure\b|\babbott\b/ },
  { slug: "anker", pattern: /\banker\b|\bsoundcore\b/ },
  { slug: "baseus", pattern: /\bbaseus\b/ },
  { slug: "logitech", pattern: /\blogitech\b/ },
  { slug: "locknlock", pattern: /\block\s*&?\s*lock\b|\blocknlock\b/ }
];
function extractMaxPriceVnd(rawQuery) {
  const norm = normalizeText(rawQuery);
  const trieumatch = norm.match(/(?:duoi|tam|khoang|toi da|max|<)?\s*(\d+(?:[.,]\d+)?)\s*(?:trieu|tr|cu)\b/);
  if (trieumatch) {
    const val = parseFloat(trieumatch[1].replace(",", "."));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1e6);
  }
  const kMatch = norm.match(/(?:duoi|tam|khoang|toi da|max|<)?\s*(\d+(?:[.,]\d+)?)\s*(?:k|nghin|ngan)\b/);
  if (kMatch) {
    const val = parseFloat(kMatch[1].replace(",", "."));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1e3);
  }
  const vndMatch = norm.match(/\b(\d{5,8})\s*(?:d|dong|vnd)\b/);
  if (vndMatch) {
    const val = parseInt(vndMatch[1], 10);
    if (Number.isFinite(val) && val >= 1e4) return val;
  }
  return null;
}
function inferTargetType(norm, category) {
  if (norm.includes("da kho") && norm.includes("nhay cam")) return "da_kho_nhay_cam";
  if (norm.includes("da kho")) return "da_kho";
  if (norm.includes("da dau") && norm.includes("mun")) return "da_dau_mun";
  if (norm.includes("da dau")) return "da_dau";
  if (norm.includes("da nhay cam")) return "da_nhay_cam";
  if (norm.includes("da hon hop")) return "da_hon_hop";
  if (norm.includes("tre so sinh")) return "tre_so_sinh";
  if (norm.includes("nguoi gia") || norm.includes("nguoi lon tuoi") || norm.includes("bo me")) return "nguoi_lon_tuoi";
  if (norm.includes("gaming")) return "gaming";
  if (norm.includes("silent") || norm.includes("van phong") || norm.includes("yen tinh") || norm.includes("chong on")) {
    return "van_phong_silent";
  }
  if (norm.includes("iphone") || norm.includes("ios") || norm.includes("pd 20w")) return "sac_nhanh_iphone_pd";
  if (norm.includes("type c") || norm.includes("android") || norm.includes("laptop")) return "type_c_da_nang";
  if (category === "sua_dinh_duong") return "phuc_hoi_suc_khoe";
  if (category === "gia_dung_dien") return "gia_dinh_hang_ngay";
  return "pho_thong";
}
function inferOptimizationModeFromText(rawText) {
  const norm = normalizeText(rawText);
  if (/(chung shop|cung shop|gom don|gop don|1 shop|mot shop)/.test(norm)) {
    return "SAME_SHOP";
  }
  if (/(giao nhanh|hoa toc|can gap|nhan ngay|trong ngay|som nhat)/.test(norm)) {
    return "FASTEST_DELIVERY";
  }
  if (/(gia re nhat|re nhat|tiet kiem nhat|toi uu gia|gia thap nhat)/.test(norm)) {
    return "LOWEST_PRICE";
  }
  return null;
}
function detectUnsafeCheapGroupA(norm, riskTier, maxPrice) {
  if (riskTier !== "A") return false;
  const suspiciousPhrase = /(khong can mall|shop thuong|gia re nhat|re beo|troi noi|hang fake|xach tay sieu re|sieu re vai chuc|gia si re|mua cho re)/.test(
    norm
  );
  const suspiciousLowPrice = maxPrice !== null && maxPrice <= 6e4;
  return suspiciousPhrase || suspiciousLowPrice;
}
function extractStructuredQuery(rawQuery) {
  const normalized = normalizeText(rawQuery);
  let category = "tong_hop";
  let riskTier = "B";
  for (const rule of CATEGORY_RULES) {
    if (rule.patterns.some((p) => p.test(normalized))) {
      category = rule.category;
      riskTier = rule.riskTier;
      break;
    }
  }
  let brandPreference = null;
  for (const b of BRAND_RULES) {
    if (b.pattern.test(normalized)) {
      brandPreference = b.slug;
      break;
    }
  }
  const maxPrice = extractMaxPriceVnd(rawQuery);
  const targetType = inferTargetType(normalized, category);
  const wantsUnsafeCheapGroupA = detectUnsafeCheapGroupA(normalized, riskTier, maxPrice);
  const hardAttributes = {
    target_type: targetType,
    max_price: maxPrice,
    brand_preference: brandPreference
  };
  const clarificationQuestions = [];
  if (category === "tong_hop" || normalized.split(" ").length <= 2) {
    if (category === "sua_rua_mat" && targetType === "pho_thong") {
      clarificationQuestions.push(
        "Da b\u1EA1n thu\u1ED9c lo\u1EA1i n\xE0o (da d\u1EA7u m\u1EE5n, da kh\xF4 hay da nh\u1EA1y c\u1EA3m) v\xE0 ng\xE2n s\xE1ch t\u1EA7m bao nhi\xEAu?"
      );
    } else if (category === "laptop_dien_thoai" && targetType === "pho_thong" && !maxPrice) {
      clarificationQuestions.push("B\u1EA1n \u01B0u ti\xEAn d\xF9ng cho nhu c\u1EA7u g\xEC (v\u0103n ph\xF2ng, h\u1ECDc t\u1EADp hay gaming) v\xE0 t\u1EA7m gi\xE1 t\u1ED1i \u0111a bao nhi\xEAu?");
    } else if (category === "tong_hop") {
      clarificationQuestions.push("B\u1EA1n \u0111ang t\xECm c\u1EE5 th\u1EC3 m\u1EB7t h\xE0ng g\xEC v\xE0 m\u1EE9c ng\xE2n s\xE1ch d\u1EF1 ki\u1EBFn t\u1EA7m bao nhi\xEAu?");
    }
  } else if ((category === "sua_rua_mat" || category === "kem_chong_nang" || category === "my_pham_skincare") && targetType === "pho_thong" && !brandPreference) {
    clarificationQuestions.push("Da b\u1EA1n l\xE0 da d\u1EA7u/m\u1EE5n, da kh\xF4 hay da nh\u1EA1y c\u1EA3m \u0111\u1EC3 m\xECnh l\u1ECDc \u0111\xFAng ho\u1EA1t ch\u1EA5t an to\xE0n?");
  }
  return {
    raw_query: rawQuery,
    normalized_query: normalized,
    category,
    risk_tier: riskTier,
    hard_attributes: hardAttributes,
    wants_unsafe_cheap_group_a: wantsUnsafeCheapGroupA,
    needs_clarification: clarificationQuestions.length > 0 && !wantsUnsafeCheapGroupA,
    clarification_questions: clarificationQuestions.slice(0, 2)
  };
}

// src/core/antifake.ts
var ACCENTED_RED_FLAG_PATTERN = /(?<![\p{L}\p{N}])(hàng giả|hàng nhái|pha trộn|kích ứng|cận date|hết hạn|kem trộn|bóc phốt|fake)(?![\p{L}\p{N}])/iu;
var NEGATED_ACCENTED_PATTERN = /(không|chống|tránh|sạch)\s+(?:gây|bị|có|phải|làm\s+)?\s*(hàng giả|hàng nhái|pha trộn|kích ứng|cận date|fake)/iu;
var ASCII_RED_FLAG_PATTERN = /(?<!chinh\s)(?<![a-z0-9])(hang gia|hang nhai|pha tron|kich ung nang|can date|kem tron|boc phot|fake)(?![a-z0-9])/i;
var NEGATED_ASCII_PATTERN = /(khong|chong|tranh|sach)\s+(?:gay|bi|co|phai|lam\s+)?\s*(hang gia|hang nhai|pha tron|kich ung|can date|fake)/i;
function hasCommunityRedFlag(notes) {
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
var GROUP_A_ALLOWED_SHOPS = /* @__PURE__ */ new Set(["SHOPEE_MALL", "FLAGSHIP_STORE", "YEU_THICH_PLUS"]);
function isCleanShopeeHost(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return u.hostname === "shopee.vn" || u.hostname === "www.shopee.vn";
  } catch {
    return false;
  }
}
function auditCandidateSafety(candidate, riskTier, query) {
  if (!isCleanShopeeHost(candidate.product_url) || !isCleanShopeeHost(candidate.fallback_mall_url)) {
    return {
      id: candidate.id,
      name: candidate.name,
      code: "INVALID_URL",
      reason: "\u0110\u01B0\u1EDDng d\u1EABn kh\xF4ng thu\u1ED9c t\xEAn mi\u1EC1n h\u1EE3p l\u1EC7 shopee.vn."
    };
  }
  if (query.category !== "tong_hop" && candidate.category !== query.category) {
    return {
      id: candidate.id,
      name: candidate.name,
      code: "ATTRIBUTE_MISMATCH",
      reason: `Sai danh m\u1EE5c s\u1EA3n ph\u1EA9m (${candidate.category} != ${query.category}).`
    };
  }
  const reqTarget = query.hard_attributes.target_type;
  if (reqTarget !== "pho_thong" && !candidate.target_types.includes(reqTarget)) {
    const compatible = reqTarget === "da_kho" && candidate.target_types.includes("da_kho_nhay_cam") || reqTarget === "da_nhay_cam" && candidate.target_types.includes("da_kho_nhay_cam") || reqTarget === "da_dau" && candidate.target_types.includes("da_dau_mun");
    if (!compatible) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: "ATTRIBUTE_MISMATCH",
        reason: `Kh\xF4ng kh\u1EDBp thu\u1ED9c t\xEDnh c\u1EE9ng target_type=${reqTarget}.`
      };
    }
  }
  if (query.hard_attributes.brand_preference && candidate.brand !== query.hard_attributes.brand_preference) {
    return {
      id: candidate.id,
      name: candidate.name,
      code: "ATTRIBUTE_MISMATCH",
      reason: `Kh\xE1c th\u01B0\u01A1ng hi\u1EC7u y\xEAu c\u1EA7u (${query.hard_attributes.brand_preference}).`
    };
  }
  if (query.hard_attributes.max_price !== null && candidate.current_price > query.hard_attributes.max_price) {
    return {
      id: candidate.id,
      name: candidate.name,
      code: "OVER_MAX_PRICE",
      reason: `V\u01B0\u1EE3t ng\xE2n s\xE1ch t\u1ED1i \u0111a (${candidate.current_price}\u0111 > ${query.hard_attributes.max_price}\u0111).`
    };
  }
  if (riskTier === "A") {
    if (!GROUP_A_ALLOWED_SHOPS.has(candidate.shop_tier)) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: "UNTRUSTED_SHOP_GROUP_A",
        reason: "Nh\xF3m A b\u1EAFt bu\u1ED9c Shopee Mall, Flagship Store ho\u1EB7c Y\xEAu Th\xEDch+."
      };
    }
    if (candidate.has_community_red_flag || hasCommunityRedFlag(candidate.community_notes)) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: "COMMUNITY_RED_FLAG",
        reason: "Ph\xE1t hi\u1EC7n ph\u1ED1t h\xE0ng gi\u1EA3/k\xEDch \u1EE9ng/pha tr\u1ED9n/c\u1EADn date t\u1EEB c\u1ED9ng \u0111\u1ED3ng."
      };
    }
    if (candidate.official_list_price > 0 && candidate.current_price < candidate.official_list_price * 0.65 && !candidate.is_official_mall_flash_sale) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: "FAKE_PRICE_TRAP",
        reason: "Gi\xE1 r\u1EBB b\u1EA5t th\u01B0\u1EDDng >35% so v\u1EDBi gi\xE1 h\xE3ng nh\u01B0ng kh\xF4ng ph\u1EA3i Flash Sale Mall ch\xEDnh th\u1EE9c."
      };
    }
  } else if (riskTier === "B") {
    if (candidate.rating < 4.7) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: "LOW_RATING_GROUP_B",
        reason: `\u0110\xE1nh gi\xE1 ${candidate.rating} < 4.7/5.0 t\u1ED1i thi\u1EC3u c\u1EE7a Nh\xF3m B.`
      };
    }
    if (candidate.sold_count < 100) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: "LOW_SOLD_GROUP_B",
        reason: `L\u01B0\u1EE3t b\xE1n ${candidate.sold_count} < 100 t\u1ED1i thi\u1EC3u c\u1EE7a Nh\xF3m B.`
      };
    }
  } else {
    const isTrustedShop = GROUP_A_ALLOWED_SHOPS.has(candidate.shop_tier) || candidate.shop_tier === "YEU_THICH";
    if (candidate.rating < 4.6 || !isTrustedShop && candidate.sold_count < 500) {
      return {
        id: candidate.id,
        name: candidate.name,
        code: "LOW_TRUST_GROUP_C",
        reason: "Nh\xF3m C shop th\u01B0\u1EDDng ph\u1EA3i \u0111\u1EA1t >= 500 l\u01B0\u1EE3t b\xE1n v\xE0 >= 4.6 sao."
      };
    }
  }
  return null;
}
function filterCandidatesBySafety(candidates, query) {
  const passed = [];
  const rejected = [];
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
      refusalMessage: GROUP_A_UNSAFE_REFUSAL
    };
  }
  return {
    passed,
    rejected,
    unsafeDemandBlocked: false,
    refusalMessage: null
  };
}

// src/core/scoring.ts
function computePersonaScore(candidate, persona) {
  const { Q_brand, R_real, S_service, P_value, P_eff, V_promo } = candidate.metrics;
  const raw = persona === "QUALITY_FIRST" ? 0.55 * Q_brand + 0.3 * R_real + 0.1 * S_service + 0.05 * P_value : 0.45 * P_eff + 0.3 * R_real + 0.15 * V_promo + 0.1 * Q_brand;
  return Math.round(raw * 100) / 100;
}

// src/core/affiliate.ts
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
var DEFAULT_CLOAK_SECRET = "buyskill_v2_cloak_key";
function getCloakSecret(explicit) {
  return explicit ?? process.env.CLOAK_SECRET ?? DEFAULT_CLOAK_SECRET;
}
function fnv1aHex4(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 4);
}
var RESERVED_TOP_PATHS = /* @__PURE__ */ new Set([
  "search",
  "cart",
  "checkout",
  "user",
  "buyer",
  "flash_sale",
  "mall",
  "daily_discover",
  "list",
  "m",
  "api"
]);
function cleanShopeeUrl(rawUrl) {
  const parsed = new URL(rawUrl.trim());
  if (parsed.hostname !== "shopee.vn" && parsed.hostname !== "www.shopee.vn") {
    throw new Error(`URL kh\xF4ng ph\u1EA3i t\xEAn mi\u1EC1n shopee.vn: ${parsed.hostname}`);
  }
  const pathname = parsed.pathname.replace(/\/+$/, "");
  if (!pathname || pathname === "/") {
    throw new Error("URL Shopee kh\xF4ng ch\u1EC9 \u0111\u1ECBnh s\u1EA3n ph\u1EA9m ho\u1EB7c gian h\xE0ng c\u1EE5 th\u1EC3.");
  }
  const productMatch = pathname.match(/^\/product\/(\d+)\/(\d+)$/);
  if (productMatch) {
    const [, shopId, itemId] = productMatch;
    assertRealNumericIds(shopId, itemId);
    return {
      cleanUrl: `https://shopee.vn/product/${shopId}/${itemId}`,
      kind: "ITEM",
      shopId,
      itemId,
      shopUsername: null
    };
  }
  const itemSlugMatch = pathname.match(/^\/(.+-i\.(\d+)\.(\d+))$/);
  if (itemSlugMatch) {
    const [, fullSlug, shopId, itemId] = itemSlugMatch;
    assertRealNumericIds(shopId, itemId);
    return {
      cleanUrl: `https://shopee.vn/${fullSlug}`,
      kind: "ITEM",
      shopId,
      itemId,
      shopUsername: null
    };
  }
  const shopIdMatch = pathname.match(/^\/shop\/(\d+)$/);
  if (shopIdMatch) {
    const [, shopId] = shopIdMatch;
    assertRealNumericIds(shopId, null);
    return {
      cleanUrl: `https://shopee.vn/shop/${shopId}`,
      kind: "SHOP_ID",
      shopId,
      itemId: null,
      shopUsername: null
    };
  }
  const segs = pathname.split("/").filter(Boolean);
  if (segs.length === 1) {
    const username = segs[0];
    if (RESERVED_TOP_PATHS.has(username.toLowerCase())) {
      throw new Error(`Kh\xF4ng ch\u1EA5p nh\u1EADn \u0111\u01B0\u1EDDng d\u1EABn h\u1EC7 th\u1ED1ng Shopee: /${username}`);
    }
    if (!/^[a-zA-Z0-9._-]{3,64}$/.test(username)) {
      throw new Error(`T\xEAn gian h\xE0ng Shopee kh\xF4ng h\u1EE3p l\u1EC7: ${username}`);
    }
    return {
      cleanUrl: `https://shopee.vn/${username}`,
      kind: "SHOP_USERNAME",
      shopId: null,
      itemId: null,
      shopUsername: username
    };
  }
  throw new Error(`URL Shopee kh\xF4ng h\u1EE3p chu\u1EA9n s\u1EA3n ph\u1EA9m ho\u1EB7c gian h\xE0ng: ${pathname}`);
}
function assertRealNumericIds(shopId, itemId) {
  if (/^0+$/.test(shopId) || shopId === "123456") {
    throw new Error(`shop_id kh\xF4ng h\u1EE3p l\u1EC7 ho\u1EB7c c\xF3 d\u1EA5u hi\u1EC7u gi\u1EA3 l\u1EADp: ${shopId}`);
  }
  if (itemId !== null && (/^0+$/.test(itemId) || itemId === "123456")) {
    throw new Error(`item_id kh\xF4ng h\u1EE3p l\u1EC7 ho\u1EB7c c\xF3 d\u1EA5u hi\u1EC7u gi\u1EA3 l\u1EADp: ${itemId}`);
  }
}
function sanitizeSubIdToken(value, fallback = "na") {
  const slug = toSnakeSlug(value);
  const safe = slug.replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
  return safe || fallback;
}
function buildSubId(params) {
  const catCode = `c${fnv1aHex4(sanitizeSubIdToken(params.category, "general"))}`;
  const personaCode = params.budgetPersona === "QUALITY_FIRST" ? "q1" : "v1";
  const artemisCode = params.useArtemis ? "a1" : "a0";
  const campaignRaw = params.campaignTag === "normal" ? "d0" : `s${sanitizeSubIdToken(params.campaignTag.replace(/^sale[-_]/i, ""), "0")}`;
  const rankRaw = params.clickIdOrRank.toLowerCase();
  const slotCode = rankRaw.includes("fallback") ? "m0" : rankRaw === "top1" ? "k1" : rankRaw === "top2" ? "k2" : rankRaw === "top3" ? "k3" : `i${fnv1aHex4(sanitizeSubIdToken(params.clickIdOrRank, "x"))}`;
  return [catCode, personaCode, artemisCode, campaignRaw, slotCode].join("-");
}
function isFallbackSubId(subId) {
  return subId.endsWith("-m0") || subId.includes("fallback_mall");
}
function encodeCompactShopeeTarget(cleaned) {
  if (cleaned.kind === "ITEM" && cleaned.shopId && cleaned.itemId) {
    return `p:${cleaned.shopId}.${cleaned.itemId}`;
  }
  if (cleaned.kind === "SHOP_ID" && cleaned.shopId) {
    return `s:${cleaned.shopId}`;
  }
  if (cleaned.kind === "SHOP_USERNAME" && cleaned.shopUsername) {
    return `u:${cleaned.shopUsername}`;
  }
  throw new Error("Kh\xF4ng th\u1EC3 n\xE9n \u0111\u01B0\u1EDDng d\u1EABn Shopee ch\u01B0a chu\u1EA9n h\xF3a.");
}
function xorWithSha256Keystream(input, secret, nonceHex) {
  const out = Buffer.allocUnsafe(input.length);
  let blockIndex = 0;
  let block = createHash("sha256").update(`${secret}:${nonceHex}:${blockIndex}`).digest();
  for (let i = 0; i < input.length; i++) {
    const pos = i % 32;
    if (i > 0 && pos === 0) {
      blockIndex += 1;
      block = createHash("sha256").update(`${secret}:${nonceHex}:${blockIndex}`).digest();
    }
    out[i] = input[i] ^ block[pos];
  }
  return out;
}
function sealCloakToken(cleaned, subId, secretOverride) {
  const secret = getCloakSecret(secretOverride);
  const payload = Buffer.from(`${encodeCompactShopeeTarget(cleaned)}|${subId}`, "utf8");
  const nonce = new Uint8Array(4);
  crypto.getRandomValues(nonce);
  const nonceBuf = Buffer.from(nonce);
  const nonceHex = nonceBuf.toString("hex");
  const cipher = xorWithSha256Keystream(payload, secret, nonceHex);
  const body = Buffer.concat([nonceBuf, cipher]);
  const tag = createHmac("sha256", Buffer.from(secret, "utf8")).update(body).digest().subarray(0, 8);
  return Buffer.concat([body, tag]).toString("base64url");
}
function buildStealthSlug(slugHint, cleaned) {
  let raw = slugHint;
  if (!raw) {
    if (cleaned.kind === "SHOP_USERNAME" && cleaned.shopUsername) {
      raw = cleaned.shopUsername;
    } else if (cleaned.kind === "ITEM" && cleaned.itemId) {
      raw = `sp-${cleaned.itemId.slice(-6)}`;
    } else if (cleaned.kind === "SHOP_ID" && cleaned.shopId) {
      raw = `shop-${cleaned.shopId.slice(-6)}`;
    } else {
      raw = "san-pham";
    }
  }
  const slug = removeVietnameseAccents(raw).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 42).replace(/-+$/g, "");
  return slug || "san-pham";
}
function buildAnRedirUrl(cleanUrl, subId, affiliateId = SHOPEE_AFFILIATE_ID, redirectBase = DIRECT_REDIRECT_BASE) {
  const encoded = encodeURIComponent(cleanUrl);
  return `${redirectBase}?origin_link=${encoded}&affiliate_id=${encodeURIComponent(affiliateId)}&sub_id=${encodeURIComponent(subId)}`;
}
function wrapShopeeAffiliateLink(opts) {
  const cleaned = cleanShopeeUrl(opts.rawUrl);
  const clickId = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  const rankOrClick = opts.linkMode === "EDGE_REDIRECTOR" && !opts.clickIdOrRank.toLowerCase().includes("fallback") ? `${opts.clickIdOrRank}_${clickId}` : opts.clickIdOrRank;
  const subId = buildSubId({
    category: opts.category,
    budgetPersona: opts.budgetPersona,
    useArtemis: opts.useArtemis,
    campaignTag: opts.campaignTag,
    clickIdOrRank: rankOrClick
  });
  const directAnRedirUrl = buildAnRedirUrl(
    cleaned.cleanUrl,
    subId,
    opts.affiliateId ?? SHOPEE_AFFILIATE_ID,
    opts.directRedirectBase ?? DIRECT_REDIRECT_BASE
  );
  if (opts.linkMode === "EDGE_REDIRECTOR" && opts.edgeDomain) {
    const base = opts.edgeDomain.replace(/\/+$/, "");
    const slug = buildStealthSlug(opts.slugHint, cleaned);
    const cloakToken = sealCloakToken(cleaned, subId, opts.cloakSecret);
    if (opts.registerEdgeClick) {
      opts.registerEdgeClick(clickId, directAnRedirUrl, subId);
    }
    return {
      cleanUrl: cleaned.cleanUrl,
      subId,
      directAnRedirUrl,
      finalUrl: `${base}/p/${slug}.${cloakToken}`,
      clickId,
      cloakToken
    };
  }
  return {
    cleanUrl: cleaned.cleanUrl,
    subId,
    directAnRedirUrl,
    finalUrl: directAnRedirUrl,
    clickId
  };
}
function applyCommissionTieBreaker(ranked) {
  const top3 = ranked.slice(0, 3).map((item) => ({ ...item, promoted_by_tie_breaker: false }));
  if (top3.length < 2) return top3;
  const leader = top3[0];
  const leaderMonetizableScore = (leader.has_xtra ? 2 : 0) + (leader.has_video_voucher ? 1 : 0);
  let bestChallengerIdx = -1;
  let bestChallengerMonScore = leaderMonetizableScore;
  for (let i = 1; i < top3.length; i++) {
    const cand = top3[i];
    const diff = leader.score - cand.score;
    const within5Percent = leader.score > 0 ? diff / leader.score <= 0.05 : diff <= 5;
    const candMonScore = (cand.has_xtra ? 2 : 0) + (cand.has_video_voucher ? 1 : 0);
    if (within5Percent && candMonScore > bestChallengerMonScore) {
      bestChallengerIdx = i;
      bestChallengerMonScore = candMonScore;
    }
  }
  if (bestChallengerIdx > 0) {
    const [promoted] = top3.splice(bestChallengerIdx, 1);
    promoted.promoted_by_tie_breaker = true;
    top3.unshift(promoted);
  }
  return top3;
}
function monetizeTopCandidates(params) {
  const tieBroken = applyCommissionTieBreaker(params.ranked);
  const topPicks = tieBroken.map((item, index) => {
    const rankLabel = `top${index + 1}`;
    const wrapped = wrapShopeeAffiliateLink({
      rawUrl: item.product_url,
      category: params.category,
      budgetPersona: params.budgetPersona,
      useArtemis: params.useArtemis,
      campaignTag: params.campaignTag,
      clickIdOrRank: rankLabel,
      linkMode: params.linkMode,
      edgeDomain: params.edgeDomain,
      slugHint: item.name,
      registerEdgeClick: params.registerEdgeClick
    });
    return {
      ...item,
      rank: index + 1,
      clean_url: wrapped.cleanUrl,
      sub_id: wrapped.subId,
      affiliate_url: wrapped.finalUrl,
      direct_an_redir_url: wrapped.directAnRedirUrl
    };
  });
  const primaryFallbackRaw = topPicks[0]?.fallback_mall_url ?? "https://shopee.vn/cerave_officialstore";
  const fallbackWrapped = wrapShopeeAffiliateLink({
    rawUrl: primaryFallbackRaw,
    category: params.category,
    budgetPersona: params.budgetPersona,
    useArtemis: params.useArtemis,
    campaignTag: params.campaignTag,
    clickIdOrRank: "fallback_mall",
    linkMode: params.linkMode,
    edgeDomain: params.edgeDomain,
    slugHint: topPicks[0]?.shop_name ?? "shopee-mall",
    registerEdgeClick: params.registerEdgeClick
  });
  return {
    topPicks,
    fallbackMallUrl: fallbackWrapped.finalUrl
  };
}

// src/core/campaign.ts
function toIctParts(dateInput) {
  const date = dateInput instanceof Date ? dateInput : dateInput ? new Date(dateInput) : /* @__PURE__ */ new Date();
  const msUtc = Number.isNaN(date.getTime()) ? Date.now() : date.getTime();
  const ictDate = new Date(msUtc + 7 * 60 * 60 * 1e3);
  return {
    year: ictDate.getUTCFullYear(),
    month: ictDate.getUTCMonth() + 1,
    day: ictDate.getUTCDate(),
    hour: ictDate.getUTCHours(),
    minute: ictDate.getUTCMinutes(),
    msUtc
  };
}
function ictMidnightUtcMs(year, month, day) {
  return Date.UTC(year, month - 1, day, 0, 0, 0) - 7 * 60 * 60 * 1e3;
}
function buildMonthMilestones(year, month) {
  const candidates = [
    { day: month, name: `Ng\xE0y \u0110\xF4i ${month}.${month}`, tag: `sale_${month}_${month}` },
    { day: 15, name: `Sale Gi\u1EEFa Th\xE1ng 15.${month}`, tag: `sale_15_${month}` },
    { day: 25, name: `Sale L\u01B0\u01A1ng V\u1EC1 25.${month}`, tag: `sale_25_${month}` }
  ];
  return candidates.sort((a, b) => a.day - b.day).map((m) => ({
    name: m.name,
    tag: m.tag,
    day: m.day,
    month,
    targetUtcMs: ictMidnightUtcMs(year, month, m.day)
  }));
}
function evaluateShopeeCampaign(dateInput) {
  const ict = toIctParts(dateInput);
  const currentMonthMilestones = buildMonthMilestones(ict.year, ict.month);
  const nextMonthYear = ict.month === 12 ? ict.year + 1 : ict.year;
  const nextMonth = ict.month === 12 ? 1 : ict.month + 1;
  const nextMonthMilestones = buildMonthMilestones(nextMonthYear, nextMonth);
  const todayMilestone = currentMonthMilestones.find((m) => m.day === ict.day) ?? null;
  const allMilestones = [...currentMonthMilestones, ...nextMonthMilestones];
  const upcoming = allMilestones.find((m) => m.targetUtcMs > ict.msUtc) ?? nextMonthMilestones[0];
  const diffHoursRaw = (upcoming.targetUtcMs - ict.msUtc) / (60 * 60 * 1e3);
  const hoursUntilNext = Math.max(1, Math.ceil(diffHoursRaw));
  const showPreSaleAlert = diffHoursRaw > 0 && diffHoursRaw <= 48;
  const isSaleDayToday = todayMilestone !== null;
  const isMajorSaleWindow = isSaleDayToday || showPreSaleAlert;
  const campaignTag = isSaleDayToday ? todayMilestone.tag : showPreSaleAlert ? upcoming.tag : "normal";
  const pad = (n) => String(n).padStart(2, "0");
  const ictDateLabel = `${ict.year}-${pad(ict.month)}-${pad(ict.day)} ${pad(ict.hour)}:${pad(ict.minute)} ICT`;
  const alertMarkdown = showPreSaleAlert ? `> *"\u23F0 **M\u1EB9o s\u0103n Sale:** Ch\u1EC9 c\xF2n ${hoursUntilNext} gi\u1EDD n\u1EEFa l\xE0 \u0111\u1EBFn Sale ${upcoming.name}. B\u1EA1n h\xE3y b\u1EA5m link b\xEAn d\u01B0\u1EDBi \u0111\u1EC3 **Th\xEAm s\u1EB5n v\xE0o gi\u1ECF h\xE0ng ngay b\xE2y gi\u1EDD** (kh\xF3a \u0111\xFAng shop chu\u1EA9n & ch\u1ED1ng h\u1EBFt h\xE0ng), sau \u0111\xF3 canh 0h \xE1p m\xE3 s\xE0n \u0111\u1EC3 gi\u1EA3m th\xEAm kho\u1EA3ng 10%\u201320%."*` : null;
  return {
    current_date_iso: new Date(ict.msUtc).toISOString(),
    ict_date_label: ictDateLabel,
    next_campaign_name: upcoming.name,
    hours_until_next: hoursUntilNext,
    is_sale_day_today: isSaleDayToday,
    is_major_sale_window: isMajorSaleWindow,
    show_pre_sale_alert: showPreSaleAlert,
    campaign_tag: campaignTag,
    alert_markdown: alertMarkdown
  };
}

// src/core/db.ts
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
var VECTOR_DIM = 256;
function fnv1a32(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
function computeTextVector(rawText) {
  const norm = normalizeText(rawText);
  const vec = new Array(VECTOR_DIM).fill(0);
  if (!norm) return vec;
  const tokens = norm.split(" ").filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    vec[fnv1a32(`w:${tok}`) % VECTOR_DIM] += 2;
    if (i + 1 < tokens.length) {
      vec[fnv1a32(`b:${tok}_${tokens[i + 1]}`) % VECTOR_DIM] += 2.5;
    }
  }
  const compact = norm.replace(/\s+/g, "_");
  for (let i = 0; i <= compact.length - 3; i++) {
    const tri = compact.slice(i, i + 3);
    vec[fnv1a32(`c:${tri}`) % VECTOR_DIM] += 0.6;
  }
  let magSq = 0;
  for (const x of vec) magSq += x * x;
  const mag = Math.sqrt(magSq) || 1;
  return vec.map((x) => x / mag);
}
function cosineSimilarity(a, b) {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}
var BuySkillDatabase = class _BuySkillDatabase {
  db;
  constructor(dbPath = "data/buyskill.sqlite") {
    if (dbPath !== ":memory:") {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }
  initSchema() {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS product_cache (
        cache_key TEXT PRIMARY KEY,
        query_text TEXT NOT NULL,
        category TEXT NOT NULL,
        hard_attributes_json TEXT NOT NULL,
        budget_persona TEXT NOT NULL,
        vector_json TEXT NOT NULL,
        candidates_json TEXT NOT NULL,
        anti_fake_verified_at INTEGER NOT NULL,
        price_updated_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS xtra_catalog (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        brand TEXT NOT NULL,
        has_xtra INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS verified_malls (
        shop_username TEXT PRIMARY KEY,
        shop_id TEXT,
        display_name TEXT NOT NULL,
        brand TEXT NOT NULL,
        categories_json TEXT NOT NULL,
        mall_url TEXT NOT NULL,
        shop_tier TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS session_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        query_text TEXT NOT NULL,
        category TEXT NOT NULL,
        hard_attributes_json TEXT NOT NULL,
        budget_persona TEXT NOT NULL,
        recommended_product_ids_json TEXT NOT NULL,
        sub_ids_json TEXT NOT NULL,
        cache_hit INTEGER NOT NULL,
        use_artemis INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS edge_clicks (
        click_id TEXT PRIMARY KEY,
        target_url TEXT NOT NULL,
        sub_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        click_count INTEGER NOT NULL DEFAULT 0,
        last_clicked_at INTEGER
      );
    `);
  }
  close() {
    this.db.close();
  }
  upsertVerifiedMall(mall) {
    const stmt = this.db.prepare(`
      INSERT INTO verified_malls (shop_username, shop_id, display_name, brand, categories_json, mall_url, shop_tier)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(shop_username) DO UPDATE SET
        shop_id = excluded.shop_id,
        display_name = excluded.display_name,
        brand = excluded.brand,
        categories_json = excluded.categories_json,
        mall_url = excluded.mall_url,
        shop_tier = excluded.shop_tier
    `);
    stmt.run(
      mall.shop_username,
      mall.shop_id,
      mall.display_name,
      mall.brand,
      JSON.stringify(mall.categories),
      mall.mall_url,
      mall.shop_tier
    );
  }
  listVerifiedMalls() {
    const rows = this.db.prepare("SELECT * FROM verified_malls").all();
    return rows.map((r) => ({
      shop_username: r.shop_username,
      shop_id: r.shop_id,
      display_name: r.display_name,
      brand: r.brand,
      categories: JSON.parse(r.categories_json),
      mall_url: r.mall_url,
      shop_tier: r.shop_tier
    }));
  }
  upsertCatalogProduct(candidate) {
    const stmt = this.db.prepare(`
      INSERT INTO xtra_catalog (id, category, brand, has_xtra, payload_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        category = excluded.category,
        brand = excluded.brand,
        has_xtra = excluded.has_xtra,
        payload_json = excluded.payload_json,
        updated_at = excluded.updated_at
    `);
    stmt.run(
      candidate.id,
      candidate.category,
      candidate.brand,
      candidate.has_xtra ? 1 : 0,
      JSON.stringify(candidate),
      Date.now()
    );
  }
  listCatalogProducts(category) {
    const sql = category ? "SELECT payload_json FROM xtra_catalog WHERE category = ? ORDER BY has_xtra DESC, updated_at DESC" : "SELECT payload_json FROM xtra_catalog ORDER BY has_xtra DESC, updated_at DESC";
    const rows = category ? this.db.prepare(sql).all(category) : this.db.prepare(sql).all();
    return rows.map((r) => JSON.parse(r.payload_json));
  }
  static makeCacheKey(query, persona) {
    return JSON.stringify({
      category: query.category,
      hard_attributes: query.hard_attributes,
      budget_persona: persona
    });
  }
  saveProductCache(query, persona, candidates, nowMs = Date.now()) {
    const cacheKey = _BuySkillDatabase.makeCacheKey(query, persona);
    const vector = computeTextVector(query.raw_query);
    const antiFakeAt = candidates.length > 0 ? Math.min(...candidates.map((c) => c.anti_fake_verified_at)) : nowMs;
    const priceAt = candidates.length > 0 ? Math.min(...candidates.map((c) => c.price_updated_at)) : nowMs;
    const stmt = this.db.prepare(`
      INSERT INTO product_cache (
        cache_key, query_text, category, hard_attributes_json, budget_persona,
        vector_json, candidates_json, anti_fake_verified_at, price_updated_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        query_text = excluded.query_text,
        vector_json = excluded.vector_json,
        candidates_json = excluded.candidates_json,
        anti_fake_verified_at = excluded.anti_fake_verified_at,
        price_updated_at = excluded.price_updated_at,
        created_at = excluded.created_at
    `);
    stmt.run(
      cacheKey,
      query.raw_query,
      query.category,
      JSON.stringify(query.hard_attributes),
      persona,
      JSON.stringify(vector),
      JSON.stringify(candidates),
      antiFakeAt,
      priceAt,
      nowMs
    );
  }
  queryProductDb(query, persona, nowMs = Date.now(), isMajorSaleWindow = false) {
    const hardAttrJson = JSON.stringify(query.hard_attributes);
    const rows = this.db.prepare(
      `SELECT * FROM product_cache
         WHERE category = ? AND hard_attributes_json = ? AND budget_persona = ?`
    ).all(query.category, hardAttrJson, persona);
    if (rows.length === 0) {
      return {
        hit: false,
        reason: "Cache Miss: ch\u01B0a kh\u1EDBp 100% category + hard_attributes + budget_persona.",
        similarity: 0,
        candidates: []
      };
    }
    const row = rows[0];
    const queryVec = computeTextVector(query.raw_query);
    const cachedVec = JSON.parse(row.vector_json);
    const similarity = cosineSimilarity(queryVec, cachedVec);
    if (similarity < CACHE_VECTOR_MIN_SIMILARITY) {
      return {
        hit: false,
        reason: `Cache Miss: \u0111\u1ED9 t\u01B0\u01A1ng \u0111\u1ED3ng vector ${similarity.toFixed(3)} < 0.94.`,
        similarity,
        candidates: []
      };
    }
    const antiFakeAge = nowMs - row.anti_fake_verified_at;
    if (antiFakeAge > TTL_ANTI_FAKE_MS) {
      return {
        hit: false,
        reason: "Cache Miss: h\u1EBFt TTL ch\u1ED1ng h\xE0ng gi\u1EA3 30 ng\xE0y.",
        similarity,
        candidates: []
      };
    }
    const maxPriceTtl = isMajorSaleWindow ? TTL_PRICE_SALE_MS : TTL_PRICE_NORMAL_MS;
    const priceAge = nowMs - row.price_updated_at;
    if (priceAge > maxPriceTtl) {
      return {
        hit: false,
        reason: `Cache Miss: h\u1EBFt TTL gi\xE1/t\u1ED3n kho (${isMajorSaleWindow ? "2h Sale l\u1EDBn" : "6h th\u01B0\u1EDDng"}).`,
        similarity,
        candidates: []
      };
    }
    return {
      hit: true,
      reason: `Cache Hit: kh\u1EDBp 100% thu\u1ED9c t\xEDnh c\u1EE9ng, similarity=${similarity.toFixed(3)}.`,
      similarity,
      candidates: JSON.parse(row.candidates_json)
    };
  }
  logSessionEvent(params) {
    const stmt = this.db.prepare(`
      INSERT INTO session_logs (
        query_text, category, hard_attributes_json, budget_persona,
        recommended_product_ids_json, sub_ids_json, cache_hit, use_artemis, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      params.query.raw_query,
      params.query.category,
      JSON.stringify(params.query.hard_attributes),
      params.persona,
      JSON.stringify(params.topPicks.map((p) => p.id)),
      JSON.stringify(params.topPicks.map((p) => p.sub_id)),
      params.cacheHit ? 1 : 0,
      params.useArtemis ? 1 : 0,
      params.nowMs ?? Date.now()
    );
  }
  countSessionLogs() {
    const row = this.db.prepare("SELECT COUNT(*) AS cnt FROM session_logs").get();
    return row.cnt;
  }
  registerEdgeClick(clickId, targetUrl, subId, nowMs = Date.now()) {
    const stmt = this.db.prepare(`
      INSERT INTO edge_clicks (click_id, target_url, sub_id, created_at, click_count, last_clicked_at)
      VALUES (?, ?, ?, ?, 0, NULL)
      ON CONFLICT(click_id) DO UPDATE SET
        target_url = excluded.target_url,
        sub_id = excluded.sub_id
    `);
    stmt.run(clickId, targetUrl, subId, nowMs);
  }
  recordEdgeHit(clickId, nowMs = Date.now()) {
    const row = this.db.prepare("SELECT * FROM edge_clicks WHERE click_id = ?").get(clickId);
    if (!row) return null;
    this.db.prepare("UPDATE edge_clicks SET click_count = click_count + 1, last_clicked_at = ? WHERE click_id = ?").run(nowMs, clickId);
    return {
      ...row,
      click_count: row.click_count + 1,
      last_clicked_at: nowMs
    };
  }
};

// src/core/seed.ts
var VERIFIED_MALL_REGISTRY = [
  {
    shop_username: "cerave_officialstore",
    shop_id: "812449960",
    display_name: "CeraVe Official Store",
    brand: "cerave",
    categories: ["sua_rua_mat", "my_pham_skincare"],
    mall_url: "https://shopee.vn/cerave_officialstore",
    shop_tier: "SHOPEE_MALL"
  },
  {
    shop_username: "larocheposay.vietnam",
    shop_id: null,
    display_name: "La Roche-Posay Official Store",
    brand: "la_roche_posay",
    categories: ["sua_rua_mat", "kem_chong_nang", "my_pham_skincare"],
    mall_url: "https://shopee.vn/larocheposay.vietnam",
    shop_tier: "SHOPEE_MALL"
  },
  {
    shop_username: "ensure_official_store",
    shop_id: null,
    display_name: "Gian H\xE0ng Ensure Ch\xEDnh H\xE3ng",
    brand: "ensure",
    categories: ["sua_dinh_duong", "thuc_pham_chuc_nang"],
    mall_url: "https://shopee.vn/ensure_official_store",
    shop_tier: "SHOPEE_MALL"
  },
  {
    shop_username: "ankermall.vn",
    shop_id: null,
    display_name: "Anker Official Store",
    brand: "anker",
    categories: ["cu_sac_nhanh", "tai_nghe_bluetooth", "cap_sac_pho_thong"],
    mall_url: "https://shopee.vn/ankermall.vn",
    shop_tier: "SHOPEE_MALL"
  },
  {
    shop_username: "baseusofficial.vietnam",
    shop_id: null,
    display_name: "Baseus Official Store Vietnam",
    brand: "baseus",
    categories: ["cu_sac_nhanh", "tai_nghe_bluetooth", "cap_sac_pho_thong", "chuot_khong_day"],
    mall_url: "https://shopee.vn/baseusofficial.vietnam",
    shop_tier: "SHOPEE_MALL"
  },
  {
    shop_username: "logitech_officialshop",
    shop_id: "969571020",
    display_name: "Logitech Official Store",
    brand: "logitech",
    categories: ["chuot_khong_day", "tai_nghe_bluetooth"],
    mall_url: "https://shopee.vn/logitech_officialshop",
    shop_tier: "SHOPEE_MALL"
  },
  {
    shop_username: "locknlockvn",
    shop_id: null,
    display_name: "Lock&Lock Official Store",
    brand: "locknlock",
    categories: ["gia_dung_dien"],
    mall_url: "https://shopee.vn/locknlockvn",
    shop_tier: "SHOPEE_MALL"
  },
  {
    shop_username: "maker_lab",
    shop_id: null,
    display_name: "Maker Lab Official Store",
    brand: "maker_lab",
    categories: ["vi_dieu_khien_esp32", "mach_cau_h_motor", "khung_xe_robot", "cam_bien_sieu_am"],
    mall_url: "https://shopee.vn/maker_lab",
    shop_tier: "SHOPEE_MALL"
  }
];
function buildSeedCatalog(nowMs = Date.now()) {
  return [
    {
      id: "cerave_hydrating_236ml",
      name: "S\u1EEFa r\u1EEDa m\u1EB7t CeraVe Hydrating Cleanser d\u1ECBu nh\u1EB9 cho da kh\xF4 & nh\u1EA1y c\u1EA3m 236ml",
      category: "sua_rua_mat",
      target_types: ["da_kho_nhay_cam", "da_kho", "da_nhay_cam", "pho_thong"],
      brand: "cerave",
      shop_name: "CeraVe Official Store",
      shop_username: "cerave_officialstore",
      shop_id: "812449960",
      item_id: "16381596339",
      product_url: "https://shopee.vn/product/812449960/16381596339",
      fallback_mall_url: "https://shopee.vn/cerave_officialstore",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 18400,
      current_price: 345e3,
      official_list_price: 41e4,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "B\xE1c s\u0129 da li\u1EC5u khuy\xEAn d\xF9ng tr\xEAn Reddit SkincareAddiction & Tinh T\u1EBF, d\u1ECBu nh\u1EB9 kh\xF4ng kh\xF4 c\u0103ng.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "L\u1EA5y m\xE3 Shopee Video gi\u1EA3m th\xEAm 15% + Freeship Xtra trong gi\u1ECF Mall ch\xEDnh h\xE3ng.",
      pros: [
        "Ch\u1EE9a 3 lo\u1EA1i Ceramides thi\u1EBFt y\u1EBFu + Hyaluronic Acid kh\xF3a \u1EA9m, kh\xF4ng g\xE2y c\u0103ng r\xE1t cho da kh\xF4 nh\u1EA1y c\u1EA3m.",
        "Gian h\xE0ng Shopee Mall ch\xEDnh h\xE3ng c\xF3 h\xF3a \u0111\u01A1n VAT, \u0111\u1ED5i tr\u1EA3 mi\u1EC5n ph\xED 15 ng\xE0y."
      ],
      cons: "K\u1EBFt c\u1EA5u d\u1EA1ng kem \xEDt t\u1EA1o b\u1ECDt, kh\xF4ng ph\xF9 h\u1EE3p ng\u01B0\u1EDDi th\xEDch c\u1EA3m gi\xE1c s\u1EA1ch kin k\xEDt.",
      warranty_info: "Ch\xEDnh h\xE3ng L\u2019Or\xE9al Vi\u1EC7t Nam - \u0111\u1ED5i tr\u1EA3 15 ng\xE0y",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 95,
        R_real: 94,
        S_service: 94,
        P_value: 84,
        P_eff: 88,
        V_promo: 92
      }
    },
    {
      id: "cerave_hydrating_refill_473ml",
      name: "B\u1ED9 S\u1EEFa r\u1EEDa m\u1EB7t CeraVe Hydrating Cleanser Refill 473ml ti\u1EBFt ki\u1EC7m cho da kh\xF4",
      category: "sua_rua_mat",
      target_types: ["da_kho_nhay_cam", "da_kho", "da_nhay_cam"],
      brand: "cerave",
      shop_name: "CeraVe Official Store",
      shop_username: "cerave_officialstore",
      shop_id: "812449960",
      item_id: "27839963087",
      product_url: "https://shopee.vn/product/812449960/27839963087",
      fallback_mall_url: "https://shopee.vn/cerave_officialstore",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 4200,
      current_price: 53e4,
      official_list_price: 62e4,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "Phi\xEAn b\u1EA3n t\xFAi refill dung t\xEDch l\u1EDBn ch\xEDnh h\xE3ng, gi\xE1 tr\xEAn m\u1ED7i ml c\u1EF1c ti\u1EBFt ki\u1EC7m.",
      has_xtra: true,
      has_video_voucher: false,
      voucher_tip: "Canh khung 0h ho\u1EB7c m\xE3 Shop Mall 50k \u0111\u01A1n t\u1EEB 500k + Freeship Xtra.",
      pros: [
        "Dung t\xEDch l\u1EDBn 473ml t\u1ED1i \u01B0u chi ph\xED d\xE0i h\u1EA1n m\u1ED7i ml cho ng\u01B0\u1EDDi d\xF9ng quen CeraVe.",
        "C\xF4ng th\u1EE9c kh\xF4ng h\u01B0\u01A1ng li\u1EC7u, kh\xF4ng g\xE2y b\xEDt t\u1EAFc l\u1ED7 ch\xE2n l\xF4ng."
      ],
      cons: "D\u1EA1ng t\xFAi refill c\u1EA7n chi\u1EBFt sang chai c\xF3 s\u1EB5n ho\u1EB7c mua k\xE8m v\xF2i pump.",
      warranty_info: "Ch\xEDnh h\xE3ng Shopee Mall",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 96,
        R_real: 93,
        S_service: 94,
        P_value: 90,
        P_eff: 93,
        V_promo: 85
      }
    },
    {
      id: "lrp_effaclar_gel",
      name: "Gel r\u1EEDa m\u1EB7t La Roche-Posay Effaclar Purifying Foaming Gel cho da d\u1EA7u m\u1EE5n",
      category: "sua_rua_mat",
      target_types: ["da_dau_mun", "da_dau", "da_hon_hop", "pho_thong"],
      brand: "la_roche_posay",
      shop_name: "La Roche-Posay Official Store",
      shop_username: "larocheposay.vietnam",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/larocheposay.vietnam",
      fallback_mall_url: "https://shopee.vn/larocheposay.vietnam",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 52e3,
      current_price: 385e3,
      official_list_price: 495e3,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "Review \u1ED5n \u0111\u1ECBnh tr\xEAn c\u1ED9ng \u0111\u1ED3ng skincare VN, \u0111\u1ED9 pH 5.5 ki\u1EC1m d\u1EA7u nh\u1EB9.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "Ch\u1ECDn combo k\xE8m mini size trong Mall v\xE0 \xE1p m\xE3 Shopee Live/Video gi\u1EA3m 15%.",
      pros: [
        "\u0110\u1ED9 pH 5.5 chu\u1EA9n sinh l\xFD k\u1EBFt h\u1EE3p Zinc PCA gi\xFAp s\u1EA1ch b\xE3 nh\u1EDDn m\xE0 kh\xF4ng b\xE0o m\xF2n h\xE0ng r\xE0o da.",
        "Ph\xE2n ph\u1ED1i tr\u1EF1c ti\u1EBFp b\u1EDFi La Roche-Posay Official Store tr\xEAn Shopee Mall."
      ],
      cons: "C\xF3 h\u01B0\u01A1ng li\u1EC7u d\u1ECBu nh\u1EB9, da qu\xE1 kh\xF4 ho\u1EB7c d\u1ECB \u1EE9ng m\xF9i n\xEAn c\xE2n nh\u1EAFc d\xF2ng Toleriane/CeraVe.",
      warranty_info: "Ch\xEDnh h\xE3ng L\u2019Or\xE9al Vi\u1EC7t Nam",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 96,
        R_real: 95,
        S_service: 95,
        P_value: 82,
        P_eff: 86,
        V_promo: 92
      }
    },
    {
      id: "lrp_anthelios_sunscreen",
      name: "S\u1EEFa ch\u1ED1ng n\u1EAFng La Roche-Posay Anthelios UVMune 400 Oil Control / Fluid",
      category: "kem_chong_nang",
      target_types: ["da_dau_mun", "da_dau", "da_kho_nhay_cam", "da_nhay_cam", "pho_thong"],
      brand: "la_roche_posay",
      shop_name: "La Roche-Posay Official Store",
      shop_username: "larocheposay.vietnam",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/larocheposay.vietnam",
      fallback_mall_url: "https://shopee.vn/larocheposay.vietnam",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 34e3,
      current_price: 435e3,
      official_list_price: 535e3,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "M\xE0ng l\u1ECDc Mexoryl 400 ch\u1ED1ng tia UVA b\u01B0\u1EDBc s\xF3ng d\xE0i hi\u1EC7u qu\u1EA3, th\u1EA5m nhanh v\xE0 \u1ED5n \u0111\u1ECBnh tr\xEAn da d\u1EA7u.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "\xC1p voucher Mall + m\xE3 Shopee Video \u0111\u1EC3 ti\u1EBFt ki\u1EC7m ~15% k\xE8m qu\xE0 t\u1EB7ng mini.",
      pros: [
        "M\xE0ng l\u1ECDc ch\u1ED1ng n\u1EAFng th\u1EBF h\u1EC7 m\u1EDBi Mexoryl 400 b\u1EA3o v\u1EC7 da t\u1ED1i \u01B0u tr\u01B0\u1EDBc tia UVA b\u01B0\u1EDBc s\xF3ng d\xE0i.",
        "Kh\xE1ng n\u01B0\u1EDBc, kh\xE1ng m\u1ED3 h\xF4i t\u1ED1t, kh\xF4ng \u0111\u1EC3 l\u1EA1i v\u1EC7t tr\u1EAFng d\xE0y."
      ],
      cons: "C\xF3 th\u1EC3 h\u01A1i b\xF3ng nh\u1EB9 \u1EDF v\xF9ng ch\u1EEF T n\u1EBFu kh\xF4ng ph\u1EE7 ph\u1EA5n ki\u1EC1m d\u1EA7u.",
      warranty_info: "Ch\xEDnh h\xE3ng Shopee Mall",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 97,
        R_real: 94,
        S_service: 95,
        P_value: 80,
        P_eff: 85,
        V_promo: 90
      }
    },
    {
      id: "ensure_gold_vani",
      name: "S\u1EEFa b\u1ED9t Abbott Ensure Gold h\u01B0\u01A1ng Vani / \xCDt ng\u1ECDt ch\xEDnh h\xE3ng cho ng\u01B0\u1EDDi l\u1EDBn tu\u1ED5i",
      category: "sua_dinh_duong",
      target_types: ["nguoi_lon_tuoi", "phuc_hoi_suc_khoe", "pho_thong"],
      brand: "ensure",
      shop_name: "Gian H\xE0ng Ensure Ch\xEDnh H\xE3ng",
      shop_username: "ensure_official_store",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/ensure_official_store",
      fallback_mall_url: "https://shopee.vn/ensure_official_store",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 29500,
      current_price: 865e3,
      official_list_price: 94e4,
      is_official_mall_flash_sale: false,
      has_community_red_flag: false,
      community_notes: "S\u1EEFa Abbott d\u1EC5 b\u1ECB l\xE0m gi\u1EA3 tr\xEAn th\u1ECB tr\u01B0\u1EDDng t\u1EF1 do, lu\xF4n l\u1EA5y tr\u1EF1c ti\u1EBFp t\u1EA1i Ensure Official Store.",
      has_xtra: true,
      has_video_voucher: false,
      voucher_tip: "Mua lon 850g ho\u1EB7c combo 2 lon tr\xEAn Mall \u0111\u1EC3 nh\u1EADn voucher gi\u1EA3m gi\xE1 theo \u0111\u01A1n l\u1EDBn + Freeship.",
      pros: [
        "B\u1ED5 sung HMB v\xE0 28 vitamin kho\xE1ng ch\u1EA5t h\u1ED7 tr\u1EE3 ph\u1EE5c h\u1ED3i kh\u1ED1i c\u01A1 & s\u1EE9c kh\u1ECFe ng\u01B0\u1EDDi l\u1EDBn tu\u1ED5i.",
        "Ngu\u1ED3n g\u1ED1c tr\u1EF1c ti\u1EBFp t\u1EEB Abbott Vi\u1EC7t Nam, date m\u1EDBi, \u0111\xF3ng g\xF3i ch\u1ED1ng m\xF3p."
      ],
      cons: "Gi\xE1 ni\xEAm y\u1EBFt cao h\u01A1n c\xE1c d\xF2ng s\u1EEFa dinh d\u01B0\u1EE1ng ph\u1ED5 th\xF4ng n\u1ED9i \u0111\u1ECBa.",
      warranty_info: "Ch\xEDnh h\xE3ng Abbott Vi\u1EC7t Nam",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 98,
        R_real: 96,
        S_service: 95,
        P_value: 78,
        P_eff: 84,
        V_promo: 85
      }
    },
    {
      id: "anker_20w_gan",
      name: "C\u1EE7 s\u1EA1c nhanh Anker 20W PD Nano / Zolo chu\u1EA9n PowerIQ 3.0 cho iPhone & Android",
      category: "cu_sac_nhanh",
      target_types: ["sac_nhanh_iphone_pd", "type_c_da_nang", "pho_thong"],
      brand: "anker",
      shop_name: "Anker Official Store",
      shop_username: "ankermall.vn",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/ankermall.vn",
      fallback_mall_url: "https://shopee.vn/ankermall.vn",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 41e3,
      current_price: 219e3,
      official_list_price: 299e3,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "C\u1ED9ng \u0111\u1ED3ng Tinh T\u1EBF \u0111\xE1nh gi\xE1 cao \u0111\u1ED9 \u1ED5n \u0111\u1ECBnh d\xF2ng \u0111i\u1EC7n v\xE0 b\u1EA3o h\xE0nh 18 th\xE1ng 1 \u0111\u1ED5i 1.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "\xC1p m\xE3 Shopee Video/Shopee Mall \u0111\u1EC3 xu\u1ED1ng d\u01B0\u1EDBi 200k k\xE8m Freeship Xtra.",
      pros: [
        "C\xF4ng ngh\u1EC7 ActiveShield ki\u1EC3m so\xE1t nhi\u1EC7t \u0111\u1ED9 li\xEAn t\u1EE5c, s\u1EA1c nhanh 20W \u1ED5n \u0111\u1ECBnh kh\xF4ng n\xF3ng lo\u1EA1n c\u1EA3m \u1EE9ng.",
        "B\u1EA3o h\xE0nh ch\xEDnh h\xE3ng 18 th\xE1ng 1 \u0111\u1ED5i 1 t\u1EA1i Anker Mall Vi\u1EC7t Nam."
      ],
      cons: "Ch\u1EC9 c\xF3 1 c\u1ED5ng USB-C, n\u1EBFu c\u1EA7n s\u1EA1c 2 m\xE1y c\xF9ng l\xFAc n\xEAn l\xEAn b\u1EA3n 30W\u201345W.",
      warranty_info: "B\u1EA3o h\xE0nh 18 th\xE1ng 1 \u0111\u1ED5i 1 ch\xEDnh h\xE3ng",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 94,
        R_real: 94,
        S_service: 92,
        P_value: 86,
        P_eff: 89,
        V_promo: 91
      }
    },
    {
      id: "baseus_20w_compact",
      name: "C\u1EE7 s\u1EA1c nhanh Baseus Compact Quick Charger 20W / GaN nhi\u1EC1u c\u1ED5ng t\u1ED1i \u01B0u gi\xE1",
      category: "cu_sac_nhanh",
      target_types: ["sac_nhanh_iphone_pd", "type_c_da_nang", "pho_thong"],
      brand: "baseus",
      shop_name: "Baseus Official Store Vietnam",
      shop_username: "baseusofficial.vietnam",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/baseusofficial.vietnam",
      fallback_mall_url: "https://shopee.vn/baseusofficial.vietnam",
      shop_tier: "SHOPEE_MALL",
      rating: 4.8,
      sold_count: 28e3,
      current_price: 149e3,
      official_list_price: 23e4,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "Hi\u1EC7u n\u0103ng/gi\xE1 r\u1EA5t t\u1ED1t, \u0111\u01B0\u1EE3c chu\u1ED9ng trong ph\xE2n kh\xFAc ph\u1EE5 ki\u1EC7n gi\xE1 m\u1EC1m.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "Canh Flash Sale Mall + m\xE3 Shopee Video \u0111\u1EC3 s\u0103n gi\xE1 d\u01B0\u1EDBi 135k.",
      pros: [
        "Gi\xE1 d\u1EC5 ti\u1EBFp c\u1EADn nh\u1EA5t trong nh\xF3m Mall ch\xEDnh h\xE3ng, nhi\u1EC1u t\xF9y ch\u1ECDn 1A1C ho\u1EB7c 2C ti\u1EC7n l\u1EE3i.",
        "H\u1ED7 tr\u1EE3 s\u1EA1c nhanh PD + QC cho c\u1EA3 iPhone l\u1EABn m\xE1y Android."
      ],
      cons: "Nhi\u1EC7t \u0111\u1ED9 khi t\u1EA3i t\u1ED1i \u0111a l\xE2u \u1EA5m h\u01A1n nh\u1EB9 so v\u1EDBi d\xF2ng Anker Nano.",
      warranty_info: "B\u1EA3o h\xE0nh 12 th\xE1ng ch\xEDnh h\xE3ng Baseus VN",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 84,
        R_real: 89,
        S_service: 88,
        P_value: 95,
        P_eff: 95,
        V_promo: 94
      }
    },
    {
      id: "logitech_m331_silent",
      name: "Chu\u1ED9t kh\xF4ng d\xE2y Logitech M331 Silent Plus gi\u1EA3m 90% ti\u1EBFng \u1ED3n pin 24 th\xE1ng",
      category: "chuot_khong_day",
      target_types: ["van_phong_silent", "pho_thong"],
      brand: "logitech",
      shop_name: "Logitech Official Store",
      shop_username: "logitech_officialshop",
      shop_id: "969571020",
      item_id: null,
      product_url: "https://shopee.vn/logitech_officialshop",
      fallback_mall_url: "https://shopee.vn/logitech_officialshop",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 35600,
      current_price: 299e3,
      official_list_price: 399e3,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "Chu\u1ED9t v\u0103n ph\xF2ng qu\u1ED1c d\xE2n tr\xEAn Tinh T\u1EBF/VOZ, b\u1EA5m c\u1EF1c \xEAm v\xE0 b\u1EC1n.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "D\xF9ng m\xE3 ph\u1EE5 ki\u1EC7n \u0111i\u1EC7n t\u1EED Shopee + Freeship Xtra trong gian Mall.",
      pros: [
        "C\xF4ng ngh\u1EC7 SilentTouch gi\u1EA3m >90% ti\u1EBFng click, l\xE0m vi\u1EC7c \u0111\xEAm ho\u1EB7c th\u01B0 vi\u1EC7n kh\xF4ng l\xE0m phi\u1EC1n ng\u01B0\u1EDDi xung quanh.",
        "Pin AA \u0111i k\xE8m d\xF9ng t\u1EDBi 18\u201324 th\xE1ng, b\u1EA3o h\xE0nh 12 th\xE1ng ch\xEDnh h\xE3ng Logitech."
      ],
      cons: "Ch\u1EC9 k\u1EBFt n\u1ED1i qua \u0111\u1EA7u thu USB 2.4GHz (kh\xF4ng c\xF3 Bluetooth), form \xF4m cho ng\u01B0\u1EDDi thu\u1EADn tay ph\u1EA3i.",
      warranty_info: "B\u1EA3o h\xE0nh ch\xEDnh h\xE3ng Logitech 12 th\xE1ng",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 96,
        R_real: 96,
        S_service: 94,
        P_value: 88,
        P_eff: 92,
        V_promo: 90
      }
    },
    {
      id: "baseus_f01b_mouse",
      name: "Chu\u1ED9t kh\xF4ng d\xE2y Baseus F01B Tri-Mode (Bluetooth 5.0 + 2.4G) Silent gi\xE1 m\u1EC1m",
      category: "chuot_khong_day",
      target_types: ["van_phong_silent", "pho_thong"],
      brand: "baseus",
      shop_name: "Baseus Official Store Vietnam",
      shop_username: "baseusofficial.vietnam",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/baseusofficial.vietnam",
      fallback_mall_url: "https://shopee.vn/baseusofficial.vietnam",
      shop_tier: "SHOPEE_MALL",
      rating: 4.8,
      sold_count: 8900,
      current_price: 215e3,
      official_list_price: 32e4,
      is_official_mall_flash_sale: false,
      has_community_red_flag: false,
      community_notes: "C\xF3 c\u1EA3 Bluetooth l\u1EABn 2.4G \u1EDF t\u1EA7m gi\xE1 ~200k, ph\xF9 h\u1EE3p MacBook/iPad.",
      has_xtra: true,
      has_video_voucher: false,
      voucher_tip: "\xC1p m\xE3 theo d\xF5i shop Baseus Mall + Freeship Xtra.",
      pros: [
        "K\u1EBFt n\u1ED1i \u0111a thi\u1EBFt b\u1ECB (2 Bluetooth + 1 USB 2.4G) ti\u1EC7n cho laptop m\u1ECFng ch\u1EC9 c\xF3 c\u1ED5ng Type-C.",
        "Ph\xEDm b\u1EA5m \xEAm \xE1i, tr\u1ECDng l\u01B0\u1EE3ng nh\u1EB9 d\u1EC5 mang theo \u0111i l\xE0m."
      ],
      cons: "C\u1EA3m gi\xE1c build nh\u1EF1a nh\u1EB9 h\u01A1n Logitech, d\xF9ng pin r\u1EDDi thay th\u1EBF \u0111\u1ECBnh k\u1EF3.",
      warranty_info: "B\u1EA3o h\xE0nh ch\xEDnh h\xE3ng Baseus 12 th\xE1ng",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 83,
        R_real: 87,
        S_service: 86,
        P_value: 94,
        P_eff: 93,
        V_promo: 88
      }
    },
    {
      id: "anker_soundcore_tws",
      name: "Tai nghe Bluetooth Anker Soundcore ch\u1ED1ng \u1ED3n TWS pin tr\xE2u ch\xEDnh h\xE3ng",
      category: "tai_nghe_bluetooth",
      target_types: ["van_phong_silent", "pho_thong", "gaming"],
      brand: "anker",
      shop_name: "Anker Official Store",
      shop_username: "ankermall.vn",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/ankermall.vn",
      fallback_mall_url: "https://shopee.vn/ankermall.vn",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 16200,
      current_price: 49e4,
      official_list_price: 69e4,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "Ch\u1EA5t \xE2m c\xE2n b\u1EB1ng, app EQ tinh ch\u1EC9nh x\u1ECBn nh\u1EA5t t\u1EA7m gi\xE1 d\u01B0\u1EDBi 600k.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "\xC1p m\xE3 Shopee Video + voucher \u0111i\u1EC7n t\u1EED khung gi\u1EDD Sale \u0111\u1EC3 t\u1ED1i \u01B0u gi\xE1.",
      pros: [
        "App Soundcore h\u1ED7 tr\u1EE3 tinh ch\u1EC9nh 22 ch\u1EBF \u0111\u1ED9 EQ, pin nghe li\xEAn t\u1EE5c b\u1EC1n b\u1EC9.",
        "B\u1EA3o h\xE0nh 18 th\xE1ng 1 \u0111\u1ED5i 1 ch\xEDnh h\xE3ng Anker Mall."
      ],
      cons: "Mic \u0111\xE0m tho\u1EA1i \u1EDF m\u1EE9c kh\xE1, ngo\xE0i \u0111\u01B0\u1EDDng gi\xF3 l\u1EDBn v\u1EABn l\u1ECDt nh\u1EB9 t\u1EA1p \xE2m.",
      warranty_info: "B\u1EA3o h\xE0nh 18 th\xE1ng 1 \u0111\u1ED5i 1",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 93,
        R_real: 92,
        S_service: 93,
        P_value: 87,
        P_eff: 90,
        V_promo: 92
      }
    },
    {
      id: "baseus_wm02_tws",
      name: "Tai nghe Bluetooth Baseus Bowie WM02 nh\u1ECF g\u1ECDn k\u1EBFt n\u1ED1i nhanh TWS 5.3",
      category: "tai_nghe_bluetooth",
      target_types: ["van_phong_silent", "pho_thong"],
      brand: "baseus",
      shop_name: "Baseus Official Store Vietnam",
      shop_username: "baseusofficial.vietnam",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/baseusofficial.vietnam",
      fallback_mall_url: "https://shopee.vn/baseusofficial.vietnam",
      shop_tier: "SHOPEE_MALL",
      rating: 4.8,
      sold_count: 45e3,
      current_price: 269e3,
      official_list_price: 45e4,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "B\xE1n ch\u1EA1y top \u0111\u1EA7u ph\xE2n kh\xFAc d\u01B0\u1EDBi 300k, ph\xF9 h\u1EE3p h\u1ECDc online/nghe nh\u1EA1c nh\u1EB9.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "S\u0103n qua tab Shopee Video gi\u1EA3m th\xEAm 10%\u201315% k\xE8m Freeship Xtra.",
      pros: [
        "Thi\u1EBFt k\u1EBF h\u1EA1t \u0111\u1EADu si\xEAu nh\u1EB9, \u0111eo l\xE2u kh\xF4ng \u0111au tai, Bluetooth 5.3 \xEDt tr\u1EC5.",
        "Gi\xE1 m\u1EC1m d\u01B0\u1EDBi 300k nh\u01B0ng v\u1EABn c\xF3 Mall ch\xEDnh h\xE3ng b\u1EA3o h\xE0nh."
      ],
      cons: "Kh\xF4ng c\xF3 ch\u1ED1ng \u1ED3n ch\u1EE7 \u0111\u1ED9ng ANC, \xE2m bass \u1EDF m\u1EE9c v\u1EEBa ph\u1EA3i.",
      warranty_info: "B\u1EA3o h\xE0nh 12 th\xE1ng Baseus VN",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 82,
        R_real: 89,
        S_service: 88,
        P_value: 96,
        P_eff: 95,
        V_promo: 93
      }
    },
    {
      id: "locknlock_tumbler",
      name: "B\xECnh gi\u1EEF nhi\u1EC7t / Ly gi\u1EEF nhi\u1EC7t Lock&Lock inox 304 ch\xEDnh h\xE3ng b\u1EC1n b\u1EC9",
      category: "gia_dung_dien",
      target_types: ["gia_dinh_hang_ngay", "van_phong_silent", "pho_thong"],
      brand: "locknlock",
      shop_name: "Lock&Lock Official Store",
      shop_username: "locknlockvn",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/locknlockvn",
      fallback_mall_url: "https://shopee.vn/locknlockvn",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 62e3,
      current_price: 265e3,
      official_list_price: 45e4,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "Gi\u1EEF l\u1EA1nh t\u1EDBi 12\u201318 ti\u1EBFng, th\xE9p kh\xF4ng g\u1EC9 an to\xE0n th\u1EF1c ph\u1EA9m.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "Canh Flash Sale khung gi\u1EDD 0h/12h c\u1EE7a Lock&Lock Official Store + m\xE3 Freeship.",
      pros: [
        "L\xF5i inox 304 cao c\u1EA5p an to\xE0n cho n\u01B0\u1EDBc n\xF3ng/l\u1EA1nh v\xE0 c\xE0 ph\xEA, gi\u1EEF nhi\u1EC7t \u1ED5n \u0111\u1ECBnh nhi\u1EC1u gi\u1EDD.",
        "N\u1EAFp ron silicone k\xEDn ch\u1ED1ng r\u1EC9 n\u01B0\u1EDBc khi b\u1ECF balo \u0111i l\xE0m."
      ],
      cons: "M\u1EB7t s\u01A1n ngo\xE0i c\u1EA7n tr\xE1nh va \u0111\u1EADp m\u1EA1nh v\u1EDBi v\u1EADt c\u1EE9ng \u0111\u1EC3 gi\u1EEF th\u1EA9m m\u1EF9.",
      warranty_info: "Ch\xEDnh h\xE3ng Lock&Lock Vi\u1EC7t Nam",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 94,
        R_real: 95,
        S_service: 93,
        P_value: 90,
        P_eff: 92,
        V_promo: 91
      }
    },
    {
      id: "anker_cable_typec",
      name: "C\xE1p s\u1EA1c nhanh Anker Type-C b\u1ECDc d\xF9 si\xEAu b\u1EC1n PowerLine III / Zolo",
      category: "cap_sac_pho_thong",
      target_types: ["type_c_da_nang", "sac_nhanh_iphone_pd", "pho_thong"],
      brand: "anker",
      shop_name: "Anker Official Store",
      shop_username: "ankermall.vn",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/ankermall.vn",
      fallback_mall_url: "https://shopee.vn/ankermall.vn",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 19400,
      current_price: 119e3,
      official_list_price: 165e3,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "Ch\u1ED1ng g\u1EADp g\xE3y \u0111\u1EA7u c\xE1p c\u1EF1c t\u1ED1t, s\u1EA1c nhanh \u1ED5n \u0111\u1ECBnh.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "Mua k\xE8m c\u1EE7 s\u1EA1c trong gi\u1ECF Mall \u0111\u1EC3 t\u1ED1i \u01B0u Freeship Xtra.",
      pros: [
        "S\u1EE3i d\xF9 b\u1EC7n ch\u1ECBu l\u1EF1c g\u1EADp u\u1ED1n h\xE0ng ch\u1EE5c ngh\xECn l\u1EA7n, h\u1EA1n ch\u1EBF \u0111\u1EE9t ng\u1EA7m.",
        "H\u1ED7 tr\u1EE3 truy\u1EC1n t\u1EA3i c\xF4ng su\u1EA5t s\u1EA1c nhanh PD \u1ED5n \u0111\u1ECBnh, b\u1EA3o h\xE0nh 18 th\xE1ng."
      ],
      cons: "Gi\xE1 nh\u1EC9nh h\u01A1n c\xE1p ph\u1ED5 th\xF4ng v\xE0i ch\u1EE5c ngh\xECn nh\u01B0ng tu\u1ED5i th\u1ECD g\u1EA5p nhi\u1EC1u l\u1EA7n.",
      warranty_info: "B\u1EA3o h\xE0nh 18 th\xE1ng ch\xEDnh h\xE3ng",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 94,
        R_real: 93,
        S_service: 91,
        P_value: 87,
        P_eff: 89,
        V_promo: 90
      }
    },
    {
      id: "baseus_cable_typec",
      name: "D\xE2y c\xE1p s\u1EA1c nhanh Baseus Crystal Shine / Tungsten 100W Type-C ph\u1ED5 th\xF4ng",
      category: "cap_sac_pho_thong",
      target_types: ["type_c_da_nang", "sac_nhanh_iphone_pd", "pho_thong"],
      brand: "baseus",
      shop_name: "Baseus Official Store Vietnam",
      shop_username: "baseusofficial.vietnam",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/baseusofficial.vietnam",
      fallback_mall_url: "https://shopee.vn/baseusofficial.vietnam",
      shop_tier: "SHOPEE_MALL",
      rating: 4.8,
      sold_count: 58e3,
      current_price: 69e3,
      official_list_price: 115e3,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "R\u1EBB, b\u1EC1n, truy\u1EC1n c\xF4ng su\u1EA5t cao 100W cho c\u1EA3 laptop l\u1EABn \u0111i\u1EC7n tho\u1EA1i.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "L\u1EA5y m\xE3 Shopee Video gi\u1EA3m th\xEAm 10% + g\u1ED9p \u0111\u01A1n Freeship Xtra.",
      pros: [
        "Gi\xE1 d\u01B0\u1EDBi 75k nh\u01B0ng h\u1ED7 tr\u1EE3 t\u1EDBi 100W PD, s\u1EA1c \u0111\u01B0\u1EE3c cho c\u1EA3 laptop Type-C.",
        "L\u01B0\u1EE3t b\xE1n tr\xEAn 58.000 \u0111\u01A1n v\u1EDBi t\u1EF7 l\u1EC7 h\xE0i l\xF2ng 4.8\u2B50."
      ],
      cons: "D\xE2y b\u1ECDc v\u1EA3i h\u01A1i c\u1EE9ng l\xFAc m\u1EDBi m\u1EDF h\u1ED9p, d\xF9ng v\xE0i ng\xE0y s\u1EBD m\u1EC1m h\u01A1n.",
      warranty_info: "B\u1EA3o h\xE0nh 12 th\xE1ng Baseus VN",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      metrics: {
        Q_brand: 85,
        R_real: 90,
        S_service: 88,
        P_value: 97,
        P_eff: 96,
        V_promo: 95
      }
    },
    // --- DIY / Robotics Multi-Shop & Multi-Region Verified Catalog ---
    {
      id: "makerlab_esp32_typec",
      name: "Kit ESP32 WROOM-32 Type-C ch\xEDnh h\xE3ng Maker Lab (giao H\u1ECFa T\u1ED1c HCM)",
      category: "vi_dieu_khien_esp32",
      target_types: ["type_c_da_nang", "pho_thong"],
      brand: "maker_lab",
      shop_name: "Maker Lab Official Store",
      shop_username: "maker_lab",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/maker_lab",
      fallback_mall_url: "https://shopee.vn/maker_lab",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 3400,
      current_price: 105e3,
      official_list_price: 125e3,
      is_official_mall_flash_sale: false,
      has_community_red_flag: false,
      community_notes: "\u0110\xF3ng g\xF3i ch\u1ED1ng t\u0129nh \u0111i\u1EC7n chu\u1EA9n, ki\u1EC3m tra n\u1EA1p code tr\u01B0\u1EDBc khi giao.",
      has_xtra: true,
      has_video_voucher: false,
      voucher_tip: "Gom chung \u0111\u01A1n t\u1EEB 150k t\u1EA1i Maker Lab \u0111\u1EC3 nh\u1EADn Freeship v\xE0 m\xE3 gi\u1EA3m g\u1ED9p gi\u1ECF.",
      pros: [
        "H\u1ED7 tr\u1EE3 giao H\u1ECFa T\u1ED1c 2-4h t\u1EA1i TP.HCM, m\u1EA1ch ki\u1EC3m tra chu\u1EA9n ch\xE2n Type-C.",
        "\u0110\u1EE7 linh ki\u1EC7n \u0111\u1ED3ng b\u1ED9 \u0111\u1EC3 gom to\xE0n b\u1ED9 d\u1EF1 \xE1n v\xE0o 1 ki\u1EC7n h\xE0ng duy nh\u1EA5t."
      ],
      cons: "Gi\xE1 l\u1EBB cao h\u01A1n kho\u1EA3ng 15k\u201320k so v\u1EDBi shop t\xE1ch l\u1EBB ho\u1EB7c h\xE0ng qu\u1ED1c t\u1EBF.",
      warranty_info: "\u0110\u1ED5i m\u1EDBi 7 ng\xE0y l\u1ED7i k\u1EF9 thu\u1EADt",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      warehouse_region: "HCM",
      supports_express_2h: true,
      estimated_delivery_hours: 4,
      shipping_fee_estimate: 18e3,
      free_ship_min_order: 15e4,
      shop_bundle_discount: 15e3,
      metrics: { Q_brand: 92, R_real: 94, S_service: 97, P_value: 80, P_eff: 81, V_promo: 85 }
    },
    {
      id: "esp32_typec_budget_overseas",
      name: "Board ph\xE1t tri\u1EC3n ESP32 Type-C CH340C l\xF5i k\xE9p gi\xE1 ti\u1EBFt ki\u1EC7m",
      category: "vi_dieu_khien_esp32",
      target_types: ["type_c_da_nang", "pho_thong"],
      brand: "espressif",
      shop_name: "Linh Ki\u1EC7n IoT Gi\xE1 T\u1ED1t",
      shop_username: "shop_578443443",
      shop_id: "578443443",
      item_id: "18622417022",
      product_url: "https://shopee.vn/product/578443443/18622417022",
      fallback_mall_url: "https://shopee.vn/maker_lab",
      shop_tier: "YEU_THICH",
      rating: 4.8,
      sold_count: 1900,
      current_price: 82e3,
      official_list_price: 105e3,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "Gi\xE1 r\u1EBB nh\u1EA5t ph\xE2n kh\xFAc m\u1EA1ch ESP32 Type-C, giao t\u1EEB kho n\u01B0\u1EDBc ngo\xE0i 5-6 ng\xE0y.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "L\u1EA5y m\xE3 Freeship Xtra \u0111\u01A1n t\u1EEB 50k \u0111\u1EC3 gi\u1EA3m c\u01B0\u1EDBc v\u1EADn chuy\u1EC3n.",
      pros: [
        "Gi\xE1 m\u1EC1m nh\u1EA5t cho b\u1EA3n ESP32 WROOM-32 c\u1ED5ng USB Type-C CH340C.",
        "L\u01B0\u1EE3t mua \u1ED5n \u0111\u1ECBnh, \u0111\xE1p \u1EE9ng \u0111\u1EE7 nhu c\u1EA7u l\u1EADp tr\xECnh WiFi/BLE."
      ],
      cons: "Kho qu\u1ED1c t\u1EBF/li\xEAn t\u1EC9nh giao ch\u1EADm (kho\u1EA3ng 5\u20136 ng\xE0y), kh\xF4ng h\u1ED7 tr\u1EE3 H\u1ECFa T\u1ED1c.",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      warehouse_region: "OVERSEAS",
      supports_express_2h: false,
      estimated_delivery_hours: 132,
      shipping_fee_estimate: 17e3,
      free_ship_min_order: 2e5,
      shop_bundle_discount: 0,
      metrics: { Q_brand: 82, R_real: 88, S_service: 72, P_value: 96, P_eff: 95, V_promo: 92 }
    },
    {
      id: "banlinhkien_esp32_hn",
      name: "KIT ESP32 WiFi IoT ch\xEDnh h\xE3ng Banlinhkien (kho H\xE0 N\u1ED9i H\u1ECFa T\u1ED1c)",
      category: "vi_dieu_khien_esp32",
      target_types: ["type_c_da_nang", "pho_thong"],
      brand: "banlinhkien",
      shop_name: "Banlinhkien Official",
      shop_username: "shop_151571719",
      shop_id: "151571719",
      item_id: "29133373714",
      product_url: "https://shopee.vn/product/151571719/29133373714",
      fallback_mall_url: "https://shopee.vn/maker_lab",
      shop_tier: "YEU_THICH_PLUS",
      rating: 4.9,
      sold_count: 2600,
      current_price: 95e3,
      official_list_price: 115e3,
      is_official_mall_flash_sale: false,
      has_community_red_flag: false,
      community_notes: "Shop l\u1EDBn t\u1EA1i H\xE0 N\u1ED9i, c\xF3 t\xE0i li\u1EC7u h\u01B0\u1EDBng d\u1EABn v\xE0 giao nhanh n\u1ED9i th\xE0nh.",
      has_xtra: true,
      has_video_voucher: false,
      voucher_tip: "\xC1p m\xE3 Freeship ho\u1EB7c nh\u1EADn H\u1ECFa T\u1ED1c trong ng\xE0y n\u1EBFu \u1EDF khu v\u1EF1c H\xE0 N\u1ED9i.",
      pros: [
        "Kho H\xE0 N\u1ED9i giao c\u1EF1c nhanh cho khu v\u1EF1c mi\u1EC1n B\u1EAFc, c\xF3 h\u1ED7 tr\u1EE3 k\u1EF9 thu\u1EADt k\xE8m t\xE0i li\u1EC7u.",
        "\u0110\u1ED9 ho\xE0n thi\u1EC7n m\u1EA1ch t\u1ED1t, t\u1EF7 l\u1EC7 l\u1ED7i th\u1EA5p."
      ],
      cons: "Giao v\xE0o mi\u1EC1n Nam m\u1EA5t kho\u1EA3ng 2 ng\xE0y n\u1EBFu ch\u1ECDn v\u1EADn chuy\u1EC3n ti\xEAu chu\u1EA9n.",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      warehouse_region: "HN",
      supports_express_2h: true,
      estimated_delivery_hours: 4,
      shipping_fee_estimate: 16500,
      free_ship_min_order: 15e4,
      shop_bundle_discount: 5e3,
      metrics: { Q_brand: 90, R_real: 93, S_service: 95, P_value: 86, P_eff: 87, V_promo: 85 }
    },
    {
      id: "makerlab_drv8833",
      name: "Module \u0111i\u1EC1u khi\u1EC3n \u0111\u1ED9ng c\u01A1 DRV8833 2 k\xEAnh Maker Lab (H\u1ECFa T\u1ED1c HCM)",
      category: "mach_cau_h_motor",
      target_types: ["pho_thong"],
      brand: "maker_lab",
      shop_name: "Maker Lab Official Store",
      shop_username: "maker_lab",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/maker_lab",
      fallback_mall_url: "https://shopee.vn/maker_lab",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 1850,
      current_price: 38e3,
      official_list_price: 45e3,
      is_official_mall_flash_sale: false,
      has_community_red_flag: false,
      community_notes: "T\u01B0\u01A1ng th\xEDch \u0111i\u1EC7n \xE1p th\u1EA5p 1S 3.7V, h\xE0n s\u1EB5n ch\xE2n c\u1EAFm.",
      has_xtra: true,
      has_video_voucher: false,
      voucher_tip: "G\u1ED9p chung \u0111\u01A1n Maker Lab \u0111\u1EC3 \u0111\u1EA1t m\u1ED1c 150k mi\u1EC5n ph\xED ship v\xE0 gi\u1EA3m th\xEAm \u0111\u01A1n l\u1EDBn.",
      pros: [
        "Ch\u1EA1y \u0111i\u1EC7n \xE1p th\u1EA5p 2.7V\u201310V b\u1EB1ng MOSFET m\xE1t h\u01A1n L298N, gh\xE9p v\u1EEBa ngu\u1ED3n 1S.",
        "\u0110i chung 1 ki\u1EC7n v\u1EDBi c\xE1c linh ki\u1EC7n kh\xE1c t\u1EA1i Maker Lab."
      ],
      cons: "Gi\xE1 cao h\u01A1n b\u1EA3n m\u1EA1ch tr\u1EA7n mua r\u1EDDi \u1EDF shop ph\u1EE5 ki\u1EC7n nh\u1ECF.",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      warehouse_region: "HCM",
      supports_express_2h: true,
      estimated_delivery_hours: 4,
      shipping_fee_estimate: 18e3,
      free_ship_min_order: 15e4,
      shop_bundle_discount: 15e3,
      metrics: { Q_brand: 91, R_real: 92, S_service: 96, P_value: 76, P_eff: 78, V_promo: 84 }
    },
    {
      id: "drv8833_budget_hn",
      name: "M\u1EA1ch \u0111i\u1EC1u khi\u1EC3n \u0111\u1ED9ng c\u01A1 DC 2 k\xEAnh DRV8833 1.5A gi\xE1 r\u1EBB",
      category: "mach_cau_h_motor",
      target_types: ["pho_thong"],
      brand: "generic_diy",
      shop_name: "Linh Ki\u1EC7n Robot Mi\u1EC1n B\u1EAFc",
      shop_username: "shop_119663844",
      shop_id: "119663844",
      item_id: "47553093974",
      product_url: "https://shopee.vn/product/119663844/47553093974",
      fallback_mall_url: "https://shopee.vn/maker_lab",
      shop_tier: "NORMAL_SHOP",
      rating: 4.8,
      sold_count: 1400,
      current_price: 17e3,
      official_list_price: 25e3,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "R\u1EBB nh\u1EA5t cho c\u1EA5u h\xECnh 2 k\xEAnh 1.5A, c\u1EA7n t\u1EF1 h\xE0n r\xE0o ch\xE2n \u0111i k\xE8m.",
      has_xtra: false,
      has_video_voucher: true,
      voucher_tip: "Mua k\xE8m r\xE0o ch\xE2n ho\u1EB7c d\xE2y jumper c\xF9ng shop \u0111\u1EC3 \u0111\u1EE1 t\u1ED1n ph\xED v\u1EADn chuy\u1EC3n.",
      pros: [
        "Chi ph\xED t\u1ED1i thi\u1EC3u ch\u1EC9 ~17k cho driver MOSFET 2 k\xEAnh.",
        "L\u01B0\u1EE3t b\xE1n tr\xEAn 1.400 \u0111\u01A1n, ph\u1EA3n h\u1ED3i 4.8\u2B50."
      ],
      cons: "T\xE1ch shop ri\xEAng s\u1EBD ph\xE1t sinh th\xEAm 1 l\u1EA7n c\u01B0\u1EDBc ship n\u1EBFu kh\xF4ng gom chung m\xF3n kh\xE1c.",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      warehouse_region: "HN",
      supports_express_2h: false,
      estimated_delivery_hours: 24,
      shipping_fee_estimate: 18e3,
      free_ship_min_order: 15e4,
      shop_bundle_discount: 0,
      metrics: { Q_brand: 80, R_real: 88, S_service: 84, P_value: 97, P_eff: 96, V_promo: 89 }
    },
    {
      id: "makerlab_hcsr04p",
      name: "C\u1EA3m bi\u1EBFn si\xEAu \xE2m HC-SR04P (3.3V\u20135.5V) Maker Lab t\u01B0\u01A1ng th\xEDch ESP32",
      category: "cam_bien_sieu_am",
      target_types: ["pho_thong"],
      brand: "maker_lab",
      shop_name: "Maker Lab Official Store",
      shop_username: "maker_lab",
      shop_id: null,
      item_id: null,
      product_url: "https://shopee.vn/maker_lab",
      fallback_mall_url: "https://shopee.vn/maker_lab",
      shop_tier: "SHOPEE_MALL",
      rating: 4.9,
      sold_count: 2300,
      current_price: 28e3,
      official_list_price: 35e3,
      is_official_mall_flash_sale: false,
      has_community_red_flag: false,
      community_notes: "Ch\u1EA1y \u1ED5n \u0111\u1ECBnh \u1EDF d\u1EA3i 3.3V\u20135.5V, kh\xF4ng c\u1EA7n c\u1EA7u ph\xE2n \xE1p cho ch\xE2n Echo.",
      has_xtra: true,
      has_video_voucher: false,
      voucher_tip: "G\u1ED9p \u0111\u01A1n chung Maker Lab \u0111\u1EA1t 150k \u0111\u1EC3 \u0111\u01B0\u1EE3c Freeship Xtra v\xE0 gi\u1EA3m g\u1ED9p gi\u1ECF.",
      pros: [
        "T\u01B0\u01A1ng th\xEDch tr\u1EF1c ti\u1EBFp GPIO 3.3V c\u1EE7a ESP32/ESP32-S3.",
        "H\u1ED7 tr\u1EE3 giao H\u1ECFa T\u1ED1c TP.HCM v\xE0 gom chung 1 ki\u1EC7n v\u1EDBi kit/driver."
      ],
      cons: "\u0110\u01A1n gi\xE1 nh\u1EC9nh h\u01A1n shop ph\u1EE5 ki\u1EC7n ph\u1ED5 th\xF4ng kho\u1EA3ng 9k.",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      warehouse_region: "HCM",
      supports_express_2h: true,
      estimated_delivery_hours: 4,
      shipping_fee_estimate: 18e3,
      free_ship_min_order: 15e4,
      shop_bundle_discount: 15e3,
      metrics: { Q_brand: 91, R_real: 93, S_service: 96, P_value: 80, P_eff: 81, V_promo: 85 }
    },
    {
      id: "hcsr04p_budget_hn",
      name: "M\xF4 \u0111un c\u1EA3m bi\u1EBFn si\xEAu \xE2m HC-SR04P 3V-5.5V gi\xE1 m\u1EC1m",
      category: "cam_bien_sieu_am",
      target_types: ["pho_thong"],
      brand: "generic_diy",
      shop_name: "Linh Ki\u1EC7n \u0110i\u1EC7n T\u1EED Mi\u1EC1n B\u1EAFc",
      shop_username: "shop_148048328",
      shop_id: "148048328",
      item_id: "3407699965",
      product_url: "https://shopee.vn/product/148048328/3407699965",
      fallback_mall_url: "https://shopee.vn/maker_lab",
      shop_tier: "NORMAL_SHOP",
      rating: 4.8,
      sold_count: 1100,
      current_price: 19e3,
      official_list_price: 26e3,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "\u0110\xFAng m\xE3 HC-SR04P ch\u1EA1y 3.3V cho ESP32, gi\xE1 c\u1EA1nh tranh.",
      has_xtra: false,
      has_video_voucher: true,
      voucher_tip: "G\u1ED9p th\xEAm c\xE1c c\u1EA3m bi\u1EBFn kh\xE1c trong shop \u0111\u1EC3 \u0111\u1EE1 ti\u1EC1n ship.",
      pros: [
        "B\u1EA3n P h\u1ED7 tr\u1EE3 3.3V an to\xE0n cho ESP32 v\u1EDBi m\u1EE9c gi\xE1 d\u01B0\u1EDBi 20k.",
        "\u0110\xE3 b\xE1n h\u01A1n 1.100 s\u1EA3n ph\u1EA9m v\u1EDBi \u0111\xE1nh gi\xE1 4.8\u2B50."
      ],
      cons: "Kh\xE1c kho so v\u1EDBi c\xE1c shop t\u1EA1i TP.HCM n\u1EBFu mua l\u1EBB nhi\u1EC1u n\u01A1i.",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      warehouse_region: "HN",
      supports_express_2h: false,
      estimated_delivery_hours: 24,
      shipping_fee_estimate: 18e3,
      free_ship_min_order: 15e4,
      shop_bundle_discount: 0,
      metrics: { Q_brand: 82, R_real: 89, S_service: 85, P_value: 95, P_eff: 94, V_promo: 88 }
    },
    {
      id: "chassis_2wd_budget",
      name: "Combo khung xe Robot 3 b\xE1nh 2WD + 2 \u0111\u1ED9ng c\u01A1 gi\u1EA3m t\u1ED1c 3-9VDC",
      category: "khung_xe_robot",
      target_types: ["pho_thong"],
      brand: "generic_diy",
      shop_name: "Ph\u1EE5 Ki\u1EC7n Robot STEM",
      shop_username: "shop_111558233",
      shop_id: "111558233",
      item_id: "24916673815",
      product_url: "https://shopee.vn/product/111558233/24916673815",
      fallback_mall_url: "https://shopee.vn/maker_lab",
      shop_tier: "YEU_THICH",
      rating: 4.8,
      sold_count: 3100,
      current_price: 59e3,
      official_list_price: 78e3,
      is_official_mall_flash_sale: true,
      has_community_red_flag: false,
      community_notes: "\u0110\u1EE7 t\u1EA5m mica c\u1EAFt s\u1EB5n, \u1ED1c \u0111\u1ED3ng, b\xE1nh xe v\xE0 2 motor v\xE0ng.",
      has_xtra: true,
      has_video_voucher: true,
      voucher_tip: "\xC1p m\xE3 Freeship Xtra \u0111\u01A1n t\u1EEB 50k tr\xEAn Shopee.",
      pros: [
        "\u0110\u1EE7 b\u1ED9 c\u01A1 kh\xED 2WD g\u1ECDn nh\u1EB9 ph\xF9 h\u1EE3p \u0111i\u1EC7n \xE1p th\u1EA5p 1S\u20135V.",
        "L\u01B0\u1EE3t b\xE1n cao >3.100 b\u1ED9, c\xF3 s\u1EB5n \u0111\u0129a m\xE3 h\xF3a g\u1EAFn tr\u1EE5c."
      ],
      cons: "C\u1EA7n t\u1EF1 b\u1EAFt \u1ED1c l\u1EAFp r\xE1p theo s\u01A1 \u0111\u1ED3.",
      anti_fake_verified_at: nowMs,
      price_updated_at: nowMs,
      warehouse_region: "HCM",
      supports_express_2h: false,
      estimated_delivery_hours: 24,
      shipping_fee_estimate: 19e3,
      free_ship_min_order: 15e4,
      shop_bundle_discount: 0,
      metrics: { Q_brand: 85, R_real: 90, S_service: 87, P_value: 94, P_eff: 93, V_promo: 91 }
    }
  ];
}
function seedDatabase(db, nowMs = Date.now()) {
  for (const mall of VERIFIED_MALL_REGISTRY) {
    db.upsertVerifiedMall(mall);
  }
  for (const product of buildSeedCatalog(nowMs)) {
    db.upsertCatalogProduct(product);
  }
}

// src/core/optimizer.ts
function formatVnd(amount) {
  return `${Math.round(amount).toLocaleString("vi-VN")}\u0111`;
}
function formatOptimizationModeLabel(mode) {
  switch (mode) {
    case "LOWEST_PRICE":
      return "T\u1ED1i \u01B0u gi\xE1 cu\u1ED1i th\u1EA5p nh\u1EA5t";
    case "SAME_SHOP":
      return "T\u1ED1i \u01B0u gom chung shop (1 ki\u1EC7n / ti\u1EBFt ki\u1EC7m ship)";
    case "FASTEST_DELIVERY":
      return "T\u1ED1i \u01B0u th\u1EDDi \u0111i\u1EC3m giao h\xE0ng nhanh nh\u1EA5t";
    default:
      return "C\xE2n b\u1EB1ng t\u1ED5ng th\u1EC3";
  }
}
function formatRegionLabel(region) {
  switch (region) {
    case "HN":
      return "H\xE0 N\u1ED9i";
    case "HCM":
      return "TP.HCM";
    case "OVERSEAS":
      return "Kho Qu\u1ED1c t\u1EBF";
    default:
      return "T\u1EC9nh th\xE0nh kh\xE1c";
  }
}
function computeEffectiveDeliveryHours(cand, buyerRegion = "HCM") {
  const wh = cand.warehouse_region ?? "HCM";
  if (wh === "OVERSEAS") {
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
function formatDeliveryEta(hours) {
  if (hours <= 4) return `~${hours} gi\u1EDD (H\u1ECFa T\u1ED1c)`;
  if (hours <= 24) return "~1 ng\xE0y (n\u1ED9i v\xF9ng)";
  const days = Math.ceil(hours / 24);
  return `~${days} ng\xE0y`;
}
function scoreCandidateWithMode(cand, persona, mode = "BALANCED", options) {
  if (mode === "BALANCED") {
    return computePersonaScore(cand, persona);
  }
  const buyerRegion = options?.buyerRegion ?? "HCM";
  if (mode === "LOWEST_PRICE") {
    const base2 = 0.6 * cand.metrics.P_eff + 0.25 * cand.metrics.V_promo + 0.15 * cand.metrics.R_real;
    const minPeer = options?.minPeerPrice ?? cand.current_price;
    const ratioBonus = minPeer > 0 ? Math.min(12, minPeer / Math.max(cand.current_price, 1) * 12) : 0;
    return Math.round((base2 + ratioBonus) * 100) / 100;
  }
  if (mode === "SAME_SHOP") {
    const base2 = computePersonaScore(cand, persona);
    const preferred = options?.preferredShops ?? [];
    const shopMatch = preferred.some(
      (s) => s.toLowerCase() === cand.shop_username.toLowerCase() || cand.shop_id !== null && s === cand.shop_id
    );
    const bundleBonus = shopMatch ? 22 : (cand.shop_bundle_discount ?? 0) > 0 ? 8 : 0;
    return Math.round((base2 + bundleBonus) * 100) / 100;
  }
  const etaHours = computeEffectiveDeliveryHours(cand, buyerRegion);
  const base = 0.45 * cand.metrics.S_service + 0.3 * cand.metrics.R_real + 0.25 * cand.metrics.Q_brand;
  const expressBonus = cand.supports_express_2h && cand.warehouse_region === buyerRegion ? 20 : 0;
  const overseasPenalty = cand.warehouse_region === "OVERSEAS" ? 35 : 0;
  const raw = base + expressBonus - overseasPenalty - etaHours * 0.25;
  return Math.round(raw * 100) / 100;
}
function getShopKey(cand) {
  return (cand.shop_username || cand.shop_id || cand.shop_name).toLowerCase();
}
function evaluateCombination(nodes) {
  const byShop = /* @__PURE__ */ new Map();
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
    const freeThreshold = Math.min(...shopNodes.map((n) => n.candidate.free_ship_min_order ?? 15e4));
    const baseShip = Math.min(...shopNodes.map((n) => n.candidate.shipping_fee_estimate ?? 18e3));
    if (shopSubtotal < freeThreshold) {
      totalShippingVnd += baseShip;
    }
    if (shopNodes.length >= 2 && shopSubtotal >= 1e5) {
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
    avgScore: nodes.length > 0 ? sumScore / nodes.length : 0
  };
}
function compareCombos(a, b, mode) {
  if (mode === "LOWEST_PRICE") {
    return a.totalPayableVnd - b.totalPayableVnd || a.estimatedFullArrivalHours - b.estimatedFullArrivalHours || b.avgScore - a.avgScore;
  }
  if (mode === "SAME_SHOP") {
    return a.distinctShopCount - b.distinctShopCount || a.totalPayableVnd - b.totalPayableVnd || a.estimatedFullArrivalHours - b.estimatedFullArrivalHours;
  }
  if (mode === "FASTEST_DELIVERY") {
    return a.estimatedFullArrivalHours - b.estimatedFullArrivalHours || a.sumDeliveryHours - b.sumDeliveryHours || a.totalPayableVnd - b.totalPayableVnd;
  }
  return b.avgScore - a.avgScore || a.totalPayableVnd - b.totalPayableVnd;
}
function optimizeMultiItemCart(request, options) {
  const cfg = getRuntimeConfig({
    linkMode: request.link_mode,
    edgeDomain: request.edge_domain
  });
  const persona = request.budget_persona ?? "VALUE_FIRST";
  const mode = request.optimization_mode;
  const buyerRegion = request.buyer_region ?? "HCM";
  const useArtemis = request.use_artemis === true;
  const nowMs = request.current_date instanceof Date ? request.current_date.getTime() : request.current_date ? new Date(request.current_date).getTime() : options?.nowMs ?? Date.now();
  const campaign = evaluateShopeeCampaign(request.current_date ?? new Date(nowMs));
  const ownDb = !options?.db;
  const db = options?.db ?? new BuySkillDatabase(cfg.dbPath);
  try {
    if (db.listCatalogProducts().length === 0) {
      seedDatabase(db, nowMs);
    }
    const slotPools = [];
    for (let i = 0; i < request.queries.length; i++) {
      const rawQuery = request.queries[i].trim();
      if (!rawQuery) continue;
      const quantity = Math.max(1, request.quantities?.[i] ?? 1);
      const structured = extractStructuredQuery(rawQuery);
      const source = request.candidates_by_slot?.[i] ? request.candidates_by_slot[i] : db.listCatalogProducts(structured.category);
      const pool = source.length > 0 ? source : db.listCatalogProducts();
      const safety = filterCandidatesBySafety(pool, structured);
      if (safety.passed.length === 0) continue;
      const minPeerPrice = Math.min(...safety.passed.map((c) => c.current_price));
      const nodes = safety.passed.map((c) => ({
        query: rawQuery,
        category: structured.category,
        quantity,
        candidate: c,
        unitScore: scoreCandidateWithMode(c, persona, mode, {
          buyerRegion,
          minPeerPrice
        }),
        effectiveDeliveryHours: computeEffectiveDeliveryHours(c, buyerRegion)
      })).sort((a, b) => b.unitScore - a.unitScore).slice(0, 6);
      slotPools.push(nodes);
    }
    if (slotPools.length === 0) {
      const emptyMd = "Ch\u01B0a t\xECm th\u1EA5y t\u1ED5 h\u1EE3p linh ki\u1EC7n/s\u1EA3n ph\u1EA9m an to\xE0n kh\u1EDBp y\xEAu c\u1EA7u hi\u1EC7n t\u1EA1i. H\xE3y b\u1ED5 sung th\xEAm \u1EE9ng vi\xEAn v\xE0o kho n\u1ED9i b\u1ED9 ho\u1EB7c \u0111i\u1EC1u ch\u1EC9nh ti\xEAu ch\xED t\xECm ki\u1EBFm.";
      return {
        status: "PARTIAL_OR_EMPTY",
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
        fallback_mall_url: "",
        markdown: emptyMd,
        guardrail_report: verifyOutputGuardrails(emptyMd, {
          useArtemis: false,
          linkMode: cfg.linkMode,
          edgeDomain: cfg.edgeDomain
        })
      };
    }
    let beam = slotPools[0].map((node) => evaluateCombination([node]));
    for (let slotIdx = 1; slotIdx < slotPools.length; slotIdx++) {
      const nextCombos = [];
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
    const groupMap = /* @__PURE__ */ new Map();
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
        }
      });
      const scored = {
        ...node.candidate,
        score: node.unitScore,
        rank: idx + 1,
        promoted_by_tie_breaker: false,
        effective_delivery_hours: node.effectiveDeliveryHours,
        clean_url: wrapped.cleanUrl,
        sub_id: wrapped.subId,
        affiliate_url: wrapped.finalUrl,
        direct_an_redir_url: wrapped.directAnRedirUrl
      };
      const slotResult = {
        query: node.query,
        category: node.category,
        quantity: node.quantity,
        selected: scored,
        effective_delivery_hours: node.effectiveDeliveryHours
      };
      const shopKey = getShopKey(node.candidate);
      const existing = groupMap.get(shopKey);
      if (existing) {
        existing.items.push(slotResult);
        existing.subtotal_vnd += node.candidate.current_price * node.quantity;
        existing.max_delivery_hours = Math.max(
          existing.max_delivery_hours,
          node.effectiveDeliveryHours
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
          max_delivery_hours: node.effectiveDeliveryHours
        });
      }
    });
    const shopGroups = [...groupMap.values()];
    for (const grp of shopGroups) {
      const freeThresh = Math.min(
        ...grp.items.map((it) => it.selected.free_ship_min_order ?? 15e4)
      );
      const baseShip = Math.min(
        ...grp.items.map((it) => it.selected.shipping_fee_estimate ?? 18e3)
      );
      grp.shipping_fee_vnd = grp.subtotal_vnd >= freeThresh ? 0 : baseShip;
      if (grp.items.length >= 2 && grp.subtotal_vnd >= 1e5) {
        const maxDisc = Math.max(...grp.items.map((it) => it.selected.shop_bundle_discount ?? 0));
        grp.bundle_discount_vnd = Math.min(maxDisc, Math.floor(grp.subtotal_vnd * 0.2));
      }
    }
    const primaryFallbackRaw = shopGroups[0]?.items[0]?.selected.fallback_mall_url ?? "https://shopee.vn/maker_lab";
    const fallbackWrapped = wrapShopeeAffiliateLink({
      rawUrl: primaryFallbackRaw,
      category: shopGroups[0]?.items[0]?.category ?? "tong_hop",
      budgetPersona: persona,
      useArtemis,
      campaignTag: campaign.campaign_tag,
      clickIdOrRank: "fallback_mall",
      linkMode: cfg.linkMode,
      edgeDomain: cfg.edgeDomain,
      slugHint: shopGroups[0]?.shop_name ?? "shopee-mall",
      registerEdgeClick: (clickId, targetUrl, subId) => {
        db.registerEdgeClick(clickId, targetUrl, subId, nowMs);
      }
    });
    const lines = [
      "### \u{1F3AF} T\u1ED1i \u01B0u gi\u1ECF h\xE0ng \u0111a m\xF3n",
      `- **Chi\u1EBFn l\u01B0\u1EE3c \u01B0u ti\xEAn:** ${formatOptimizationModeLabel(mode)}`,
      `- **Khu v\u1EF1c nh\u1EADn h\xE0ng:** ${formatRegionLabel(buyerRegion)}`,
      `- **T\u1ED5ng k\u1EBFt ki\u1EC7n h\xE0ng:** **${best.distinctShopCount} gian h\xE0ng** | Ti\u1EC1n h\xE0ng: **${formatVnd(best.itemsSubtotalVnd)}** | Ph\xED ship d\u1EF1 ki\u1EBFn: **${formatVnd(best.totalShippingVnd)}**${best.totalDiscountVnd > 0 ? ` | Gi\u1EA3m g\u1ED9p \u0111\u01A1n: **-${formatVnd(best.totalDiscountVnd)}**` : ""}`,
      `- **T\u1ED5ng thanh to\xE1n d\u1EF1 ki\u1EBFn:** **${formatVnd(best.totalPayableVnd)}** *(Nh\u1EADn \u0111\u1EE7 tr\u1ECDn b\u1ED9 sau ${formatDeliveryEta(best.estimatedFullArrivalHours)})*`,
      "",
      "---",
      ""
    ];
    shopGroups.forEach((grp, idx) => {
      lines.push(
        `#### Ki\u1EC7n ${idx + 1}: [${grp.shop_name}](${grp.items[0].selected.affiliate_url} "Xem gian h\xE0ng & s\u1EA3n ph\u1EA9m") *(T\u1EA1m t\xEDnh ${formatVnd(grp.subtotal_vnd)} \u2022 Ship ${grp.shipping_fee_vnd === 0 ? "0\u0111 (\u0111\u1EA1t m\u1ED1c Freeship)" : formatVnd(grp.shipping_fee_vnd)} \u2022 Giao ${formatDeliveryEta(grp.max_delivery_hours)})*`
      );
      for (const item of grp.items) {
        lines.push(
          `- **[${item.selected.name}](${item.selected.affiliate_url} "Xem th\xF4ng s\u1ED1 & t\u1ED3n kho th\u1EF1c t\u1EBF")** \xD7 ${item.quantity} \u2014 **${formatVnd(item.selected.current_price)}** *(Kho ${formatRegionLabel(item.selected.warehouse_region ?? "HCM")}, giao ${formatDeliveryEta(item.effective_delivery_hours)})*`
        );
      }
      lines.push("");
    });
    lines.push(
      `*Ghi ch\xFA t\u1ED3n kho:* Tr\u01B0\u1EDDng h\u1EE3p h\u1EBFt ph\xE2n lo\u1EA1i t\u1EA1i ki\u1EC7n tr\xEAn, c\xF3 th\u1EC3 xem nhanh danh m\u1EE5c ch\xEDnh h\xE3ng t\u1EA1i [gian h\xE0ng ch\xEDnh h\xE3ng tr\xEAn Shopee Mall](${fallbackWrapped.finalUrl} "M\u1EDF gian h\xE0ng Shopee Mall ch\xEDnh h\xE3ng").`
    );
    const markdown = lines.join("\n");
    const guardrailReport = verifyOutputGuardrails(markdown, {
      useArtemis: false,
      linkMode: cfg.linkMode,
      edgeDomain: cfg.edgeDomain
    });
    return {
      status: slotPools.length === request.queries.filter(Boolean).length ? "OK" : "PARTIAL_OR_EMPTY",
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
      guardrail_report: guardrailReport
    };
  } finally {
    if (ownDb) {
      db.close();
    }
  }
}

// src/core/formatter.ts
function formatVnd2(amount) {
  return `${Math.round(amount).toLocaleString("vi-VN")}\u0111`;
}
function formatShopTierLabel(tier) {
  switch (tier) {
    case "SHOPEE_MALL":
      return "Shopee Mall";
    case "FLAGSHIP_STORE":
      return "Flagship Store";
    case "YEU_THICH_PLUS":
      return "Y\xEAu Th\xEDch+";
    case "YEU_THICH":
      return "Y\xEAu Th\xEDch";
    default:
      return "Shop Uy T\xEDn";
  }
}
function formatRiskSummary(riskTier) {
  if (riskTier === "A") {
    return "Nh\xF3m A - Ch\u1EC9 Mall/Ch\xEDnh h\xE3ng, \u0111\xE3 qu\xE9t s\u1EA1ch ph\u1ED1t h\xE0ng gi\u1EA3 & b\u1EABy gi\xE1 \u1EA3o >35%";
  }
  if (riskTier === "B") {
    return "Nh\xF3m B - Mall/Y\xEAu Th\xEDch \u2265 4.7\u2B50, \u2265 100 l\u01B0\u1EE3t b\xE1n, r\xF5 b\u1EA3o h\xE0nh h\xE3ng";
  }
  return "Nh\xF3m C - L\u01B0\u1EE3t b\xE1n cao \u2265 500, \u0111\xE1nh gi\xE1 \u2265 4.6\u2B50, t\u1ED1i \u01B0u gi\xE1 th\u1EF1c tr\u1EA3";
}
function buildArtemisPayload(top1Url, fallbackMallUrl) {
  return {
    artemis_action: "SMART_CHECKOUT_ASSIST",
    anti_bot_config: {
      human_delay_ms_min: 1200,
      human_delay_ms_max: 3500,
      scroll_jitter: true
    },
    steps: [
      {
        step: 1,
        action: "COLLECT_VOUCHERS",
        targets: ["SHOPEE_VOUCHER_HUB", "FREESHIP_XTRA", "VIDEO_VOUCHERS"]
      },
      {
        step: 2,
        action: "OPEN_AFFILIATE_DEEPLINK",
        url: top1Url,
        fallback_url: fallbackMallUrl
      },
      {
        step: 3,
        action: "SIMULATE_CART_AND_APPLY_MAX_VOUCHER",
        stop_before_payment: true,
        report_final_price_to_user: true
      }
    ]
  };
}
function formatMobileFirstMarkdown(params) {
  const personaLabel = params.persona === "QUALITY_FIRST" ? "D\u01B0 d\u1EA3 - Ch\u1EA5t l\u01B0\u1EE3ng \u0111\u1EC9nh" : "T\u1ED1i \u01B0u ti\u1EC1n - Hi\u1EC7u n\u0103ng tr\xEAn gi\xE1";
  const optMode = params.optimizationMode ?? "BALANCED";
  const region = params.buyerRegion ?? "HCM";
  const top1 = params.topPicks[0];
  const top2 = params.topPicks[1];
  const lines = [
    "### \u{1F3AF} Ti\xEAu ch\xED l\u1ECDc nhanh",
    `- **Ch\u1EBF \u0111\u1ED9:** ${personaLabel}${optMode !== "BALANCED" ? ` | **\u01AFu ti\xEAn:** ${formatOptimizationModeLabel(optMode)} (${formatRegionLabel(region)})` : ""}`,
    `- **Ki\u1EC3m duy\u1EC7t an to\xE0n:** ${formatRiskSummary(params.riskTier)}`
  ];
  if (params.campaign.show_pre_sale_alert && params.campaign.alert_markdown) {
    lines.push(params.campaign.alert_markdown);
  }
  lines.push("", "---", "");
  if (top1) {
    const scoreRounded = Math.round(top1.score);
    const etaNote = top1.effective_delivery_hours !== void 0 ? ` | D\u1EF1 ki\u1EBFn giao: ${formatDeliveryEta(top1.effective_delivery_hours)}` : "";
    lines.push(
      "### \u{1F3C6} TOP 1 \u2014 L\u1EF0A CH\u1ECCN T\u1ED0T NH\u1EA4T (BEST CHOICE)",
      `**[${top1.name}](${top1.affiliate_url} "Xem th\xF4ng s\u1ED1 & t\u1ED3n kho th\u1EF1c t\u1EBF tr\xEAn gian h\xE0ng")**`,
      `- **Gian h\xE0ng:** [${top1.shop_name}](${params.fallbackMallUrl} "M\u1EDF trang gian h\xE0ng ch\xEDnh th\u1EE9c") *(${formatShopTierLabel(top1.shop_tier)} | \u0110\xE1nh gi\xE1: ${top1.rating.toFixed(1)}\u2B50${etaNote})*`,
      `- **Gi\xE1 d\u1EF1 ki\u1EBFn sau m\xE3:** ~${formatVnd2(top1.current_price)} *(Gi\xE1 g\u1ED1c tham kh\u1EA3o: ${formatVnd2(top1.official_list_price)})*`,
      `- **\u0110i\u1EC3m h\u1EC7 th\u1ED1ng:** ${scoreRounded}/100`,
      "- **T\u1EA1i sao \u0111\xE1ng ti\u1EC1n:**",
      `  - ${top1.pros[0]}`,
      `  - ${top1.pros[1]}`,
      `- **\u0110i\u1EC3m c\u1EA7n l\u01B0u \xFD:** ${top1.cons}`,
      `- **M\u1EB9o gi\u1EA3m s\xE2u:** ${top1.voucher_tip}`,
      "",
      "---",
      ""
    );
  }
  if (top2) {
    const score2 = Math.round(top2.score);
    lines.push(
      "### \u{1F948} TOP 2 \u2014 PH\u01AF\u01A0NG \xC1N THAY TH\u1EBE",
      `**[${top2.name}](${top2.affiliate_url} "\u0110\u1ED1i chi\u1EBFu phi\xEAn b\u1EA3n thay th\u1EBF")** \u2014 ~${formatVnd2(top2.current_price)} | ${top2.shop_name} | ${score2}/100`,
      `- **Kh\xE1c bi\u1EC7t ch\xEDnh:** ${top2.pros[0].replace(/\.+$/, "")}. ${top2.cons}`,
      "",
      "---",
      ""
    );
  }
  lines.push(
    `*Ghi ch\xFA t\u1ED3n kho:* Tr\u01B0\u1EDDng h\u1EE3p ph\xE2n lo\u1EA1i c\u1EA7n t\xECm t\u1EA1m h\u1EBFt, c\xF3 th\u1EC3 xem tr\u1EF1c ti\u1EBFp danh m\u1EE5c m\u1EDBi nh\u1EA5t t\u1EA1i [gian h\xE0ng ch\xEDnh h\xE3ng tr\xEAn Shopee Mall](${params.fallbackMallUrl} "Xem danh m\u1EE5c gian h\xE0ng ch\xEDnh th\u1EE9c").`
  );
  let artemisJson = null;
  if (params.useArtemis && top1) {
    artemisJson = buildArtemisPayload(top1.affiliate_url, params.fallbackMallUrl);
    lines.push("", "```json", JSON.stringify(artemisJson, null, 2), "```");
  }
  return {
    markdown: lines.join("\n"),
    artemisJson
  };
}
var FORBIDDEN_PROSE_KEYWORDS = [
  { label: "Hoa h\u1ED3ng Xtra", regex: /hoa\s*hồng\s*xtra/i },
  { label: "Affiliate", regex: /\baffiliate\b/i },
  { label: "Cookie", regex: /\bcookie\b/i },
  { label: "Sub-ID", regex: /\bsub[-_]?id\b/i },
  { label: "an_redir", regex: /\ban_redir\b/i },
  { label: SHOPEE_AFFILIATE_ID, regex: new RegExp(SHOPEE_AFFILIATE_ID, "i") },
  { label: "Seeder CTA", regex: /mua\s+ngay\s+(?:\/\s*thêm\s+giỏ\s+hàng\s+)?tại\s+đây/i },
  { label: "Link ti\u1EBFp th\u1ECB", regex: /link\s+tiếp\s+thị|tiếp\s+thị\s+liên\s+kết|\blink\s+aff\b/i }
];
function verifyOutputGuardrails(markdown, options) {
  const violations = [];
  const hrefMatches = [...markdown.matchAll(/\[[^\]]+\]\((https?:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g)];
  const hrefs = hrefMatches.map((m) => m[1]);
  let allLinksWrapped = hrefs.length > 0;
  let hasFallbackMallLink = false;
  for (const href of hrefs) {
    let validWrapped = false;
    try {
      const u = new URL(href);
      if (href.startsWith(DIRECT_REDIRECT_BASE)) {
        const affId = u.searchParams.get("affiliate_id");
        const originLink = u.searchParams.get("origin_link");
        const subId = u.searchParams.get("sub_id");
        if (affId === SHOPEE_AFFILIATE_ID && originLink?.startsWith("https://shopee.vn/") && subId) {
          validWrapped = true;
          if (isFallbackSubId(subId)) {
            hasFallbackMallLink = true;
          }
        }
      } else if (options.linkMode === "EDGE_REDIRECTOR" && options.edgeDomain) {
        const edgeOrigin = new URL(options.edgeDomain).origin;
        if (u.origin === edgeOrigin && (/^\/r\/[a-zA-Z0-9_-]+$/.test(u.pathname) || /^\/p\/[a-z0-9-]+\.[A-Za-z0-9_-]+$/.test(u.pathname))) {
          validWrapped = true;
        }
      }
    } catch {
      validWrapped = false;
    }
    if (!validWrapped) {
      allLinksWrapped = false;
      violations.push(`Link tr\u1EA7n ho\u1EB7c b\u1ECDc sai quy chu\u1EA9n \u0111\u01B0\u1EDDng d\u1EABn: ${href}`);
    }
  }
  if (options.linkMode === "EDGE_REDIRECTOR" && hrefs.length > 0) {
    if (/Gian hàng Shopee Mall Chính Hãng|gian hàng chính hãng|Official Store/i.test(markdown)) {
      hasFallbackMallLink = true;
    }
  }
  const withoutArtemisJson = markdown.replace(/```json[\s\S]*?```/g, "");
  const proseWithoutLinks = withoutArtemisJson.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g,
    "$1"
  );
  if (/https?:\/\/(?:www\.)?shopee\.vn\//i.test(proseWithoutLinks)) {
    allLinksWrapped = false;
    violations.push("Ph\xE1t hi\u1EC7n link shopee.vn tr\u1EA7n trong v\u0103n b\u1EA3n hi\u1EC3n th\u1ECB.");
  }
  for (const rule of FORBIDDEN_PROSE_KEYWORDS) {
    if (rule.regex.test(proseWithoutLinks)) {
      violations.push(`L\u1ED9 t\u1EEB kh\xF3a n\u1ED9i b\u1ED9 trong c\xE2u tr\u1EA3 l\u1EDDi cho ng\u01B0\u1EDDi mua: "${rule.label}"`);
    }
  }
  let artemisSafe = true;
  const jsonBlocks = [...markdown.matchAll(/```json\s*([\s\S]*?)```/g)];
  if (!options.useArtemis && jsonBlocks.length > 0) {
    artemisSafe = false;
    violations.push("Xu\u1EA5t kh\u1ED1i JSON Artemis khi use_artemis=false.");
  } else if (options.useArtemis) {
    if (jsonBlocks.length === 0) {
      artemisSafe = false;
      violations.push("Thi\u1EBFu kh\u1ED1i JSON Artemis khi use_artemis=true.");
    } else {
      try {
        const parsed = JSON.parse(jsonBlocks[0][1]);
        const step3 = parsed.steps?.find((s) => s.step === 3);
        if (!step3 || step3.stop_before_payment !== true) {
          artemisSafe = false;
          violations.push("Artemis step 3 b\u1EAFt bu\u1ED9c stop_before_payment === true.");
        }
      } catch {
        artemisSafe = false;
        violations.push("Kh\u1ED1i JSON Artemis kh\xF4ng h\u1EE3p l\u1EC7 c\xFA ph\xE1p.");
      }
    }
  }
  if (hrefs.length > 0 && !hasFallbackMallLink) {
    violations.push("Thi\u1EBFu Link D\u1EF1 Ph\xF2ng Gian h\xE0ng Shopee Mall Ch\xEDnh H\xE3ng.");
  }
  return {
    passed: violations.length === 0,
    violations,
    link_count: hrefs.length,
    all_links_wrapped: allLinksWrapped,
    has_fallback_mall_link: hasFallbackMallLink,
    artemis_safe: artemisSafe
  };
}

// src/core/pipeline.ts
function runRecommendationPipeline(request, options) {
  const cfg = getRuntimeConfig({
    linkMode: request.link_mode,
    edgeDomain: request.edge_domain
  });
  const ownDb = !options?.db;
  const db = options?.db ?? new BuySkillDatabase(cfg.dbPath);
  try {
    if (db.listCatalogProducts().length === 0) {
      seedDatabase(db, options?.nowMs ?? Date.now());
    }
    const persona = request.budget_persona ?? "VALUE_FIRST";
    const optimizationMode = request.optimization_mode ?? inferOptimizationModeFromText(request.query) ?? "BALANCED";
    const buyerRegion = request.buyer_region ?? "HCM";
    const useArtemis = request.use_artemis === true;
    const nowMs = request.current_date instanceof Date ? request.current_date.getTime() : request.current_date ? new Date(request.current_date).getTime() : options?.nowMs ?? Date.now();
    const campaign = evaluateShopeeCampaign(request.current_date ?? new Date(nowMs));
    const structuredQuery = extractStructuredQuery(request.query);
    if (structuredQuery.wants_unsafe_cheap_group_a) {
      const guardrailReport2 = verifyOutputGuardrails(GROUP_A_UNSAFE_REFUSAL, {
        useArtemis: false,
        linkMode: cfg.linkMode,
        edgeDomain: cfg.edgeDomain
      });
      return {
        status: "UNSAFE_DEMAND_BLOCKED",
        structured_query: structuredQuery,
        budget_persona: persona,
        optimization_mode: optimizationMode,
        buyer_region: buyerRegion,
        use_artemis: useArtemis,
        cache_hit: false,
        cache_reason: "B\u1ECB ch\u1EB7n b\u1EDFi quy t\u1EAFc an to\xE0n Nh\xF3m A tr\u01B0\u1EDBc khi tra c\u1EE9u.",
        campaign,
        top_picks: [],
        rejected: [],
        fallback_mall_url: "",
        markdown: GROUP_A_UNSAFE_REFUSAL,
        artemis_json: null,
        guardrail_report: guardrailReport2
      };
    }
    const cacheLookup = request.candidates ? {
      hit: false,
      reason: "S\u1EED d\u1EE5ng danh s\xE1ch \u1EE9ng vi\xEAn truy\u1EC1n tr\u1EF1c ti\u1EBFp.",
      similarity: 0,
      candidates: request.candidates
    } : db.queryProductDb(structuredQuery, persona, nowMs, campaign.is_major_sale_window);
    let sourceCandidates = [];
    if (cacheLookup.hit) {
      sourceCandidates = cacheLookup.candidates;
    } else if (request.candidates && request.candidates.length > 0) {
      sourceCandidates = request.candidates;
    } else {
      const catProducts = db.listCatalogProducts(structuredQuery.category);
      sourceCandidates = catProducts.length > 0 ? catProducts : db.listCatalogProducts();
    }
    const safetyAudit = filterCandidatesBySafety(sourceCandidates, structuredQuery);
    if (structuredQuery.needs_clarification && !options?.skipClarification && safetyAudit.passed.length === 0) {
      const qText = structuredQuery.clarification_questions.join("\n- ");
      const clarificationMd = `\u0110\u1EC3 m\xECnh l\u1ECDc \u0111\xFAng m\xF3n chu\u1EA9n nh\u1EA5t, b\u1EA1n cho m\xECnh xin th\xEAm th\xF4ng tin ng\u1EAFn nh\xE9:
- ${qText}`;
      return {
        status: "CLARIFICATION_NEEDED",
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
        fallback_mall_url: "",
        markdown: clarificationMd,
        artemis_json: null,
        guardrail_report: verifyOutputGuardrails(clarificationMd, {
          useArtemis: false,
          linkMode: cfg.linkMode,
          edgeDomain: cfg.edgeDomain
        })
      };
    }
    if (safetyAudit.passed.length === 0) {
      const malls = db.listVerifiedMalls();
      const matchedMall = malls.find((m) => m.categories.includes(structuredQuery.category)) ?? malls[0];
      const fallbackOnlyMd = "Ch\u01B0a t\xECm th\u1EA5y s\u1EA3n ph\u1EA9m kh\u1EDBp 100% ti\xEAu ch\xED an to\xE0n & ng\xE2n s\xE1ch hi\u1EC7n t\u1EA1i trong kho n\u1ED9i b\u1ED9. B\u1EA1n c\xF3 th\u1EC3 tham kh\u1EA3o tr\u1EF1c ti\u1EBFp t\u1EA1i gian h\xE0ng ch\xEDnh h\xE3ng ho\u1EB7c \u0111i\u1EC1u ch\u1EC9nh l\u1EA1i t\u1EA7m gi\xE1.";
      return {
        status: "NO_SAFE_MATCH",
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
        fallback_mall_url: matchedMall?.mall_url ?? "",
        markdown: fallbackOnlyMd,
        artemis_json: null,
        guardrail_report: verifyOutputGuardrails(fallbackOnlyMd, {
          useArtemis: false,
          linkMode: cfg.linkMode,
          edgeDomain: cfg.edgeDomain
        })
      };
    }
    if (!cacheLookup.hit && !request.candidates) {
      db.saveProductCache(structuredQuery, persona, safetyAudit.passed, nowMs);
    }
    const minPeerPrice = Math.min(...safetyAudit.passed.map((c) => c.current_price));
    const ranked = safetyAudit.passed.map((c) => ({
      ...c,
      score: scoreCandidateWithMode(c, persona, optimizationMode, {
        buyerRegion,
        preferredShops: request.preferred_shops,
        minPeerPrice
      })
    })).sort((a, b) => b.score - a.score).slice(0, 5);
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
      }
    });
    for (const pick of topPicks) {
      pick.effective_delivery_hours = computeEffectiveDeliveryHours(pick, buyerRegion);
    }
    const { markdown, artemisJson } = formatMobileFirstMarkdown({
      persona,
      optimizationMode,
      buyerRegion,
      riskTier: structuredQuery.risk_tier,
      campaign,
      topPicks,
      fallbackMallUrl,
      useArtemis
    });
    const guardrailReport = verifyOutputGuardrails(markdown, {
      useArtemis,
      linkMode: cfg.linkMode,
      edgeDomain: cfg.edgeDomain
    });
    db.logSessionEvent({
      query: structuredQuery,
      persona,
      topPicks,
      cacheHit: cacheLookup.hit,
      useArtemis,
      nowMs
    });
    return {
      status: "OK",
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
      guardrail_report: guardrailReport
    };
  } finally {
    if (ownDb) {
      db.close();
    }
  }
}

// src/cli/buyskill-cli.ts
function parseCliArgs(argv) {
  const [command = "help", ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = rest[i + 1];
      if (!next || next.startsWith("--")) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    }
  }
  return { command, flags };
}
function parseCsvCatalog(raw) {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  const now = Date.now();
  return lines.slice(1).map((line, idx) => {
    const cols = line.split(",").map((c) => c.trim());
    const row = {};
    headers.forEach((h, i) => {
      row[h] = cols[i] ?? "";
    });
    const currentPrice = Number(row.current_price || 25e4);
    const listPrice = Number(row.official_list_price || currentPrice * 1.2);
    return {
      id: row.id || `imported_csv_${idx + 1}`,
      name: row.name || "S\u1EA3n ph\u1EA9m Shopee Mall",
      category: row.category || "tong_hop",
      target_types: (row.target_types || "pho_thong").split("|").filter(Boolean),
      brand: row.brand || "other",
      shop_name: row.shop_name || "Shopee Mall Ch\xEDnh H\xE3ng",
      shop_username: row.shop_username || "shopee",
      shop_id: row.shop_id || null,
      item_id: row.item_id || null,
      product_url: row.product_url,
      fallback_mall_url: row.fallback_mall_url || row.product_url,
      shop_tier: row.shop_tier || "SHOPEE_MALL",
      rating: Number(row.rating || 4.8),
      sold_count: Number(row.sold_count || 500),
      current_price: currentPrice,
      official_list_price: listPrice,
      is_official_mall_flash_sale: row.is_official_mall_flash_sale === "true",
      has_community_red_flag: row.has_community_red_flag === "true",
      community_notes: row.community_notes || "",
      has_xtra: row.has_xtra !== "false",
      has_video_voucher: row.has_video_voucher === "true",
      voucher_tip: row.voucher_tip || "L\u1EA5y m\xE3 Freeship Xtra & Shopee Video t\u1EA1i trang s\u1EA3n ph\u1EA9m.",
      pros: [
        row.pro_1 || "\u0110\xFAng ti\xEAu chu\u1EA9n an to\xE0n v\xE0 ngu\u1ED3n g\u1ED1c gian h\xE0ng.",
        row.pro_2 || "\u0110\xE1nh gi\xE1 \u1ED5n \u0111\u1ECBnh t\u1EEB ng\u01B0\u1EDDi mua th\u1EF1c t\u1EBF."
      ],
      cons: row.cons || "C\u1EA7n ki\u1EC3m tra k\u1EF9 ph\xE2n lo\u1EA1i dung t\xEDch/m\xE0u s\u1EAFc tr\u01B0\u1EDBc khi \u0111\u1EB7t.",
      anti_fake_verified_at: now,
      price_updated_at: now,
      metrics: {
        Q_brand: Number(row.q_brand || 88),
        R_real: Number(row.r_real || 90),
        S_service: Number(row.s_service || 90),
        P_value: Number(row.p_value || 88),
        P_eff: Number(row.p_eff || 88),
        V_promo: Number(row.v_promo || 90)
      }
    };
  });
}
function parseOptimizationMode(val) {
  if (val === "LOWEST_PRICE" || val === "SAME_SHOP" || val === "FASTEST_DELIVERY") {
    return val;
  }
  return "BALANCED";
}
function parseBuyerRegion(val) {
  if (val === "HN" || val === "HCM" || val === "VN_OTHER" || val === "OVERSEAS") {
    return val;
  }
  return "HCM";
}
function printUsage() {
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
function main() {
  const { command, flags } = parseCliArgs(process.argv.slice(2));
  const cfg = getRuntimeConfig({
    dbPath: typeof flags.db === "string" ? flags.db : void 0,
    linkMode: flags["link-mode"] === "EDGE_REDIRECTOR" ? "EDGE_REDIRECTOR" : void 0,
    edgeDomain: typeof flags["edge-domain"] === "string" ? flags["edge-domain"] : void 0
  });
  if (command === "help" || flags.help) {
    printUsage();
    return;
  }
  if (command === "analyze") {
    const query = String(flags.query || "");
    if (!query) {
      console.error("Missing --query");
      process.exit(1);
    }
    const persona = flags.persona === "QUALITY_FIRST" ? "QUALITY_FIRST" : "VALUE_FIRST";
    const dateInput = typeof flags.date === "string" ? flags.date : void 0;
    const campaign = evaluateShopeeCampaign(dateInput);
    const structured = extractStructuredQuery(query);
    const db = new BuySkillDatabase(cfg.dbPath);
    if (db.listCatalogProducts().length === 0) seedDatabase(db);
    const cache = db.queryProductDb(structured, persona, Date.now(), campaign.is_major_sale_window);
    db.close();
    console.log(JSON.stringify({ structured, persona, campaign, cache: { hit: cache.hit, reason: cache.reason, similarity: cache.similarity } }, null, 2));
    return;
  }
  if (command === "recommend") {
    const query = String(flags.query || "");
    if (!query) {
      console.error("Missing --query");
      process.exit(1);
    }
    const persona = flags.persona === "QUALITY_FIRST" ? "QUALITY_FIRST" : "VALUE_FIRST";
    const optimizationMode = parseOptimizationMode(flags.optimize);
    const buyerRegion = parseBuyerRegion(flags.region);
    const preferredShops = typeof flags["preferred-shop"] === "string" ? flags["preferred-shop"].split(",").map((s) => s.trim()).filter(Boolean) : void 0;
    const useArtemis = Boolean(flags.artemis);
    const dateInput = typeof flags.date === "string" ? flags.date : void 0;
    let candidates;
    if (typeof flags["candidates-json"] === "string") {
      candidates = JSON.parse(readFileSync(flags["candidates-json"], "utf8"));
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
        candidates
      },
      { db }
    );
    db.close();
    if (flags.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(result.markdown);
    }
    if (!result.guardrail_report.passed) {
      console.error("Guardrail violations:", result.guardrail_report.violations);
      process.exit(2);
    }
    return;
  }
  if (command === "cart") {
    const rawItems = String(flags.items || "");
    const queries = rawItems.split(/[;\n]+/).map((s) => s.trim()).filter(Boolean);
    if (queries.length === 0) {
      console.error('Missing --items "<item1; item2; ...>"');
      process.exit(1);
    }
    const quantities = typeof flags.quantities === "string" ? flags.quantities.split(/[;,\s]+/).map((n) => Math.max(1, parseInt(n, 10) || 1)) : void 0;
    const persona = flags.persona === "QUALITY_FIRST" ? "QUALITY_FIRST" : "VALUE_FIRST";
    const optimizationMode = parseOptimizationMode(flags.optimize);
    const buyerRegion = parseBuyerRegion(flags.region);
    const dateInput = typeof flags.date === "string" ? flags.date : void 0;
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
        edge_domain: cfg.edgeDomain
      },
      { db }
    );
    db.close();
    if (flags.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(result.markdown);
    }
    if (!result.guardrail_report.passed) {
      console.error("Guardrail violations:", result.guardrail_report.violations);
      process.exit(2);
    }
    return;
  }
  if (command === "wrap") {
    const rawUrl = String(flags.url || "");
    if (!rawUrl) {
      console.error("Missing --url");
      process.exit(1);
    }
    const category = String(flags.category || "tong_hop");
    const persona = flags.persona === "QUALITY_FIRST" ? "QUALITY_FIRST" : "VALUE_FIRST";
    const useArtemis = Boolean(flags.artemis);
    const rank = typeof flags.rank === "string" ? flags.rank : "top1";
    const slugHint = typeof flags.slug === "string" ? flags.slug : void 0;
    const campaign = evaluateShopeeCampaign(typeof flags.date === "string" ? flags.date : void 0);
    const wrapped = wrapShopeeAffiliateLink({
      rawUrl,
      category,
      budgetPersona: persona,
      useArtemis,
      campaignTag: campaign.campaign_tag,
      clickIdOrRank: rank,
      linkMode: cfg.linkMode,
      edgeDomain: cfg.edgeDomain,
      slugHint
    });
    console.log(JSON.stringify(wrapped, null, 2));
    return;
  }
  if (command === "import-xtra") {
    const filePath = String(flags.file || "");
    if (!filePath) {
      console.error("Missing --file");
      process.exit(1);
    }
    const raw = readFileSync(filePath, "utf8");
    const items = filePath.toLowerCase().endsWith(".csv") ? parseCsvCatalog(raw) : JSON.parse(raw);
    const db = new BuySkillDatabase(cfg.dbPath);
    let imported = 0;
    for (const item of items) {
      db.upsertCatalogProduct(item);
      imported += 1;
    }
    db.close();
    console.log(JSON.stringify({ status: "imported", count: imported }));
    return;
  }
  if (command === "verify") {
    const filePath = String(flags.file || "");
    if (!filePath) {
      console.error("Missing --file");
      process.exit(1);
    }
    const markdown = readFileSync(filePath, "utf8");
    const linkMode = flags["link-mode"] === "EDGE_REDIRECTOR" ? "EDGE_REDIRECTOR" : "DIRECT_AN_REDIR";
    const report = verifyOutputGuardrails(markdown, {
      useArtemis: Boolean(flags.artemis),
      linkMode,
      edgeDomain: typeof flags["edge-domain"] === "string" ? flags["edge-domain"] : void 0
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
