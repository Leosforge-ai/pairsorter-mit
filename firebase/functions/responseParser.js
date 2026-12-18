/**
 * @fileoverview Pure helpers for turning an OpenRouter chat-completion
 * response into the `[{box_2d, label}]` schema the app expects, and for
 * deciding how the model fallback chain should behave. Kept dependency-free
 * (no fetch/logger/firebase imports) so they're trivially unit-testable via
 * `node:test` — see test/responseParser.test.js.
 */

const MARKDOWN_FENCE_RE = /```json|```/g;
const LABEL_RE = /^(pair_\d+|possible_\d+|single)$/;

/**
 * Extracts the assistant's text content from a raw OpenRouter
 * chat/completions JSON body. OpenRouter's `content` field is usually a
 * plain string, but some providers return an array of content parts
 * (`[{type: "text", text: "..."}]`); handle both.
 * @param {object} openRouterJson Parsed JSON body from OpenRouter.
 * @return {string|null} The extracted text, or null if none was found.
 */
const extractMessageContent = (openRouterJson) => {
  const choices = openRouterJson && openRouterJson.choices;
  const message = choices && choices[0] && choices[0].message;
  const content = message && message.content;

  if (typeof content === "string") return content;

  if (Array.isArray(content)) {
    const textPart = content.find(
        (part) => part && typeof part.text === "string",
    );
    return textPart ? textPart.text : null;
  }

  return null;
};

/**
 * Validates a single detection object against the app's contract.
 * @param {*} obj Candidate detection object.
 * @return {boolean} True if it has a well-formed box_2d and label.
 */
const isValidDetection = (obj) => {
  if (!obj || typeof obj !== "object") return false;
  if (!LABEL_RE.test(obj.label)) return false;

  const box = obj.box_2d;
  if (!Array.isArray(box) || box.length !== 4) return false;

  return box.every((n) => typeof n === "number" && Number.isFinite(n));
};

/**
 * Clamps each box_2d coordinate into the documented 0-1000 normalized
 * range, in case a model slightly overshoots the edges.
 * @param {Array<number>} box Four coordinates, any order.
 * @return {Array<number>} Clamped box.
 */
const clampBox = (box) => box.map((n) => Math.min(1000, Math.max(0, n)));

/**
 * Coordinate orders observed from real models (see aiConfig.js
 * MODEL_CHAIN / #14 investigation). Every OpenRouter chat model is asked
 * for `[ymin, xmin, ymax, xmax]` (Gemini's convention, which the rest of
 * the app — responseParser's consumers, OverlayCanvas.js — assumes as the
 * wire contract), but not every free vision model actually complies:
 * some emit the far more common `[xmin, ymin, xmax, ymax]` "corners"
 * order instead. Silently trusting the documented order when a model
 * emits the other one swaps X and Y, which visually manifests as boxes
 * rendered near the right place, but reflected through a diagonal —
 * offset "up and to the left" on a portrait photo (see issue #14).
 * `normalizeDetections` uses this to reorder into the canonical
 * `[ymin, xmin, ymax, xmax]` shape before returning, so every caller
 * downstream of the parser can keep assuming that one order regardless
 * of which model actually answered.
 * @const {{YMIN_XMIN_YMAX_XMAX: string, XMIN_YMIN_XMAX_YMAX: string}}
 */
const COORD_ORDER = {
  // The documented/prompted order: [ymin, xmin, ymax, xmax]. Default.
  YMIN_XMIN_YMAX_XMAX: "yxyx",
  // The common "corners" order some models emit instead: [xmin, ymin,
  // xmax, ymax]. Requires swapping (a,b,c,d) -> (b,a,d,c).
  XMIN_YMIN_XMAX_YMAX: "xyxy",
};

/**
 * Reorders a raw box_2d array into the canonical `[ymin, xmin, ymax,
 * xmax]` shape based on the coordinate order a given model is known to
 * emit. Unknown/unspecified orders pass through unchanged (treated as
 * already-canonical), so this is a strict no-op for any model not
 * explicitly documented as needing a swap.
 * @param {Array<number>} box Raw 4-number box_2d from the model.
 * @param {string} coordOrder One of the COORD_ORDER values.
 * @return {Array<number>} Box reordered to [ymin, xmin, ymax, xmax].
 */
