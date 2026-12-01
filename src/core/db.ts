import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  CACHE_VECTOR_MIN_SIMILARITY,
  TTL_ANTI_FAKE_MS,
  TTL_PRICE_NORMAL_MS,
  TTL_PRICE_SALE_MS,
} from './config.ts';
import { normalizeText } from './attributes.ts';
import type {
  BudgetPersona,
  ProductCandidate,
  ScoredCandidate,
  StructuredQuery,
} from './types.ts';

const VECTOR_DIM = 256;

function fnv1a32(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function computeTextVector(rawText: string): number[] {
  const norm = normalizeText(rawText);
  const vec = new Array<number>(VECTOR_DIM).fill(0);
  if (!norm) return vec;

  const tokens = norm.split(' ').filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    vec[fnv1a32(`w:${tok}`) % VECTOR_DIM] += 2.0;
    if (i + 1 < tokens.length) {
      vec[fnv1a32(`b:${tok}_${tokens[i + 1]}`) % VECTOR_DIM] += 2.5;
    }
  }

  const compact = norm.replace(/\s+/g, '_');
  for (let i = 0; i <= compact.length - 3; i++) {
    const tri = compact.slice(i, i + 3);
    vec[fnv1a32(`c:${tri}`) % VECTOR_DIM] += 0.6;
  }

  let magSq = 0;
  for (const x of vec) magSq += x * x;
  const mag = Math.sqrt(magSq) || 1;
  return vec.map((x) => x / mag);
}

