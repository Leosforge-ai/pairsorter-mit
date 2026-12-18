/**
 * @fileoverview Impure glue for the embedding-pairing path: sharp-based
 * cropping/preprocessing and onnxruntime-node model inference. Kept
 * separate from embeddingPairing.js (which is pure/dependency-free and
 * holds all the unit-testable matching logic) so the sharp/onnxruntime-node
 * dependency surface is isolated to one file.
 *
 * Preprocessing matches torchvision's `ResNet18_Weights.IMAGENET1K_V1.
 * transforms()` exactly (verified node-vs-python parity, see
 * test/embeddingModel.parity.test.js): Resize(256, bilinear) on the
 * shorter side, CenterCrop(224), normalize with ImageNet-1k mean/std,
 * CHW float32 layout. Any deviation from this recipe changes the
 * embeddings enough to invalidate the calibrated thresholds in
 * aiConfig.js.
 *
 * MODEL CHOICE (#14 Phase 1): ResNet18 (IN1k, penultimate 512-d layer,
 * `fc` replaced with Identity), NOT a MobileCLIP variant, despite Otto's
 * ADR assuming MobileCLIP-family as the natural fit. This was tested
 * twice, not assumed:
 *   - The offline spike (see #14 "Offline embedding-similarity pairing
 *     spike") found MobileCLIP-S0 unavailable in that environment's
 *     open_clip and used CLIP ViT-B-32 as the fallback comparison — CLIP
 *     recovered all 3 true pairs on background-suppressed crops but
 *     FAILED the gate on precision (1 false merge: two visually-similar
 *     navy singles collapsed together at every workable threshold).
 *   - Astrid's condition (b) asked for a re-test once a real MobileCLIP
 *     export was practical. This environment's open_clip DOES register
 *     MobileCLIP-S1 and MobileCLIP2-S0 (both downloadable, ~75-85M
 *     params — 7-8x ResNet18's 11.2M, which alone would blow the 40MB
 *     ONNX-size budget well past what fp16 rescues). Re-ran the EXACT
 *     same gate against both: MobileCLIP-S1 recovered at best 2/3 with
 *     0 false merges only at threshold 0.90 (zero-width passing band —
 *     any recalibration risk fails it instantly), and 1 false merge
 *     persisted across the whole 0.50-0.80 range on background-
 *     suppressed crops; MobileCLIP2-S0 recovered 3/3 on bg-suppressed
 *     crops but likewise never cleared 0 false merges at any threshold
 *     that also hit 3/3 (a persistent 1 false merge from 0.50-0.80).
 *     BOTH MobileCLIP variants GATE-FAILED on the same false-merge
 *     precision problem the original spike found — CLIP-family
 *     embeddings are more color/texture-generic and collapse visually-
 *     similar-but-different items (e.g. two navy socks) that ResNet18's
 *     ImageNet-supervised features keep apart.
 *   - ResNet18 (this file) is the ONLY model tested across both passes
 *     that clears Astrid's gate (>=2/3 recovered, 0 false merges) on the
 *     11-sock fixture, at a WIDE passing band (threshold 0.50-0.75) —
 *     and it's smaller and faster than every CLIP-family model tried.
 *     "Any small embedding model will do" was the wrong assumption twice
 *     over; model choice was the load-bearing decision, not an
 *     afterthought.
 */

const path = require("path");
const sharp = require("sharp");
const ort = require("onnxruntime-node");
const {
  boxToPixelRect,
  suppressWoodBackground,
} = require("./embeddingPairing");

const MODEL_PATH = path.join(__dirname, "models", "resnet18-penultimate.onnx");

const RESIZE_SHORT_SIDE = 256;
const CROP_SIZE = 224;
const IMAGENET_MEAN = [0.485, 0.456, 0.406];
const IMAGENET_STD = [0.229, 0.224, 0.225];

let sessionPromise = null;

/**
 * Loads (once) and returns the cached onnxruntime-node inference session
 * for the penultimate-layer ResNet18 embedding model. Subsequent calls
 * within the same warm Cloud Function instance reuse the same session —
 * only a cold start pays the model-load cost (see PR's cold-start
 * measurement).
 * @return {Promise<ort.InferenceSession>} The (shared) session.
 */
