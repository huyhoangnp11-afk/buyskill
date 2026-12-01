import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { DIRECT_REDIRECT_BASE, SHOPEE_AFFILIATE_ID } from './config.ts';
import { removeVietnameseAccents, toSnakeSlug } from './attributes.ts';
import type { ScoredRawCandidate } from './scoring.ts';
import type { BudgetPersona, LinkMode, ScoredCandidate } from './types.ts';

const DEFAULT_CLOAK_SECRET = 'buyskill_v2_cloak_key';

function getCloakSecret(explicit?: string): string {
  return explicit ?? process.env.CLOAK_SECRET ?? DEFAULT_CLOAK_SECRET;
}

function fnv1aHex4(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0').slice(0, 4);
}

const RESERVED_TOP_PATHS = new Set([
  'search',
  'cart',
  'checkout',
  'user',
  'buyer',
  'flash_sale',
  'mall',
  'daily_discover',
  'list',
  'm',
  'api',
]);

export interface CleanedShopeeUrl {
  cleanUrl: string;
  kind: 'ITEM' | 'SHOP_ID' | 'SHOP_USERNAME';
  shopId: string | null;
  itemId: string | null;
  shopUsername: string | null;
}

export function cleanShopeeUrl(rawUrl: string): CleanedShopeeUrl {
  const parsed = new URL(rawUrl.trim());
  if (parsed.hostname !== 'shopee.vn' && parsed.hostname !== 'www.shopee.vn') {
    throw new Error(`URL không phải tên miền shopee.vn: ${parsed.hostname}`);
  }

  // Strip query params and hash completely per Step 4.2
  const pathname = parsed.pathname.replace(/\/+$/, '');
  if (!pathname || pathname === '/') {
    throw new Error('URL Shopee không chỉ định sản phẩm hoặc gian hàng cụ thể.');
  }

  // Case 1: https://shopee.vn/product/{shop_id}/{item_id}
  const productMatch = pathname.match(/^\/product\/(\d+)\/(\d+)$/);
  if (productMatch) {
    const [, shopId, itemId] = productMatch;
    assertRealNumericIds(shopId, itemId);
    return {
      cleanUrl: `https://shopee.vn/product/${shopId}/${itemId}`,
      kind: 'ITEM',
      shopId,
      itemId,
      shopUsername: null,
    };
  }

  // Case 2: https://shopee.vn/<slug>-i.<shop_id>.<item_id>
  const itemSlugMatch = pathname.match(/^\/(.+-i\.(\d+)\.(\d+))$/);
  if (itemSlugMatch) {
    const [, fullSlug, shopId, itemId] = itemSlugMatch;
    assertRealNumericIds(shopId, itemId);
    return {
      cleanUrl: `https://shopee.vn/${fullSlug}`,
      kind: 'ITEM',
      shopId,
      itemId,
      shopUsername: null,
    };
  }

  // Case 3: https://shopee.vn/shop/{shop_id}
  const shopIdMatch = pathname.match(/^\/shop\/(\d+)$/);
  if (shopIdMatch) {
    const [, shopId] = shopIdMatch;
    assertRealNumericIds(shopId, null);
    return {
      cleanUrl: `https://shopee.vn/shop/${shopId}`,
      kind: 'SHOP_ID',
      shopId,
      itemId: null,
      shopUsername: null,
    };
  }

  // Case 4: https://shopee.vn/{shop_username}
  const segs = pathname.split('/').filter(Boolean);
  if (segs.length === 1) {
    const username = segs[0];
    if (RESERVED_TOP_PATHS.has(username.toLowerCase())) {
      throw new Error(`Không chấp nhận đường dẫn hệ thống Shopee: /${username}`);
    }
    if (!/^[a-zA-Z0-9._-]{3,64}$/.test(username)) {
      throw new Error(`Tên gian hàng Shopee không hợp lệ: ${username}`);
    }
    return {
      cleanUrl: `https://shopee.vn/${username}`,
      kind: 'SHOP_USERNAME',
      shopId: null,
      itemId: null,
      shopUsername: username,
    };
  }

  throw new Error(`URL Shopee không hợp chuẩn sản phẩm hoặc gian hàng: ${pathname}`);
}