const toCanonicalOrder = (box, coordOrder) => {
  if (coordOrder === COORD_ORDER.XMIN_YMIN_XMAX_YMAX) {
    const [xmin, ymin, xmax, ymax] = box;
    return [ymin, xmin, ymax, xmax];
  }
  return box;
};

/**
 * Whether a canonical-order [ymin, xmin, ymax, xmax] box describes a
 * non-degenerate rectangle (min strictly less than max on both axes).
 * A box that fails this after reordering is a strong signal the model
 * used a coordinate order we didn't account for — better to drop that
 * one detection than render a garbled/inverted box.
 * @param {Array<number>} box Canonical-order box.
 * @return {boolean} True if plausible.
 */
const isPlausibleBox = ([ymin, xmin, ymax, xmax]) =>
  ymin < ymax && xmin < xmax;

/**
 * Parses raw model text into the normalized detections array. Strips
 * markdown code fences the model may have wrapped its JSON in, then
 * validates structure and reorders each box_2d into the canonical
 * `[ymin, xmin, ymax, xmax]` shape (see COORD_ORDER / toCanonicalOrder
 * above — not every model actually emits the order it was asked for).
 * Throws on anything that isn't a parseable JSON array — callers should
 * treat that as "unparseable" and trigger a retry / fallback rather than
 * surface a partial/garbled result.
 * @param {string} text Raw text from the model.
 * @param {string} [coordOrder] One of the COORD_ORDER values describing
 *   the order this model is known to emit box_2d in. Defaults to the
 *   documented/prompted order (no reordering).
 * @return {Array<{box_2d: Array<number>, label: string}>} Normalized
 *   detections, box_2d always in [ymin, xmin, ymax, xmax] order.
 *   Individual malformed or geometrically implausible entries are
 *   dropped; a fully unparseable payload throws instead of silently
 *   returning [].
 */
const DEFAULT_COORD_ORDER = COORD_ORDER.YMIN_XMIN_YMAX_XMAX;

const normalizeDetections = (text, coordOrder = DEFAULT_COORD_ORDER) => {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("Empty AI response.");
  }

  const cleaned = text.replace(MARKDOWN_FENCE_RE, "").trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (jsonError) {
    throw new Error("Unparseable AI response (invalid JSON).");
  }

  if (!Array.isArray(parsed)) {
    throw new Error("Unparseable AI response (expected a JSON array).");
  }

  return parsed
      .filter(isValidDetection)
      .map((obj) => ({
        box_2d: clampBox(toCanonicalOrder(obj.box_2d, coordOrder)),
        label: obj.label,
      }))
      .filter((obj) => isPlausibleBox(obj.box_2d));
};

/**
 * Validates a single turn-1 (detect-only) item against the two-turn flow's
 * contract: a well-formed box_2d plus a non-empty "desc" string (no
 * "label" yet — pairing hasn't happened).
 * @param {*} obj Candidate item object.
 * @return {boolean} True if well-formed.
 */
const isValidDetectionItem = (obj) => {
  if (!obj || typeof obj !== "object") return false;
  if (typeof obj.desc !== "string" || !obj.desc.trim()) return false;

  const box = obj.box_2d;
  if (!Array.isArray(box) || box.length !== 4) return false;

  return box.every((n) => typeof n === "number" && Number.isFinite(n));
};

/**
 * Parses raw model text from the two-turn flow's turn 1 (detect-only) call
 * into normalized `{box_2d, desc}` items — the two-turn analogue of
 * normalizeDetections(). Same markdown-fence stripping, coordinate
 * reordering, and clamping/plausibility rules; throws on unparseable
 * payloads so callers can retry/fall back the same way.
 * @param {string} text Raw text from the model.
 * @param {string} [coordOrder] One of the COORD_ORDER values.
 * @return {Array<{box_2d: Array<number>, desc: string}>} Normalized items.
 */
