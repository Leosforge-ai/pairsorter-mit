/**
 * @fileoverview Unit tests for the pure embedding-pairing logic
 * (embeddingPairing.js): cosine similarity, greedy mutual-best-match,
 * pair_N/possible_N/single label assignment, box_2d geometry, degenerate
 * boxes, and the wood-background suppression pixel logic. No sharp, no
 * onnxruntime-node, no real images — synthetic vectors/pixels only, same
 * style as responseParser.test.js.
 */

const assert = require("node:assert");
const {test, describe} = require("node:test");

const {
  cosineSimilarity,
  buildSimilarityMatrix,
  greedyMutualBestMatch,
  assignEmbeddingLabels,
  isDegenerateBox,
  boxToPixelRect,
  rgbToHsv,
  suppressWoodBackground,
} = require("../embeddingPairing");

describe("cosineSimilarity", () => {
  test("returns 1 for identical vectors", () => {
    assert.strictEqual(cosineSimilarity([1, 2, 3], [1, 2, 3]), 1);
  });

  test("returns 0 for orthogonal vectors", () => {
    assert.strictEqual(cosineSimilarity([1, 0], [0, 1]), 0);
  });

  test("returns -1 for opposite vectors", () => {
    assert.strictEqual(cosineSimilarity([1, 0], [-1, 0]), -1);
  });

  test("returns 0 for a zero vector rather than NaN", () => {
    assert.strictEqual(cosineSimilarity([0, 0], [1, 1]), 0);
  });

  test("returns 0 for mismatched lengths", () => {
    assert.strictEqual(cosineSimilarity([1, 2], [1, 2, 3]), 0);
  });
});

describe("buildSimilarityMatrix", () => {
  test("is symmetric with a diagonal of 1", () => {
    const embeddings = [[1, 0], [0, 1], [1, 1]];
    const sim = buildSimilarityMatrix(embeddings);
    assert.strictEqual(sim[0][0], 1);
    assert.strictEqual(sim[1][1], 1);
    assert.strictEqual(sim[2][2], 1);
    assert.strictEqual(sim[0][1], sim[1][0]);
    assert.strictEqual(sim[0][2], sim[2][0]);
  });
});

describe("greedyMutualBestMatch", () => {
  test("matches two mutual-best items above threshold", () => {
    // a<->b are each other's best match; c is unrelated.
    const sim = [
      [1, 0.9, 0.1],
      [0.9, 1, 0.05],
      [0.1, 0.05, 1],
    ];
    const pairs = greedyMutualBestMatch(sim, 0.5);
    assert.strictEqual(pairs.length, 1);
    assert.deepStrictEqual([pairs[0].i, pairs[0].j], [0, 1]);
  });

  test("does not match when similarity is below the floor threshold", () => {
    const sim = [
      [1, 0.4],
      [0.4, 1],
    ];
    const pairs = greedyMutualBestMatch(sim, 0.5);
    assert.strictEqual(pairs.length, 0);
  });

  test("does not match a non-mutual best (A's best isn't B's best)", () => {
    // A's best is B (0.8). B's best is C (0.95), not A. So A-B isn't
    // mutual and shouldn't match even though it clears the threshold.
    const sim = [
      [1, 0.8, 0.2],
      [0.8, 1, 0.95],
      [0.2, 0.95, 1],
    ];
    const pairs = greedyMutualBestMatch(sim, 0.5);
    assert.strictEqual(pairs.length, 1);
    assert.deepStrictEqual([pairs[0].i, pairs[0].j], [1, 2]);
  });

  test("higher-similarity candidates claim members first", () => {
    // Four items where greedy-by-similarity-order matters: 0-1 (0.95) and
    // 2-3 (0.6) are both mutual bests and independent, both should match.
    const sim = [
      [1, 0.95, 0, 0],
      [0.95, 1, 0, 0],
      [0, 0, 1, 0.6],
      [0, 0, 0.6, 1],
    ];
    const pairs = greedyMutualBestMatch(sim, 0.5);
    assert.strictEqual(pairs.length, 2);
  });

  test("empty matrix yields no pairs", () => {
    assert.deepStrictEqual(greedyMutualBestMatch([], 0.5), []);
  });
});

