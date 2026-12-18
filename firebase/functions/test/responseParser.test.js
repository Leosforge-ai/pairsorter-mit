const {test, describe} = require("node:test");
const assert = require("node:assert/strict");

const {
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
} = require("../responseParser");

describe("extractMessageContent", () => {
  test("reads a plain string content field", () => {
    const data = {choices: [{message: {content: "[]"}}]};
    assert.equal(extractMessageContent(data), "[]");
  });

  test("reads the first text part when content is an array", () => {
    const data = {
      choices: [{message: {content: [
        {type: "text", text: "[{\"box_2d\":[1,2,3,4],\"label\":\"single\"}]"},
      ]}}],
    };
    assert.equal(
        extractMessageContent(data),
        "[{\"box_2d\":[1,2,3,4],\"label\":\"single\"}]",
    );
  });

  test("returns null when there is no message content", () => {
    assert.equal(extractMessageContent({}), null);
    assert.equal(extractMessageContent({choices: []}), null);
    assert.equal(extractMessageContent(null), null);
  });
});

describe("isValidDetection", () => {
  test("accepts a well-formed detection", () => {
    assert.equal(
        isValidDetection({box_2d: [0, 0, 100, 100], label: "pair_1"}),
        true,
    );
    assert.equal(
        isValidDetection({box_2d: [1, 2, 3, 4], label: "possible_2"}),
        true,
    );
    assert.equal(
        isValidDetection({box_2d: [1, 2, 3, 4], label: "single"}),
        true,
    );
  });

  test("rejects malformed labels", () => {
    assert.equal(
        isValidDetection({box_2d: [0, 0, 100, 100], label: "sock"}),
        false,
    );
  });

  test("rejects a box_2d that isn't 4 finite numbers", () => {
    assert.equal(
        isValidDetection({box_2d: [0, 0, 100], label: "single"}),
        false,
    );
    assert.equal(
        isValidDetection({box_2d: [0, 0, 100, "x"], label: "single"}),
        false,
    );
    assert.equal(isValidDetection({label: "single"}), false);
  });

  test("rejects non-objects", () => {
    assert.equal(isValidDetection(null), false);
    assert.equal(isValidDetection("nope"), false);
  });
});

describe("normalizeDetections", () => {
  test("parses a plain JSON array", () => {
    const text = "[{\"box_2d\":[1,2,3,4],\"label\":\"pair_1\"}]";
    assert.deepEqual(normalizeDetections(text), [
      {box_2d: [1, 2, 3, 4], label: "pair_1"},
    ]);
  });

  test("strips ```json / ``` markdown fences before parsing", () => {
    const text = "```json\n[{\"box_2d\":[1,2,3,4],\"label\":\"single\"}]\n```";
    assert.deepEqual(normalizeDetections(text), [
      {box_2d: [1, 2, 3, 4], label: "single"},
    ]);
  });

  test("strips bare ``` fences without the json hint", () => {
    assert.deepEqual(normalizeDetections("```\n[]\n```"), []);
  });

  test("clamps out-of-range coordinates into 0-1000", () => {
    const text = "[{\"box_2d\":[-5,0,1200,500],\"label\":\"single\"}]";
    assert.deepEqual(normalizeDetections(text), [
      {box_2d: [0, 0, 1000, 500], label: "single"},
    ]);
  });

  test("drops individual malformed entries but keeps valid ones", () => {
    const text = JSON.stringify([
      {box_2d: [1, 2, 3, 4], label: "pair_1"},
      {box_2d: [1, 2, 3], label: "single"}, // malformed box
      {label: "single"}, // missing box
      {box_2d: [5, 6, 7, 8], label: "not_a_real_label"},
    ]);
    assert.deepEqual(normalizeDetections(text), [
      {box_2d: [1, 2, 3, 4], label: "pair_1"},
    ]);
  });

  test("throws a clean error for malformed JSON", () => {
    assert.throws(() => normalizeDetections("not json at all"), /Unparseable/);
  });

  test("throws when the payload isn't a JSON array", () => {
    const objectPayload =
      "{\"box_2d\":[1,2,3,4],\"label\":\"single\"}";
    assert.throws(
        () => normalizeDetections(objectPayload),
        /expected a JSON array/,
    );
  });

  test("throws for empty/missing text", () => {
    assert.throws(() => normalizeDetections(""), /Empty AI response/);
    assert.throws(() => normalizeDetections(null), /Empty AI response/);
    assert.throws(() => normalizeDetections(undefined), /Empty AI response/);
  });
});