const getSession = () => {
  if (!sessionPromise) {
    sessionPromise = ort.InferenceSession.create(MODEL_PATH, {
      executionProviders: ["cpu"],
    });
  }
  return sessionPromise;
};

/**
 * Crops one box_2d out of a full image buffer and returns the RAW
 * (uncompressed) RGB pixel data for it, so downstream steps (background
 * suppression, resize/normalize) operate on plain pixels rather than
 * re-decoding a re-encoded image at every step.
 * @param {Buffer} imageBuffer Full original image (JPEG/PNG bytes).
 * @param {Array<number>} box2d Canonical-order [ymin, xmin, ymax, xmax],
 *   0-1000 normalized (caller must have already filtered out degenerate
 *   boxes via embeddingPairing.isDegenerateBox).
 * @return {Promise<{data: Buffer, width: number, height: number}>} Raw
 *   RGB (3-channel, no alpha) pixel buffer for the crop.
 */
const cropBox = async (imageBuffer, box2d) => {
  const image = sharp(imageBuffer);
  const meta = await image.metadata();
  const rect = boxToPixelRect(box2d, meta.width, meta.height);

  const {data, info} = await image
      .extract(rect)
      .removeAlpha()
      .toColourspace("srgb")
      .raw()
      .toBuffer({resolveWithObject: true});

  return {data, width: info.width, height: info.height};
};

/**
 * Resizes a raw RGB pixel buffer so its shorter side is
 * RESIZE_SHORT_SIDE, using a bilinear-equivalent kernel — matching
 * torchvision's `Resize(256)` (which scales the smaller edge, preserving
 * aspect ratio, bilinear interpolation by default).
 * @param {Buffer} data Raw RGB pixel buffer.
 * @param {number} width Buffer width.
 * @param {number} height Buffer height.
 * @return {Promise<{data: Buffer, width: number, height: number}>}
 *   Resized raw RGB buffer.
 */
const resizeShortSideTo256 = async (data, width, height) => {
  let targetWidth;
  let targetHeight;
  if (width <= height) {
    targetWidth = RESIZE_SHORT_SIDE;
    targetHeight = Math.round((height * RESIZE_SHORT_SIDE) / width);
  } else {
    targetHeight = RESIZE_SHORT_SIDE;
    targetWidth = Math.round((width * RESIZE_SHORT_SIDE) / height);
  }

  const {data: resized, info} = await sharp(data, {
    raw: {width, height, channels: 3},
  })
      .resize(targetWidth, targetHeight, {kernel: "linear"})
      .raw()
      .toBuffer({resolveWithObject: true});

  return {data: resized, width: info.width, height: info.height};
};

/**
 * Center-crops a raw RGB pixel buffer to CROP_SIZE x CROP_SIZE, matching
 * torchvision's `CenterCrop(224)`.
 * @param {Buffer} data Raw RGB pixel buffer (already resized so both
 *   dimensions are >= CROP_SIZE).
 * @param {number} width Buffer width.
 * @param {number} height Buffer height.
 * @return {Promise<Buffer>} CROP_SIZE x CROP_SIZE raw RGB buffer.
 */
const centerCrop224 = async (data, width, height) => {
  const left = Math.max(0, Math.floor((width - CROP_SIZE) / 2));
  const top = Math.max(0, Math.floor((height - CROP_SIZE) / 2));

  const {data: cropped} = await sharp(data, {
    raw: {width, height, channels: 3},
  })
      .extract({left, top, width: CROP_SIZE, height: CROP_SIZE})
      .raw()
      .toBuffer({resolveWithObject: true});

  return cropped;
};

/**
 * Converts a CROP_SIZE x CROP_SIZE raw RGB (HWC, uint8) buffer into the
 * normalized CHW float32 tensor data the ONNX model expects, using
 * ImageNet-1k mean/std — matching torchvision's `Normalize`.
 * @param {Buffer} data CROP_SIZE x CROP_SIZE raw RGB buffer, HWC uint8.
 * @return {Float32Array} CHW-ordered, normalized tensor data
 *   (length 3 * CROP_SIZE * CROP_SIZE).
 */
