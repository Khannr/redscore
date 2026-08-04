# Redscore — Reddit Recommendation Score (Design)

**Date:** 2026-08-03
**Status:** Approved design, pre-implementation
**Working name:** `redscore` (placeholder, rename freely)

## Problem

The universal habit: append "reddit" to a search ("best AYCE sushi in San Jose reddit"), then manually open threads and tally which places keep coming up, which comments have upvotes, and how old the advice is. That tallying is mechanical consensus-aggregation a machine should do. Redscore turns a query into a ranked list of entities, each with a reproducible 0–100 score, evidence links, and a confidence tag.

## Scope (v1)

- **In:** "best X in Y" entity-ranking queries — named restaurants, products, services ranked by Reddit consensus.
- **Out (later modes):** bargain/price checking ("is this Marketplace item well-priced"), non-Reddit sources, hosted multi-user app.
- **User:** Connor, via CLI. Architecture must not block wrapping it in a Next.js app for others later.

## Core stance: AI reads, math scores

An LLM is used for exactly one job — reading comments into structured rows (entity, canonical name, stance, quote). Everything numeric is a deterministic, versioned formula over those rows. AI never aggregates or ranks. This yields accurate extraction (canonicalizing "KOME" / "Kome Sushi" / "that AYCE place on Saratoga"; not counting "overrated, went downhill" as praise) while keeping scores reproducible and auditable.

## Architecture: five severable stages

Each stage writes its output to disk; any stage can re-run without repeating upstream ones.

1. **Discover** — query → candidate threads. Merge: (a) Reddit search API over a few query variants, with location-derived subreddit targeting (e.g. r/SanJose); (b) optional web-search API scoped to `site:reddit.com` (Reddit native search is weak; Google-found threads are what humans actually read). Output: 10–30 thread IDs + relevance grades.
2. **Fetch** — pull full comment trees via Reddit OAuth API; one raw JSON file per thread, untouched.
3. **Snapshot** — freeze a corpus: `corpus/<query-slug>/<date>/` = raw thread JSONs + manifest (query, timestamp, thread list, API params, skipped-thread notes). The corpus is the unit of reproducibility.
4. **Extract** — the one LLM stage. Batched comments → rows `{entity, canonical, stance: recommend|anti|neutral, quote, detailed: bool, closed_flag: bool}`. Each batch includes parent-comment context so bare agreement replies ("+1", "this") resolve to the parent's entity. Gemini Flash, temperature 0, structured output. Cached by `(model, prompt_version, comment_content_hash)` — unchanged corpus re-extracts for zero API calls with byte-identical rows.
5. **Score & present** — deterministic math over the extraction table → ranked entities, per-signal score breakdown, comment permalinks as receipts.

Engine = TypeScript library (`src/lib/`); thin CLI (`src/cli/`) drives it; a future Next.js app calls the same library and reads the same corpus/cache layout.

## Signals inventory

**Comment-level:**
- **Stance** — recommend / anti-recommend / neutral. Anti subtracts. `closed_flag` ("it shut down") → hard exclusion with a surfaced note, not a score penalty.
- **Comment upvotes** — log-scaled: `log(1 + upvotes)`.
- **Reply agreement** — replies seconding the parent's entity ("+1", "this is the answer") count as additional endorsements.
- **Specificity** — `detailed` mentions (reason given) get a multiplier over bare name-drops.
- **Comment age** — exponential recency decay, half-life ~18–24 months (tunable per category in weights).
- **Author identity** — dedup only, not reputation: one author counts once per entity across the whole corpus. Doubles as the cheap astroturf filter.

**Thread-level:**
- **Thread relevance** — graded at discovery ("best AYCE sushi in SJ?" thread ≫ "moving to SJ, tips?" thread); multiplies contained mentions.
- **Thread engagement** — thread score / comment count.
- **Subreddit fit** — local/topical sub match to the query (r/SanJose ≫ r/sushi for a San Jose query).

