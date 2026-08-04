import { readCorpus, readExtractions } from '../corpus/snapshot.js';
import type { ExtractionsFile, Mention, RawComment, ScoreReport, Weights } from '../types.js';
import { aggregate } from './aggregate.js';

export function buildMentions(comments: RawComment[], ex: ExtractionsFile): Mention[] {
  const byId = new Map(comments.map(c => [c.id, c]));
  const mentions: Mention[] = [];
  for (const row of ex.rows) {
    const c = byId.get(row.commentId);
    if (!c) continue;
    for (const e of row.entities) {
      mentions.push({
        canonical: e.canonical.trim(), stance: e.stance, quote: e.quote,
        detailed: e.detailed, closedFlag: e.closedFlag,
        commentId: c.id, threadId: c.threadId, author: c.author,
        upvotes: c.score, createdUtc: c.createdUtc,
      });
    }
  }
  return mentions;
}

export async function scoreCorpus(dir: string, weights: Weights): Promise<ScoreReport> {
  const { manifest, comments } = await readCorpus(dir);
  const ex = await readExtractions(dir);
  const { ranked, lowSignal, excludedClosed } = aggregate(buildMentions(comments, ex), manifest, weights);

  const notes: string[] = [];
  const thinThreads = manifest.threads.length < weights.minRelevantThreads;
  if (thinThreads) notes.push(`only ${manifest.threads.length} relevant thread(s) found (minimum ${weights.minRelevantThreads})`);
  if (ranked.length === 0) notes.push('no entity reached the minimum distinct-author threshold');
  const unexpanded = manifest.threads.reduce((n, t) => n + t.unexpandedMore, 0);
  if (unexpanded > 0) notes.push(`${unexpanded} comment subtree(s) not expanded (API budget cap)`);
  if (manifest.skipped.length > 0) notes.push(`${manifest.skipped.length} thread(s) skipped during fetch`);

  return {
    query: manifest.query,
    corpusDate: manifest.fetchedAt,
    weightsVersion: weights.version,
    promptVersion: ex.promptVersion,
    model: ex.model,
    totalThreads: manifest.threads.length,
    insufficientData: thinThreads || ranked.length === 0,
    extractionCoverage: ex.totalComments === 0 ? 0 : (ex.totalComments - ex.unextracted.length) / ex.totalComments,
    ranked, lowSignal, excludedClosed, notes,
  };
}
