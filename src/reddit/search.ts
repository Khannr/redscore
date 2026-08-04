import type { FitClass, ThreadMeta, Weights } from '../types.js';
import type { RedditClient } from './client.js';

const STOPWORDS = new Set([
  'best', 'good', 'top', 'the', 'a', 'an', 'of', 'for', 'to', 'in', 'at', 'near',
  'what', 'whats', 'where', 'place', 'places', 'spot', 'spots', 'recommendations', 'recommendation',
]);

export function tokens(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 0 && !STOPWORDS.has(w));
}

export function gradeRelevance(title: string, query: string): number {
  const q = tokens(query);
  if (q.length === 0) return 0;
  const t = new Set(tokens(title));
  return q.filter(w => t.has(w)).length / q.length;
}

export function queryVariants(query: string): string[] {
  const stripped = query.replace(/^\s*(best|good|top)\s+/i, '').trim();
  return [...new Set([query, stripped])].filter(v => v.length > 0);
}

export function locationPhrase(query: string): string | null {
  const m = /\bin\s+([a-z][a-z\s]*)$/i.exec(query.trim());
  return m ? m[1].trim() : null;
}

export function fitClass(subreddit: string, locationSub: string | null, query: string): FitClass {
  const sub = subreddit.toLowerCase();
  if (locationSub && sub === locationSub.toLowerCase()) return 'location';
  if (tokens(query).some(w => sub.includes(w))) return 'topical';
  return 'other';
}

export async function detectLocationSub(query: string, client: RedditClient): Promise<string | null> {
  const loc = locationPhrase(query);
  if (!loc) return null;
  try {
    const about = await client.get(`/r/${loc.replace(/\s+/g, '')}/about`);
    return about?.kind === 't5' ? (about?.data?.display_name ?? null) : null;
  } catch {
    return null;
  }
}

export async function discover(
  query: string, client: RedditClient, weights: Weights,
): Promise<{ threads: ThreadMeta[]; locationSub: string | null }> {
  const locationSub = await detectLocationSub(query, client);

  const listings: any[] = [];
  for (const v of queryVariants(query)) {
    listings.push(await client.get('/search', { q: v, limit: 25, sort: 'relevance', t: 'all', type: 'link' }));
  }
  if (locationSub) {
    const loc = locationPhrase(query)!;
    const category = query.replace(new RegExp(`\\bin\\s+${loc}\\s*$`, 'i'), '').trim();
    listings.push(await client.get(`/r/${locationSub}/search`,
      { q: category, restrict_sr: 1, limit: 25, sort: 'relevance', t: 'all' }));
  }

  const found = new Map<string, ThreadMeta>();
  for (const listing of listings) {
    for (const child of listing?.data?.children ?? []) {
      const d = child?.data;
      if (!d?.id || found.has(d.id)) continue;
      const relevance = gradeRelevance(d.title ?? '', query);
      if (relevance < weights.relevanceFloor) continue;
      found.set(d.id, {
        id: d.id, title: d.title ?? '', subreddit: d.subreddit ?? '',
        url: `https://www.reddit.com${d.permalink ?? ''}`,
        score: d.score ?? 0, numComments: d.num_comments ?? 0, createdUtc: d.created_utc ?? 0,
        relevance, fitClass: fitClass(d.subreddit ?? '', locationSub, query),
        unexpandedMore: 0, deletedCount: 0,
      });
    }
  }

  const threads = [...found.values()]
    .sort((a, b) => b.relevance - a.relevance || b.score - a.score || (a.id < b.id ? -1 : 1))
    .slice(0, weights.maxThreads);
  return { threads, locationSub };
}
