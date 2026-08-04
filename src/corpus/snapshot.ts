import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ExtractionsFile, Manifest, RawComment } from '../types.js';

export function slugify(q: string): string {
  return q.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function corpusDir(root: string, slug: string, date: string): string {
  return join(root, 'corpus', slug, date);
}

export async function writeCorpus(
  dir: string, manifest: Manifest, commentsByThread: Record<string, RawComment[]>,
): Promise<void> {
  await rm(join(dir, 'threads'), { recursive: true, force: true }); // same-day re-run must not leave orphan thread files
  await mkdir(join(dir, 'threads'), { recursive: true });
  await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  for (const [id, comments] of Object.entries(commentsByThread)) {
    await writeFile(join(dir, 'threads', `${id}.json`), JSON.stringify(comments, null, 2));
  }
}

export async function readCorpus(dir: string): Promise<{ manifest: Manifest; comments: RawComment[] }> {
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as Manifest;
  const files = (await readdir(join(dir, 'threads'))).sort();
  const comments: RawComment[] = [];
  for (const f of files) {
    comments.push(...(JSON.parse(await readFile(join(dir, 'threads', f), 'utf8')) as RawComment[]));
  }
  comments.sort((a, b) =>
    a.threadId < b.threadId ? -1 : a.threadId > b.threadId ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return { manifest, comments };
}

export async function writeExtractions(dir: string, ef: ExtractionsFile): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'extractions.json'), JSON.stringify(ef, null, 2));
}

export async function readExtractions(dir: string): Promise<ExtractionsFile> {
  return JSON.parse(await readFile(join(dir, 'extractions.json'), 'utf8')) as ExtractionsFile;
}