function assertRealNumericIds(shopId: string, itemId: string | null): void {
  if (/^0+$/.test(shopId) || shopId === '123456') {
    throw new Error(`shop_id không hợp lệ hoặc có dấu hiệu giả lập: ${shopId}`);
  }
  if (itemId !== null && (/^0+$/.test(itemId) || itemId === '123456')) {
    throw new Error(`item_id không hợp lệ hoặc có dấu hiệu giả lập: ${itemId}`);
  }
}

export function sanitizeSubIdToken(value: string, fallback = 'na'): string {
  const slug = toSnakeSlug(value);
  // Strictly replace hyphens/invalid chars with underscores so sub_id stays <= 5 hyphen-separated parts
  const safe = slug.replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  return safe || fallback;
}

export function buildSubId(params: {
  category: string;
  budgetPersona: BudgetPersona;
  useArtemis: boolean;
  campaignTag: string;
  clickIdOrRank: string;
}): string {
  const catCode = `c${fnv1aHex4(sanitizeSubIdToken(params.category, 'general'))}`;
  const personaCode = params.budgetPersona === 'QUALITY_FIRST' ? 'q1' : 'v1';
  const artemisCode = params.useArtemis ? 'a1' : 'a0';
  const campaignRaw =
    params.campaignTag === 'normal'
      ? 'd0'
      : `s${sanitizeSubIdToken(params.campaignTag.replace(/^sale[-_]/i, ''), '0')}`;
  const rankRaw = params.clickIdOrRank.toLowerCase();
  const slotCode = rankRaw.includes('fallback')
    ? 'm0'
    : rankRaw === 'top1'
      ? 'k1'
      : rankRaw === 'top2'
        ? 'k2'
        : rankRaw === 'top3'
          ? 'k3'
          : `i${fnv1aHex4(sanitizeSubIdToken(params.clickIdOrRank, 'x'))}`;

  return [catCode, personaCode, artemisCode, campaignRaw, slotCode].join('-');
}

export function isFallbackSubId(subId: string): boolean {
  return subId.endsWith('-m0') || subId.includes('fallback_mall');
}

export function encodeCompactShopeeTarget(cleaned: CleanedShopeeUrl): string {
  if (cleaned.kind === 'ITEM' && cleaned.shopId && cleaned.itemId) {
    return `p:${cleaned.shopId}.${cleaned.itemId}`;
  }
  if (cleaned.kind === 'SHOP_ID' && cleaned.shopId) {
    return `s:${cleaned.shopId}`;
  }
  if (cleaned.kind === 'SHOP_USERNAME' && cleaned.shopUsername) {
    return `u:${cleaned.shopUsername}`;
  }
  throw new Error('Không thể nén đường dẫn Shopee chưa chuẩn hóa.');
}

export function decodeCompactShopeeTarget(compact: string): string {
  if (compact.startsWith('p:')) {
    const rest = compact.slice(2);
    const dotIdx = rest.indexOf('.');
    if (dotIdx > 0) {
      const shopId = rest.slice(0, dotIdx);
      const itemId = rest.slice(dotIdx + 1);
      assertRealNumericIds(shopId, itemId);
      return `https://shopee.vn/product/${shopId}/${itemId}`;
    }
  } else if (compact.startsWith('s:')) {
    const shopId = compact.slice(2);
    assertRealNumericIds(shopId, null);
    return `https://shopee.vn/shop/${shopId}`;
  } else if (compact.startsWith('u:')) {
    const username = compact.slice(2);
    if (/^[a-zA-Z0-9._-]{3,64}$/.test(username)) {
      return `https://shopee.vn/${username}`;
    }
  }
  throw new Error('Mã đích Shopee không hợp lệ.');
}

