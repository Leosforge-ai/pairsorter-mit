/**
 * @fileoverview Decides, for a single analyzeSocks request, whether to run
 * the embedding-pairing path or the existing VLM single-turn (detect+pair)
 * path, and handles the fallback: when the flag is off, OR the embedding
 * path throws for any reason (crop/model-load/embed failure), the VLM's
 * own pairing labels are used instead. This is the ONLY place that
 * encodes that control flow, and it takes every collaborator as an
 * injected function — no sharp/onnxruntime-node/fetch import here — so
 * it's directly unit-testable with stub functions (see
 * test/embeddingOrchestrator.test.js) without needing a real model, a
 * real image, or a real OpenRouter call.
 *
 * NOT exported by index.js as a Cloud Function — every `exports.*` in
 * index.js is deployed as its own HTTP function, so this orchestration
 * logic must stay a plain required module, not a direct export.
 */

/**
 * @typedef {object} AnalyzeSocksDeps
 * @property {boolean} embeddingPairingEnabled Value of
 *   EMBEDDING_PAIRING_ENABLED (aiConfig.js) at call time.
 * @property {function(string): Promise<Array<object>>} detectOnly Runs the
 *   VLM fallback chain with detection-only instructions and returns
 *   normalized `{box_2d, desc}` items (no labels).
 * @property {function(string, Array<object>): Promise<Array<{index:
 *   number, label: string}>>} embedAndLabel Crops + embeds + pairs the
 *   given items server-side and returns per-item labels.
 * @property {function(Array<object>, Array<{index: number, label:
 *   string}>): Array<object>} mergeLabels Merges items with labels into
 *   final `{box_2d, label}` detections (responseParser.
 *   mergeDetectionsWithLabels).
 * @property {function(string): Promise<Array<object>>} vlmFallback Runs
 *   the existing single-turn VLM flow (detect AND pair in one call) —
 *   used when the flag is off, or the embedding path fails.
 * @property {{error: function(string, object=): void}} [logger] Optional
 *   logger (firebase-functions/logger in production, omitted in tests).
 */

/**
 * Runs the embedding-pairing path when enabled, falling back to the
 * existing VLM pairing path on any failure (or when disabled).
 * @param {string} imageBase64 Base64-encoded JPEG (no data-URL prefix).
 * @param {AnalyzeSocksDeps} deps Injected collaborators — see typedef.
 * @return {Promise<Array<object>>} Final normalized detections
 *   (`{box_2d, label}[]`).
 */
const analyzeSocksDetections = async (imageBase64, deps) => {
  const {
    embeddingPairingEnabled,
    detectOnly,
    embedAndLabel,
    mergeLabels,
    vlmFallback,
    logger,
  } = deps;

  if (!embeddingPairingEnabled) {
    return vlmFallback(imageBase64);
  }

  try {
    const items = await detectOnly(imageBase64);
    if (items.length === 0) return [];

    const labels = await embedAndLabel(imageBase64, items);
    return mergeLabels(items, labels);
  } catch (embeddingError) {
    if (logger) {
      logger.error(
          "Embedding pairing failed; falling back to VLM pairing", {
            message: embeddingError.message,
          },
      );
    }
    return vlmFallback(imageBase64);
  }
};

module.exports = {analyzeSocksDetections};
