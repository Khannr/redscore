import { describe, expect, it } from 'vitest';
import { mentionContribution, recencyDecay, upvoteFactor } from '../src/score/formula.js';
import type { Weights } from '../src/types.js';

const W: Weights = {
  version: 'test', halfLifeDays: 600,
  stanceWeights: { recommend: 1, anti: -1, neutral: 0.3 },
  specificityBoost: 1.25,
  subredditFit: { location: 1, topical: 0.85, other: 0.7 },
  relevanceFloor: 0.4, maxThreads: 12, minRelevantThreads: 3, minAuthorsForRanking: 3,
  confidence: { highAuthors: 8, highCoverage: 0.5, mediumAuthors: 4 },
  contested: { minEach: 2, minNegShare: 0.25 }, durableSpanDays: 730,
};
const CTX = { ageDays: 0, threadRelevance: 1, subredditFit: 1 };

describe('formula', () => {
  it('recencyDecay is 1 at age 0 and 0.5 at one half-life', () => {
    expect(recencyDecay(0, 600)).toBe(1);
    expect(recencyDecay(600, 600)).toBeCloseTo(0.5, 10);
    expect(recencyDecay(-5, 600)).toBe(1); // clock skew clamps, never boosts
  });

  it('upvoteFactor is 1 at zero upvotes and grows logarithmically', () => {
    expect(upvoteFactor(0)).toBe(1);
    expect(upvoteFactor(-4)).toBe(1); // net-negative comments do not go below base
    expect(upvoteFactor(100)).toBeLessThan(upvoteFactor(1) * 5);
  });

  it('a bare fresh recommend with 0 upvotes contributes exactly 1', () => {
    expect(mentionContribution({ stance: 'recommend', detailed: false, upvotes: 0 }, CTX, W)).toBe(1);
  });

  it('anti mentions subtract, neutral count weakly, detailed boosts', () => {
    expect(mentionContribution({ stance: 'anti', detailed: false, upvotes: 0 }, CTX, W)).toBe(-1);
    expect(mentionContribution({ stance: 'neutral', detailed: false, upvotes: 0 }, CTX, W)).toBeCloseTo(0.3);
    expect(mentionContribution({ stance: 'recommend', detailed: true, upvotes: 0 }, CTX, W)).toBeCloseTo(1.25);
  });

  it('relevance and fit multiply', () => {
    const c = mentionContribution({ stance: 'recommend', detailed: false, upvotes: 0 },
      { ageDays: 0, threadRelevance: 0.5, subredditFit: 0.7 }, W);
    expect(c).toBeCloseTo(0.35);
  });
});
