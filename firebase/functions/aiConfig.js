/**
 * @fileoverview AI (OpenRouter) configuration for the Cloud Functions backend.
 *
 * This is the single source of truth for the prompt/model constants used by
 * the deployed function. It intentionally lives inside firebase/functions/
 * (rather than importing from ../../src/constants/Config.js) because
 * everything outside this directory is excluded from the Cloud Functions
 * deploy packaging root — that cross-package import never actually worked
 * once deployed (see #4).
 *
 * BACKEND: OpenRouter (https://openrouter.ai), not Gemini directly (see #14).
 * PairSorter's detection/pairing workload doesn't need a premium model and
 * shouldn't carry ongoing API cost, so this proxy calls a chain of
 * OpenRouter's FREE vision-capable models with automatic fallback: if the
 * primary model is rate-limited, errors, or returns something we can't parse
 * (even after one retry), the next model in the chain is tried.
 *
 * Chain re-verified 2026-07-26 against a real photo, live, per #14 (see
 * that issue and PR #17 for the full raw-output evidence table). The
 * free/vision landscape moves fast — re-verify before assuming this list
 * is still current, and re-verify quality, not just liveness: two of the
 * three original models turned out to be unusable for this task despite
 * both returning HTTP 200s:
 *   - nvidia/nemotron-nano-12b-v2-vl:free returned an empty `[]` on every
 *     test call even though it can describe the same image in prose —
 *     i.e. it fails specifically at the structured box_2d/JSON task, not
 *     at "seeing" the photo. DROPPED from the chain.
 *   - google/gemma-4-31b-it:free 429'd on every attempt (including after
 *     a 20s backoff) with an upstream "temporarily rate-limited" error
 *     from its Google AI Studio backend — not our account's rate limit.
 *     Kept, but demoted to last resort since it may recover.
 *   - nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free actually works,
 *     but does NOT follow the prompted `[ymin, xmin, ymax, xmax]`
 *     coordinate order — it emits `[xmin, ymin, xmax, ymax]` instead.
 *     Uncorrected, that X/Y swap is what caused #14's "badges land on
 *     empty floor" symptom (right general area, wrong axis mapping).
 *     Kept in the chain, but tagged with `coordOrder: "xyxy"` so
 *     responseParser.normalizeDetections() reorders its output back to
 *     canonical before anything downstream sees it (see COORD_ORDER in
 *     responseParser.js).
 *   - google/gemma-4-26b-a4b-it:free (not in the original chain) was
 *     tried as a replacement candidate and both (a) followed the
 *     documented coordinate order correctly and (b) localized all four
 *     socks accurately. Promoted to primary.
 *
 * Each entry's `coordOrder` documents the box_2d order that specific
 * model is known to emit; `responseParser.normalizeDetections()` uses it
 * to reorder into the canonical shape before returning. Models not known
 * to deviate should omit `coordOrder` (defaults to the documented/
 * prompted order) rather than guessing.
 *
 * All four are `:free` OpenRouter variants and share OpenRouter's free-tier
 * rate limit on a single API key: 20 requests/minute, and 50 requests/day
 * (1000/day once the account has ever purchased $10+ in credits). That
 * budget is shared across every model in the chain, not per-model.
 * See: https://openrouter.ai/docs/api-reference/limits
 *
 * Detection *localization* quality vs. the previous gemini-2.5-pro backend
 * is now spot-checked (see PR #17). *Pairing* quality (grouping two
 * same-pattern socks under one pair_N) is still weak across every model
 * tested — see the worked example added to API_INSTRUCTIONS below, which
 * is a prompt-quality mitigation, not a proven fix; keep gathering
 * real-photo evidence post-deploy.
 *
 * *Recall* (the model entirely omitting a visible sock, not just
 * mislocalizing one) is a separate failure mode, reported post-#18 on a
 * real multi-sock photo (see #14 comments, 2026-07-26): the coordinate/
 * pairing fixes hold, but the free primary model sometimes skips a sock
 * outright. API_INSTRUCTIONS below was restructured to a two-step
 * "enumerate first, then box each enumerated item" flow (rather than
 * asking the model to detect-and-box in one pass) to mitigate this — a
 * known VLM technique for raising recall on multi-instance counting
 * tasks. Live-evaluated against the primary model (3 runs old-prompt vs
 * 3 runs new-prompt, plus an 800px/1200px resize comparison and a
 * "do not omit any garment" wording variant) on a real 4-sock test
 * photo: all variants scored 4/4 recall with correct pairing on that
 * specific photo, i.e. the old prompt was already at ceiling there and
 * this pass could not reproduce the reported gap to demonstrate a lift.
 * The restructure is kept as a no-regression, directionally-correct
 * mitigation (matches the technique the earlier issue-thread comment
 * recommended trying first); it still needs re-evaluation against a photo that
 * actually reproduces the recall gap (e.g. the original "photo 2") once
 * one is captured as a fixture. See PR for the full results table.
 *
 * PAIRING-recall pass 2 (2026-07-26, #14, "photo 2" — an 11-sock scene —
 * finally captured as a fixture): live evidence showed 11/11 detection
 * recall but only 1 of 3 true pairs recovered (2 true pairs silently
 * labeled "single" on both members), and `possible_N` never used at all.
 * API_INSTRUCTIONS' PAIRING RULE was restructured into an explicit STEP 3
 * ("PAIRWISE MATCHING") that requires comparing every item against every
 * other item by pattern/color/texture (not shape, since folded/crumpled/
 * inside-out/differently-scaled socks can look like different shapes) and
 * encourages using `possible_N` liberally for uncertain matches rather
 * than defaulting to `single`. Live-evaluated (3 runs old vs. 3 runs new,
 * same primary model, same 800px fixture): **no measurable lift** — both
 * variants recovered the same 1 of 3 true pairs across all 3 runs each.
 * The extra pairwise-comparison instructions are kept anyway (directionally
 * correct, zero regression, same call/token shape), but they did not fix
 * the actual reported gap.
 *
 * Per the pass's own instructions, one structural variation was then
 * tried: TWO-TURN pairing (`DETECTION_ONLY_INSTRUCTIONS` for a first call
 * that only enumerates+boxes+describes each item, then
 * `buildPairingInstructions()` for a second call that is fed those
 * descriptions back and asked to do ONLY the pairwise-matching step,
 * against the same image). One live run recovered 2 of 3 true pairs
 * (the previously-missed white/red-dot pair; the grey-polka-dot pair was
 * still missed) — a real signal, but a single run is thin evidence given
 * the ≤10-call budget for this pass, and it costs 2x OpenRouter calls per
 * analyze request against the shared 20/min-50/day free-tier budget for
 * the whole MODEL_CHAIN. It is wired in below as an opt-in path
 * (`TWO_TURN_PAIRING_ENABLED`, default `false`) rather than the default
 * behavior, pending more runs / a harder fixture to confirm the lift is
 * real and not noise, and pending a call on whether the 2x cost is worth
 * it. See the PR for the full pairs-recovered table.
 *
 * EMBEDDING-SIMILARITY PAIRING (#14 Phase 1, Option-B ADR): both prompt
 * restructures above and the two-turn structural variation all failed to
 * fix pairing recall — two independent passes on the same model class not
 * moving the needle was Otto's signal that this is an architectural
 * problem (LLM reasoning over pose/fold-invariant pattern matching), not a
 * prompting one. Astrid's CONCUR-WITH-CONDITIONS gated Phase 1 kickoff on
 * an offline embedding spike clearing the same bar the VLM approaches
 * failed on; that spike (see #14 "Offline embedding-similarity pairing
 * spike" comment) GATE-PASSED with ResNet18 (penultimate 512-d, IN1k),
 * background-suppressed crops, cosine threshold 0.50-0.75 — recovering
 * all 3 true pairs including the exact two the VLM missed in every run,
 * with zero false merges.
 *
 * This flag wires that result in as an opt-in path: when enabled, the VLM
 * chain is asked for DETECTION ONLY (DETECTION_ONLY_INSTRUCTIONS, same
 * prompt the two-turn flow's turn 1 already uses) and pairing is done
 * entirely server-side (crop -> background-suppress -> ONNX-embed ->
 * cosine -> greedy mutual-best-match -> pair_N/possible_N/single),
 * REPLACING the VLM's own pairing judgment. See embeddingPairing.js /
 * embeddingModel.js / embeddingOrchestrator.js. Deterministic and fully
 * unit-testable, unlike the LLM-sampling-variant approaches above — the
 * whole point per Otto's ADR.
 *
 * Default FALSE. See EMBEDDING_PAIR_THRESHOLD / EMBEDDING_POSSIBLE_
 * THRESHOLD below for the calibration caveat: this is real evidence, not
 * a hypothesis, but it's evidence from two fixtures. The enable-plan (see
 * PR body) requires more fixtures/real corrected data before flipping
 * this default — flipping it is intended to be a flag flip + deploy once
 * that bar is cleared, not a code change.
 */

