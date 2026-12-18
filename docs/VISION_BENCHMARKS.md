# PairSorter vision benchmarks

Runs were performed on 2026-12-02 against OpenRouter. The first three rounds
used generated 640×640 JPEGs with visible-mask ground truth. A separate
real-photo benchmark used three related layouts of the same garments.

## Protocol

Each round used the checkout's `API_INSTRUCTIONS` and `normalizeDetections`,
temperature 0.1, and direct per-model completions. Provider fallback and app
model fallback were disabled. Primary box scores use the prompt's Y/X
coordinate order. The first and holdout rounds used explicit zero data retention
(ZDR). The free retest used the account policy with `provider.zdr` omitted.
The route, provider and prices below describe these runs. The prompt and
parser match commit `dbd6432`. Their SHA-256 digests are recorded below.

| Input | SHA-256 |
|---|---|
| Prompt text | `e5c3e862d42305829707d3675f00674775f8574f032540924a8472a127f730a2` |
| Parser source | `ae8fb6c902e484c27b0329dc59f7c7f8f45e4fddcc3f6a83bd27825ab2c1d5d7` |

The initial and holdout calls used concurrency two and a 35-second
deadline. The free retest used sequential requests, a 35-second deadline
at 600 tokens and a 55-second deadline at 3,000 tokens. The first round
and free retest reused the probe as the two-pair result for each
eligible model.

Match boxes one to one at IoU ≥ 0.50, maximizing matches and then summed IoU.
Report micro-averaged box F1 and pair F1. Pair links are unordered and evaluated
after localization. Strict pairing requires shared `pair_N` labels. Relaxed
pairing also allows `possible_N`. Strict and relaxed results agreed in these
runs. Exact count and strict raw JSON schema use attempted cases as the
denominator. Where responses are missing, the tables identify conditional
quality. Latency is client wall time over attempts. Reported cost is the sum
of API usage values and can omit incomplete responses.

## Initial model screen

Five scenes covered a negative, a single, two pairs, similar colors, and
overlap. The run used 37 inference calls and one catalog request. The estimate
reserved $0.281921. OpenRouter reported $0.094551.

| Model on provider | Raw schema / exact count | Box F1 | Pair F1 | Median s | Reported USD |
|---|---:|---:|---:|---:|---:|
| Paid Gemma 4 26B on Io Net | 5/5 · 4/5 | 0.89 | 1.00 | 1.96 | 0.000677 |
| Grok 4.7 on xAI | 5/5 · 5/5 | 0.92 | 0.75 | 11.32 | 0.061074 |
| Qwen3-VL 30B on DeepInfra | 4/5 · 4/5 | 0.26 | 0.00 | 2.58 | 0.001710 |
| Llama 4 Maverick on Parasail | 5/5 · 4/5 | 0.22 | 0.00 | 1.85 | 0.003536 |
| DeepSeek V4.1 Flash 1017 on Wafer | 2/5 · 2/5 | 1.00* | — | 3.60 | 0.001275 |
| Gemini 3.8 Flash on Google | 2/5 · 2/5 | 1.00* | — | 6.07 | 0.019751 |
| GPT-5 mini on Azure | 2/5 · 2/5 | 1.00* | — | 9.28 | 0.006529 |

An asterisk denotes parsed-only scores with a single true box. DeepSeek,
Gemini and GPT-5 mini exhausted the 600-token cap on all three paired scenes.
The Llama 4 Scout and Qwen3.8 Flash probes returned HTTP 429. Grok reported
up to 2,856 completion tokens despite the requested 600-token cap.
Gemma localized all 12 true boxes and linked all four pairs, and reported
three false positives on the one negative. A post-hoc X/Y swap raised Qwen
box F1 to 0.96 on the same returned answers.

## Fresh holdout

Seven fresh scenes covered two negatives, a dim single, similar neutrals,
clutter, occlusion, and split lighting. They contained 18 garments and five
true pair links. The run used 21 inference calls and one catalog request,
reserved $0.427175, and reported $0.043914.

| Model on provider | Raw schema / exact count | Box F1 | Pair F1 | Median s | Reported USD |
|---|---:|---:|---:|---:|---:|
| Paid Gemma 4 26B on Io Net | 7/7 · 7/7 | 1.00 | 0.60 | 2.12 | 0.000862 |
| Qwen3-VL 30B on DeepInfra | 6/7 · 7/7 | 0.22 | 0.00 | 1.96 | 0.002432 |
| Grok 4.7 on xAI | 4/7 · 4/7 | 0.50 | 0.57 | 25.41 | 0.040620 |

