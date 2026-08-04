import { readFile } from 'node:fs/promises';
import { extractComments } from '../extract/extractor.js';
import type { RawComment, Stance } from '../types.js';

interface Labeled {
  body: string;
  parent: string | null;
  expected: { canonical: string; stance: Stance }[];
}

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('GEMINI_API_KEY required');
  process.exit(1);
}

const labeled = JSON.parse(await readFile('test/eval/labeled.json', 'utf8')) as Labeled[];

const id = (i: number) => `e${String(i).padStart(3, '0')}`;
const comments: RawComment[] = labeled.map((l, i) => ({
  id: id(i), threadId: 'eval', author: `author${i}`, body: l.body,
  score: 1, createdUtc: 0, parentId: l.parent ? `p${i}` : null, depth: l.parent ? 1 : 0,
}));
const parents = new Map(labeled.flatMap((l, i) => (l.parent ? [[`p${i}`, l.parent] as const] : [])));

const result = await extractComments('best all you can eat sushi in san jose', comments, parents,
  { apiKey, root: 'test/eval/.evalcache' });

const norm = (canonical: string, stance: string) => `${canonical.toLowerCase().trim()}|${stance}`;
const byId = new Map(result.rows.map(r => [r.commentId, r]));
let tp = 0, fp = 0, fn = 0;
const misses: string[] = [];

labeled.forEach((l, i) => {
  const got = new Set((byId.get(id(i))?.entities ?? []).map(e => norm(e.canonical, e.stance)));
  const want = new Set(l.expected.map(e => norm(e.canonical, e.stance)));
  for (const g of got) {
    if (want.has(g)) tp++;
    else { fp++; misses.push(`FP  ${id(i)}  "${l.body.slice(0, 50)}" -> ${g}`); }
  }
  for (const w of want) {
    if (!got.has(w)) { fn++; misses.push(`FN  ${id(i)}  "${l.body.slice(0, 50)}" missing ${w}`); }
  }
});

const precision = tp / (tp + fp || 1);
const recall = tp / (tp + fn || 1);
console.log(`precision ${(precision * 100).toFixed(1)}%  recall ${(recall * 100).toFixed(1)}%  (tp=${tp} fp=${fp} fn=${fn}, unextracted=${result.unextracted.length})`);
for (const m of misses) console.log(m);
