import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cacheKey, writeCached } from '../src/extract/cache.js';
import { GEMINI_MODEL, PROMPT_VERSION } from '../src/extract/prompt.js';
import { extractComments } from '../src/extract/extractor.js';
import type { RawComment } from '../src/types.js';

const comment = (id: string, body: string, parentId: string | null = null): RawComment =>
  ({ id, threadId: 'th1', author: `u_${id}`, body, score: 1, createdUtc: 0, parentId, depth: 0 });

const geminiResponse = (rows: unknown) => new Response(JSON.stringify({
  candidates: [{ content: { parts: [{ text: JSON.stringify(rows) }] } }],
}), { status: 200 });

describe('extractComments', () => {
  it('extracts uncached comments, caches results, and reuses the cache', async () => {
    const root = await mkdtemp(join(tmpdir(), 'redscore-'));
    let apiCalls = 0;
    const fetchImpl = (async () => {
      apiCalls++;
      return geminiResponse([{ commentId: 'c1', entities: [{ name: 'Kome', canonical: 'Kome', stance: 'recommend', quote: 'Kome is great', detailed: false, closedFlag: false }] }]);
    }) as typeof fetch;

    const first = await extractComments('q', [comment('c1', 'Kome is great')], new Map(), { apiKey: 'k', root, fetchImpl });
    expect(apiCalls).toBe(1);
    expect(first.rows[0].entities[0].canonical).toBe('Kome');
    expect(first.model).toBe(GEMINI_MODEL);
    expect(first.promptVersion).toBe(PROMPT_VERSION);

    const second = await extractComments('q', [comment('c1', 'Kome is great')], new Map(), { apiKey: 'k', root, fetchImpl });
    expect(apiCalls).toBe(1); // cache hit — no new call
    expect(second.rows).toEqual(first.rows);
  });

  it('keys the cache on the parent snippet for replies', async () => {
    const root = await mkdtemp(join(tmpdir(), 'redscore-'));
    const row = { commentId: 'c2', entities: [] };
    await writeCached(root, cacheKey(GEMINI_MODEL, PROMPT_VERSION, '+1', 'Kome is great'), row);
    const r = await extractComments('q', [comment('c2', '+1', 'c1')], new Map([['c1', 'Kome is great']]),
      { apiKey: 'k', root, fetchImpl: (async () => { throw new Error('must not be called'); }) as typeof fetch });
    expect(r.rows).toEqual([row]);
  });

  it('re-attributes a cache hit to the requesting comment id', async () => {
    const root = await mkdtemp(join(tmpdir(), 'redscore-'));
    let apiCalls = 0;
    const entities = [{ name: 'Kome', canonical: 'Kome', stance: 'recommend', quote: 'Kome is great', detailed: false, closedFlag: false }];
    const fetchImpl = (async () => {
      apiCalls++;
      return geminiResponse([{ commentId: 'c1', entities }]);
    }) as typeof fetch;
    const parents = new Map([['p1', 'Kome is great']]);

    await extractComments('q', [comment('c1', '+1', 'p1')], parents, { apiKey: 'k', root, fetchImpl });
    expect(apiCalls).toBe(1);

    // c2 has identical body+parent → served from c1's cached row, re-attributed to c2
    const second = await extractComments('q', [comment('c2', '+1', 'p1')], parents, { apiKey: 'k', root, fetchImpl });
    expect(apiCalls).toBe(1); // no additional API call
    expect(second.rows).toEqual([{ commentId: 'c2', entities }]);
  });

  it('marks a batch unextracted after retry exhaustion and fills missing rows as empty', async () => {
    const root = await mkdtemp(join(tmpdir(), 'redscore-'));
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      if (calls <= 2) return new Response('boom', { status: 500 }); // batch 1: fail + failed retry
      return geminiResponse([{ commentId: 'c3', entities: [] }]);   // model omitted c4
    }) as typeof fetch;
    const r = await extractComments('q',
      [comment('c1', 'a'), comment('c3', 'b'), comment('c4', 'c')],
      new Map(), { apiKey: 'k', root, fetchImpl, batchSize: 1 });
    expect(r.unextracted).toEqual(['c1']);
    expect(r.rows.map(x => x.commentId)).toEqual(['c3', 'c4']);
    expect(r.rows[1].entities).toEqual([]);
    expect(r.totalComments).toBe(3);
  });
});
