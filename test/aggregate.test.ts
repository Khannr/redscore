import { describe, expect, it } from 'vitest';
import { aggregate, permalink } from '../src/score/aggregate.js';
import type { Manifest, Mention, ThreadMeta, Weights } from '../src/types.js';

const W: Weights = {
  version: 'test', halfLifeDays: 600,
  stanceWeights: { recommend: 1, anti: -1, neutral: 0.3 },
  specificityBoost: 1.25,
  subredditFit: { location: 1, topical: 0.85, other: 0.7 },
  relevanceFloor: 0.4, maxThreads: 12, minRelevantThreads: 3, minAuthorsForRanking: 3,
  confidence: { highAuthors: 8, highCoverage: 0.5, mediumAuthors: 4 },
  contested: { minEach: 2, minNegShare: 0.25 }, durableSpanDays: 730,
};

const NOW = '2026-08-01T00:00:00.000Z';
const NOW_UTC = Date.parse(NOW) / 1000;

function thread(id: string): ThreadMeta {
  return { id, title: 't', subreddit: 'SanJose', url: 'u', score: 10, numComments: 5,
    createdUtc: NOW_UTC, relevance: 1, fitClass: 'location', unexpandedMore: 0, deletedCount: 0 };
}
function manifest(threadIds: string[]): Manifest {
  return { query: 'q', slug: 'q', fetchedAt: NOW, locationSub: 'SanJose',
    threads: threadIds.map(thread), skipped: [] };
}
let n = 0;
function mention(over: Partial<Mention>): Mention {
  n++;
  return { canonical: 'Kome', stance: 'recommend', quote: 'good', detailed: false, closedFlag: false,
    commentId: `c${String(n).padStart(3, '0')}`, threadId: 'th1', author: `u${n}`,
    upvotes: 0, createdUtc: NOW_UTC, ...over };
}

describe('aggregate', () => {
  it('builds comment permalinks', () => {
    expect(permalink('abc', 'def')).toBe('https://www.reddit.com/comments/abc/_/def');
  });

  it('counts each author once per entity, keeping the strongest mention', () => {
    const r = aggregate([
      mention({ author: 'a' }), mention({ author: 'a', upvotes: 50 }), mention({ author: 'b' }), mention({ author: 'c' }),
    ], manifest(['th1']), W);
    expect(r.ranked[0].authors).toBe(3);
  });

  it('breadth beats depth: 4 authors in 4 threads outscores 4 authors in 1 thread', () => {
    const wide = aggregate(
      ['th1', 'th2', 'th3', 'th4'].map(t => mention({ threadId: t })),
      manifest(['th1', 'th2', 'th3', 'th4']), W).ranked[0].rawScore;
    const deep = aggregate(
      [mention({}), mention({}), mention({}), mention({})],
      manifest(['th1', 'th2', 'th3', 'th4']), W).ranked[0].rawScore;
    expect(wide).toBeCloseTo(4);   // 4 × sqrt(1)
    expect(deep).toBeCloseTo(2);   // sqrt(4)
    expect(wide).toBeGreaterThan(deep);
  });

  it('anti mentions subtract from the entity raw score', () => {
    const pos = aggregate([mention({}), mention({}), mention({})], manifest(['th1']), W).ranked[0].rawScore;
    const mixed = aggregate(
      [mention({}), mention({}), mention({}), mention({ stance: 'anti', threadId: 'th2' })],
      manifest(['th1', 'th2']), W).ranked[0].rawScore;
    expect(mixed).toBeCloseTo(pos - 1);
  });

  it('any closedFlag mention excludes the entity with a receipt', () => {
    const r = aggregate(
      [mention({}), mention({}), mention({}), mention({ closedFlag: true, quote: 'it closed', stance: 'neutral' })],
      manifest(['th1']), W);
    expect(r.ranked).toEqual([]);
    expect(r.excludedClosed).toHaveLength(1);
    expect(r.excludedClosed[0]).toMatchObject({ canonical: 'Kome', quote: 'it closed' });
  });

  it('entities under the author minimum land in lowSignal, not ranked', () => {
    const r = aggregate(
      [mention({}), mention({}), mention({}), mention({ canonical: 'Tomi' }), mention({ canonical: 'Tomi' })],
      manifest(['th1']), W);
    expect(r.ranked.map(e => e.canonical)).toEqual(['Kome']);
    expect(r.lowSignal).toEqual([{ canonical: 'Tomi', authors: 2, rawScore: expect.any(Number) }]);
  });

  it('flags contested when both sides have real support', () => {
    const r = aggregate([
      mention({}), mention({}), mention({}),
      mention({ stance: 'anti' }), mention({ stance: 'anti' }),
    ], manifest(['th1']), W);
    expect(r.ranked[0].contested).toBe(true);
    expect(r.ranked[0].positives).toBe(3);
    expect(r.ranked[0].negatives).toBe(2);
  });

  it('marks durable when mentions span the durable window', () => {
    const r = aggregate([
      mention({}), mention({}),
      mention({ createdUtc: NOW_UTC - 800 * 86400 }),
    ], manifest(['th1']), W);
    expect(r.ranked[0].durable).toBe(true);
  });

  it('normalizes top entity to 100 and keeps evidence to top 3 with permalinks', () => {
    const mentions = [
      mention({}), mention({}), mention({}), mention({}),
      mention({ canonical: 'Tomi' }), mention({ canonical: 'Tomi' }), mention({ canonical: 'Tomi' }),
    ];
    const r = aggregate(mentions, manifest(['th1']), W);
    expect(r.ranked[0].score).toBe(100);
    expect(r.ranked[1].score).toBeLessThan(100);
    expect(r.ranked[0].evidence.length).toBeLessThanOrEqual(3);
    expect(r.ranked[0].evidence[0].permalink).toMatch(/reddit\.com\/comments\/th1\/_\//);
  });
});
