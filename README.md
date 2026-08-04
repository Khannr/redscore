# redscore

Turns "best X in Y" queries into a reproducible, evidence-linked Reddit-consensus ranking.
Design: `docs/superpowers/specs/2026-08-03-reddit-recommendation-score-design.md`.

## Setup

1. Create a Reddit app (type **script**) at https://www.reddit.com/prefs/apps → gives client id + secret.
   Free non-commercial tier: 100 queries/min. Do not use this tool commercially without Reddit's commercial terms.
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
