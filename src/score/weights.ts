import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Weights } from '../types.js';

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export async function loadWeights(path = join(process.cwd(), 'weights.json')): Promise<Weights> {
  const w = JSON.parse(await readFile(path, 'utf8')) as Weights;
  const fail = (field: string): never => { throw new Error(`weights: missing or invalid ${field}`); };
  if (typeof w.version !== 'string' || w.version === '') fail('version');
  if (!num(w.halfLifeDays) || w.halfLifeDays <= 0) fail('halfLifeDays');
  if (!w.stanceWeights || !num(w.stanceWeights.recommend) || !num(w.stanceWeights.anti) || !num(w.stanceWeights.neutral)) fail('stanceWeights');
  if (!num(w.specificityBoost)) fail('specificityBoost');
  if (!num(w.relevanceFloor)) fail('relevanceFloor');
  if (!num(w.maxThreads)) fail('maxThreads');
  if (!num(w.minRelevantThreads)) fail('minRelevantThreads');
  if (!num(w.minAuthorsForRanking)) fail('minAuthorsForRanking');
  if (!w.subredditFit || !num(w.subredditFit.location) || !num(w.subredditFit.topical) || !num(w.subredditFit.other)) fail('subredditFit');
  if (!w.confidence || !num(w.confidence.highAuthors) || !num(w.confidence.highCoverage) || !num(w.confidence.mediumAuthors)) fail('confidence');
  if (!w.contested || !num(w.contested.minEach) || !num(w.contested.minNegShare)) fail('contested');
  if (!num(w.durableSpanDays)) fail('durableSpanDays');
  return w;
}
