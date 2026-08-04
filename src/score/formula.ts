import type { Mention, Weights } from '../types.js';

export interface MentionContext {
  ageDays: number;
  threadRelevance: number;
  subredditFit: number;
}

export function recencyDecay(ageDays: number, halfLifeDays: number): number {
  return Math.exp(-(Math.max(0, ageDays) * Math.LN2) / halfLifeDays);
}

export function upvoteFactor(upvotes: number): number {
  return 1 + Math.log1p(Math.max(0, upvotes));
}

export function mentionContribution(
  m: Pick<Mention, 'stance' | 'detailed' | 'upvotes'>,
  ctx: MentionContext,
  w: Weights,
): number {
  return (
    w.stanceWeights[m.stance] *
    upvoteFactor(m.upvotes) *
    recencyDecay(ctx.ageDays, w.halfLifeDays) *
    ctx.threadRelevance *
    ctx.subredditFit *
    (m.detailed ? w.specificityBoost : 1)
  );
}
