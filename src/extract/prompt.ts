export const PROMPT_VERSION = 'p1';
export const GEMINI_MODEL = 'gemini-3.1-flash-lite';

export interface PromptComment {
  id: string;
  body: string;
  parent: string | null;
}

export const RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      commentId: { type: 'STRING' },
      entities: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            canonical: { type: 'STRING' },
            stance: { type: 'STRING', enum: ['recommend', 'anti', 'neutral'] },
            quote: { type: 'STRING' },
            detailed: { type: 'BOOLEAN' },
            closedFlag: { type: 'BOOLEAN' },
          },
          required: ['name', 'canonical', 'stance', 'quote', 'detailed', 'closedFlag'],
        },
      },
    },
    required: ['commentId', 'entities'],
  },
} as const;

export function buildPrompt(query: string, comments: PromptComment[]): string {
  return [
    `You extract business/product mentions from Reddit comments answering the query: "${query}".`,
    'For each input comment, list every named entity that is a candidate answer to the query.',
    'Rules:',
    '- canonical: the official name in Title Case; merge nicknames, abbreviations, and typos into one canonical form. If a chain has multiple discussed locations, append the location in parentheses, e.g. "Kura (Cupertino)".',
    '- stance: "recommend" if the commenter endorses the entity, "anti" if they advise against it, "neutral" for a mention with no judgement.',
    '- In comparative comments ("skip X, go to Y"), attribute the correct stance to each entity separately.',
    '- Bare agreement replies ("+1", "this", "seconded") endorse the entities named in the parent text: emit those entities with stance "recommend".',
    '- closedFlag: true only if the comment states the place is permanently closed.',
    '- detailed: true if the commenter gives a concrete reason (dish, price, experience); false for a bare name-drop.',
    '- quote: the exact substring of the comment (or parent, for bare agreements) supporting the entity, max 200 chars.',
    '- Ignore entities that are not candidate answers to the query (other cities, redditors, unrelated brands).',
    '- Output exactly one result object per input comment id; use an empty entities array when none apply.',
    'Input comments (JSON):',
    JSON.stringify(comments),
  ].join('\n');
}
