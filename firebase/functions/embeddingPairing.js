/**
 * @fileoverview Pure, dependency-free helpers for the deterministic
 * embedding-similarity pairing path (issue #14 Phase 1 / Option-B ADR).
 * Everything here operates on plain numbers/arrays/buffers only — no
 * sharp, no onnxruntime-node, no network — so it's trivially unit-testable
 * with fixture embedding vectors and synthetic pixel buffers, mirroring
 * responseParser.js's style. The impure crop/embed glue (sharp,
 * onnxruntime-node, model loading) lives in embeddingModel.js.
 *
 * Pipeline this module implements the deterministic tail of:
 *   1. (elsewhere) VLM detects boxes only (no pairing judgment).
 *   2. (elsewhere) each box is cropped from the original image and
 *      background-suppressed.
 *   3. (elsewhere) each crop is embedded via a small ONNX vision model.
 *   4. (HERE) pairwise cosine similarity -> greedy mutual-best-match ->
 *      pair_N / possible_N / single labels.
 *
 * Algorithm and threshold provenance: see issue #14's "Offline
 * embedding-similarity pairing spike" comment (Sarah) — ResNet18
 * (penultimate 512-d, IN1k), background-suppressed crops, greedy
 * mutual-best-match over a cosine matrix, GATE-PASSED (3/3 true pairs
 * recovered, 0 false merges) at threshold 0.50-0.75 on the 11-sock
 * fixture. This module is a direct port of that spike's pairing logic
 * (see run_spike.py's greedy_mutual_best) plus a possible/pair tiering
 * layer the spike itself didn't need (it only had to hit a binary gate).
 */

/**
 * Cosine similarity between two equal-length numeric vectors. Assumes
 * neither vector is all-zero for a meaningful result (returns 0 rather
 * than NaN if one is).
 * @param {Array<number>|Float32Array} a First vector.
 * @param {Array<number>|Float32Array} b Second vector, same length as a.
 * @return {number} Cosine similarity in [-1, 1] (0 if either vector is
 *   zero-length or all-zero).
 */
const cosineSimilarity = (a, b) => {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
};

/**
 * Builds the full pairwise cosine-similarity matrix for a list of
 * embeddings (diagonal is defined as 1, self-similarity is never
 * consulted by the matching algorithm below).
 * @param {Array<Array<number>|Float32Array>} embeddings Embedding vectors,
 *   one per crop, in index order.
 * @return {Array<Array<number>>} n x n similarity matrix.
 */
const buildSimilarityMatrix = (embeddings) => {
  const n = embeddings.length;
  const sim = Array.from({length: n}, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    sim[i][i] = 1;
    for (let j = i + 1; j < n; j++) {
      const s = cosineSimilarity(embeddings[i], embeddings[j]);
      sim[i][j] = s;
      sim[j][i] = s;
    }
  }
  return sim;
};

/**
 * Greedy mutual-best-match over a similarity matrix: candidate pair
 * (i, j) qualifies only if each is the OTHER's single highest-similarity
 * neighbor (mutual best) and the similarity clears `floorThreshold`.
 * Among qualifying candidates, higher-similarity pairs claim their
 * members first (so a three-way tie can't leave a lower-quality match
 * blocking a better one). Direct port of the offline spike's
 * `greedy_mutual_best` (run_spike.py).
 * @param {Array<Array<number>>} sim n x n similarity matrix (see
 *   buildSimilarityMatrix).
 * @param {number} floorThreshold Minimum similarity to even be considered
 *   a candidate match (the "possible" band's lower edge — anything below
 *   this is "single" territory).
 * @return {Array<{i: number, j: number, similarity: number}>} Matched
 *   index pairs (i < j), each index appearing at most once.
 */
const greedyMutualBestMatch = (sim, floorThreshold) => {
  const n = sim.length;
  const bestFor = [];
  for (let i = 0; i < n; i++) {
    let jBest = -1;
    let sBest = -1;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      if (sim[i][j] > sBest) {
        sBest = sim[i][j];
        jBest = j;
      }
    }
    bestFor.push({j: jBest, s: sBest});
  }

  const candidates = [];
  for (let i = 0; i < n; i++) {
    const {j, s} = bestFor[i];
    if (j !== -1 && bestFor[j].j === i && s >= floorThreshold && i < j) {
      candidates.push({i, j, s});
    }
  }
  candidates.sort((a, b) => b.s - a.s);

  const used = new Set();
  const pairs = [];
  for (const {i, j, s} of candidates) {
    if (used.has(i) || used.has(j)) continue;
    pairs.push({i, j, similarity: s});
    used.add(i);
    used.add(j);
  }
  return pairs;
};