**Cross-thread (strongest signals):**
- **Thread coverage** — present in 6/8 threads beats 20 mentions in one; breadth of independent consensus is the top predictor.
- **Consistency over time** — mentioned in old and new threads = durable, not a hype spike. v1 reports this as a "durable" badge in the evidence line rather than a formula weight (recency decay already covers the time axis; double-weighting it would be opaque).
- **Controversy ratio** — meaningful positive *and* negative stance ⇒ surface as "contested" with both sides shown; never silently average.

**Explicitly unavailable (not load-bearing):** per-comment downvote counts (only net score exposed), awards (deprecated), deleted comment content.

## Formula

Per mention:

```
contribution = stance_sign
             × log(1 + comment_upvotes)
             × exp(-comment_age / half_life)
             × thread_relevance
             × subreddit_fit
             × (detailed ? specificity_boost : 1)
```

Per entity:
- Each author counts once per entity (max-contribution mention wins).
- Per-thread sums are square-rooted (no single thread dominates).
- Entity score = Σ over threads → normalized 0–100 across the result set.

Output per entity: score, confidence tag (driven by volume: distinct authors + thread coverage), raw evidence line ("23 redditors across 7/9 threads, 2 negative"), contested flag when applicable, permalinked quotes.

All weights (half-life, boosts, fit tables) live in `weights.json` with a version field.

## Reproducibility mechanics

- **Score = pure function(corpus snapshot, extraction cache, weights version).** No network, no clock, no randomness in stage 5.
- Every score record embeds: corpus date, weights version, prompt version, model ID. That tuple re-derives the identical number later.
- Extraction is the only nondeterminism risk; it is fenced by temperature 0 + content-hash caching — once extracted, rows are frozen artifacts committed to the cache, and rescoring never re-invokes the LLM.
- Changing weights or prompts bumps a version; old snapshots rescore under old versions exactly.

## Data access & compliance

- Reddit OAuth Data API, free non-commercial tier: 100 queries/min per client (averaged over 10-min windows). Ample for a prototype (~30–60 calls/query with pagination).
- Unauthenticated `.json` endpoints have returned 403 since May 2026 — not an option.
- Personal prototype = non-commercial: compliant. **Productization requires Reddit's commercial terms (~$0.24/1k calls) — a priced, known bridge, flagged before any public launch.**
- Discovery web-search API (if used): a paid search API (e.g. Brave/Exa/SerpAPI tier), not scraping Google.

## Error handling

- **Rate limits:** honor `X-Ratelimit-*` headers, exponential backoff; fetch stage is resumable per-thread.
- **Missing/removed content:** deleted comments and quarantined/private subs are skipped and recorded in the manifest so coverage is explicit.
- **Extraction failures:** retry once; then mark rows `unextracted`. Scoring proceeds and reports extraction coverage % — a score over 80% coverage is labeled as such, never silently pretending completeness.
- **Thin data:** if discovery yields < 3 relevant threads or entities have < 3 distinct authors, output says "insufficient data" with what was found — no fake precision.
- **Canonicalization collisions:** chains/multiple locations ("Kura") disambiguated by location context in the canonical key when present; otherwise flagged ambiguous rather than merged.

## Testing

- **Determinism test:** score the same snapshot twice → byte-identical output. CI-enforced.
- **Golden corpus regression:** frozen real snapshots + expected ranked output committed; formula changes show precise diffs.
- **Formula unit tests:** each term (decay, log scaling, author dedup, thread sqrt cap) tested in isolation.
- **Extraction eval set:** ~100 hand-labeled comments (entities + stances); any model/prompt change reports precision/recall against it before the prompt version bumps.
- **End-to-end smoke:** live query behind a flag (network), asserting pipeline shape not content.

## Non-goals / YAGNI

No user accounts, no DB (filesystem corpus is the store until a hosted version exists), no embeddings/vector search, no sentiment beyond three-way stance, no scheduler. Each is added only when a real need appears.
