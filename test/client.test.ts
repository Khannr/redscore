import { describe, expect, it } from 'vitest';
import { RedditClient } from '../src/reddit/client.js';

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

function makeClient(responses: Response[], calls: { url: string; init?: RequestInit }[], sleeps: number[]) {
  return new RedditClient({
    clientId: 'id', clientSecret: 'secret', userAgent: 'test-ua',
    fetchImpl: (async (url: any, init?: any) => {
      calls.push({ url: String(url), init });
      const r = responses.shift();
      if (!r) throw new Error('no more stubbed responses');
      return r;
    }) as typeof fetch,
    sleepImpl: async ms => { sleeps.push(ms); },
  });
}

describe('RedditClient', () => {
  it('authenticates once, sends UA and bearer, appends raw_json', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const client = makeClient([
      json({ access_token: 'tok' }),
      json({ ok: 1 }),
      json({ ok: 2 }),
    ], calls, []);
    expect(await client.get('/search', { q: 'x' })).toEqual({ ok: 1 });
    expect(await client.get('/search', { q: 'y' })).toEqual({ ok: 2 });
    expect(calls[0].url).toContain('reddit.com/api/v1/access_token');
    expect((calls[1].init!.headers as any).authorization).toBe('Bearer tok');
    expect((calls[1].init!.headers as any)['user-agent']).toBe('test-ua');
    expect(calls[1].url).toContain('raw_json=1');
    expect(calls).toHaveLength(3); // token fetched once
  });

  it('backs off and retries on 429', async () => {
    const sleeps: number[] = [];
    const client = makeClient([
      json({ access_token: 'tok' }),
      json({}, 429),
      json({ ok: true }),
    ], [], sleeps);
    expect(await client.get('/x')).toEqual({ ok: true });
    expect(sleeps).toEqual([1000]);
  });

  it('sleeps for the rate-limit reset when nearly exhausted', async () => {
    const sleeps: number[] = [];
    const client = makeClient([
      json({ access_token: 'tok' }),
      json({ ok: true }, 200, { 'x-ratelimit-remaining': '1', 'x-ratelimit-reset': '7' }),
    ], [], sleeps);
    await client.get('/x');
    expect(sleeps).toEqual([7000]);
  });

  it('refreshes the token on 401 once', async () => {
    const client = makeClient([
      json({ access_token: 'old' }),
      json({}, 401),
      json({ access_token: 'new' }),
      json({ ok: true }),
    ], [], []);
    expect(await client.get('/x')).toEqual({ ok: true });
  });

  it('throws after exhausting retries', async () => {
    const client = makeClient([
      json({ access_token: 'tok' }),
      json({}, 500), json({}, 500), json({}, 500), json({}, 500),
    ], [], []);
    await expect(client.get('/x')).rejects.toThrow(/500/);
  });
});
