# Citations Needed: requirements and handoff

Status: working prototype, not yet tested across models. This document is for the coding agent taking the app from prototype to a hosted version.

## 1. Purpose

A research tool for turning a rambling argument into a structured set of claims, flagging what each claim needs (statistics, a source, a counter-argument, an assumption, a logic gap), and recommending real academic reading to fill each gap. It guides research; it does not do it. Every recommendation must come from a real catalogue record. The model never invents a work.

Users: the owner and one other person (the owner's wife), who will use it for research. She has a ChatGPT subscription and no Claude access.

## 2. Current prototype

- **Where it lives:** a single-page artifact at https://claude.ai/artifact/4zei7FcFJdqB5vxaQ2M1BF (private to the owner). The source is the artifact's `index.html`, at the latest version. Shared-artifact access does not reach outside claude.ai, so the prototype is not a route for the second user.
- **Model access:** the page calls the model through the platform's `sample` capability, which only works inside claude.ai for the viewing user.
- **Catalogue access:** the page calls OpenAlex through the owner's OpenAlex connector (`mcp` capability, server `OpenAlex`, tool `search_works`). Direct browser calls to api.openalex.org failed from the artifact sandbox, so the connector is the working route.
- **Library link:** each claim's reading panel links to a Royal Holloway LibrarySearch search for the claim's terms, using `https://librarysearch.royalholloway.ac.uk/discovery/search?query=any,contains,<terms>&tab=Everything&search_scope=MyInst_and_CI&vid=44ROY_INST:44ROY_VU2&offset=0`. The page makes no calls to LibrarySearch. Its internal Primo API is not to be used: it needs a browser session token and is not a supported interface.

### 2.1 Pipeline as built

1. **Structure** (model call, stage `structure`). Free text becomes a flat list of claims. Each claim has: `id`, `text`, `sub_claims` (the wording of the claims it supports, up to 8), `evidence` (`statistic` | `source` | `counterargument` | `assumption` | `logic_gap` | `none`), `note`, `recency` (`recent` | `foundational` | `either`). Capped at 25 claims; claims with empty text are dropped before the cap. Sub-claims are also listed as claims of their own.
2. **Find reading** (user clicks a flagged claim):
   a. **Plan** (model call, stage `plan`): 2–3 short keyword queries, given the claim, its note, its recency and the text of its sub-claims (up to 8).
   b. **Retrieve** (deterministic): for each query, OpenAlex keyword search; if it returns fewer than two records, OpenAlex semantic search on the same query. The claim text plus sub-claim text also runs as a semantic search. For `recent` claims, `from_year` is set to the current year minus 5. Abstracts are requested (truncated to 600 characters).
   c. **De-duplicate** by normalised title and year, then number the records `k1`, `k2`, ...
   d. **Select** (model call, stage `select`): given the numbered records (title, authors, year, venue, citations, access label, abstract), return up to five `candidate_id`s with a one-sentence reason each, plus up to three fallback search strings if fewer than two are suitable.
   e. **Assemble** (deterministic): IDs not in the candidate list are dropped. Titles link to the DOI, then the OpenAlex record. Access labels come from OpenAlex's open-access flag. If fewer than two records are chosen, fallback search links (Google Scholar) appear under a "Fallback" heading.
3. **Model settings panel:** each stage has a model (`claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`) and an effort (`low`, `medium`, `high`). Stored in the browser's local storage. Defaults: structure Haiku low; plan Haiku low; select Haiku medium.

### 2.2 Known behaviour and limits

- The pipeline is fixed. The code chooses the order of steps; the model never calls tools or loops.
- Selection judges relevance from titles, authors, venue and abstract only. No full text.
- Recency labels are the structuring model's judgement. There is no user override yet.
- The five-year window for `recent` claims is hard-coded.
- Keyword search requires every word to match, so full sentences return nothing. Planning uses short concept queries and semantic search is the fallback. A full-sentence test confirmed this.
- The model's sub-claim grouping is an interpretation, not a logical check. Selection still scores each record against the outer claim alone.
- The `sample` capability caches identical requests for five minutes. Testing needs varied input, or the cache turned off per call (`cache: false`). Not yet decided.
- Only the OpenAlex `search_works` tool is used. Open Library was dropped: there is no connector and the sandbox blocks it.
- Abstract field name: the page reads `abstract` or `abstract_text` from the connector result. Confirm the real name against a live response.
- Models have not been compared. Planning on Haiku has been judged adequate in use. On the eval set (#164, #167), select on Haiku at medium showed no significant difference from Sonnet at medium. On the 31 cases where both returned a result, the mean nDCG difference (Haiku minus Sonnet) is −0.008, with a 95% bootstrap interval of [−0.034, +0.015] (`server/evals/paired.ts`), so it is the default (#168). Real-run cost on staging is not yet measured (#169).

### 2.3 Screens as built

The prototype has three top-level areas, reached from a header. The header's name returns to the start screen.

- **Start.** One input for the argument. Submitting it turns the input into the argument view, which begins structuring. Model settings sit in a collapsed panel below the input.
- **Argument view.** The argument text (collapsed when long) above the claim tree. The tree is a set of collapsible items: a claim with sub-claims opens and closes, and a leaf does not. Flagged claims have a "Find reading" action.
- **Reading pane.** Opened from a claim, it sits beside the claim tree and pushes the tree aside rather than covering it. It closes with its close control or Escape. The tree keeps its place and open or closed state.
- **Bookmarks.** A list of bookmarks on the left. The selected bookmark's detail fills the rest: metadata, abstract, notes, and a collapsed provenance section (section 3.2, R7).

The prototype holds one argument at a time, in memory, and loses it on reload. The hosted version does not.

## 3. Requirements for the hosted version

### 3.0 Information architecture and layout

This section sets out structure only: what the objects are, where they are reached from, and how the screens relate. Visual design (colour, type, spacing, component style) is being handled separately in a design tool and is not specified here.

**Objects and where they are reached from**

- **Argument.** The top-level container for one source text and its claim tree. A user has many. The hosted app needs an argument list, which the prototype does not have.
- **Claim.** Belongs to one argument. Reached only inside that argument's view. Its evidence type, note and recency are shown in place.
- **Reading (for a claim).** Belongs to a claim and is produced by that claim's "Find reading" action. Reached from the claim, shown beside the tree, and can be reopened without re-running the search unless the user asks for a new one.
- **Work.** A catalogue record (R11). Reached from a reading result, from a bookmark, and from any cross-reference view. Works are not browsed on their own in version one.
- **Bookmark.** Belongs to one user. Reached from the bookmarks view, and from the reading result it was saved from.
- **Settings.** Model and effort per stage. Stored per user for now, and each run records the values it used (R13). Whether settings should also be per argument is open (section 5).

**Top-level destinations (proposed)**

1. **Arguments.** A list of the user's arguments, with a way to start a new one. This replaces the prototype's single start screen as the entry point.
2. **Argument.** One argument: its text, its claim tree, and any open reading pane.
3. **Bookmarks.** The user's bookmarks, with filters (R8) and the detail view for one bookmark.
4. **Settings.** Model and effort per stage, and the user's own spend for the month (R18).

**Navigation rules**

- Opening a reading pane, closing it, or moving to a bookmark and back returns the user to the same claim, with the same tree state.
- Any place that shows a recommendation also shows whether it is already bookmarked, and lets the user bookmark or unbookmark it there.
- A cross-reference (R11) from a work or a claim leads to the bookmark list filtered to that work or claim, not to a new screen type.
- Each user sees only their own arguments and bookmarks (R19). Sharing between the two users is not in version one.

**Layout principles (structural, not visual)**

- The argument and its claims are the main working surface. Reading is secondary: it opens beside the claims, never in place of them.
- Long text (the argument, abstracts, provenance) starts collapsed and expands on request.
- Progress is shown on the object being worked on. Structuring shows on the argument; a search shows on the claim that asked for it. No global spinner or modal.
- While structuring is running, the argument's input is read-only, so the user cannot edit text that the run is using.
- Provenance is always available from a bookmark, but it is never the first thing shown.

### 3.1 Hosting and access

- **R1. Hosted app outside claude.ai.** Runs as a web service the owner and one other user can open in a normal browser, with no Claude account needed.
- **R2. Model provider for backend calls.** The prototype's prompts are provider-neutral but outputs will differ. Provider is an open decision (see section 5). Calls are made server-side. API keys never reach the browser.
- **R3. Billing.** A ChatGPT subscription does not pay for API calls (OpenAI bills ChatGPT and the API separately). Each provider account used needs its own API billing, with a hard monthly spend cap.
- **R4. Access control.** Only invited users can open the app. Simple login is enough for two users. No public sign-up.
- **R5. Catalogue calls server-side.** OpenAlex calls move to the server, which avoids the browser restrictions seen in the prototype. Use OpenAlex directly (polite-pool identifier to be agreed), not through a connector.

### 3.2 Bookmarks with provenance

- **R6. Bookmark a recommendation** from the results list with one click.
- **R7. Each bookmark keeps the full chain of reasoning** so the owner can see why it was recommended. Stored as a snapshot, not as live references, so later edits don't rewrite history:
  - the original argument text, verbatim, with a link to the argument it came from;
  - the full claim tree at that time, including the path from the root to the bookmarked claim;
  - the claim's evidence type, note and recency label;
  - the sub-claims that were sent as context;
  - the search queries the plan step produced, and the retrieved candidate list with the IDs the selector saw;
  - the selection reason shown for this record;
  - the record's metadata (title, authors, year, venue, DOI, OpenAlex ID, access label), and its abstract as seen at the time;
  - the model and effort used at each stage, and the prompt version identifier (see R13);
  - a timestamp and the user who bookmarked it.
- **R8. A bookmark list view**: filter by argument, by claim, by evidence type, by date; open a bookmark to see its full chain (R7).
- **R9. Notes on bookmarks**: a free-text note per bookmark, and a status (for example: to read, read, used, rejected).
- **R10. Export** of the bookmark list with its provenance, in a form that can be shared or imported (CSV or JSON, with the chain as structured fields).

### 3.3 Cross-referencing

- **R11. One record, many links.** The same work returned for different arguments, queries or claims is stored once, keyed on DOI or OpenAlex ID, and linked to every bookmark and claim it supports. Viewing a work shows every place it has been used.
- **R12. Links to argument text.** A bookmark or claim can link to a span of the source argument, not just the whole text. The same passage may support several claims across arguments, so links are many-to-many. Spans should survive re-structuring: if the argument text changes, existing links are kept with a flag rather than silently moved.
- **R13. Prompt and config versioning.** Each stored result records the prompt version and model settings used. This lets the owner tell whether two results came from the same process. Prompt changes bump the version.
- **R14. Cache key.** Any cache of model or catalogue responses is keyed on prompt version, model, effort and input. Bypass per run is needed for testing (see section 2.2).

### 3.4 Evaluation and tuning

- **R15. Model comparison harness.** Run a saved set of claims through each stage with chosen model and effort combinations, and record the outputs side by side. Used to decide the right model per stage.
- **R16. Saved test set.** The owner's own arguments, stored with their expected evidence types, so changes to prompts or models can be checked against a fixed set.
- **R17. Relevance rating.** Each recommendation can be rated (for example: relevant, marginal, not relevant). Ratings feed the comparison harness.

### 3.5 Non-functional

- **R18. Cost visibility.** Show per-user and per-stage usage and spend for the current month.
- **R19. Data handling.** Argument text and bookmarks are private to the user who created them. Nothing is shared with the catalogue or model provider beyond the request needed for each call. Retention to be agreed.
- **R20. Provenance of catalogue data.** Record the time each catalogue record was fetched, so stale metadata is visible.
- **R21. Library access route.** Royal Holloway access is checked by the user, not the app, unless the library issues an API key. If it does, a separate requirement will cover it.

## 4. Suggested data model (for the coding agent to refine)

- `Argument` (id, owner, title, text, created_at)
- `Claim` (id, argument_id, text, sub_claim_texts, evidence, note, recency, run_id)
- `Span` (id, argument_id, start, end, text_hash, status) with `SpanLink` (span_id, claim_id)
- `Run` (id, claim_id, prompt_version, plan_model, plan_effort, select_model, select_effort, queries[], created_at)
- `Work` (id, doi, openalex_id, title, authors[], year, venue, citations, is_oa, abstract, fetched_at)
- `RunCandidate` (run_id, candidate_key, work_id, selected, reason)
- `Bookmark` (id, owner, run_id, work_id, snapshot_json, notes, status, created_at)
- `WorkLink` (bookmark_id or claim_id, work_id) for R11

Bookmarks store `snapshot_json` so the reasoning chain survives later edits to claims or arguments.

## 5. Open decisions for the owner

1. **Model provider and key owner.** Which provider powers the hosted app, and whose API account pays? Recommended: the second user's own API account, with a spend cap.
2. **Flatten or keep the hierarchy.** Sub-claim context is in place. If it doesn't help on real arguments, flatten the claims and drop the tree from the UI.
3. **Cache policy for testing.** Keep the platform cache, or bypass it per call.
4. **Recency window.** Five years is a guess. Make it configurable per argument?
5. **Data retention.** How long are arguments and bookmarks kept?
6. **Login method.** Shared password, or email invite?

## 6. Suggested build order

1. Server skeleton with the three model stages and OpenAlex calls moved server-side. Keep the prompts from the prototype unchanged, and check the outputs match the prototype on the same inputs.
2. Access control and spend caps.
3. Bookmarks with full provenance (R6–R7) and the bookmark list (R8–R9).
4. Work store and cross-referencing (R11), then span links (R12).
5. Evaluation harness and test set (R15–R17), then tune models per stage.
6. Export (R10) and cost visibility (R18).