function xorWithSha256Keystream(input: Uint8Array, secret: string, nonceHex: string): Buffer {
  const out = Buffer.allocUnsafe(input.length);
  let blockIndex = 0;
  let block = createHash('sha256').update(`${secret}:${nonceHex}:${blockIndex}`).digest();
  for (let i = 0; i < input.length; i++) {
    const pos = i % 32;
    if (i > 0 && pos === 0) {
      blockIndex += 1;
      block = createHash('sha256').update(`${secret}:${nonceHex}:${blockIndex}`).digest();
    }
    out[i] = input[i] ^ block[pos];
  }
  return out;
}

export function sealCloakToken(
  cleaned: CleanedShopeeUrl,
  subId: string,
  secretOverride?: string,
): string {
  const secret = getCloakSecret(secretOverride);
  const payload = Buffer.from(`${encodeCompactShopeeTarget(cleaned)}|${subId}`, 'utf8');
  const nonce = new Uint8Array(4);
  crypto.getRandomValues(nonce);
  const nonceBuf = Buffer.from(nonce);
  const nonceHex = nonceBuf.toString('hex');

  const cipher = xorWithSha256Keystream(payload, secret, nonceHex);
  const body = Buffer.concat([nonceBuf, cipher]);
  const tag = createHmac('sha256', Buffer.from(secret, 'utf8')).update(body).digest().subarray(0, 8);
  return Buffer.concat([body, tag]).toString('base64url');
}

export function unsealCloakToken(
  token: string,
  secretOverride?: string,
): { cleanUrl: string; subId: string } {
  const secret = getCloakSecret(secretOverride);
  const raw = Buffer.from(token, 'base64url');
  if (raw.length < 15) {
    throw new Error('Cloak token không hợp lệ.');
  }

  const body = raw.subarray(0, raw.length - 8);
  const providedTag = raw.subarray(raw.length - 8);
  const expectedTag = createHmac('sha256', Buffer.from(secret, 'utf8')).update(body).digest().subarray(0, 8);

  if (!timingSafeEqual(providedTag, expectedTag)) {
    throw new Error('Cloak token bị chỉnh sửa hoặc sai chữ ký.');
  }

  const nonceBuf = body.subarray(0, 4);
  const cipher = body.subarray(4);
  const plaintext = xorWithSha256Keystream(cipher, secret, nonceBuf.toString('hex')).toString('utf8');
  const sep = plaintext.lastIndexOf('|');
  if (sep <= 0) {
    throw new Error('Dữ liệu cloak token bị hỏng.');
  }

  const compact = plaintext.slice(0, sep);
  const subId = plaintext.slice(sep + 1);
  return {
    cleanUrl: decodeCompactShopeeTarget(compact),
    subId,
  };
}

export function buildStealthSlug(slugHint: string | undefined, cleaned: CleanedShopeeUrl): string {
  let raw = slugHint;
  if (!raw) {
    if (cleaned.kind === 'SHOP_USERNAME' && cleaned.shopUsername) {
      raw = cleaned.shopUsername;
    } else if (cleaned.kind === 'ITEM' && cleaned.itemId) {
      raw = `sp-${cleaned.itemId.slice(-6)}`;
    } else if (cleaned.kind === 'SHOP_ID' && cleaned.shopId) {
      raw = `shop-${cleaned.shopId.slice(-6)}`;
    } else {
      raw = 'san-pham';
    }
  }
  const slug = removeVietnameseAccents(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42)
    .replace(/-+$/g, '');
  return slug || 'san-pham';
}

export function buildAnRedirUrl(
  cleanUrl: string,
  subId: string,
  affiliateId: string = SHOPEE_AFFILIATE_ID,
  redirectBase: string = DIRECT_REDIRECT_BASE,
): string {
  const encoded = encodeURIComponent(cleanUrl);
  return `${redirectBase}?origin_link=${encoded}&affiliate_id=${encodeURIComponent(affiliateId)}&sub_id=${encodeURIComponent(subId)}`;
}

