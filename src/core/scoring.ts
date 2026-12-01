import type { BudgetPersona, ProductCandidate } from './types.ts';

export interface ScoredRawCandidate extends ProductCandidate {
  score: number;
}

export function computePersonaScore(candidate: ProductCandidate, persona: BudgetPersona): number {
  const { Q_brand, R_real, S_service, P_value, P_eff, V_promo } = candidate.metrics;

  const raw =
    persona === 'QUALITY_FIRST'
      ? 0.55 * Q_brand + 0.30 * R_real + 0.10 * S_service + 0.05 * P_value
      : 0.45 * P_eff + 0.30 * R_real + 0.15 * V_promo + 0.10 * Q_brand;

  return Math.round(raw * 100) / 100;
}

export function scoreAndRankCandidates(
  candidates: ProductCandidate[],
  persona: BudgetPersona,
  limit = 5,
): ScoredRawCandidate[] {
  return candidates
    .map((c) => ({
      ...c,
      score: computePersonaScore(c, persona),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
