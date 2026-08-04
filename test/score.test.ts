import { readFile, writeFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { loadWeights } from '../src/score/weights.js';
import { scoreCorpus } from '../src/score/score.js';

const FIXTURE = 'test/fixtures/corpus/best-ayce-sushi-in-san-jose/2026-08-01';
const GOLDEN = 'test/fixtures/golden-report.json';

describe('scoreCorpus', () => {
  it('is byte-identical across runs (determinism)', async () => {
    const a = await scoreCorpus(FIXTURE, await loadWeights());
    const b = await scoreCorpus(FIXTURE, await loadWeights());
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('produces a structurally correct report', async () => {
    const r = await scoreCorpus(FIXTURE, await loadWeights());
    expect(r.ranked.map(e => e.canonical).sort()).toEqual(['Kome', 'Tomi Sushi']);
    expect(Math.max(...r.ranked.map(e => e.score))).toBe(100);
    expect(r.ranked.every(e => e.score >= 0 && e.score <= 100)).toBe(true);
    expect(r.excludedClosed.map(e => e.canonical)).toEqual(['Sushi Boat']);
    const kome = r.ranked.find(e => e.canonical === 'Kome')!;
    expect(kome.durable).toBe(true);      // 2023 + 2026 mentions
    expect(kome.authors).toBe(4);         // u1 deduped across th1/th2
    expect(kome.negatives).toBe(1);
    expect(kome.contested).toBe(false);   // needs 2 negatives
    expect(r.totalThreads).toBe(3);
    expect(r.insufficientData).toBe(false);
    expect(r.extractionCoverage).toBe(1);
    expect(r.weightsVersion).toBe('w1');
    expect(r.promptVersion).toBe('p1');
    expect(r.notes.join(' ')).toContain('2 comment subtree(s) not expanded');
  });

  it('matches the frozen golden report', async () => {
    const r = await scoreCorpus(FIXTURE, await loadWeights());
    if (process.env.UPDATE_GOLDEN) {
      await writeFile(GOLDEN, JSON.stringify(r, null, 2));
      return;
    }
    expect(r).toEqual(JSON.parse(await readFile(GOLDEN, 'utf8')));
  });
});
