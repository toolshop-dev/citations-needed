# Evals for the pipeline stages

Three scripts check the structure, plan and select stages against labelled cases. They are local: they run from
`server/`, write only to `audit/evals/` at the repo root, and never touch the database or `.env`.

| Script | Stage | What it checks |
| --- | --- | --- |
| `evals/structure.ts` | structure | Valid JSON, claim count within `min_claims`..`max_claims`, evidence labels from the allowed set |
| `evals/plan.ts` | plan | Valid JSON, query count within `min_queries`..`max_queries`, each query shares a key term with its claim. `--openalex` also runs each query on OpenAlex and reports zero-hit queries |
| `evals/select.ts` | select | Recall, precision and nDCG against the graded `relevance` map, for each configuration. The judge grades justifications only where configurations disagree |

## Running

From `server/`:

```sh
npx tsx evals/structure.ts --dry-run
npx tsx evals/plan.ts --dry-run
npx tsx evals/select.ts --dry-run --config anthropic:claude-haiku-5-5:low
```

A dry run is the default. It makes no model call and prints the calls it would make and an estimated cost.

A real run needs both `--run` and `--max-usd <n>`. `--max-usd` alone is a dry run, so it prints the plan and makes no call.
A real run with `--run` and no `--max-usd` refuses to start, names the missing flag, and makes no call. A real run also
refuses to start when today's results file for its stage already exists, names that file, and exits 2, so an earlier
run's record is never overwritten. Move or delete that file to run again:

```sh
npx tsx evals/structure.ts --run --max-usd 2
npx tsx evals/select.ts --run --max-usd 5 --config anthropic:claude-haiku-5-5:low --config anthropic:claude-sonnet-5-5:medium
npx tsx evals/plan.ts --run --max-usd 1 --openalex
```

Flags:

- `--run` makes model calls. Needs `--max-usd`.
- `--dry-run` is the default. It prints calls and cost, and makes no call.
- `--max-usd <n>` is the spend cap in US dollars. The run stops before any call that would take the estimated total past it, writes the results so far, and exits 3.
- `--config provider:model:effort` (select only, repeatable). The baseline is first: `PIPELINE_SELECT_MODEL` and `PIPELINE_SELECT_EFFORT` when either is set, otherwise the defaults in `src/pipeline/config.ts` (Haiku, medium). Each `--config` is added once.
- `--openalex` (plan only). In a real run each query is also sent to OpenAlex keyword search. Zero-hit queries are listed. A dry run skips it and says so. It makes no model call and costs no USD.

`ANTHROPIC_API_KEY` is read by the Anthropic SDK from the environment, as the server does. These scripts do not read `.env`; export the variable in your shell, or the real run fails.

## Cost model

- Price per million tokens, input / output, for prompts up to 100k tokens (source: the Claude pricing page, read 2026-12-19; the table is `PRICES_USD_PER_MTOK` in `evals/shared.ts`):
  - claude-haiku-5-5: $0.10 / $0.50
  - claude-sonnet-5-5: $2 / $10
  - claude-opus-5-5: $4 / $20
- Input tokens are estimated as characters / 4. This is an estimate, not a tokenizer count.
- CJK text (Chinese, Japanese, Korean) is undercounted by this estimate. Those scripts often take about one token per character, so the input estimate for them can be several times too low.
- `--max-usd` bounds ESTIMATED spend, not billed spend. The estimate is characters / 4 for input plus the assumed output tokens for each call. The provider's bill can be higher or lower. Keep a margin under the cap, and check the provider's usage page after a run.
- Output tokens are an assumed figure per call, since the reply is not known in advance: structure 1500, plan 300, select 800, judge 300 (`EXPECTED_OUTPUT_TOKENS`).
- The spend recorded for each call is the estimate made before it. The total is therefore an upper estimate, not a bill.
- Select costs one call per case per configuration. With two or more configurations, the judge (claude-opus-5-5) runs once per configuration only for cases where the picks disagree. The dry run counts the judge as "up to" its worst case.
- A prompt over 100k tokens is priced at a different rate by the provider; the estimate here does not model that.

## Dataset shape

Each file is `server/evals/datasets/<stage>.json`:

```json
{
  "stage": "structure",
  "description": "what the set covers",
  "cases": [ { "id": "s1", "text": "...", "min_claims": 2, "max_claims": 5 } ]
}
```

