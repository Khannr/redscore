import { corpusDir, readCorpus, slugify, writeCorpus, writeExtractions } from './corpus/snapshot.js';
import { extractComments } from './extract/extractor.js';
import { RedditClient } from './reddit/client.js';
import { fetchThread } from './reddit/fetchThread.js';
import { discover } from './reddit/search.js';
import { scoreCorpus } from './score/score.js';
import type { Manifest, RawComment, ScoreReport, ThreadMeta, Weights } from './types.js';

export interface PipelineEnv {
  redditClientId: string;
  redditClientSecret: string;
  geminiApiKey: string;
  userAgent: string;
  root: string;
  now: () => Date;
  fetchImpl?: typeof fetch;
}

export async function runPipeline(
  query: string, env: PipelineEnv, weights: Weights,
): Promise<{ dir: string; report: ScoreReport }> {
  const client = new RedditClient({
    clientId: env.redditClientId, clientSecret: env.redditClientSecret,
    userAgent: env.userAgent, fetchImpl: env.fetchImpl,
  });

  const { threads, locationSub } = await discover(query, client, weights);

  const fetchedAt = env.now().toISOString();
  const dir = corpusDir(env.root, slugify(query), fetchedAt.slice(0, 10));

  const commentsByThread: Record<string, RawComment[]> = {};
  const kept: ThreadMeta[] = [];
  const skipped: { id: string; reason: string }[] = [];
  for (const t of threads) {
    try {
      const f = await fetchThread(client, t.id);
      commentsByThread[t.id] = f.comments;
      kept.push({ ...t, unexpandedMore: f.unexpandedMore, deletedCount: f.deletedCount });
    } catch (err) {
      skipped.push({ id: t.id, reason: String(err) });
    }
  }

  const manifest: Manifest = { query, slug: slugify(query), fetchedAt, locationSub, threads: kept, skipped };
  await writeCorpus(dir, manifest, commentsByThread);

  const allComments = Object.values(commentsByThread).flat();
  const parentBodies = new Map(allComments.map(c => [c.id, c.body]));
  const extractions = await extractComments(query, allComments, parentBodies,
    { apiKey: env.geminiApiKey, root: env.root, fetchImpl: env.fetchImpl });
  await writeExtractions(dir, extractions);

  return { dir, report: await scoreCorpus(dir, weights) };
}

/** Re-run extraction over an existing corpus snapshot (e.g. after a Gemini outage). No Reddit access. */
export async function extractCorpus(
  dir: string, env: Pick<PipelineEnv, 'geminiApiKey' | 'root' | 'fetchImpl'>,
): Promise<void> {
  const { manifest, comments } = await readCorpus(dir);
  const parentBodies = new Map(comments.map(c => [c.id, c.body]));
  const extractions = await extractComments(manifest.query, comments, parentBodies,
    { apiKey: env.geminiApiKey, root: env.root, fetchImpl: env.fetchImpl });
  await writeExtractions(dir, extractions);
}
