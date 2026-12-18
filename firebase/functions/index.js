const {onRequest} = require("firebase-functions/v2/https");
const logger = require("firebase-functions/logger");
const admin = require("firebase-admin");
const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {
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
} = require("./aiConfig");
const {
  extractMessageContent,
  normalizeDetections,
  normalizeDetectionItems,
  parsePairingLabels,
  mergeDetectionsWithLabels,
  isRetryableStatus,
  buildGeminiCompatibleBody,
  buildErrorBody,
} = require("./responseParser");
const {isDegenerateBox, assignEmbeddingLabels} = require("./embeddingPairing");
const {embedItems} = require("./embeddingModel");
const {analyzeSocksDetections} = require("./embeddingOrchestrator");

admin.initializeApp();

// Invalid-JSON responses get exactly one extra try on the SAME model
// (transient truncation, stray prose, etc.) before falling through to the
// next model in the chain. Rate-limit/5xx failures skip straight to the
// next model — retrying a rate-limited model is pointless.
const MAX_SAME_MODEL_ATTEMPTS = 2;

/**
 * Calls a single OpenRouter model with the sock image + a given prompt.
 * Never logs image bytes.
 * @param {string} model OpenRouter model id.
 * @param {string} imageBase64 Base64-encoded JPEG (no data-URL prefix).
 * @param {string} promptText The instructions to send as the text part.
 * @return {Promise<object>} `{response, data}` — the raw fetch Response
 *   plus its parsed JSON body (data is null if the body wasn't valid JSON).
 */
async function callOpenRouterModel(model, imageBase64, promptText) {
  const response = await fetch(OPENROUTER_ENDPOINT, {
    method: "POST",
    headers: buildOpenRouterHeaders(),
    body: JSON.stringify({
      model,
      messages: [{
        role: "user",
        content: [
          {type: "text", text: promptText},
          {
            type: "image_url",
            image_url: {url: `data:image/jpeg;base64,${imageBase64}`},
          },
        ],
      }],
      temperature: 0.1,
    }),
  });

  const data = await response.json().catch(() => null);
  return {response, data};
}

/**
 * Runs the OpenRouter model fallback chain for a single request, using a
 * caller-supplied prompt and parse function. Shared by the default
 * single-turn flow (detect + pair in one call) and the opt-in two-turn
 * flow's individual calls (see TWO_TURN_PAIRING_ENABLED in aiConfig.js).
 * @param {string} imageBase64 Base64-encoded JPEG (no data-URL prefix).
 * @param {string} promptText The instructions to send as the text part.
 * @param {function(string, string=): Array<object>} parseFn Parses a
 *   model's raw text response (given its coordOrder) into a result array;
 *   throws on unparseable text, same convention as normalizeDetections().
 * @return {Promise<Array<object>>} The parsed result from the first model
 *   in the chain that returned a parseable response.
 */
async function callFallbackChain(imageBase64, promptText, parseFn) {
  let lastError = new Error("No AI models were configured.");

  for (const {id: model, coordOrder} of MODEL_CHAIN) {
    for (let attempt = 1; attempt <= MAX_SAME_MODEL_ATTEMPTS; attempt++) {
      let response;
      let data;

      try {
        ({response, data} =
          await callOpenRouterModel(model, imageBase64, promptText));
      } catch (networkError) {
        logger.error(`OpenRouter network error (${model})`, {
          message: networkError.message,
        });
        lastError = networkError;
        break; // Move to the next model.
      }

      if (!response.ok || !data) {
        const upstreamMessage = data && data.error && data.error.message;
        const status = response.status;
        logger.error(`OpenRouter HTTP error (${model})`, {
          status,
          message: upstreamMessage,
        });
        const httpError = Object.assign(
            new Error(upstreamMessage || `OpenRouter error ${status}`),
            {httpStatus: status},
        );

        if (!isRetryableStatus(status)) {
          // Non-retryable client error (e.g. bad request/auth) — almost
          // certainly affects every model equally, so fail fast instead of
          // burning through the rest of the chain.
          throw httpError;
        }

        lastError = httpError;
        break; // Move to the next model (retrying this one won't help).
      }

      const text = extractMessageContent(data);

      try {
        const result = parseFn(text, coordOrder);
        logger.log(`analyzeSocks served by ${model}`, {attempt});
        return result;
      } catch (parseError) {
        lastError = parseError;
        logger.error(`OpenRouter response parse failure (${model})`, {
          attempt,
          message: parseError.message,
        });
        // Loop again for one same-model retry; after MAX attempts the for
        // loop ends naturally and we fall through to the next model.
      }
    }
  }

  throw lastError;
}

/**
 * Default single-turn flow: one call per model asks for detection AND
 * pairing together (API_INSTRUCTIONS). This is the current/default
 * behavior — see TWO_TURN_PAIRING_ENABLED in aiConfig.js for the opt-in
 * alternative.
 * @param {string} imageBase64 Base64-encoded JPEG (no data-URL prefix).
 * @return {Promise<Array<object>>} Normalized detections.
 */
async function analyzeWithFallbackChain(imageBase64) {
  return callFallbackChain(imageBase64, API_INSTRUCTIONS, normalizeDetections);
}

/**
 * Opt-in two-turn flow (TWO_TURN_PAIRING_ENABLED, default false — see
 * aiConfig.js fileoverview for the evidence/tradeoff behind this flag):
 * turn 1 detects+boxes+describes each item (no pairing judgment); turn 2
 * is fed those descriptions back and asked to do ONLY the pairwise-
 * matching step. If turn 2 fails outright (chain exhausted), degrades to
 * labeling every turn-1 item "single" rather than losing the detections
 * turn 1 already found.
 * @param {string} imageBase64 Base64-encoded JPEG (no data-URL prefix).
 * @return {Promise<Array<object>>} Normalized detections.
 */
