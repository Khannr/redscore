import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ExtractionRow } from '../types.js';

export function cacheKey(model: string, promptVersion: string, body: string, parent: string | null): string {
  return createHash('sha256').update([model, promptVersion, body, parent ?? ''].join('\u0000')).digest('hex');
}

export function cachePath(root: string, key: string): string {
  return join(root, 'cache', 'extractions', key.slice(0, 2), `${key}.json`);
}

export async function readCached(root: string, key: string): Promise<ExtractionRow | null> {
  try {
    return JSON.parse(await readFile(cachePath(root, key), 'utf8')) as ExtractionRow;
  } catch {
    return null;
  }
}

export async function writeCached(root: string, key: string, row: ExtractionRow): Promise<void> {
  const p = cachePath(root, key);
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, JSON.stringify(row, null, 2));
}