describe("toCanonicalOrder", () => {
  test("leaves a box unchanged for the default (documented) order", () => {
    assert.deepEqual(
        toCanonicalOrder([1, 2, 3, 4], COORD_ORDER.YMIN_XMIN_YMAX_XMAX),
        [1, 2, 3, 4],
    );
  });

  test("leaves a box unchanged when no order is given", () => {
    assert.deepEqual(toCanonicalOrder([1, 2, 3, 4], undefined), [1, 2, 3, 4]);
  });

  test("swaps [xmin, ymin, xmax, ymax] into [ymin, xmin, ymax, xmax]", () => {
    // xmin=10, ymin=20, xmax=30, ymax=40 -> [ymin, xmin, ymax, xmax]
    assert.deepEqual(
        toCanonicalOrder([10, 20, 30, 40], COORD_ORDER.XMIN_YMIN_XMAX_YMAX),
        [20, 10, 40, 30],
    );
  });
});

describe("isPlausibleBox", () => {
  test("accepts a box where min is strictly less than max on both axes", () => {
    assert.equal(isPlausibleBox([10, 20, 100, 200]), true);
  });

  test("rejects a degenerate box (min >= max on either axis)", () => {
    assert.equal(isPlausibleBox([100, 20, 10, 200]), false); // ymin >= ymax
    assert.equal(isPlausibleBox([10, 200, 100, 20]), false); // xmin >= xmax
    assert.equal(isPlausibleBox([50, 50, 50, 50]), false); // both equal
  });
});

describe("normalizeDetections coordinate-order handling (issue #14)", () => {
  test("defaults to trusting the documented order", () => {
    const text = "[{\"box_2d\":[100,200,300,400],\"label\":\"single\"}]";
    assert.deepEqual(normalizeDetections(text), [
      {box_2d: [100, 200, 300, 400], label: "single"},
    ]);
  });

  test("reorders [xmin, ymin, xmax, ymax] models into canonical order", () => {
    // Raw model output in xyxy order: xmin=200,ymin=100,xmax=400,ymax=300.
    const text = "[{\"box_2d\":[200,100,400,300],\"label\":\"single\"}]";
    const xyxy = COORD_ORDER.XMIN_YMIN_XMAX_YMAX;
    const result = normalizeDetections(text, xyxy);
    assert.deepEqual(result, [
      {box_2d: [100, 200, 300, 400], label: "single"},
    ]);
  });

  test("drops an implausible detection after reordering", () => {
    // A degenerate box (ymin === ymax once reordered) should be dropped
    // rather than passed through as a zero-height rectangle.
    const text = JSON.stringify([
      {box_2d: [100, 200, 100, 400], label: "single"}, // fine as-is (yxyx)
      {box_2d: [50, 50, 999, 50], label: "single"}, // xmax===xmin under xyxy
    ]);
    const xyxy = COORD_ORDER.XMIN_YMIN_XMAX_YMAX;
    const result = normalizeDetections(text, xyxy);
    // First entry: xyxy [100,200,100,400] -> yxyx [200,100,400,100]:
    // xmin=400,xmax=100 -> NOT plausible (xmin>xmax) either, both dropped.
    assert.deepEqual(result, []);
  });

  test("a well-formed xyxy box stays plausible and reorders correctly", () => {
    const text = "[{\"box_2d\":[100,300,300,700],\"label\":\"pair_1\"}]";
    const xyxy = COORD_ORDER.XMIN_YMIN_XMAX_YMAX;
    const result = normalizeDetections(text, xyxy);
    assert.deepEqual(result, [
      {box_2d: [300, 100, 700, 300], label: "pair_1"},
    ]);
  });
});

describe("isValidDetectionItem (two-turn flow, #14 pass 2)", () => {
  test("accepts a well-formed detect-only item", () => {
    assert.equal(
        isValidDetectionItem({box_2d: [1, 2, 3, 4], desc: "grey sock"}),
        true,
    );
  });

  test("rejects a missing or empty desc", () => {
    assert.equal(isValidDetectionItem({box_2d: [1, 2, 3, 4]}), false);
    assert.equal(
        isValidDetectionItem({box_2d: [1, 2, 3, 4], desc: ""}), false,
    );
    assert.equal(
        isValidDetectionItem({box_2d: [1, 2, 3, 4], desc: "   "}), false,
    );
  });

  test("rejects a box_2d that isn't 4 finite numbers", () => {
    assert.equal(
        isValidDetectionItem({box_2d: [1, 2, 3], desc: "sock"}), false,
    );
  });
});

