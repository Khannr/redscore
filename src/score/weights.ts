import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Weights } from '../types.js';

export async function loadWeights(path = join(process.cwd(), 'weights.json')): Promise<Weights> {
  const w = JSON.parse(await readFile(path, 'utf8')) as Weights;
  if (!w.version || typeof w.version !== 'string') throw new Error('weights: missing version');
  if (!(w.halfLifeDays > 0)) throw new Error('weights: halfLifeDays must be > 0');
  if (!w.stanceWeights || !w.subredditFit) throw new Error('weights: missing stanceWeights/subredditFit');
  return w;
}
