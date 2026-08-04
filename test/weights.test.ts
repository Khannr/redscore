import { describe, expect, it } from 'vitest';
import { loadWeights } from '../src/score/weights.js';

describe('loadWeights', () => {
  it('loads and validates weights.json from repo root', async () => {
    const w = await loadWeights();
    expect(w.version).toBe('w1');
    expect(w.halfLifeDays).toBeGreaterThan(0);
    expect(w.stanceWeights.anti).toBeLessThan(0);
    expect(w.subredditFit.location).toBe(1);
  });

  it('rejects a weights file with no version', async () => {
    await expect(loadWeights('test/fixtures/bad-weights.json')).rejects.toThrow(/version/);
  });

  it('rejects a weights file missing a downstream field, naming it', async () => {
    await expect(loadWeights('test/fixtures/incomplete-weights.json')).rejects.toThrow(/specificityBoost/);
  });
});