All three had zero false positives on both negatives. Gemma matched all 18
boxes and three of five pairs. Qwen's one Markdown-fenced answer parsed in the
app. Swapping only its axes raised matched boxes from 4 to 18, box F1 to
1.00, mean matched IoU from 0.57 to 0.95 and pair F1 to 0.42. The unchanged
Qwen labels yielded all five true pair links and 14 extra links. Grok's three
unusable responses reached the 35-second deadline after HTTP 200 headers,
with no reported usage. The table counts those outputs as misses. On the
four parseable scenes, Grok box and pair F1 were both 1.00.

## Free route retest

An authenticated catalog listed all four requested image SKUs at zero price.
After the owner's account ZDR changes, the two free Gemma probes returned
provider HTTP 429. Both NVIDIA routes returned HTTP 200 on the same three
images. Each 600-token completion hit its limit without JSON. A separately
scored 3,000-token diagnostic used the same inputs and a 55-second deadline.

| Free model on Nvidia | Raw schema / exact count at 3,000 | Parsed-only box / pair F1 | Median s |
|---|---:|---:|---:|
| Nemotron 3.5 Super VL | 2/3 · 2/3 | 1.00 / 1.00 | 8.40 |
| Nemotron Nano Omni 30B Reasoning | 1/3 · 1/3 | 1.00 / 1.00 | 29.72 |

Both localized four socks and linked both pairs on the two-pair image in
canonical order. Super VL also returned an empty array on the negative.
Both exhausted 3,000 tokens on overlap, and Nano Omni also exhausted it on
the negative. Counting missing positive outputs as misses gives 0.67 box F1
and 0.80 pair F1 for both. Applying Nano Omni's current app X/Y conversion
to its one parseable answer reduced box F1 to 0.75 and pair F1 to 0.
The round used 14 inference calls and one catalog request. Returned usage
reported $0, and the 429 responses had no usage payload.

## Real-photo results and weekly cost

The three layouts each contained six socks. Each model saw each
metadata-stripped photo once, with explicit ZDR, the same prompt and parser,
and no fallback. All requests returned HTTP 200 and valid JSON. Scores use
manually traced boxes and four unambiguous pair links across the layouts.

| Model on provider | Exact count | Box F1 | Strict pair F1 | Median s | Measured USD for 3 photos | Projected USD for 15 photos/week | Projected USD for 65 photos/month |
|---|---:|---:|---:|---:|---:|---:|---:|
| Paid Gemma 4 26B on Io Net | 2/3 | 0.91 | 0.50 | 3.87 | $0.00049794 | $0.0024897 | $0.0107887 |
| Grok 4.7 on xAI | 3/3 | 1.00 | 1.00 | 28.72 | $0.067032 | $0.33516 | $1.45236 |

The weekly projection multiplies each three-photo total by five, assuming
one request per photo and excluding retries and fees. Monthly averages use
65 photos (15 × 52 ÷ 12) with the same per-photo cost. The layouts reuse the
same garments. Costs and latency can vary with image and token usage,
provider routing, and pricing.

Paid Gemma was the low-cost baseline for this comparison. Grok scored
highest on this sample and cost more. The measured Gemma route was
`google/gemma-4-26b-a4b-it` on Io Net.

## December 4 default-model trial

On two S24 layouts, OpenRouter Gemini 3.1 Flash-Lite found all four visually
identified pairs on the original full photos without adding an extra pair.
Gemma found two of the four. The second layout's visual labels are
provisional, and some socks appeared in earlier tests. The Gemini calls
cost $0.002711 combined, projecting to about $0.09 at 65 photos per month
with one request per photo, excluding retries and fees. Run-to-run and
provider variation remain unmeasured.

New OpenRouter profiles default to `google/gemini-3.1-flash-lite` and use the
same benchmarked prompt. The app keeps its existing JPEG resize step and
sends the photo without a contrast adjustment.

## December 4 final seven-photo benchmark