export function cosineSimilarity(a: number[], b: number[]): number {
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

export interface CacheLookupResult {
  hit: boolean;
  reason: string;
  similarity: number;
  candidates: ProductCandidate[];
}

export interface VerifiedMallRecord {
  shop_username: string;
  shop_id: string | null;
  display_name: string;
  brand: string;
  categories: string[];
  mall_url: string;
  shop_tier: 'SHOPEE_MALL' | 'FLAGSHIP_STORE' | 'YEU_THICH_PLUS';
}

export interface EdgeClickRecord {
  click_id: string;
  target_url: string;
  sub_id: string;
  created_at: number;
  click_count: number;
  last_clicked_at: number | null;
}

export class BuySkillDatabase {
  private db: DatabaseSync;

  constructor(dbPath = 'data/buyskill.sqlite') {
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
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

  close(): void {
    this.db.close();
  }

  upsertVerifiedMall(mall: VerifiedMallRecord): void {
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
      mall.shop_tier,
    );
  }

  listVerifiedMalls(): VerifiedMallRecord[] {
    const rows = this.db.prepare('SELECT * FROM verified_malls').all() as Array<{
      shop_username: string;
      shop_id: string | null;
      display_name: string;
      brand: string;
      categories_json: string;
      mall_url: string;
      shop_tier: VerifiedMallRecord['shop_tier'];
    }>;
    return rows.map((r) => ({
      shop_username: r.shop_username,
      shop_id: r.shop_id,
      display_name: r.display_name,
      brand: r.brand,
      categories: JSON.parse(r.categories_json) as string[],
      mall_url: r.mall_url,
      shop_tier: r.shop_tier,
    }));
  }

  upsertCatalogProduct(candidate: ProductCandidate): void {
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
      Date.now(),
    );
  }

  listCatalogProducts(category?: string): ProductCandidate[] {
    const sql = category
      ? 'SELECT payload_json FROM xtra_catalog WHERE category = ? ORDER BY has_xtra DESC, updated_at DESC'
      : 'SELECT payload_json FROM xtra_catalog ORDER BY has_xtra DESC, updated_at DESC';
    const rows = (category ? this.db.prepare(sql).all(category) : this.db.prepare(sql).all()) as Array<{
      payload_json: string;
    }>;
    return rows.map((r) => JSON.parse(r.payload_json) as ProductCandidate);
  }

  private static makeCacheKey(query: StructuredQuery, persona: BudgetPersona): string {
    return JSON.stringify({
      category: query.category,
      hard_attributes: query.hard_attributes,
      budget_persona: persona,
    });
  }

  saveProductCache(
    query: StructuredQuery,
    persona: BudgetPersona,
    candidates: ProductCandidate[],
    nowMs = Date.now(),
  ): void {
    const cacheKey = BuySkillDatabase.makeCacheKey(query, persona);
    const vector = computeTextVector(query.raw_query);
    const antiFakeAt =
      candidates.length > 0
        ? Math.min(...candidates.map((c) => c.anti_fake_verified_at))
        : nowMs;
    const priceAt =
      candidates.length > 0 ? Math.min(...candidates.map((c) => c.price_updated_at)) : nowMs;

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
      nowMs,
    );
  }

  queryProductDb(
    query: StructuredQuery,
    persona: BudgetPersona,
    nowMs = Date.now(),
    isMajorSaleWindow = false,
  ): CacheLookupResult {
    const hardAttrJson = JSON.stringify(query.hard_attributes);
    const rows = this.db
      .prepare(
        `SELECT * FROM product_cache
         WHERE category = ? AND hard_attributes_json = ? AND budget_persona = ?`,
      )
      .all(query.category, hardAttrJson, persona) as Array<{
      query_text: string;
      vector_json: string;
      candidates_json: string;
      anti_fake_verified_at: number;
      price_updated_at: number;
    }>;

    if (rows.length === 0) {
      return {
        hit: false,
        reason: 'Cache Miss: chưa khớp 100% category + hard_attributes + budget_persona.',
        similarity: 0,
        candidates: [],
      };
    }

    const row = rows[0];
    const queryVec = computeTextVector(query.raw_query);
    const cachedVec = JSON.parse(row.vector_json) as number[];
    const similarity = cosineSimilarity(queryVec, cachedVec);

    if (similarity < CACHE_VECTOR_MIN_SIMILARITY) {
      return {
        hit: false,
        reason: `Cache Miss: độ tương đồng vector ${similarity.toFixed(3)} < 0.94.`,
        similarity,
        candidates: [],
      };
    }

    const antiFakeAge = nowMs - row.anti_fake_verified_at;
    if (antiFakeAge > TTL_ANTI_FAKE_MS) {
      return {
        hit: false,
        reason: 'Cache Miss: hết TTL chống hàng giả 30 ngày.',
        similarity,
        candidates: [],
      };
    }

    const maxPriceTtl = isMajorSaleWindow ? TTL_PRICE_SALE_MS : TTL_PRICE_NORMAL_MS;
    const priceAge = nowMs - row.price_updated_at;
    if (priceAge > maxPriceTtl) {
      return {
        hit: false,
        reason: `Cache Miss: hết TTL giá/tồn kho (${isMajorSaleWindow ? '2h Sale lớn' : '6h thường'}).`,
        similarity,
        candidates: [],
      };
    }

    return {
      hit: true,
      reason: `Cache Hit: khớp 100% thuộc tính cứng, similarity=${similarity.toFixed(3)}.`,
      similarity,
      candidates: JSON.parse(row.candidates_json) as ProductCandidate[],
    };
  }

  logSessionEvent(params: {
    query: StructuredQuery;
    persona: BudgetPersona;
    topPicks: ScoredCandidate[];
    cacheHit: boolean;
    useArtemis: boolean;
    nowMs?: number;
  }): void {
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
      params.nowMs ?? Date.now(),
    );
  }

  countSessionLogs(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM session_logs').get() as { cnt: number };
    return row.cnt;
  }

  registerEdgeClick(clickId: string, targetUrl: string, subId: string, nowMs = Date.now()): void {
    const stmt = this.db.prepare(`
      INSERT INTO edge_clicks (click_id, target_url, sub_id, created_at, click_count, last_clicked_at)
      VALUES (?, ?, ?, ?, 0, NULL)
      ON CONFLICT(click_id) DO UPDATE SET
        target_url = excluded.target_url,
        sub_id = excluded.sub_id
    `);
    stmt.run(clickId, targetUrl, subId, nowMs);
  }

  recordEdgeHit(clickId: string, nowMs = Date.now()): EdgeClickRecord | null {
    const row = this.db
      .prepare('SELECT * FROM edge_clicks WHERE click_id = ?')
      .get(clickId) as EdgeClickRecord | undefined;
    if (!row) return null;

    this.db
      .prepare('UPDATE edge_clicks SET click_count = click_count + 1, last_clicked_at = ? WHERE click_id = ?')
      .run(nowMs, clickId);

    return {
      ...row,
      click_count: row.click_count + 1,
      last_clicked_at: nowMs,
    };
  }
}
