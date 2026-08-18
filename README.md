# redscore

Turns "best X in Y" queries into a reproducible, evidence-linked Reddit-consensus ranking.
Design: `docs/superpowers/specs/2026-08-03-reddit-recommendation-score-design.md`.

A personal, single-user, non-commercial research CLI. It reads a small number of public
discussion threads per query and produces a ranked list in which **every result cites and
links back to the source comments** — it routes its one user into Reddit discussions, it
does not replace them.

## Reddit Responsible Builder Policy compliance

This tool is designed against [Reddit's Responsible Builder Policy](https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy), point by point:

- **Approval-gated:** it does nothing without an approved Data API app; there is no scraping
  fallback of any kind. All access is OAuth (`src/reddit/client.ts`).
- **Read-only, minimal scope:** search + comment reads only — it never posts, comments,
  votes, messages, or performs any write action. There is no code path that does.
- **Respects limits:** honors `X-Ratelimit-*` headers with backoff (`src/reddit/client.ts`);
  ~12 threads per query, a few interactive queries per day — far under the free tier.
- **No AI training:** the only model use is *inference* — a per-comment extraction call
  (entity + stance) whose outputs are content-hash cached (`src/extract/`). No Reddit data
  is used to train, fine-tune, or improve any model. The determinism test suite
  (`test/score.test.ts`) exists precisely because scoring is a pure function over a local
  snapshot — data flows to arithmetic, not to model weights.
- **No redistribution or commercialization:** results are a local CLI printout for the
  operator, with permalinks back to Reddit. Snapshots exist only for local reproducibility.
- **No sensitive inference:** the pipeline extracts *business/product* mentions from
  comment text; it aggregates per pseudonymous author only to deduplicate endorsements
  (`src/score/aggregate.ts`) and derives nothing about users.
- **Transparency:** this repository is the complete, inspectable implementation.

## Setup

1. Requires an approved Reddit Data API application (script type) per the policy above —
   request access via [Reddit Support](https://support.reddithelp.com/hc/en-us/requests/new?ticket_form_id=14868593862164).
   Do not use this tool commercially without Reddit's commercial terms.
2. Get a Gemini API key from https://aistudio.google.com/apikey.
3. `npm install`

## Usage

```bash
export REDDIT_CLIENT_ID=... REDDIT_CLIENT_SECRET=... GEMINI_API_KEY=...
npm run redscore -- run "best all you can eat sushi in san jose"
npm run redscore -- score corpus/best-all-you-can-eat-sushi-in-san-jose/2026-08-03   # rescore, no network
npm run redscore -- extract <corpus-dir>   # complete failed extractions, no re-fetch
npm test        # unit + determinism + golden
npm run eval    # extraction accuracy vs labeled set (uses Gemini API)
```

Reproducibility: every score is a pure function of (corpus snapshot, extraction cache, weights.json version).
Bump `weights.json` version + regenerate golden (`UPDATE_GOLDEN=1 npm test`) when tuning weights.
Bump `PROMPT_VERSION` in `src/extract/prompt.ts` + re-run `npm run eval` when touching the prompt.
