import { describe, expect, it } from 'vitest';
import { fetchThread } from '../src/reddit/fetchThread.js';
import type { RedditClient } from '../src/reddit/client.js';

const t1 = (id: string, over: Record<string, unknown> = {}) => ({
  kind: 't1',
  data: { id, author: `u_${id}`, body: `body ${id}`, score: 3, created_utc: 1700000000,
    parent_id: 't3_TH1', replies: '', ...over },
});

function stubClient(byPath: Record<string, any>, calls: string[] = []): RedditClient {
  return { get: async (path: string, params?: any) => {
    calls.push(path + (params?.children ? `?children=${params.children}` : ''));
    const hit = Object.entries(byPath).find(([k]) => path.startsWith(k));
    if (!hit) throw new Error(`404 ${path}`);
    return typeof hit[1] === 'function' ? hit[1]() : hit[1];
  } } as unknown as RedditClient;
}

describe('fetchThread', () => {
  it('flattens nested comments with parent links and depth', async () => {
    const nested = t1('c1', {
      replies: { data: { children: [t1('c2', { parent_id: 't1_c1' })] } },
    });
    const client = stubClient({ '/comments/TH1': [{}, { data: { children: [nested] } }] });
    const r = await fetchThread(client, 'TH1');
    expect(r.comments.map(c => [c.id, c.parentId, c.depth])).toEqual([['c1', null, 0], ['c2', 'c1', 1]]);
    expect(r.comments[0].threadId).toBe('TH1');
  });

  it('drops deleted/removed comments but counts them', async () => {
    const client = stubClient({ '/comments/TH1': [{}, { data: { children: [
      t1('c1'), t1('c2', { author: '[deleted]' }), t1('c3', { body: '[removed]' }),
    ] } }] });
    const r = await fetchThread(client, 'TH1');
    expect(r.comments.map(c => c.id)).toEqual(['c1']);
    expect(r.deletedCount).toBe(2);
  });

  it('expands one morechildren batch and records the remainder', async () => {
    const moreIds = Array.from({ length: 130 }, (_, i) => `m${i}`);
    const calls: string[] = [];
    const client = stubClient({
      '/comments/TH1': [{}, { data: { children: [t1('c1'), { kind: 'more', data: { children: moreIds } }] } }],
      '/api/morechildren': { json: { data: { things: [t1('x1'), t1('x2')] } } },
    }, calls);
    const r = await fetchThread(client, 'TH1');
    expect(r.comments.map(c => c.id)).toEqual(['c1', 'x1', 'x2']);
    expect(r.unexpandedMore).toBe(30);
    expect(calls.some(c => c.startsWith('/api/morechildren'))).toBe(true);
  });

  it('counts all more-ids as unexpanded when morechildren fails', async () => {
    const client = stubClient({
      '/comments/TH1': [{}, { data: { children: [{ kind: 'more', data: { children: ['m1', 'm2'] } }] } }],
      '/api/morechildren': () => { throw new Error('500'); },
    });
    const r = await fetchThread(client, 'TH1');
    expect(r.unexpandedMore).toBe(2);
  });
});