const toNormalizedChwTensor = (data) => {
  const tensor = new Float32Array(3 * CROP_SIZE * CROP_SIZE);
  const plane = CROP_SIZE * CROP_SIZE;
  for (let y = 0; y < CROP_SIZE; y++) {
    for (let x = 0; x < CROP_SIZE; x++) {
      const pixelIdx = (y * CROP_SIZE + x) * 3;
      const spatialIdx = y * CROP_SIZE + x;
      for (let c = 0; c < 3; c++) {
        const value = data[pixelIdx + c] / 255;
        tensor[c * plane + spatialIdx] = (value - IMAGENET_MEAN[c]) /
          IMAGENET_STD[c];
      }
    }
  }
  return tensor;
};

/**
 * L2-normalizes an embedding vector in place semantics (returns a new
 * array), matching the spike's `F.normalize(feat, dim=-1)`.
 * @param {Float32Array|Array<number>} vec Raw embedding vector.
 * @return {Array<number>} Unit-norm embedding (plain array, JSON/test
 *   friendly).
 */
const l2Normalize = (vec) => {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm === 0) return Array.from(vec);
  const out = new Array(vec.length);
  for (let i = 0; i < vec.length; i++) out[i] = vec[i] / norm;
  return out;
};

/**
 * Full preprocessing pipeline for one already-suppressed raw RGB crop:
 * resize (short side 256) -> center crop (224) -> normalize -> CHW
 * tensor. Split out from embedCrop so tests can exercise pure geometry
 * (resize/crop math) without needing a real ONNX session.
 * @param {Buffer} data Raw RGB pixel buffer (post background-suppression).
 * @param {number} width Buffer width.
 * @param {number} height Buffer height.
 * @return {Promise<Float32Array>} Normalized CHW tensor data.
 */
const preprocessToTensor = async (data, width, height) => {
  const resized = await resizeShortSideTo256(data, width, height);
  const cropped = await centerCrop224(
      resized.data, resized.width, resized.height,
  );
  return toNormalizedChwTensor(cropped);
};

/**
 * Runs one crop's raw pixels through background suppression, torchvision-
 * equivalent preprocessing, and the ONNX embedding model, returning a
 * unit-norm 512-d embedding.
 * @param {ort.InferenceSession} session Loaded onnxruntime-node session
 *   (see getSession()).
 * @param {Buffer} data Raw RGB pixel buffer straight from cropBox().
 * @param {number} width Buffer width.
 * @param {number} height Buffer height.
 * @return {Promise<Array<number>>} Unit-norm embedding vector.
 */
const embedRawCrop = async (session, data, width, height) => {
  const suppressed = suppressWoodBackground(data, width, height, 3);
  const tensorData = await preprocessToTensor(suppressed, width, height);
  const inputTensor = new ort.Tensor(
      "float32", tensorData, [1, 3, CROP_SIZE, CROP_SIZE],
  );
  const feeds = {[session.inputNames[0]]: inputTensor};
  const results = await session.run(feeds);
  const outputName = session.outputNames[0];
  const raw = results[outputName].data;
  return l2Normalize(raw);
};

/**
 * Embeds every (non-degenerate) detection item's crop from the full
 * original image. Caller is responsible for having already filtered out
 * degenerate boxes (embeddingPairing.isDegenerateBox) — every item passed
 * here is cropped and embedded.
 * @param {Buffer} imageBuffer Full original image bytes.
 * @param {Array<{box_2d: Array<number>}>} items Detection items (as
 *   returned by responseParser.normalizeDetectionItems) to embed, in
 *   order.
 * @return {Promise<Array<Array<number>>>} One unit-norm embedding per
 *   item, same order.
 */
const embedItems = async (imageBuffer, items) => {
  const session = await getSession();
  const embeddings = [];
  for (const item of items) {
    const {data, width, height} = await cropBox(imageBuffer, item.box_2d);
    embeddings.push(await embedRawCrop(session, data, width, height));
  }
  return embeddings;
};

module.exports = {
  MODEL_PATH,
  getSession,
  cropBox,
  resizeShortSideTo256,
  centerCrop224,
  toNormalizedChwTensor,
  preprocessToTensor,
  l2Normalize,
  embedRawCrop,
  embedItems,
};