/**
 * Assigns pair_N / possible_N / single labels to a list of crop
 * embeddings, in index order. Matches at or above `pairThreshold` become
 * "pair_N" (high confidence); matches at or above `possibleThreshold` but
 * below `pairThreshold` become "possible_N" (uncertain band, same
 * semantics as the VLM's own possible_N); anything unmatched (including
 * items below `possibleThreshold` for every other item, or not a mutual
 * best) is "single". Numbering is assigned in match-similarity order
 * (highest first) purely for readability — the app treats the number as
 * an opaque pairing key, not a rank.
 * @param {Array<Array<number>|Float32Array>} embeddings Embedding
 *   vectors, one per crop, in index order.
 * @param {{pairThreshold: number, possibleThreshold: number}} config
 *   Threshold config — see EMBEDDING_PAIR_THRESHOLD /
 *   EMBEDDING_POSSIBLE_THRESHOLD in aiConfig.js for the shipped values and
 *   their calibration caveat.
 * @return {Array<string>} Labels in the same order as `embeddings`.
 */
const assignEmbeddingLabels = (embeddings, config) => {
  const {pairThreshold, possibleThreshold} = config || {};
  if (typeof pairThreshold !== "number" ||
      typeof possibleThreshold !== "number") {
    throw new Error(
        "assignEmbeddingLabels requires numeric pairThreshold and " +
        "possibleThreshold.",
    );
  }
  if (possibleThreshold > pairThreshold) {
    throw new Error("possibleThreshold must be <= pairThreshold.");
  }

  const n = embeddings.length;
  if (n === 0) return [];
  if (n === 1) return ["single"];

  const sim = buildSimilarityMatrix(embeddings);
  const matches = greedyMutualBestMatch(sim, possibleThreshold);

  const labels = new Array(n).fill(null);
  let counter = 1;
  for (const {i, j, similarity} of matches) {
    const tier = similarity >= pairThreshold ? "pair" : "possible";
    const label = `${tier}_${counter++}`;
    labels[i] = label;
    labels[j] = label;
  }
  return labels.map((label) => label || "single");
};

/**
 * Whether a canonical-order [ymin, xmin, ymax, xmax] box_2d (0-1000
 * normalized, same contract as responseParser.js) is degenerate — zero or
 * negative area. Degenerate boxes can't be meaningfully cropped/embedded
 * and should be labeled "single" directly rather than fed through the
 * model.
 * @param {Array<number>} box2d Canonical-order box.
 * @return {boolean} True if degenerate.
 */
const isDegenerateBox = (box2d) => {
  if (!Array.isArray(box2d) || box2d.length !== 4) return true;
  const [ymin, xmin, ymax, xmax] = box2d;
  return !(ymax > ymin && xmax > xmin);
};

/**
 * Converts a canonical-order [ymin, xmin, ymax, xmax] box_2d (0-1000
 * normalized) into a pixel-space extraction rect for a specific image
 * size, clamped to stay inside the image bounds. Guarantees width >= 1
 * and height >= 1 so it's always a valid sharp `.extract()` argument for
 * a non-degenerate box (degenerate boxes should be filtered via
 * isDegenerateBox before reaching this).
 * @param {Array<number>} box2d Canonical-order box.
 * @param {number} imgWidth Full image width in pixels.
 * @param {number} imgHeight Full image height in pixels.
 * @return {{left: number, top: number, width: number, height: number}}
 *   Pixel-space rect.
 */