async function analyzeTwoTurn(imageBase64) {
  const items = await callFallbackChain(
      imageBase64, DETECTION_ONLY_INSTRUCTIONS, normalizeDetectionItems,
  );

  if (items.length === 0) return [];

  let labels;
  try {
    labels = await callFallbackChain(
        imageBase64, buildPairingInstructions(items), parsePairingLabels,
    );
  } catch (pairingError) {
    logger.error("Two-turn pairing call failed; defaulting to all-single", {
      message: pairingError.message,
    });
    labels = [];
  }

  return mergeDetectionsWithLabels(items, labels);
}

/**
 * Turn-1-only detection call for the embedding-pairing path: reuses the
 * two-turn flow's DETECTION_ONLY_INSTRUCTIONS/normalizeDetectionItems (VLM
 * boxes + short desc only, no pairing judgment) via the same fallback
 * chain. See EMBEDDING_PAIRING_ENABLED in aiConfig.js.
 * @param {string} imageBase64 Base64-encoded JPEG (no data-URL prefix).
 * @return {Promise<Array<{box_2d: Array<number>, desc: string}>>}
 *   Normalized detection-only items.
 */
async function detectOnlyForEmbeddingPairing(imageBase64) {
  return callFallbackChain(
      imageBase64, DETECTION_ONLY_INSTRUCTIONS, normalizeDetectionItems,
  );
}

/**
 * Crops, embeds, and pairs the given detection-only items entirely
 * server-side (#14 Phase 1 / Option-B ADR — see embeddingPairing.js /
 * embeddingModel.js / aiConfig.js's EMBEDDING_PAIRING_ENABLED fileoverview
 * note). Degenerate boxes (zero/negative area — can't be meaningfully
 * cropped) are labeled "single" directly rather than sent through the
 * model; every other item is cropped from the original image, background-
 * suppressed, embedded, and pairwise-matched.
 * @param {string} imageBase64 Base64-encoded JPEG (no data-URL prefix) —
 *   the SAME image the detection boxes were computed against, so crops
 *   line up.
 * @param {Array<{box_2d: Array<number>}>} items Detection-only items from
 *   detectOnlyForEmbeddingPairing.
 * @return {Promise<Array<{index: number, label: string}>>} Per-item
 *   labels, in the shape mergeDetectionsWithLabels expects.
 */
async function embedAndLabelItems(imageBase64, items) {
  const imageBuffer = Buffer.from(imageBase64, "base64");

  const embeddableIndices = [];
  items.forEach((item, index) => {
    if (!isDegenerateBox(item.box_2d)) embeddableIndices.push(index);
  });
  const embeddableItems = embeddableIndices.map((index) => items[index]);

  const embeddings = embeddableItems.length > 0 ?
    await embedItems(imageBuffer, embeddableItems) :
    [];

  const embeddableLabels = assignEmbeddingLabels(embeddings, {
    pairThreshold: EMBEDDING_PAIR_THRESHOLD,
    possibleThreshold: EMBEDDING_POSSIBLE_THRESHOLD,
  });

  const labels = items.map(() => "single");
  embeddableIndices.forEach((originalIndex, i) => {
    labels[originalIndex] = embeddableLabels[i];
  });

  return labels.map((label, index) => ({index, label}));
}

/**
 * 1. ANALYSIS ENDPOINT
 */
exports.analyzeSocks = onRequest({
  cors: true,
  secrets: ["OPENROUTER_API_KEY"],
  timeoutSeconds: 60,
  memory: "1GiB",
}, async (req, res) => {
  const {imageBase64} = req.body;

  if (!imageBase64) {
    return res.status(400).json({error: "Missing imageBase64"});
  }

  try {
    const detections = await analyzeSocksDetections(imageBase64, {
      embeddingPairingEnabled: EMBEDDING_PAIRING_ENABLED,
      detectOnly: detectOnlyForEmbeddingPairing,
      embedAndLabel: embedAndLabelItems,
      mergeLabels: mergeDetectionsWithLabels,
      vlmFallback: TWO_TURN_PAIRING_ENABLED ?
        analyzeTwoTurn :
        analyzeWithFallbackChain,
      logger,
    });
    return res.status(200).json(buildGeminiCompatibleBody(detections));
  } catch (error) {
    logger.error("Fatal Analysis Error", {message: error.message});
    const isRateLimited = error.httpStatus === 429;
    const status = isRateLimited ? 429 : 502;
    const code = isRateLimited ? 429 : undefined;
    return res.status(status).json(buildErrorBody(error.message, code));
  }
});

/**
 * 2. FEEDBACK ENDPOINT
 */
exports.saveFeedback = onRequest({cors: true}, async (req, res) => {
  const {correctedObjects, imageUri} = req.body;

  if (!correctedObjects) {
    return res.status(400).json({error: "No data provided."});
  }

  try {
    const db = getFirestore();
    const docRef = await db.collection("sock_feedback").add({
      objects: correctedObjects,
      imageUri: imageUri || "camera_upload",
      createdAt: FieldValue.serverTimestamp(),
      verified: true,
    });

    return res.status(200).json({success: true, id: docRef.id});
  } catch (error) {
    logger.error("Firestore Save Error", error);
    return res.status(500).json({error: error.message});
  }
});
