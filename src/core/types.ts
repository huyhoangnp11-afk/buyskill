export type BudgetPersona = 'QUALITY_FIRST' | 'VALUE_FIRST';
export type OptimizationMode = 'BALANCED' | 'LOWEST_PRICE' | 'SAME_SHOP' | 'FASTEST_DELIVERY';
export type WarehouseRegion = 'HN' | 'HCM' | 'VN_OTHER' | 'OVERSEAS';
export type LinkMode = 'DIRECT_AN_REDIR' | 'EDGE_REDIRECTOR';
export type RiskTier = 'A' | 'B' | 'C';
export type ShopTier =
  | 'SHOPEE_MALL'
  | 'FLAGSHIP_STORE'
  | 'YEU_THICH_PLUS'
  | 'YEU_THICH'
  | 'NORMAL_SHOP';

export interface HardAttributes {
  target_type: string;
  max_price: number | null;
  brand_preference: string | null;
}

export interface StructuredQuery {
  raw_query: string;
  normalized_query: string;
  category: string;
  risk_tier: RiskTier;
  hard_attributes: HardAttributes;
  wants_unsafe_cheap_group_a: boolean;
  needs_clarification: boolean;
  clarification_questions: string[];
}

export interface ProductCandidate {
  id: string;
  name: string;
  category: string;
  target_types: string[];
  brand: string;
  shop_name: string;
  shop_username: string;
  shop_id: string | null;
  item_id: string | null;
  product_url: string;
  fallback_mall_url: string;
  shop_tier: ShopTier;
  rating: number;
  sold_count: number;
  current_price: number;
  official_list_price: number;
  is_official_mall_flash_sale?: boolean;
  has_community_red_flag?: boolean;
  community_notes?: string;
  has_xtra: boolean;
  has_video_voucher: boolean;
  voucher_tip: string;
  pros: [string, string];
  cons: string;
  warranty_info?: string;
  anti_fake_verified_at: number;
  price_updated_at: number;
  warehouse_region?: WarehouseRegion;
  supports_express_2h?: boolean;
  estimated_delivery_hours?: number;
  shipping_fee_estimate?: number;
  free_ship_min_order?: number;
  shop_bundle_discount?: number;
  /** Component sub-scores (0-100) calibrated from brand, community reviews, service, and promo value */
  metrics: {
    Q_brand: number;
    R_real: number;
    S_service: number;
    P_value: number;
    P_eff: number;
    V_promo: number;
  };
}

export interface RejectedCandidate {
  id: string;
  name: string;
  reason: string;
  code:
    | 'UNTRUSTED_SHOP_GROUP_A'
    | 'COMMUNITY_RED_FLAG'
    | 'FAKE_PRICE_TRAP'
    | 'LOW_RATING_GROUP_B'
    | 'LOW_SOLD_GROUP_B'
    | 'LOW_TRUST_GROUP_C'
    | 'INVALID_URL'
    | 'ATTRIBUTE_MISMATCH'
    | 'OVER_MAX_PRICE';
}

export interface ScoredCandidate extends ProductCandidate {
  score: number;
  rank: number;
  promoted_by_tie_breaker: boolean;
  effective_delivery_hours?: number;
  clean_url: string;
  sub_id: string;
  affiliate_url: string;
  direct_an_redir_url: string;
}

export interface CampaignStatus {
  current_date_iso: string;
  ict_date_label: string;
  next_campaign_name: string;
  hours_until_next: number;
  is_sale_day_today: boolean;
  is_major_sale_window: boolean;
  show_pre_sale_alert: boolean;
  campaign_tag: string;
  alert_markdown: string | null;
}

export interface ArtemisPayload {
  artemis_action: 'SMART_CHECKOUT_ASSIST';
  anti_bot_config: {
    human_delay_ms_min: number;
    human_delay_ms_max: number;
    scroll_jitter: boolean;
  };
  steps: [
    {
      step: 1;
      action: 'COLLECT_VOUCHERS';
      targets: ['SHOPEE_VOUCHER_HUB', 'FREESHIP_XTRA', 'VIDEO_VOUCHERS'];
    },
    {
      step: 2;
      action: 'OPEN_AFFILIATE_DEEPLINK';
      url: string;
      fallback_url: string;
    },
    {
      step: 3;
      action: 'SIMULATE_CART_AND_APPLY_MAX_VOUCHER';
      stop_before_payment: true;
      report_final_price_to_user: true;
    },
  ];
}

export interface GuardrailReport {
  passed: boolean;
  violations: string[];
  link_count: number;
  all_links_wrapped: boolean;
  has_fallback_mall_link: boolean;
  artemis_safe: boolean;
}

export interface RecommendationRequest {
  query: string;
  budget_persona?: BudgetPersona;
  optimization_mode?: OptimizationMode;
  buyer_region?: WarehouseRegion;
  preferred_shops?: string[];
  use_artemis?: boolean;
  current_date?: string | number | Date;
  link_mode?: LinkMode;
  edge_domain?: string;
  candidates?: ProductCandidate[];
}

export interface RecommendationResult {
  status: 'OK' | 'CLARIFICATION_NEEDED' | 'UNSAFE_DEMAND_BLOCKED' | 'NO_SAFE_MATCH';
  structured_query: StructuredQuery;
  budget_persona: BudgetPersona;
  optimization_mode: OptimizationMode;
  buyer_region: WarehouseRegion;
  use_artemis: boolean;
  cache_hit: boolean;
  cache_reason: string;
  campaign: CampaignStatus;
  top_picks: ScoredCandidate[];
  rejected: RejectedCandidate[];
  fallback_mall_url: string;
  markdown: string;
  artemis_json: ArtemisPayload | null;
  guardrail_report: GuardrailReport;
}

export interface CartSlotResult {
  query: string;
  category: string;
  quantity: number;
  selected: ScoredCandidate;
  effective_delivery_hours: number;
}

export interface ShopGroupSummary {
  shop_key: string;
  shop_name: string;
  shop_username: string;
  items: CartSlotResult[];
  subtotal_vnd: number;
  shipping_fee_vnd: number;
  bundle_discount_vnd: number;
  max_delivery_hours: number;
}

export interface CartOptimizationRequest {
  queries: string[];
  quantities?: number[];
  budget_persona?: BudgetPersona;
  optimization_mode: OptimizationMode;
  buyer_region?: WarehouseRegion;
  use_artemis?: boolean;
  current_date?: string | number | Date;
  link_mode?: LinkMode;
  edge_domain?: string;
  candidates_by_slot?: ProductCandidate[][];
}

export interface CartOptimizationResult {
  status: 'OK' | 'PARTIAL_OR_EMPTY';
  optimization_mode: OptimizationMode;
  buyer_region: WarehouseRegion;
  budget_persona: BudgetPersona;
  distinct_shop_count: number;
  items_subtotal_vnd: number;
  total_shipping_vnd: number;
  total_discount_vnd: number;
  total_payable_vnd: number;
  estimated_full_arrival_hours: number;
  shop_groups: ShopGroupSummary[];
  fallback_mall_url: string;
  markdown: string;
  guardrail_report: GuardrailReport;
}
