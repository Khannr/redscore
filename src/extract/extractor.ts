import type { ExtractionRow, ExtractionsFile, RawComment } from '../types.js';
import { cacheKey, readCached, writeCached } from './cache.js';
import { GEMINI_MODEL, PROMPT_VERSION, RESPONSE_SCHEMA, buildPrompt, type PromptComment } from './prompt.js';

export interface ExtractorOpts {
  apiKey: string;
  root: string;
  fetchImpl?: typeof fetch;
  batchSize?: number;
}

export async function callGemini(prompt: string, apiKey: string, fetchImpl: typeof fetch): Promise<ExtractionRow[]> {
  const res = await fetchImpl(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA },
      }),
    },
  );
  if (!res.ok) throw new Error(`gemini call failed: ${res.status}`);
  const body = (await res.json()) as any;
  const text = body?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('gemini: empty response');
  return JSON.parse(text) as ExtractionRow[];
}

export async function extractComments(
  query: string,
  comments: RawComment[],
  parentBodies: Map<string, string>,
  opts: ExtractorOpts,
): Promise<ExtractionsFile> {
  const batchSize = opts.batchSize ?? 20;
  const fetchImpl = opts.fetchImpl ?? fetch;

  const rows: ExtractionRow[] = [];
  const unextracted: string[] = [];
  const pending: { comment: RawComment; key: string; parent: string | null }[] = [];

  for (const c of comments) {
    const parentBody = c.parentId ? (parentBodies.get(c.parentId) ?? null) : null;
    const parent = parentBody ? parentBody.slice(0, 200) : null;
    const key = cacheKey(GEMINI_MODEL, PROMPT_VERSION, c.body, parent);
    const cached = await readCached(opts.root, key);
    if (cached) rows.push({ ...cached, commentId: c.id });
    else pending.push({ comment: c, key, parent });
  }

  for (let i = 0; i < pending.length; i += batchSize) {
    const batch = pending.slice(i, i + batchSize);
    const promptComments: PromptComment[] = batch.map(b => ({ id: b.comment.id, body: b.comment.body, parent: b.parent }));

    let results: ExtractionRow[] | null = null;
    for (let attempt = 0; attempt < 2 && !results; attempt++) {
      try {
        results = await callGemini(buildPrompt(query, promptComments), opts.apiKey, fetchImpl);
      } catch {
        results = null;
      }
    }
    if (!results) {
      unextracted.push(...batch.map(b => b.comment.id));
      continue;
    }

    const resultById = new Map(results.map(r => [r.commentId, r]));
    for (const b of batch) {
      const row: ExtractionRow = resultById.get(b.comment.id) ?? { commentId: b.comment.id, entities: [] };
      await writeCached(opts.root, b.key, row);
      rows.push(row);
    }
  }

  rows.sort((a, b) => (a.commentId < b.commentId ? -1 : a.commentId > b.commentId ? 1 : 0));
  unextracted.sort();
  return { model: GEMINI_MODEL, promptVersion: PROMPT_VERSION, rows, unextracted, totalComments: comments.length };
}
