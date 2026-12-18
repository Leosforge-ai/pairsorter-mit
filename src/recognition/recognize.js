import { OPENROUTER_DEFAULT_MODEL, validateProfile } from './providers';

const PROMPT = `Detect and group matching socks, footwear, gloves, or other paired garments.
Count every visible item separately, including overlapping or partially visible items.
Give each item one tight box around its visible pixels. Compare pattern, color,
and texture before matching. Use the same pair_N label for exactly two confident
matches, possible_N for two uncertain matches, or single for an unmatched item.
Return only a JSON array like [{"box_2d":[100,200,300,400],"label":"pair_1"}].
Coordinates are [ymin,xmin,ymax,xmax] on a 0–1000 scale. Use [] only when no
target item is visible. Do not output commentary or Markdown.`;

const BENCHMARKED_PROMPT = `You are a precise computer vision assistant.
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
    Return [] if none found.`;

const JPEG = 'image/jpeg';
const MAX_OUTPUT = 2048;
const invalidResponse = () => new RecognitionError('format', 'The provider did not return valid detections.');
const incomplete = () => new RecognitionError('incomplete', 'The model stopped before returning a complete result. Check the model settings or choose another model.');

export class RecognitionError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function statusError(status) {
  if (status === 401 || status === 403) {
    return new RecognitionError('auth', 'Access denied. Check your key or proxy token and its permissions.');
  }
  if (status === 402) return new RecognitionError('billing', 'The provider requires credits or a billing change.');
  if (status === 404) return new RecognitionError('route', 'The endpoint or selected model route is unavailable.');
  if (status === 429) return new RecognitionError('rate', 'The provider is rate-limited. Try again later.');
  return new RecognitionError('provider', 'The provider could not process the photo. Check your model and endpoint.');
}

export function parseDetections(value, swapAxes = false) {
  let detections = value;
  if (typeof value === 'string') {
    const text = value.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
    try {
      detections = JSON.parse(text);
    } catch {
      throw invalidResponse();
    }
  }
  if (!Array.isArray(detections) || detections.length > 100) throw invalidResponse();
  return detections.map((detection) => {
    const box = detection?.box_2d;
    const label = detection?.label;
    if (!Array.isArray(box) || box.length !== 4 ||
      !box.every((n) => Number.isFinite(n) && n >= 0 && n <= 1000) ||
      box[0] >= box[2] || box[1] >= box[3] ||
      typeof label !== 'string' || !/^(single|(?:pair|possible)_[1-9]\d{0,3})$/.test(label)) {
      throw invalidResponse();
    }
    return { box_2d: swapAxes ? [box[1], box[0], box[3], box[2]] : box, label };
  });
}

const bearer = (credential) => ({ Authorization: `Bearer ${credential}` });

const adapters = {
  openrouter: {
    request: ({ model, credential }, imageBase64) => ({
      url: 'https://openrouter.ai/api/v1/chat/completions',
      headers: bearer(credential),
      body: {
        model, max_tokens: MAX_OUTPUT, provider: { allow_fallbacks: false },
        messages: [{ role: 'user', content: [
          { type: 'text', text: [OPENROUTER_DEFAULT_MODEL, 'google/gemma-4-26b-a4b-it'].includes(model) ? BENCHMARKED_PROMPT : PROMPT },
          { type: 'image_url', image_url: { url: `data:${JPEG};base64,${imageBase64}` } },
        ] }],
      },
    }),
    result: (data) => {
      const choice = data.choices?.[0];
      if (choice?.error) throw statusError(choice.error.code);
      if (choice?.finish_reason && choice.finish_reason !== 'stop') throw incomplete();
      return choice?.message?.content;
    },
  },
  openai: {
    request: ({ model, credential }, imageBase64) => ({
      url: 'https://api.openai.com/v1/responses',
      headers: bearer(credential),
      body: {
        model, store: false, max_output_tokens: MAX_OUTPUT,
        input: [{ role: 'user', content: [
          { type: 'input_text', text: PROMPT },
          { type: 'input_image', image_url: `data:${JPEG};base64,${imageBase64}`, detail: 'auto' },
        ] }],
      },
    }),
    result: (data) => {
      if (data.status !== 'completed') throw incomplete();
      const parts = data.output?.filter((item) => item.type === 'message')
        .flatMap((item) => item.content);
      if (parts?.some((part) => part?.type === 'refusal')) throw incomplete();
      return parts?.filter((part) => part?.type === 'output_text').map((part) => part.text).join('');
    },
  },
  gemini: {
    request: ({ model, credential }, imageBase64) => ({
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`,
      headers: { 'x-goog-api-key': credential },
      body: {
        contents: [{ parts: [{ text: PROMPT }, { inlineData: { mimeType: JPEG, data: imageBase64 } }] }],
        generationConfig: { maxOutputTokens: MAX_OUTPUT, responseMimeType: 'application/json' },
      },
    }),
    result: (data) => {
      const candidate = data.candidates?.[0];
      if (data.promptFeedback?.blockReason || candidate?.finishReason && candidate.finishReason !== 'STOP') {
        throw incomplete();
      }
      return candidate?.content?.parts?.filter((part) => !part.thought).map((part) => part.text).join('');
    },
  },
  anthropic: {
    request: ({ model, credential }, imageBase64) => ({
      url: 'https://api.anthropic.com/v1/messages',
      headers: { ...bearer(credential), 'anthropic-version': '2026-10-21' },
      body: {
        model, max_tokens: MAX_OUTPUT,
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: JPEG, data: imageBase64 } },
          { type: 'text', text: PROMPT },
        ] }],
      },
    }),
    result: (data) => {
      if (data.stop_reason !== 'end_turn') throw incomplete();
      return data.content?.filter((part) => part.type === 'text').map((part) => part.text).join('');
    },
  },
  proxy: {
    request: ({ endpoint, credential }, imageBase64) => ({
      url: endpoint,
      headers: bearer(credential),
      body: { imageBase64, mimeType: JPEG },
    }),
    result: (data) => data.detections,
  },
};

export async function recognizePhoto(profile, imageBase64, { fetcher, timeoutMs = 60000, redirect = 'error' }) {
  const config = validateProfile(profile);
  const adapter = adapters[config.provider];
  if (!adapter) throw new RecognitionError('setup', 'This provider compares pre-cropped socks on-device.');
  const { url, headers, body } = adapter.request(config, imageBase64);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      redirect,
      credentials: 'omit',
      signal: controller.signal,
    });
    if (redirect === 'manual' && response.status >= 300 && response.status < 400) {
      throw new RecognitionError('route', 'The endpoint or selected model route is unavailable.');
    }
    if (!response.ok) throw statusError(response.status);
    let data;
    try {
      data = await response.json();
    } catch {
      if (controller.signal.aborted) throw new RecognitionError('timeout', 'The provider did not respond in time.');
      throw invalidResponse();
    }
    if (!data || typeof data !== 'object') throw invalidResponse();
    if (data.error) throw statusError(data.error.code);
    try {
      return parseDetections(adapter.result(data), config.swapAxes);
    } catch (error) {
      if (error instanceof RecognitionError) throw error;
      throw invalidResponse();
    }
  } catch (error) {
    if (error instanceof RecognitionError) throw error;
    if (controller.signal.aborted) throw new RecognitionError('timeout', 'The provider did not respond in time.');
    throw new RecognitionError('connection', 'Could not reach the selected provider. Check your connection and endpoint.');
  } finally {
    clearTimeout(timeout);
  }
}