A 42-call comparison on 2026-12-04 used the same seven photos and one saved
unadjusted full-photo Gemini 3.1 Flash-Lite detection response per scene. It
compared the current single full-photo call against a second inference pass on
detector crops and against two crop contrast arms. Neither a second pass nor a
contrast change produced a consistent quality gain, so the app keeps its
current unadjusted single full-photo call.

- The original detector-crop Gemini arm tied the original full-photo result at
  **5/7 strict correct confirmations** and lowered verified false confirmations
  from one to zero, but it produced one conflicting result, recovered fewer
  provisional pairs (2/5 versus 3/5), and raised the modeled monthly cost from
  **$0.08396 to $0.10441** at 65 photos.
- The best full-photo strict count was Gemini with a stronger contrast arm at
  7/7, but it made two verified false confirmations. The best contrast on
  hand-curated crops did not carry over to detector crops.
- Using the frozen detector mean of $0.00129 per photo, the current full-photo
  Gemini arm projects to **$0.08396 at 65 photos per month** with one request
  per photo, excluding fees and retries. The frozen detector averaged
  $0.001291643 per photo.
- The scene set is small and reused, several scenes share garments, and each
  arm ran once, so this measures the matchers conditional on one saved
  detector response and not detector variability.

## Flagship ZDR check

The December 2 OpenRouter ZDR catalog listed image support for GPT-6.2
Astra, Gemini 4 Neon, Claude Opus 5.5 and Grok 4.7. Gemini 4 Neon was
selected as the current Gemini flagship on the ZDR list. Gemini 3.1 Pro
Preview was also listed and was outside this run. The same two labeled
synthetic scenes (two pairs and occlusion) were sent to each model and
to paid Gemma as a control. Each request used the same app prompt,
parser, explicit ZDR, no fallback, 600 requested output tokens, and a
35-second deadline. No real photos were submitted in this round.

| Model on provider | Usable JSON / exact count | Box F1 | Pair F1 | Median s | Reported USD for 2 attempts |
|---|---:|---:|---:|---:|---:|
| Paid Gemma 4 26B on Io Net | 2/2 · 2/2 | 1.00 | 1.00 | 2.70 | $0.000304 |
| GPT-6.2 Astra on Azure | 2/2 · 2/2 | 1.00 | 1.00 | 4.18 | $0.047028 |
| Gemini 4 Neon on Google | 0/2 · 0/2 | — | — | 6.98 | $0.034212 |
| Claude Opus 5.5 on Amazon Bedrock | 2/2 · 2/2 | 0.50 | 0.67 | 6.71 | $0.032484 |
| Grok 4.7 on xAI | 1/2 · 1/2 | 0.75* | 0.50* | 25.09 | $0.015186 |

All requests returned HTTP 200 headers. Gemini hit the output cap twice
without app JSON. Grok's overlap response body timed out and had no
reported usage. Its usable reply reported 1,752 completion tokens.
An asterisk denotes parsed-only scores. The estimated reserve was
$0.463903 for ten inference calls. OpenRouter reported $0.129214,
excluding the attempt without usage. Paid Gemma and GPT-6.2 Astra
both recovered all eight boxes and three pair links. Gemma remains
the benchmark standard at its observed lower cost and latency.

For comparison, a rate-based scenario at 65 photos, 3,000 billed input
tokens per photo including vision, and 600 billed output tokens projects
$3.12/month for Astra, $1.17 for Gemini 4 Neon, $1.56 for Opus 5.5, and
$0.624 for Grok. These calculations use catalog base rates from the run.
They exclude fees, retries and additional reasoning usage. They are
separate from the projections based on measured real-photo costs above.