describe("normalizeDetectionItems (two-turn flow, #14 pass 2)", () => {
  test("parses a plain JSON array of {box_2d, desc}", () => {
    const text = "[{\"box_2d\":[1,2,3,4],\"desc\":\"grey polka-dot sock\"}]";
    assert.deepEqual(normalizeDetectionItems(text), [
      {box_2d: [1, 2, 3, 4], desc: "grey polka-dot sock"},
    ]);
  });

  test("strips markdown fences, clamps, drops malformed entries", () => {
    const text = "```json\n" + JSON.stringify([
      {box_2d: [-5, 0, 1200, 500], desc: "white sock"},
      {box_2d: [1, 2, 3], desc: "malformed box"},
      {box_2d: [1, 2, 3, 4], desc: ""},
    ]) + "\n```";
    assert.deepEqual(normalizeDetectionItems(text), [
      {box_2d: [0, 0, 1000, 500], desc: "white sock"},
    ]);
  });

  test("reorders coordinates per coordOrder like normalizeDetections", () => {
    const text = "[{\"box_2d\":[200,100,400,300],\"desc\":\"sock\"}]";
    const xyxy = COORD_ORDER.XMIN_YMIN_XMAX_YMAX;
    assert.deepEqual(normalizeDetectionItems(text, xyxy), [
      {box_2d: [100, 200, 300, 400], desc: "sock"},
    ]);
  });

  test("throws a clean error for malformed/empty JSON", () => {
    assert.throws(
        () => normalizeDetectionItems("not json"), /Unparseable/,
    );
    assert.throws(
        () => normalizeDetectionItems(""), /Empty AI response/,
    );
  });
});

describe("parsePairingLabels (two-turn flow, #14 pass 2)", () => {
  test("parses a plain JSON array of {index, label}", () => {
    const text = JSON.stringify([
      {index: 0, label: "pair_1"},
      {index: 1, label: "pair_1"},
      {index: 2, label: "single"},
    ]);
    assert.deepEqual(parsePairingLabels(text), [
      {index: 0, label: "pair_1"},
      {index: 1, label: "pair_1"},
      {index: 2, label: "single"},
    ]);
  });

  test("drops entries with a malformed index or label", () => {
    const text = JSON.stringify([
      {index: 0, label: "pair_1"},
      {index: "1", label: "pair_1"}, // index not a number
      {index: 2, label: "sock"}, // not a real label
      {label: "single"}, // missing index
    ]);
    assert.deepEqual(parsePairingLabels(text), [
      {index: 0, label: "pair_1"},
    ]);
  });

  test("throws a clean error for malformed/empty JSON", () => {
    assert.throws(() => parsePairingLabels("not json"), /Unparseable/);
    assert.throws(() => parsePairingLabels(""), /Empty AI response/);
  });
});

describe("mergeDetectionsWithLabels (two-turn flow, #14 pass 2)", () => {
  test("merges items with labels by index", () => {
    const items = [
      {box_2d: [1, 2, 3, 4], desc: "grey sock"},
      {box_2d: [5, 6, 7, 8], desc: "white sock"},
    ];
    const labels = [
      {index: 0, label: "single"},
      {index: 1, label: "possible_1"},
    ];
    assert.deepEqual(mergeDetectionsWithLabels(items, labels), [
      {box_2d: [1, 2, 3, 4], label: "single"},
      {box_2d: [5, 6, 7, 8], label: "possible_1"},
    ]);
  });

  test("defaults an item with no matching label to single", () => {
    const items = [{box_2d: [1, 2, 3, 4], desc: "sock"}];
    assert.deepEqual(mergeDetectionsWithLabels(items, []), [
      {box_2d: [1, 2, 3, 4], label: "single"},
    ]);
  });
});

describe("isRetryableStatus", () => {
  test("treats 429 and 5xx as retryable (fall through to next model)", () => {
    assert.equal(isRetryableStatus(429), true);
    assert.equal(isRetryableStatus(500), true);
    assert.equal(isRetryableStatus(503), true);
  });

  test("treats other statuses as non-retryable", () => {
    assert.equal(isRetryableStatus(200), false);
    assert.equal(isRetryableStatus(400), false);
    assert.equal(isRetryableStatus(401), false);
  });
});

describe("buildGeminiCompatibleBody", () => {
  test("wraps detections in the legacy candidates/parts/text shape", () => {
    const detections = [{box_2d: [1, 2, 3, 4], label: "single"}];
    const body = buildGeminiCompatibleBody(detections);
    const text = body.candidates[0].content.parts[0].text;
    assert.deepEqual(JSON.parse(text), detections);
  });
});

describe("buildErrorBody", () => {
  test("includes a message and omits code when not given", () => {
    assert.deepEqual(buildErrorBody("boom"), {error: {message: "boom"}});
  });

  test("includes code when given", () => {
    assert.deepEqual(
        buildErrorBody("busy", 429),
        {error: {message: "busy", code: 429}},
    );
  });
});