- `stage` must match the file name.
- `description` is a string.
- `cases` is an array. Each case has an `id` and the fields for its stage:
  - structure: `text`, `min_claims`, `max_claims`, and optionally `expected_evidence`: an array of evidence labels from the allowed set (`statistic`, `source`, `counterargument`, `assumption`, `logic_gap`, `none`), or `"TODO"`. It is not scored. Each case's value is echoed into its result entry.
  - plan: `claim` (an object with `id`, `text`, `evidence`, `note`, `recency`, `sub_claims`), `min_queries`, `max_queries`, and optionally `key_terms`: a non-empty array of non-empty strings, or `"TODO"` as the whole field value. An empty array, or `"TODO"` inside a list, is rejected by name. A `key_terms` value of `"TODO"` leaves the case running with the key-term check skipped; it never skips the case. Terms are trimmed. A query passes the key-term check when it contains a key term, case-insensitively as a substring. The result reports the passing and failing queries as `keyTermCheck`, separate from the query-count and claim-term checks, which it does not change. Without `key_terms` the check is skipped and the result says so.
  - select: `claim` (as above), `candidates` (an array of pipeline candidates with `id`, `type`, `title`, `authors`, `year`, `venue`, `citations`, `accessLabel`, `abstract`), `relevance` (an object mapping a candidate id to a grade: 1, 0.75, 0.5, 0.25 or 0; a candidate not in the map counts as 0, and an id that is not a candidate is an error)
- A field holds its documented type, or the string `TODO` while it is not labelled.
- A case with `TODO` in any field other than `id` is a placeholder. It is skipped and never sent to a model. The dry run reports it as skipped and costs $0.00. The optional fields `expected_evidence` and `key_terms` are exempt: `TODO` there leaves the case running, with that field unlabelled.

The `structure` (10 cases) and `plan` (8 cases) datasets hold conductor-drafted cases that the user has approved. The
conductor drafted them and the user approved them; they are not yet run against a model. The `select` dataset still holds
one placeholder case with `"relevance": "TODO"`, so its dry run reports 0 calls and $0.0000 until a person labels cases.

## Select scoring

- A candidate counts as relevant for recall and precision when its grade is 0.5 or above. A 0.25 candidate is not relevant.
- Recall: share of the relevant candidates that were picked. Precision: share of the picks that are relevant. Each is null when its denominator is zero.
- nDCG: the picks, in the order the model returned them, are scored with gain = grade and discount log2(rank + 1). It is divided by the ideal DCG: every candidate sorted by grade, in the same order, over all candidates. Null when no candidate has a grade above 0.

## Paired comparison

`evals/paired.ts` compares two saved select results on the same cases. It reads the files in `audit/evals/` and writes nothing:

```sh
npx tsx evals/paired.ts --a ../audit/evals/select-2026-12-19.json=anthropic:claude-haiku-5-5:medium --b ../audit/evals/select-full-2026-12-19.json=anthropic:claude-sonnet-5-5:medium
```

It compares only the cases where both sides have an nDCG, and prints the mean difference (A minus B), the sd of the differences, a 95% percentile bootstrap interval (10,000 resamples, fixed seed) and a 95% normal interval as a cross-check. The harness itself does not report intervals.

## Imports and the database

`evals/shared.ts` imports the pipeline's stage module (`src/pipeline/stage.ts`). That module imports the model-cache
code, which imports the schema definitions in `src/db/schema.ts`. Those are table definitions only, and nothing connects
to a database at import: no client is created, and the harness passes no cache option, so the cache is never read or
written. The harness never reads `.env`.

## Results

A real run writes `audit/evals/<stage>-<YYYY-MM-DD>.json` at the repo root. `audit/` is git-ignored. The file holds the
config, the spend estimate, whether the run stopped at the cap, and one entry per case.

The file is saved after each completed call, not only at the end, so a run that is killed midway keeps its spend record and the cases it finished. The cap is checked before each call against the estimate for that call: if the call would take the estimated total past `--max-usd`, it is not made and the run stops. If a results write fails, the run stops before the next call and exits 1.

The harness never writes to the database. Every model call is made without the model cache, so the cache is not read or changed.

A select case in the documented shape, with its labels still TODO:

```json
{ "id": "TODO", "claim": { "id": "TODO", "text": "TODO", "evidence": "TODO", "note": "TODO", "recency": "TODO", "sub_claims": ["TODO"] }, "candidates": [], "relevance": "TODO" }
```
