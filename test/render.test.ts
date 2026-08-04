import { describe, expect, it } from 'vitest';
import { renderReport } from '../src/report/render.js';
import type { ScoreReport } from '../src/types.js';

const base: ScoreReport = {
  query: 'best ayce sushi in san jose',
  corpusDate: '2026-08-01T00:00:00.000Z',
  weightsVersion: 'w1', promptVersion: 'p1', model: 'gemini-3.1-flash-lite',
  totalThreads: 9, insufficientData: false, extractionCoverage: 0.94,
  ranked: [{
    canonical: 'Kome', score: 100, rawScore: 4.2, authors: 23, threadsPresent: 7, threadCoverage: 7 / 9,
    positives: 21, negatives: 2, confidence: 'high', contested: false, durable: true,
    evidence: [{ quote: 'hamachi is actually fresh', permalink: 'https://www.reddit.com/comments/th1/_/c1', upvotes: 12, stance: 'recommend' }],
  }],
  lowSignal: [{ canonical: 'Izakaya Sushi Ran', authors: 2, rawScore: 1.1 }],
  excludedClosed: [{ canonical: 'Sushi Boat', quote: 'closed permanently', permalink: 'https://www.reddit.com/comments/th2/_/c5' }],
  notes: [],
};

describe('renderReport', () => {
  it('renders rank, score, provenance, evidence, and sections', () => {
    const out = renderReport(base);
    expect(out).toContain('1. Kome — 100 (high confidence) [durable]');
    expect(out).toContain('23 redditors across 7/9 threads, 2 negative');
    expect(out).toContain('hamachi is actually fresh');
    expect(out).toContain('weights w1');
    expect(out).toContain('coverage 94%');
    expect(out).toContain('Also mentioned (below ranking threshold):');
    expect(out).toContain('Izakaya Sushi Ran (2 redditors)');
    expect(out).toContain('Reported closed (excluded):');
    expect(out).toContain('Sushi Boat');
  });

  it('warns loudly on insufficient data', () => {
    const out = renderReport({ ...base, insufficientData: true, notes: ['only 2 relevant thread(s) found (minimum 3)'] });
    expect(out).toContain('INSUFFICIENT DATA');
    expect(out).toContain('only 2 relevant thread(s)');
  });
});