describe("assignEmbeddingLabels", () => {
  const PAIR = 0.65;
  const POSSIBLE = 0.50;

  test("empty input yields empty output", () => {
    assert.deepStrictEqual(assignEmbeddingLabels([], {
      pairThreshold: PAIR, possibleThreshold: POSSIBLE,
    }), []);
  });

  test("a single item is always single", () => {
    assert.deepStrictEqual(assignEmbeddingLabels([[1, 0]], {
      pairThreshold: PAIR, possibleThreshold: POSSIBLE,
    }), ["single"]);
  });

  test("a high-similarity mutual pair gets matching pair_N labels", () => {
    // Two near-identical vectors (high cosine sim), one unrelated.
    const embeddings = [
      [1, 0, 0],
      [0.99, 0.14, 0],
      [0, 0, 1],
    ];
    const labels = assignEmbeddingLabels(embeddings, {
      pairThreshold: PAIR, possibleThreshold: POSSIBLE,
    });
    assert.strictEqual(labels[0], labels[1]);
    assert.match(labels[0], /^pair_\d+$/);
    assert.strictEqual(labels[2], "single");
  });

  test("a mid-band mutual match gets matching possible_N labels", () => {
    // Similarity between POSSIBLE and PAIR thresholds.
    const a = [1, 0];
    // cos(theta) ~ 0.6 for theta ~ 53 degrees.
    const theta = Math.acos(0.6);
    const b = [Math.cos(theta), Math.sin(theta)];
    const labels = assignEmbeddingLabels([a, b], {
      pairThreshold: PAIR, possibleThreshold: POSSIBLE,
    });
    assert.strictEqual(labels[0], labels[1]);
    assert.match(labels[0], /^possible_\d+$/);
  });

  test("three items, none mutually matching, are all single", () => {
    const embeddings = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const labels = assignEmbeddingLabels(embeddings, {
      pairThreshold: PAIR, possibleThreshold: POSSIBLE,
    });
    assert.deepStrictEqual(labels, ["single", "single", "single"]);
  });

  test("throws without numeric thresholds", () => {
    assert.throws(() => assignEmbeddingLabels([[1, 0]], {}));
  });

  test("throws if possibleThreshold exceeds pairThreshold", () => {
    assert.throws(() => assignEmbeddingLabels([[1, 0], [1, 0]], {
      pairThreshold: 0.5, possibleThreshold: 0.6,
    }));
  });
});

describe("isDegenerateBox", () => {
  test("a normal box is not degenerate", () => {
    assert.strictEqual(isDegenerateBox([100, 100, 300, 300]), false);
  });

  test("zero-width box is degenerate", () => {
    assert.strictEqual(isDegenerateBox([100, 200, 300, 200]), true);
  });

  test("zero-height box is degenerate", () => {
    assert.strictEqual(isDegenerateBox([100, 200, 100, 300]), true);
  });

  test("inverted box (min > max) is degenerate", () => {
    assert.strictEqual(isDegenerateBox([300, 300, 100, 100]), true);
  });

  test("malformed input is degenerate", () => {
    assert.strictEqual(isDegenerateBox(null), true);
    assert.strictEqual(isDegenerateBox([1, 2, 3]), true);
    assert.strictEqual(isDegenerateBox("not an array"), true);
  });
});

