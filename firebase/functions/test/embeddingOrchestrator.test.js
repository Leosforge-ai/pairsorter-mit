/**
 * @fileoverview Tests the flag/fallback control flow (embeddingOrchestrator
 * .js): embedding-pairing enabled vs disabled, and falling back to the VLM
 * pairing path when any step of the embedding path throws. Every
 * collaborator is a stub — no sharp, no onnxruntime-node, no real
 * OpenRouter call — exercising exactly the decision logic in isolation.
 */

const assert = require("node:assert");
const {test, describe} = require("node:test");

const {analyzeSocksDetections} = require("../embeddingOrchestrator");

const IMAGE = "fake-base64-image-data";

describe("analyzeSocksDetections", () => {
  test("uses the VLM fallback directly when the flag is disabled", async () => {
    let vlmCalled = false;
    let detectOnlyCalled = false;

    const result = await analyzeSocksDetections(IMAGE, {
      embeddingPairingEnabled: false,
      detectOnly: async () => {
        detectOnlyCalled = true;
        return [];
      },
      embedAndLabel: async () => [],
      mergeLabels: (items, labels) => [],
      vlmFallback: async (imageBase64) => {
        vlmCalled = true;
        assert.strictEqual(imageBase64, IMAGE);
        return [{box_2d: [1, 2, 3, 4], label: "single"}];
      },
    });

    assert.strictEqual(vlmCalled, true);
    assert.strictEqual(detectOnlyCalled, false);
    assert.deepStrictEqual(result, [{box_2d: [1, 2, 3, 4], label: "single"}]);
  });

  test("runs the embedding path when enabled and everything succeeds",
      async () => {
        const items = [{box_2d: [1, 2, 3, 4], desc: "a"}];
        const labels = [{index: 0, label: "pair_1"}];
        const merged = [{box_2d: [1, 2, 3, 4], label: "pair_1"}];

        let vlmCalled = false;

        const result = await analyzeSocksDetections(IMAGE, {
          embeddingPairingEnabled: true,
          detectOnly: async (imageBase64) => {
            assert.strictEqual(imageBase64, IMAGE);
            return items;
          },
          embedAndLabel: async (imageBase64, gotItems) => {
            assert.strictEqual(imageBase64, IMAGE);
            assert.deepStrictEqual(gotItems, items);
            return labels;
          },
          mergeLabels: (gotItems, gotLabels) => {
            assert.deepStrictEqual(gotItems, items);
            assert.deepStrictEqual(gotLabels, labels);
            return merged;
          },
          vlmFallback: async () => {
            vlmCalled = true;
            return [];
          },
        });

        assert.strictEqual(vlmCalled, false);
        assert.deepStrictEqual(result, merged);
      });

  test("returns [] without calling embedAndLabel when detection finds " +
      "nothing", async () => {
    let embedCalled = false;
    let vlmCalled = false;

    const result = await analyzeSocksDetections(IMAGE, {
      embeddingPairingEnabled: true,
      detectOnly: async () => [],
      embedAndLabel: async () => {
        embedCalled = true;
        return [];
      },
      mergeLabels: () => {
        throw new Error("mergeLabels should not be called for zero items");
      },
      vlmFallback: async () => {
        vlmCalled = true;
        return [];
      },
    });

    assert.deepStrictEqual(result, []);
    assert.strictEqual(embedCalled, false);
    assert.strictEqual(vlmCalled, false);
  });

  test("falls back to VLM pairing when detectOnly throws", async () => {
    const fallbackResult = [{box_2d: [1, 2, 3, 4], label: "single"}];
    let loggedMessage = null;

    const result = await analyzeSocksDetections(IMAGE, {
      embeddingPairingEnabled: true,
      detectOnly: async () => {
        throw new Error("VLM detection-only call failed");
      },
      embedAndLabel: async () => {
        throw new Error("should not be reached");
      },
      mergeLabels: () => {
        throw new Error("should not be reached");
      },
      vlmFallback: async () => fallbackResult,
      logger: {
        error: (message) => {
          loggedMessage = message;
        },
      },
    });

    assert.deepStrictEqual(result, fallbackResult);
    assert.match(loggedMessage, /falling back to VLM pairing/);
  });

  test("falls back to VLM pairing when embedAndLabel throws " +
      "(e.g. model load failure)", async () => {
    const fallbackResult = [{box_2d: [1, 2, 3, 4], label: "single"}];

    const result = await analyzeSocksDetections(IMAGE, {
      embeddingPairingEnabled: true,
      detectOnly: async () => [{box_2d: [1, 2, 3, 4], desc: "a"}],
      embedAndLabel: async () => {
        throw new Error("onnxruntime-node crop/embed failure");
      },
      mergeLabels: () => {
        throw new Error("should not be reached");
      },
      vlmFallback: async () => fallbackResult,
    });

    assert.deepStrictEqual(result, fallbackResult);
  });

  test("works without a logger (production always passes one, tests " +
      "may not)", async () => {
    const result = await analyzeSocksDetections(IMAGE, {
      embeddingPairingEnabled: true,
      detectOnly: async () => {
        throw new Error("boom");
      },
      embedAndLabel: async () => [],
      mergeLabels: () => [],
      vlmFallback: async () => "fallback-ok",
    });
    assert.strictEqual(result, "fallback-ok");
  });
});
