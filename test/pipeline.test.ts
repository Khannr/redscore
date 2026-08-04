import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readExtractions } from '../src/corpus/snapshot.js';
import { extractCorpus, runPipeline } from '../src/pipeline.js';
import { scoreCorpus } from '../src/score/score.js';
import { loadWeights } from '../src/score/weights.js';

const post = (id: string, title: string, subreddit: string) =>
  ({ kind: 't3', data: { id, title, subreddit, permalink: `/r/${subreddit}/comments/${id}/x/`, score: 10, num_comments: 3, created_utc: 1753000000 } });
const t1 = (id: string, body: string, author: string) =>
  ({ kind: 't1', data: { id, author, body, score: 3, created_utc: 1753000000, parent_id: 't3_x', replies: '' } });

const geminiRows = (rows: unknown) => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(rows) }] } }] });

function stubFetch(geminiOk = true): typeof fetch {
  return (async (url: any, init?: any) => {
    const u = String(url);
    if (u.includes('access_token')) return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
    if (u.includes('generativelanguage')) {
      if (!geminiOk) return new Response('boom', { status: 500 });
      const batch = JSON.parse(/Input comments \(JSON\):\n(.*)$/s.exec(JSON.parse(init.body).contents[0].parts[0].text)![1]);
      return new Response(geminiRows(batch.map((c: any) => ({
        commentId: c.id,
        entities: [{ name: 'Kome', canonical: 'Kome', stance: 'recommend', quote: c.body, detailed: false, closedFlag: false }],
      }))), { status: 200 });
    }
    if (u.includes('/about')) return new Response(JSON.stringify({ kind: 't5', data: { display_name: 'SanJose' } }), { status: 200 });
    if (u.includes('/search')) return new Response(JSON.stringify({ data: { children: [
      post('th1', 'Best AYCE sushi in San Jose', 'SanJose'),
      post('th2', 'AYCE sushi san jose thread', 'SanJose'),
      post('th3', 'ayce sushi san jose megathread', 'SanJose'),
    ] } }), { status: 200 });
    if (u.includes('/comments/')) {
      const id = /comments\/(\w+)/.exec(u)![1];
      return new Response(JSON.stringify([{}, { data: { children: [
        t1(`${id}a`, 'Kome is great', `alice_${id}`), t1(`${id}b`, 'Kome +1', `bob_${id}`),
      ] } }]), { status: 200 });
    }
    throw new Error(`unstubbed url: ${u}`);
  }) as typeof fetch;
}

describe('runPipeline', () => {
  it('produces a scored, reproducible corpus end to end', async () => {
    const root = await mkdtemp(join(tmpdir(), 'redscore-'));
    const env = {
      redditClientId: 'id', redditClientSecret: 'sec', geminiApiKey: 'k',
      userAgent: 'test-ua', root, now: () => new Date('2026-08-03T00:00:00.000Z'),
      fetchImpl: stubFetch(),
    };
    const { dir, report } = await runPipeline('best ayce sushi in san jose', env, await loadWeights());
    expect(dir).toBe(join(root, 'corpus', 'best-ayce-sushi-in-san-jose', '2026-08-03'));
    expect(report.ranked[0].canonical).toBe('Kome');
    expect(report.ranked[0].authors).toBe(6);
    expect(report.corpusDate).toBe('2026-08-03T00:00:00.000Z');
    expect(report.insufficientData).toBe(false);

    // rescoring the frozen corpus needs no network at all
    const { scoreCorpus } = await import('../src/score/score.js');
    const again = await scoreCorpus(dir, await loadWeights());
    expect(JSON.stringify(again)).toBe(JSON.stringify(report));
  });

  it('extractCorpus completes a degraded corpus without re-fetching', async () => {
    const root = await mkdtemp(join(tmpdir(), 'redscore-'));
    const weights = await loadWeights();
    const env = {
      redditClientId: 'id', redditClientSecret: 'sec', geminiApiKey: 'k',
      userAgent: 'test-ua', root, now: () => new Date('2026-08-03T00:00:00.000Z'),
      fetchImpl: stubFetch(false), // Gemini down, Reddit fine
    };
    const { dir, report } = await runPipeline('best ayce sushi in san jose', env, weights);
    expect(report.extractionCoverage).toBe(0);
    expect((await readExtractions(dir)).unextracted.length).toBeGreaterThan(0);

    await extractCorpus(dir, { geminiApiKey: 'k', root, fetchImpl: stubFetch(true) });
    const rescored = await scoreCorpus(dir, weights);
    expect(rescored.extractionCoverage).toBe(1);
    expect((await readExtractions(dir)).unextracted).toEqual([]);
    expect(rescored.ranked.length).toBeGreaterThan(0);
    expect(rescored.ranked[0].canonical).toBe('Kome');
  });
});
