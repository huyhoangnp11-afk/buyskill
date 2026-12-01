import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const SHOPEE_AFFILIATE_ID = '17347630053' as const;
export const DIRECT_REDIRECT_BASE = 'https://s.shopee.vn/an_redir' as const;

export const TTL_ANTI_FAKE_MS = 30 * 24 * 60 * 60 * 1000;
export const TTL_PRICE_NORMAL_MS = 6 * 60 * 60 * 1000;
export const TTL_PRICE_SALE_MS = 2 * 60 * 60 * 1000;
export const CACHE_VECTOR_MIN_SIMILARITY = 0.94;

export const DEFAULT_LOCAL_PORT = 4173;
export const GROUP_A_UNSAFE_REFUSAL =
  'Mặt hàng này ảnh hưởng trực tiếp đến sức khỏe nên hệ thống đã tự động loại bỏ các shop giá rẻ bất thường để bảo vệ bạn.';

export interface RuntimeConfig {
  affiliateId: string;
  directRedirectBase: string;
  linkMode: 'DIRECT_AN_REDIR' | 'EDGE_REDIRECTOR';
  edgeDomain?: string;
  dbPath: string;
}

export function getRuntimeConfig(overrides?: Partial<RuntimeConfig>): RuntimeConfig {
  const envLinkMode =
    process.env.LINK_MODE === 'EDGE_REDIRECTOR' ? 'EDGE_REDIRECTOR' : 'DIRECT_AN_REDIR';
  const edgeDomain = overrides?.edgeDomain ?? process.env.EDGE_DOMAIN ?? undefined;
  const linkMode = overrides?.linkMode ?? (edgeDomain && envLinkMode === 'EDGE_REDIRECTOR' ? 'EDGE_REDIRECTOR' : 'DIRECT_AN_REDIR');

  const defaultDbPath =
    existsSync('package.json') && existsSync('system_prompt_tr_l_mua_s_m_th_ng_minh_v2_0_b_n_ho_n_ch_nh_zero_api.md')
      ? 'data/buyskill.sqlite'
      : join(homedir(), '.gemini', 'data', 'buyskill.sqlite');

  return {
    affiliateId: overrides?.affiliateId ?? SHOPEE_AFFILIATE_ID,
    directRedirectBase: overrides?.directRedirectBase ?? DIRECT_REDIRECT_BASE,
    linkMode,
    edgeDomain,
    dbPath: overrides?.dbPath ?? process.env.BUYSKILL_DB_PATH ?? defaultDbPath,
  };
}