const {COORD_ORDER} = require("./responseParser");

const MODEL_CHAIN = [
  {id: "google/gemma-4-26b-a4b-it:free"},
  {
    id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    coordOrder: COORD_ORDER.XMIN_YMIN_XMAX_YMAX,
  },
  {id: "google/gemma-4-31b-it:free"},
];

const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

const API_INSTRUCTIONS = `
    You are a precise computer vision assistant.
    TASK: Detect every individual item or garment that usually comes in a pair
      (e.g., slippers, shoes, earrings, socks, boxes).

    Work in three steps. Do this silently — do not output the enumeration
    or comparisons themselves, only the final JSON array described under
    OUTPUT FORMAT below.

    STEP 1 — ENUMERATE FIRST (do this before drawing any boxes):
    Look at the ENTIRE image and count every distinct sock/garment you can
    see, one by one, including ones that are:
      - partially visible, cut off by the frame edge, or partially hidden
        behind another item (still count it — do not skip it),
      - folded, rolled, or balled-up (still one distinct item),
      - stacked, touching, or overlapping another item (each one is still
        its own item — never merge two touching items into a single count).
    You are extremely attentive to details such as colors, patterns and
    texture, and you use those details to tell adjacent/overlapping items
    apart rather than lumping them together. Omitting an item you can see
    any part of is an error — if you can see even a corner or edge of a
    garment, it must be counted.

    STEP 2 — THEN BOX EACH ENUMERATED ITEM:
    For every item you enumerated in Step 1, emit exactly ONE box_2d entry —
    no more, no fewer. The number of entries in your final output MUST equal
    the number of items you counted in Step 1: do not drop an enumerated item
    from the output, and do not add a box for anything you did not enumerate.
    Draw each box tight to that item's visible edges (minimizing empty space
    inside the box), even when the item is only partially visible.

    STEP 3 — PAIRWISE MATCHING (do this explicitly, after Step 2 — this is
    the step most often skipped or done sloppily, and it is the single
    biggest source of missed pairs):
    Take the full list of items you just enumerated and boxed. Compare EVERY
    item against EVERY OTHER item, one pair of items at a time (item 1 vs
    item 2, item 1 vs item 3, ..., item 2 vs item 3, and so on) — do not
    just eyeball the whole pile once and guess. For each comparison, judge
    by PATTERN, COLOR, and TEXTURE (stripes vs stripes, polka-dots vs
    polka-dots, ribbed knit vs ribbed knit, same shade of grey, etc.) — NOT
    by shape, size-on-the-page, or orientation. Socks and similar garments
    are routinely photographed folded, balled up, crumpled, twisted,
    inside-out, or simply lying at different angles, so two items of an
    identical pair can look like different shapes or different sizes in the
    image; a confident pattern/color/texture match overrides an apparent
    shape or size mismatch. Conversely, do not match two items just because
    they happen to be a similar generic color (e.g. "both bluish") if their
    pattern or texture actually differs (e.g. striped vs. solid, fine
    ribbing vs. smooth) — that is a false pair.
    Classify every item using this comparison:
      - HIGH-CONFIDENCE MATCH — you are confident the pattern, color, and
        texture line up with exactly one other item (even if that other
        item is folded/rolled/angled differently): give BOTH items the SAME
        "pair_N" number.
      - PLAUSIBLE BUT UNCERTAIN MATCH — two items look like they could well
        be the same pattern/color/texture, but something (a fold hiding
        part of the pattern, a color that looks close but isn't fully
        confirmed, an odd angle) keeps you from being fully confident: give
        BOTH items the SAME "possible_N" number rather than guessing
        "single" for either. Prefer "possible_N" liberally — it is much
        better to flag an uncertain match than to silently drop a real pair
        by mislabeling it "single". Only fall back to "single" when you
        have genuinely compared the item against every other item and found
        no plausible match at all.
      - NO MATCH ANYWHERE — after comparing against every other item, none
        is even a plausible match: label it "single".
    Every "pair_N" or "possible_N" number must be shared by exactly two
    items (never assign the same item two different numbers, and never give
    a matching partner "single" while its match gets a number).
    Worked example: a photo has one grey sock, one white sock, one folded
    blue-striped sock, and one crumpled blue-striped sock lying at a
    different angle so it looks like a different shape. Correct output has
    the grey sock as "single", the white sock as "single", and BOTH
    blue-striped socks as "pair_1" (same number, two separate boxes) —
    their differing fold/shape/angle does not matter because the stripe
    pattern and color match. It is WRONG to label the two blue-striped
    socks "pair_1" and "pair_2" (that says they are two different, unmatched
    pairs, not partners of the same pair), WRONG to label either of them
    "single" just because they look differently shaped, and WRONG to pair
    the grey sock with the white sock just because both are solid-colored
    (their colors don't match).

    COORDINATE FORMAT (read carefully — this is commonly gotten wrong):
    "box_2d" is exactly [ymin, xmin, ymax, xmax] — Y-axis (row/vertical)
    values FIRST, then X-axis (column/horizontal) values, each normalized to
    a 0-1000 scale where (0,0) is the TOP-LEFT corner of the image. This is
    NOT the more common [xmin, ymin, xmax, ymax] "corners" order — do not
    default to that.
    Worked example: an item whose visible pixels span from 20% to 40% of the
    image's WIDTH (left-right) and from 60% to 90% of the image's HEIGHT
    (top-bottom) has box_2d [600, 200, 900, 400] — because ymin=600 and
    ymax=900 (the height/vertical span) come first, before xmin=200 and
    xmax=400 (the width/horizontal span).

    OUTPUT FORMAT — return ONLY this, nothing else (no enumeration, no
    markdown, no commentary):
    [{ "box_2d": [ymin, xmin, ymax, xmax], "label": "string" }]
    Labels MUST be: "pair_N", "possible_N", or "single".
    Return ONLY the JSON array, with no markdown fences or commentary.
    Return [] if none found.
  `.trim();