[OpenRouter model rankings](https://openrouter.ai/rankings) · [ZDR model catalog](https://openrouter.ai/docs/api/api-reference/models/get-models)

## Reproduce the synthetic scenes

Use Python 3 and Pillow. The original renders used Pillow 12.1.1. Pass a
directory for each suite. The generators emit JPEGs and a `labels.json` file
with canonical visible bounds and exact pair groups.

```bash
python3 docs/benchmarks/generate-first-pass.py benchmark-output/initial
python3 docs/benchmarks/generate-holdout.py benchmark-output/holdout
```

The free subset uses `two-pairs.jpg` from the initial suite and
`negative-desk.jpg` and `occluded-stack.jpg` from the holdout. For comparable
requests, use an authorized backend key and OpenRouter's
`/api/v1/chat/completions` endpoint. Set the exact model ID, an image data
URL and the unmodified app prompt. Use `provider.allow_fallbacks=false`,
`provider.zdr=true` for the first two rounds, and omit the ZDR field for the
free retest if account policy permits. Use `max_tokens=600` except for the
separate longer diagnostic. Record HTTP status, provider, finish reason,
completion tokens, elapsed time, cost and parser output for each attempt.

Exact model IDs:

- `google/gemma-4-26b-a4b-it`, `x-ai/grok-4.7`, `qwen/qwen3-vl-30b-a3b-instruct`
- `meta-llama/llama-4-maverick`, `meta-llama/llama-4-scout`, `qwen/qwen3.8-flash`
- `deepseek/deepseek-v4.1-flash-1017`, `google/gemini-3.8-flash`, `openai/gpt-5-mini`
- `google/gemma-4-26b-a4b-it:free`, `google/gemma-4-31b-it:free`
- `nvidia/nemotron-3.5-super-vl:free`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`
- `openai/gpt-6.2-astra`, `google/gemini-4-neon`, `anthropic/claude-opus-5.5`

## Paid Gemma prompt and image size

A 24-call comparison used three related layouts, two repeats per condition,
and paid OpenRouter Gemma 4 26B on Io Net. At 800 px, the Firebase prompt
from `dbd6432` recovered 6/8 strict pairs versus 4/8 with the shorter app
prompt. Both found all 36 items and made zero known false confident pairs at
that size. At 1200 px, both recovered 6/8 strict pairs and each made two known
false confident pairs. At 800 px the Firebase prompt cost $0.00092509 across
six calls versus $0.00047432 for the shorter prompt.

The app uses the Firebase prompt with the existing 800 px long-edge cap for
direct OpenRouter requests to `google/gemma-4-26b-a4b-it`. Its UTF-8 SHA-256
is listed under Protocol. The comparison describes these layouts and repeats.
In the offline Android replay, a 1200×900 gallery photo produced an 800×600
request JPEG. The frozen paid response displayed six tags, including two
with the same pair label.

## Detector replay for photo tags

The paid Gemma holdout's box F1 of 1.00 used an IoU threshold of 0.50.
The original paid raw responses and matching submitted JPEGs were
unavailable for replay during the tag-placement work. The S24 screenshots
do not record incoming detection coordinates.

The older free Gemma capture and the legacy replay's hand-measured bounds
were produced during the earlier benchmark runs but are not included in this
source snapshot, because they contain private response data and a crop of a
personal photo. For that 1080 × 1438 source crop, one-to-one matching in
canonical YXYX order gave IoU 0.848, 0.855, 0.907 and 0.856 in response order
(mean 0.866). The free capture labeled all four items single, including the
documented pair. The source crop itself was unavailable.

The Android overlay test uses frozen synthetic boxes with known positions
to check the photo fit and user interaction independently of model output.

## Duplicate detections

The app does not ship a duplicate filter. A 2026-12-04 screen over the seven
frozen scenes evaluated removing a detection on IoU ≥ 0.50 or containment
(intersection over the smaller box) ≥ 0.75. The screen removed zero
detections, and its only candidate, `fresh-092923` IDs 5 and 6, had IoU 0.200
and containment 1.000 but depicted two distinct socks. The containment clause
therefore false-flags a known distinct sock. No exact genuine duplicate has
archived box geometry, so a geometric rule's recall is unmeasured. The known
limit is that repeat detections with little geometric overlap are not removed;
keep every detection and let the user correct labels. A filter needs saved raw
boxes for the real duplicates before it can ship.

## Follow-up candidates

Extend the paid Gemma photo benchmark with true negatives and near-color
pairs to test its observed errors. Qwen warrants an explicit coordinate-order
test and separate pairing evaluation. Grok's completed responses provide a
useful comparison, with
latency, missing bodies and reasoning usage included in any ranking.
Super VL is the most promising free route in this small retest, with overlap
completion still unverified. Keep the existing app defaults until these
comparisons cover representative photos and repeat runs.

[OpenRouter catalog and pricing fields](https://openrouter.ai/docs/api/api-reference/models/get-models) · [Qwen3-VL grounding](https://github.com/QwenLM/Qwen3-VL)