const normalizeDetectionItems = (text, coordOrder = DEFAULT_COORD_ORDER) => {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("Empty AI response.");
  }

  const cleaned = text.replace(MARKDOWN_FENCE_RE, "").trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (jsonError) {
    throw new Error("Unparseable AI response (invalid JSON).");
  }

  if (!Array.isArray(parsed)) {
    throw new Error("Unparseable AI response (expected a JSON array).");
  }

  return parsed
      .filter(isValidDetectionItem)
      .map((obj) => ({
        box_2d: clampBox(toCanonicalOrder(obj.box_2d, coordOrder)),
        desc: obj.desc,
      }))
      .filter((obj) => isPlausibleBox(obj.box_2d));
};

/**
 * Parses raw model text from the two-turn flow's turn 2 (pairing-only)
 * call into `{index, label}` entries. Throws on unparseable payloads, same
 * convention as normalizeDetections()/normalizeDetectionItems().
 * @param {string} text Raw text from the model.
 * @return {Array<{index: number, label: string}>} Valid label entries
 *   (malformed entries are dropped, not thrown on individually).
 */
const parsePairingLabels = (text) => {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("Empty AI response.");
  }

  const cleaned = text.replace(MARKDOWN_FENCE_RE, "").trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (jsonError) {
    throw new Error("Unparseable AI response (invalid JSON).");
  }

  if (!Array.isArray(parsed)) {
    throw new Error("Unparseable AI response (expected a JSON array).");
  }

  return parsed.filter((obj) =>
    obj && typeof obj.index === "number" && LABEL_RE.test(obj.label),
  );
};

/**
 * Merges turn-1 detection items with turn-2 pairing labels by index. An
 * item with no matching (valid) label entry — turn 2 dropped it, or the
 * pairing call failed and an all-"single" fallback was supplied with a
 * gap — defaults to "single" rather than being dropped, so a partial/
 * malformed turn 2 still yields a usable (if conservative) result instead
 * of losing detections turn 1 already found.
 * @param {Array<{box_2d: Array<number>, desc: string}>} items Turn-1
 *   normalized items.
 * @param {Array<{index: number, label: string}>} labels Turn-2 normalized
 *   labels.
 * @return {Array<{box_2d: Array<number>, label: string}>} Final
 *   detections in the app's standard shape.
 */
const mergeDetectionsWithLabels = (items, labels) => {
  const labelByIndex = new Map(labels.map((l) => [l.index, l.label]));
  return items.map((item, index) => ({
    box_2d: item.box_2d,
    label: labelByIndex.get(index) || "single",
  }));
};

/**
 * Whether an OpenRouter HTTP status warrants moving on to the next model
 * in the fallback chain (rate limited or a server-side failure).
 * @param {number} status HTTP status code.
 * @return {boolean} True if retryable via fallback.
 */
const isRetryableStatus = (status) => status === 429 || status >= 500;

/**
 * Wraps normalized detections in the same shape the app already expects
 * from the (previous) direct-Gemini response, so no app-side changes are
 * needed: `data.candidates[0].content.parts[0].text` must be a JSON string
 * of the detections array.
 * @param {Array<object>} detections Normalized detections.
 * @return {object} Gemini-shaped response body.
 */
const buildGeminiCompatibleBody = (detections) => ({
  candidates: [{
    content: {
      parts: [{text: JSON.stringify(detections)}],
    },
  }],
});

/**
 * Builds the error body shape the app already knows how to read
 * (`data.error.message`, `data.error.code`).
 * @param {string} message Human-readable error message.
 * @param {number|undefined} code Optional HTTP-style error code.
 * @return {object} Error body.
 */
const buildErrorBody = (message, code) => ({
  error: {message, ...(code ? {code} : {})},
});

module.exports = {
  extractMessageContent,
  isValidDetection,
  normalizeDetections,
  isValidDetectionItem,
  normalizeDetectionItems,
  parsePairingLabels,
  mergeDetectionsWithLabels,
  isRetryableStatus,
  buildGeminiCompatibleBody,
  buildErrorBody,
  COORD_ORDER,
  toCanonicalOrder,
  isPlausibleBox,
};
