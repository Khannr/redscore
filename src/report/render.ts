import type { ScoreReport } from '../types.js';

export function renderReport(r: ScoreReport): string {
  const lines: string[] = [];
  lines.push(`# ${r.query}`);
  lines.push(`corpus ${r.corpusDate} | weights ${r.weightsVersion} | prompt ${r.promptVersion} | model ${r.model} | extraction coverage ${Math.round(r.extractionCoverage * 100)}%`);

  if (r.insufficientData) {
    lines.push('', `!! INSUFFICIENT DATA — treat results as anecdotes, not consensus. ${r.notes.join('; ')}`);
  } else if (r.notes.length > 0) {
    lines.push('', `notes: ${r.notes.join('; ')}`);
  }

  lines.push('');
  r.ranked.forEach((e, i) => {
    const badges = [e.contested ? '[contested]' : '', e.durable ? '[durable]' : ''].filter(Boolean).join(' ');
    lines.push(`${i + 1}. ${e.canonical} — ${e.score} (${e.confidence} confidence)${badges ? ' ' + badges : ''}`);
    lines.push(`   ${e.authors} redditors across ${e.threadsPresent}/${r.totalThreads} threads, ${e.negatives} negative`);
    const ev = e.evidence[0];
    if (ev) lines.push(`   "${ev.quote.slice(0, 100)}" (${ev.upvotes} up) ${ev.permalink}`);
  });

  if (r.lowSignal.length > 0) {
    lines.push('', 'Also mentioned (below ranking threshold):');
    for (const l of r.lowSignal) lines.push(`- ${l.canonical} (${l.authors} redditor${l.authors === 1 ? '' : 's'})`);
  }
  if (r.excludedClosed.length > 0) {
    lines.push('', 'Reported closed (excluded):');
    for (const c of r.excludedClosed) lines.push(`- ${c.canonical} — "${c.quote.slice(0, 80)}" ${c.permalink}`);
  }
  return lines.join('\n');
}