const boxToPixelRect = (box2d, imgWidth, imgHeight) => {
  const [ymin, xmin, ymax, xmax] = box2d;
  const toX = (v) => (v / 1000) * imgWidth;
  const toY = (v) => (v / 1000) * imgHeight;

  let left = Math.round(toX(xmin));
  let top = Math.round(toY(ymin));
  let right = Math.round(toX(xmax));
  let bottom = Math.round(toY(ymax));

  left = Math.max(0, Math.min(left, imgWidth - 1));
  top = Math.max(0, Math.min(top, imgHeight - 1));
  right = Math.max(left + 1, Math.min(right, imgWidth));
  bottom = Math.max(top + 1, Math.min(bottom, imgHeight));

  return {left, top, width: right - left, height: bottom - top};
};

// ---------------------------------------------------------------------
// Background suppression (port of the offline spike's bg_suppress.py):
// mask out wood-floor-hue pixels (mid-tone yellow/brown/tan hues at
// moderate-to-high saturation) to flat grey so the embedding model's
// signal is dominated by the sock's own pattern/texture rather than the
// floor around it. This was load-bearing in the spike — the gate FAILED
// on plain crops for both models tested and only PASSED on
// background-suppressed crops (see #14 spike comment).
// ---------------------------------------------------------------------

/**
 * Converts one RGB pixel (0-255 each) to HSV (hue in degrees 0-360,
 * saturation and value in 0-1). Standard formula, same one
 * matplotlib.colors.rgb_to_hsv uses (which the python spike relied on).
 * @param {number} r Red, 0-255.
 * @param {number} g Green, 0-255.
 * @param {number} b Blue, 0-255.
 * @return {{h: number, s: number, v: number}} HSV.
 */
const rgbToHsv = (r, g, b) => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * (((bn - rn) / delta) + 2);
    else h = 60 * (((rn - gn) / delta) + 4);
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : delta / max;
  const v = max;
  return {h, s, v};
};

// Wood/floor hue band + saturation floor, matching bg_suppress.py's
// `(hue > 12) & (hue < 55) & (sat > 0.2)` exactly.
const WOOD_HUE_MIN = 12;
const WOOD_HUE_MAX = 55;
const WOOD_SAT_MIN = 0.2;
const SUPPRESSED_GREY = 128;

/**
 * Suppresses wood/floor-hue background in a raw interleaved pixel buffer
 * (e.g. sharp's `.raw()` output), in place logic returning a NEW buffer
 * (does not mutate the input). Any pixel whose hue falls in the
 * wood/floor band at at-or-above-moderate saturation is replaced with
 * flat mid-grey (128,128,128[,alpha unchanged]); every other pixel (and
 * any alpha channel) passes through unchanged. Pure function: no sharp
 * dependency, only takes/returns plain buffers, so it's directly
 * unit-testable with tiny synthetic pixel arrays.
 * @param {Buffer|Uint8Array} pixels Raw interleaved pixel data, `channels`
 *   values per pixel (RGB or RGBA), `width * height` pixels.
 * @param {number} width Image width in pixels.
 * @param {number} height Image height in pixels.
 * @param {number} channels Number of channels per pixel (3=RGB, 4=RGBA).
 * @return {Buffer} New buffer, same shape, wood-hue pixels grayed out.
 */
const suppressWoodBackground = (pixels, width, height, channels) => {
  const out = Buffer.from(pixels);
  const pixelCount = width * height;
  for (let p = 0; p < pixelCount; p++) {
    const idx = p * channels;
    const r = pixels[idx];
    const g = pixels[idx + 1];
    const b = pixels[idx + 2];
    const {h, s} = rgbToHsv(r, g, b);
    if (h > WOOD_HUE_MIN && h < WOOD_HUE_MAX && s > WOOD_SAT_MIN) {
      out[idx] = SUPPRESSED_GREY;
      out[idx + 1] = SUPPRESSED_GREY;
      out[idx + 2] = SUPPRESSED_GREY;
      // Alpha (channel 3, if present) is left untouched.
    }
  }
  return out;
};

module.exports = {
  cosineSimilarity,
  buildSimilarityMatrix,
  greedyMutualBestMatch,
  assignEmbeddingLabels,
  isDegenerateBox,
  boxToPixelRect,
  rgbToHsv,
  suppressWoodBackground,
  WOOD_HUE_MIN,
  WOOD_HUE_MAX,
  WOOD_SAT_MIN,
  SUPPRESSED_GREY,
};