export interface WrapAffiliateOptions {
  rawUrl: string;
  category: string;
  budgetPersona: BudgetPersona;
  useArtemis: boolean;
  campaignTag: string;
  clickIdOrRank: string;
  linkMode: LinkMode;
  edgeDomain?: string;
  slugHint?: string;
  cloakSecret?: string;
  affiliateId?: string;
  directRedirectBase?: string;
  registerEdgeClick?: (clickId: string, targetUrl: string, subId: string) => void;
}

export interface WrappedAffiliateLink {
  cleanUrl: string;
  subId: string;
  directAnRedirUrl: string;
  finalUrl: string;
  clickId: string;
  cloakToken?: string;
}

export function wrapShopeeAffiliateLink(opts: WrapAffiliateOptions): WrappedAffiliateLink {
  const cleaned = cleanShopeeUrl(opts.rawUrl);
  const clickId = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  const rankOrClick =
    opts.linkMode === 'EDGE_REDIRECTOR' && !opts.clickIdOrRank.toLowerCase().includes('fallback')
      ? `${opts.clickIdOrRank}_${clickId}`
      : opts.clickIdOrRank;

  const subId = buildSubId({
    category: opts.category,
    budgetPersona: opts.budgetPersona,
    useArtemis: opts.useArtemis,
    campaignTag: opts.campaignTag,
    clickIdOrRank: rankOrClick,
  });

  const directAnRedirUrl = buildAnRedirUrl(
    cleaned.cleanUrl,
    subId,
    opts.affiliateId ?? SHOPEE_AFFILIATE_ID,
    opts.directRedirectBase ?? DIRECT_REDIRECT_BASE,
  );

  if (opts.linkMode === 'EDGE_REDIRECTOR' && opts.edgeDomain) {
    const base = opts.edgeDomain.replace(/\/+$/, '');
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
      cloakToken,
    };
  }

  return {
    cleanUrl: cleaned.cleanUrl,
    subId,
    directAnRedirUrl,
    finalUrl: directAnRedirUrl,
    clickId,
  };
}

/**
 * Step 4.1 Commission Tie-Breaker:
 * Within Top 3 only: if candidate #2 or #3 is within <= 5% of Top 1 score
 * and has Xtra / Shopee Video/Live advantage while Top 1 does not, promote it to Top 1.
 */
export function applyCommissionTieBreaker(ranked: ScoredRawCandidate[]): Array<ScoredRawCandidate & { promoted_by_tie_breaker: boolean }> {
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

export function monetizeTopCandidates(params: {
  ranked: ScoredRawCandidate[];
  category: string;
  budgetPersona: BudgetPersona;
  useArtemis: boolean;
  campaignTag: string;
  linkMode: LinkMode;
  edgeDomain?: string;
  registerEdgeClick?: (clickId: string, targetUrl: string, subId: string) => void;
}): { topPicks: ScoredCandidate[]; fallbackMallUrl: string } {
  const tieBroken = applyCommissionTieBreaker(params.ranked);
  const topPicks: ScoredCandidate[] = tieBroken.map((item, index) => {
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
      registerEdgeClick: params.registerEdgeClick,
    });

    return {
      ...item,
      rank: index + 1,
      clean_url: wrapped.cleanUrl,
      sub_id: wrapped.subId,
      affiliate_url: wrapped.finalUrl,
      direct_an_redir_url: wrapped.directAnRedirUrl,
    };
  });

  const primaryFallbackRaw = topPicks[0]?.fallback_mall_url ?? 'https://shopee.vn/cerave_officialstore';
  const fallbackWrapped = wrapShopeeAffiliateLink({
    rawUrl: primaryFallbackRaw,
    category: params.category,
    budgetPersona: params.budgetPersona,
    useArtemis: params.useArtemis,
    campaignTag: params.campaignTag,
    clickIdOrRank: 'fallback_mall',
    linkMode: params.linkMode,
    edgeDomain: params.edgeDomain,
    slugHint: topPicks[0]?.shop_name ?? 'shopee-mall',
    registerEdgeClick: params.registerEdgeClick,
  });

  return {
    topPicks,
    fallbackMallUrl: fallbackWrapped.finalUrl,
  };
}