// Structural variation from #14 pairing-recall pass 2 (see the
// fileoverview note above): split detection and pairing into two separate
// model calls instead of one. Defaults OFF — see fileoverview for the
// single-run evidence and the 2x-call-cost tradeoff this flag gates.
const TWO_TURN_PAIRING_ENABLED = false;

// Turn 1 of the two-turn flow: enumerate + box ONLY, no pairing judgment.
// Each item also gets a short free-text "desc" (color/pattern/texture) so
// turn 2 can refer back to it without re-detecting anything.
const DETECTION_ONLY_INSTRUCTIONS = `
    You are a precise computer vision assistant.
    TASK: Detect every individual item or garment that usually comes in a
    pair (e.g., slippers, shoes, earrings, socks, boxes).

    Work silently — do not output your reasoning, only the final JSON array.

    ENUMERATE FIRST (do this before drawing any boxes):
    Look at the ENTIRE image and count every distinct sock/garment you can
    see, one by one, including ones that are partially visible, cut off by
    the frame edge, partially hidden behind another item, folded, rolled,
    or balled-up, or stacked/touching/overlapping another item (each is
    still its own item — never merge two touching items into one count).
    Omitting an item you can see any part of is an error.

    THEN BOX EACH ENUMERATED ITEM:
    For every item you enumerated, emit exactly ONE box_2d entry, drawn
    tight to that item's visible edges, plus a short "desc" string (under
    8 words) describing its color, pattern, and texture in enough detail
    that it could later be matched against other items purely from this
    description (e.g. "grey with small white polka dots", "white with red
    dachshund print", "navy/light-blue horizontal stripes").

    COORDINATE FORMAT: "box_2d" is exactly [ymin, xmin, ymax, xmax], each
    normalized to a 0-1000 scale where (0,0) is the TOP-LEFT corner of the
    image (Y values first, then X values) — NOT the more common
    [xmin, ymin, xmax, ymax] "corners" order.

    OUTPUT FORMAT — return ONLY this, nothing else:
    [{ "box_2d": [ymin, xmin, ymax, xmax], "desc": "string" }]
    Return [] if none found.
  `.trim();

