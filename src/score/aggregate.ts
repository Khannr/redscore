import type { EntityScore, Evidence, Manifest, Mention, Weights } from '../types.js';
import { mentionContribution } from './formula.js';

const DAY = 86400;

export interface AggregateResult {
  ranked: EntityScore[];
  lowSignal: { canonical: string; authors: number; rawScore: number }[];
  excludedClosed: { canonical: string; quote: string; permalink: string }[];
}

export function permalink(threadId: string, commentId: string): string {
  return `https://www.reddit.com/comments/${threadId}/_/${commentId}`;
}

interface Scored { m: Mention; c: number; }

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function aggregate(mentions: Mention[], manifest: Manifest, weights: Weights): AggregateResult {
  const nowUtc = Date.parse(manifest.fetchedAt) / 1000;
  const threads = new Map(manifest.threads.map(t => [t.id, t]));

  const scored: Scored[] = [];
  for (const m of mentions) {
    const t = threads.get(m.threadId);
    if (!t) continue;
    const c = mentionContribution(m, {
      ageDays: (nowUtc - m.createdUtc) / DAY,
      threadRelevance: t.relevance,
      subredditFit: weights.subredditFit[t.fitClass],
    }, weights);
    scored.push({ m, c });
  }

  const closed = new Map<string, Scored>();
  for (const s of scored) {
    if (!s.m.closedFlag) continue;
    const prev = closed.get(s.m.canonical);
    if (!prev || s.m.upvotes > prev.m.upvotes) closed.set(s.m.canonical, s);
  }

  const byEntity = new Map<string, Scored[]>();
  for (const s of scored) {
    if (closed.has(s.m.canonical)) continue;
    const arr = byEntity.get(s.m.canonical);
    if (arr) arr.push(s);
    else byEntity.set(s.m.canonical, [s]);
  }

  const candidates: EntityScore[] = [];
  for (const [canonical, all] of byEntity) {
    const byAuthor = new Map<string, Scored>();
    for (const s of all) {
      const prev = byAuthor.get(s.m.author);
      if (!prev || Math.abs(s.c) > Math.abs(prev.c)) byAuthor.set(s.m.author, s);
    }
    const deduped = [...byAuthor.values()];

    const perThread = new Map<string, number>();
    for (const s of deduped) perThread.set(s.m.threadId, (perThread.get(s.m.threadId) ?? 0) + s.c);
    let raw = 0;
    for (const sum of perThread.values()) raw += Math.sign(sum) * Math.sqrt(Math.abs(sum));

    const positives = deduped.filter(s => s.m.stance === 'recommend').length;
    const negatives = deduped.filter(s => s.m.stance === 'anti').length;
    const created = deduped.map(s => s.m.createdUtc);
    const authors = byAuthor.size;
    const threadCoverage = manifest.threads.length ? perThread.size / manifest.threads.length : 0;
    const total = positives + negatives;

    const evidence: Evidence[] = [...deduped]
      .sort((a, b) => Math.abs(b.c) - Math.abs(a.c) || byId(a.m.commentId, b.m.commentId))
      .slice(0, 3)
      .map(s => ({ quote: s.m.quote, permalink: permalink(s.m.threadId, s.m.commentId), upvotes: s.m.upvotes, stance: s.m.stance }));

    candidates.push({
      canonical, score: 0, rawScore: raw, authors,
      threadsPresent: perThread.size, threadCoverage, positives, negatives,
      confidence:
        authors >= weights.confidence.highAuthors && threadCoverage >= weights.confidence.highCoverage ? 'high'
        : authors >= weights.confidence.mediumAuthors ? 'medium' : 'low',
      contested: positives >= weights.contested.minEach && negatives >= weights.contested.minEach
        && total > 0 && negatives / total >= weights.contested.minNegShare,
      durable: created.length > 1 && Math.max(...created) - Math.min(...created) >= weights.durableSpanDays * DAY,
      evidence,
    });
  }

  const ranked = candidates.filter(e => e.authors >= weights.minAuthorsForRanking);
  const lowSignal = candidates
    .filter(e => e.authors < weights.minAuthorsForRanking && e.rawScore > 0)
    .map(e => ({ canonical: e.canonical, authors: e.authors, rawScore: e.rawScore }))
    .sort((a, b) => b.rawScore - a.rawScore || byId(a.canonical, b.canonical));

  const maxRaw = Math.max(0, ...ranked.map(e => e.rawScore));
  for (const e of ranked) e.score = e.rawScore <= 0 || maxRaw === 0 ? 0 : Math.round((100 * e.rawScore) / maxRaw);
  ranked.sort((a, b) => b.score - a.score || b.authors - a.authors || byId(a.canonical, b.canonical));

  const excludedClosed = [...closed.entries()]
    .map(([canonical, s]) => ({ canonical, quote: s.m.quote, permalink: permalink(s.m.threadId, s.m.commentId) }))
    .sort((a, b) => byId(a.canonical, b.canonical));

  return { ranked, lowSignal, excludedClosed };
}