describe("boxToPixelRect", () => {
  test("converts a centered normalized box to pixel space", () => {
    // [ymin, xmin, ymax, xmax], 0-1000 scale.
    const rect = boxToPixelRect([250, 250, 750, 750], 1000, 1000);
    assert.deepStrictEqual(
        rect, {left: 250, top: 250, width: 500, height: 500},
    );
  });

  test("clamps an overshooting box to image bounds", () => {
    const rect = boxToPixelRect([0, 0, 1000, 1000], 400, 300);
    assert.strictEqual(rect.left, 0);
    assert.strictEqual(rect.top, 0);
    assert.strictEqual(rect.width, 400);
    assert.strictEqual(rect.height, 300);
  });

  test("guarantees at least 1x1 even for a near-degenerate box", () => {
    const rect = boxToPixelRect([500, 500, 501, 501], 1000, 1000);
    assert.ok(rect.width >= 1);
    assert.ok(rect.height >= 1);
  });

  test("scales correctly for a non-square image", () => {
    const rect = boxToPixelRect([0, 0, 500, 1000], 800, 1200);
    // xmax=1000 -> full width 800; ymax=500 -> half height 600.
    assert.strictEqual(rect.left, 0);
    assert.strictEqual(rect.top, 0);
    assert.strictEqual(rect.width, 800);
    assert.strictEqual(rect.height, 600);
  });
});

describe("rgbToHsv", () => {
  test("pure red is hue 0, full saturation", () => {
    const {h, s, v} = rgbToHsv(255, 0, 0);
    assert.strictEqual(h, 0);
    assert.strictEqual(s, 1);
    assert.strictEqual(v, 1);
  });

  test("mid-tone wood/tan color falls in the suppression hue band", () => {
    // A typical light-wood tan, e.g. rgb(200, 160, 100).
    const {h, s} = rgbToHsv(200, 160, 100);
    assert.ok(h > 12 && h < 55, `expected wood-band hue, got ${h}`);
    assert.ok(s > 0.2, `expected sat > 0.2, got ${s}`);
  });

  test("grey has zero saturation regardless of hue", () => {
    const {s} = rgbToHsv(128, 128, 128);
    assert.strictEqual(s, 0);
  });
});

describe("suppressWoodBackground", () => {
  test("replaces a wood-hue pixel with flat grey", () => {
    // One RGB pixel, 1x1 image: tan/wood color.
    const pixels = Buffer.from([200, 160, 100]);
    const out = suppressWoodBackground(pixels, 1, 1, 3);
    assert.deepStrictEqual([...out], [128, 128, 128]);
  });

  test("leaves a non-wood-hue pixel (e.g. blue sock) untouched", () => {
    const pixels = Buffer.from([30, 60, 180]);
    const out = suppressWoodBackground(pixels, 1, 1, 3);
    assert.deepStrictEqual([...out], [30, 60, 180]);
  });

  test("leaves a low-saturation (greyish) pixel in the hue band " +
      "untouched", () => {
    // Hue in-band but saturation below the 0.2 floor.
    const pixels = Buffer.from([210, 205, 190]);
    const {h, s} = rgbToHsv(210, 205, 190);
    assert.ok(h > 12 && h < 55);
    assert.ok(s <= 0.2, `test fixture assumption broken, sat=${s}`);
    const out = suppressWoodBackground(pixels, 1, 1, 3);
    assert.deepStrictEqual([...out], [210, 205, 190]);
  });

  test("preserves the alpha channel on a 4-channel buffer", () => {
    const pixels = Buffer.from([200, 160, 100, 42]);
    const out = suppressWoodBackground(pixels, 1, 1, 4);
    assert.deepStrictEqual([...out], [128, 128, 128, 42]);
  });

  test("does not mutate the input buffer", () => {
    const pixels = Buffer.from([200, 160, 100]);
    const original = Buffer.from(pixels);
    suppressWoodBackground(pixels, 1, 1, 3);
    assert.deepStrictEqual(pixels, original);
  });

  test("handles a multi-pixel buffer, masking only the wood pixels", () => {
    // Two pixels: one wood-tan, one sock-blue.
    const pixels = Buffer.from([200, 160, 100, 30, 60, 180]);
    const out = suppressWoodBackground(pixels, 2, 1, 3);
    assert.deepStrictEqual(
        [...out], [128, 128, 128, 30, 60, 180],
    );
  });
});