// Turn 2 of the two-turn flow: given the image again plus turn 1's items
// (index + desc), do ONLY the pairwise-matching step and return labels in
// the same order. `items` is the array normalizeDetectionItems() returned
// from turn 1 (each `{box_2d, desc}`); only `desc` is sent back to the
// model — box_2d is irrelevant to a pattern/color/texture judgment and
// only adds prompt size.
/**
 * Builds the turn-2 (pairing-only) prompt for the two-turn flow.
 * @param {Array<{desc: string}>} items Turn-1 detection items, in order.
 * @return {string} The pairing-only instructions, items embedded as JSON.
 */
const buildPairingInstructions = (items) => `
    You are a precise computer vision assistant. You are given a photo and
    a JSON list of items already detected in it (with index and a short
    description each). Your ONLY job now is PAIRWISE MATCHING — do not
    add, remove, or re-describe items.

    DETECTED_ITEMS (index refers to array position, 0-based):
    ${JSON.stringify(items.map((item, index) => ({index, desc: item.desc})))}

    Compare EVERY item against EVERY OTHER item, one pair at a time. For
    each comparison, judge by PATTERN, COLOR, and TEXTURE visible in the
    photo (use the image, not just the short "desc" text, which may be
    imprecise) — NOT by shape, size-on-the-page, or orientation. Socks and
    similar garments are routinely photographed folded, balled up,
    crumpled, twisted, inside-out, or at different angles, so two items of
    an identical pair can look like different shapes or sizes; a confident
    pattern/color/texture match overrides an apparent shape or size
    mismatch.

    Classify every item:
      - HIGH-CONFIDENCE MATCH with exactly one other item: give BOTH the
        SAME "pair_N" number.
      - PLAUSIBLE BUT UNCERTAIN MATCH: give BOTH the SAME "possible_N"
        number rather than guessing "single". Prefer "possible_N" liberally
        — it is much better to flag an uncertain match than to silently
        drop a real pair by mislabeling it "single".
      - NO MATCH ANYWHERE: "single".
    Every "pair_N"/"possible_N" number must be shared by exactly two items.

    OUTPUT FORMAT — return ONLY a JSON array, one entry per input item, in
    the SAME ORDER as DETECTED_ITEMS, nothing else:
    [{ "index": 0, "label": "string" }]
    Labels MUST be: "pair_N", "possible_N", or "single".
  `.trim();

