import { describe, expect, it } from 'vitest';
import { fitClass, gradeRelevance, locationPhrase, queryVariants, tokens, discover } from '../src/reddit/search.js';
import type { RedditClient } from '../src/reddit/client.js';
import type { Weights } from '../src/types.js';

const W = { relevanceFloor: 0.4, maxThreads: 12 } as Weights;

describe('discovery primitives', () => {
  it('tokenizes minus stopwords', () => {
    expect(tokens('Best AYCE sushi in San Jose')).toEqual(['ayce', 'sushi', 'san', 'jose']);
  });

  it('grades relevance as query-token overlap', () => {
    expect(gradeRelevance('Best AYCE sushi in San Jose?', 'best ayce sushi in san jose')).toBe(1);
    expect(gradeRelevance('Moving to San Jose, tips?', 'best ayce sushi in san jose')).toBe(0.5);
    expect(gradeRelevance('Pizza in Austin', 'best ayce sushi in san jose')).toBe(0);
  });

  it('builds dedup query variants', () => {
    expect(queryVariants('best ayce sushi in san jose'))
      .toEqual(['best ayce sushi in san jose', 'ayce sushi in san jose']);
  });

  it('extracts trailing location phrase', () => {
    expect(locationPhrase('best ayce sushi in san jose')).toBe('san jose');
    expect(locationPhrase('best mechanical keyboard')).toBeNull();
  });

  it('classifies subreddit fit', () => {
    expect(fitClass('SanJose', 'SanJose', 'best ayce sushi in san jose')).toBe('location');
    expect(fitClass('sushi', 'SanJose', 'best ayce sushi in san jose')).toBe('topical');
    expect(fitClass('AskReddit', 'SanJose', 'best ayce sushi in san jose')).toBe('other');
  });
});

describe('discover', () => {
  const post = (id: string, title: string, subreddit: string, score = 10) =>
    ({ kind: 't3', data: { id, title, subreddit, permalink: `/r/${subreddit}/comments/${id}/x/`, score, num_comments: 40, created_utc: 1700000000 } });

  function stubClient(byPath: Record<string, any>): RedditClient {
    return { get: async (path: string) => {
      const hit = Object.entries(byPath).find(([k]) => path.startsWith(k));
      if (!hit) throw new Error(`404 ${path}`);
      return hit[1];
    } } as unknown as RedditClient;
  }

  it('merges variant + location-sub results, filters by relevance floor, dedupes, sorts', async () => {
    const client = stubClient({
      '/r/sanjose/about': { kind: 't5', data: { display_name: 'SanJose' } },
      '/r/SanJose/search': { data: { children: [post('loc1', 'Best AYCE sushi in San Jose', 'SanJose', 5)] } },
      '/search': { data: { children: [
        post('a1', 'Best AYCE sushi in San Jose?', 'SanJose', 90),
        post('a1', 'Best AYCE sushi in San Jose?', 'SanJose', 90),
        post('a2', 'AYCE sushi recommendations san jose', 'bayarea', 40),
        post('junk', 'Best tacos in Austin', 'Austin', 999),
      ] } },
    });
    const { threads, locationSub } = await discover('best ayce sushi in san jose', client, W);
    expect(locationSub).toBe('SanJose');
    // all three grade relevance 1.0 ("recommendations" is a stopword), so thread score breaks the tie
    expect(threads.map(t => t.id)).toEqual(['a1', 'a2', 'loc1']);
    expect(threads.find(t => t.id === 'junk')).toBeUndefined();
    expect(threads[0].fitClass).toBe('location');
    expect(threads[0].url).toContain('reddit.com/r/SanJose/comments/a1');
  });

  it('works with no detectable location', async () => {
    const client = stubClient({
      '/search': { data: { children: [post('k1', 'best mechanical keyboard under 100', 'MechanicalKeyboards')] } },
    });
    const { threads, locationSub } = await discover('best mechanical keyboard', client, W);
    expect(locationSub).toBeNull();
    expect(threads).toHaveLength(1);
  });
});
