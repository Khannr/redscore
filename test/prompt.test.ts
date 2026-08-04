import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cacheKey, cachePath, readCached, writeCached } from '../src/extract/cache.js';
import { GEMINI_MODEL, PROMPT_VERSION, RESPONSE_SCHEMA, buildPrompt } from '../src/extract/prompt.js';

describe('prompt', () => {
  it('pins model and prompt version', () => {
    expect(GEMINI_MODEL).toBe('gemini-3.1-flash-lite');
    expect(PROMPT_VERSION).toBe('p1');
  });

  it('includes rules, query, and the comments payload', () => {
    const p = buildPrompt('best ayce sushi in san jose', [{ id: 'c1', body: '+1', parent: 'Kome is great' }]);
    expect(p).toContain('best ayce sushi in san jose');
    expect(p).toContain('Bare agreement');   // reply-inheritance rule
    expect(p).toContain('closedFlag');
    expect(p).toContain('"parent":"Kome is great"');
  });

  it('schema requires all entity fields', () => {
    const entity: any = (RESPONSE_SCHEMA as any).items.properties.entities.items;
    expect(entity.required).toEqual(['name', 'canonical', 'stance', 'quote', 'detailed', 'closedFlag']);
  });
});

describe('cache', () => {
  it('keys are stable and sensitive to body, parent, model, and prompt version', () => {
    const k = cacheKey('m', 'p1', 'body', null);
    expect(k).toBe(cacheKey('m', 'p1', 'body', null));
    expect(k).toHaveLength(64);
    expect(cacheKey('m', 'p1', 'body', 'parent')).not.toBe(k);
    expect(cacheKey('m', 'p2', 'body', null)).not.toBe(k);
    expect(cacheKey('m2', 'p1', 'body', null)).not.toBe(k);
  });

  it('shards paths by key prefix and round-trips rows', async () => {
    const root = await mkdtemp(join(tmpdir(), 'redscore-'));
    const key = cacheKey('m', 'p1', 'b', null);
    expect(cachePath(root, key)).toBe(join(root, 'cache', 'extractions', key.slice(0, 2), `${key}.json`));
    expect(await readCached(root, key)).toBeNull();
    const row = { commentId: 'c1', entities: [] };
    await writeCached(root, key, row);
    expect(await readCached(root, key)).toEqual(row);
  });
});