// #14 Phase 1 / Option-B ADR: when true, analyzeSocks asks the VLM chain
// for DETECTION ONLY and does pairing entirely server-side via embedding
// similarity (see the fileoverview note above and embeddingOrchestrator.js
// for the wiring). Default FALSE — see EMBEDDING_PAIR_THRESHOLD /
// EMBEDDING_POSSIBLE_THRESHOLD's calibration caveat. Flipping this to true
// is intended to be a flag flip + deploy, not a code change, once the
// enable-plan's validation criteria (PR body) are met.
const EMBEDDING_PAIRING_ENABLED = false;

// Cosine-similarity thresholds for the embedding-pairing path (ResNet18
// penultimate-layer, IN1k, background-suppressed crops — see
// embeddingPairing.js / embeddingModel.js).
//
// CALIBRATION CAVEAT (do not treat as production-locked): derived from
// the offline spike's ONE fixture with three true pairs (the 11-sock
// photo) plus one trivial fixture (4-sock, solved by every threshold in
// the swept range) — see #14 "Offline embedding-similarity pairing spike"
// and this PR's fixture-eval results. The 0.50-0.75 window cleared the
// gate (3/3 true pairs recovered, 0 false merges) on that one fixture.
// Two fixtures is enough to demonstrate the approach works on the
// specific failure mode that motivated it (Astrid's own framing) — it is
// NOT enough to prove these exact numbers generalize to same-color-family
// singles, folded/occluded socks, or different lighting/floors not yet
// represented in the fixture set. MORE FIXTURES ARE NEEDED, ideally from
// real corrected sock_feedback data (blocked on the pixel-persistence
// change Otto flagged and Astrid gated on privacy grounds — separate,
// Leila-reviewed work), before this default flips to true.
//
// Chosen conservatively within the observed-safe window rather than at
// its edges: PAIR_THRESHOLD near the top of the range that still showed
// 0 false merges (0.75), POSSIBLE_THRESHOLD at the bottom of the same
// window (0.50) as the uncertain-but-plausible floor, matching the VLM's
// own possible_N semantics (better to flag uncertainty than silently
// mislabel "single").
const EMBEDDING_PAIR_THRESHOLD = 0.65;
const EMBEDDING_POSSIBLE_THRESHOLD = 0.50;

// OPENROUTER_API_KEY is provided at runtime via Firebase Secret Manager
// (see the `secrets: ["OPENROUTER_API_KEY"]` option on the analyzeSocks
// function). It replaces the old GEMINI_API_KEY secret.
const buildOpenRouterHeaders = () => ({
  "Content-Type": "application/json",
  "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
  // Optional but recommended by OpenRouter for free-tier traffic shaping.
  "HTTP-Referer": process.env.PAIRSORTER_REFERER || "https://pairsorter.example",
  "X-Title": "PairSorter",
});

module.exports = {
  MODEL_CHAIN,
  OPENROUTER_ENDPOINT,
  API_INSTRUCTIONS,
  buildOpenRouterHeaders,
  TWO_TURN_PAIRING_ENABLED,
  DETECTION_ONLY_INSTRUCTIONS,
  buildPairingInstructions,
  EMBEDDING_PAIRING_ENABLED,
  EMBEDDING_PAIR_THRESHOLD,
  EMBEDDING_POSSIBLE_THRESHOLD,
};
