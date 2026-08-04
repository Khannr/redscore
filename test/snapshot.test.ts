import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { corpusDir, readCorpus, readExtractions, slugify, writeCorpus, writeExtractions } from '../src/corpus/snapshot.js';
import type { Manifest, RawComment } from '../src/types.js';

describe('snapshot', () => {
  it('slugifies queries', () => {
    expect(slugify('Best AYCE sushi in San Jose!')).toBe('best-ayce-sushi-in-san-jose');
  });

  it('builds corpus paths', () => {
    expect(corpusDir('/x', 'a-b', '2026-08-01')).toBe(join('/x', 'corpus', 'a-b', '2026-08-01'));
  });

  it('round-trips a corpus with comments sorted by (threadId, id)', async () => {
    const dir = join(await mkdtemp(join(tmpdir(), 'redscore-')), 'c');
    const manifest: Manifest = { query: 'q', slug: 'q', fetchedAt: '2026-08-01T00:00:00.000Z',
      locationSub: null, threads: [], skipped: [] };
    const c = (id: string, threadId: string): RawComment =>
      ({ id, threadId, author: 'a', body: 'b', score: 0, createdUtc: 0, parentId: null, depth: 0 });
    await writeCorpus(dir, manifest, { zz: [c('c2', 'zz'), c('c1', 'zz')], aa: [c('c9', 'aa')] });
    const back = await readCorpus(dir);
    expect(back.manifest).toEqual(manifest);
    expect(back.comments.map(x => x.id)).toEqual(['c9', 'c1', 'c2']);
  });

  it('overwriting a corpus dir drops orphan thread files from the prior run', async () => {
    const dir = join(await mkdtemp(join(tmpdir(), 'redscore-')), 'c');
    const manifest: Manifest = { query: 'q', slug: 'q', fetchedAt: '2026-08-01T00:00:00.000Z',
      locationSub: null, threads: [], skipped: [] };
    const c = (id: string, threadId: string): RawComment =>
      ({ id, threadId, author: 'a', body: 'b', score: 0, createdUtc: 0, parentId: null, depth: 0 });
    await writeCorpus(dir, manifest, { aa: [c('c1', 'aa')] });
    await writeCorpus(dir, manifest, { zz: [c('c2', 'zz')] });
    const back = await readCorpus(dir);
    expect(back.comments.map(x => x.id)).toEqual(['c2']);
  });

  it('round-trips extractions', async () => {
    const dir = join(await mkdtemp(join(tmpdir(), 'redscore-')), 'c');
    const ef = { model: 'm', promptVersion: 'p1', rows: [], unextracted: [], totalComments: 0 };
    await writeExtractions(dir, ef);
    expect(await readExtractions(dir)).toEqual(ef);
  });
});
