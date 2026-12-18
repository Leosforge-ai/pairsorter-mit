# Recognition setup

On first launch, choose a recognition destination or continue without one.
Open **Recognition settings** any time to change the destination, model, or
credential. The app keeps one active configuration in the platform's
SecureStore. A blank key field preserves the saved key when the provider and,
for a proxy, the normalized endpoint match. Selecting the experimental
local provider keeps the preceding online configuration in device secure
storage so you can switch back without reentering its key. **Remove saved recognition and credential** clears
the saved configuration. On platforms without SecureStore, saving is unavailable.

| Destination | Credential | Default model |
|---|---|---|
| OpenRouter | Your OpenRouter API key | `google/gemini-3.1-flash-lite` |
| OpenAI | Your OpenAI project API key | `gpt-5.4-mini` |
| Google Gemini | Your Gemini API key | `gemini-3.8-flash` |
| Anthropic | Your Claude workspace API key | `claude-sonnet-5-5` |
| My HTTPS proxy | Your proxy's bearer token | Set by the proxy operator |

The model field accepts a vision-capable ID from the selected provider. Existing saved models stay selected. To switch an existing OpenRouter profile to Gemini 3.1 Flash-Lite, update its model field.
When a model returns `[xmin, ymin, xmax, ymax]`, enable **Model returns X/Y
boxes**. OpenRouter may bill even when a model's output fails validation.
Each **Analyze** tap makes one HTTPS request with redirects disabled. The
app has no automatic fallback or retry. OpenRouter requests also disable
upstream provider fallback.

A compact badge stays near the center of its detection, with a short line
when it must move outside the box. The photo shows an outline for the
selected detection. In a crowded photo, **Review detections** lists every item
with its crop and current label. An image badge and its list row open the
same editor. The edited or selected region stays highlighted on the photo
when you close the editor.

The app does not remove duplicate detections. A model can return the same
physical item twice, and the current screen cannot tell a genuine duplicate
from two distinct socks that overlap, so it keeps every detection for you to
correct. See the [duplicate detections note](VISION_BENCHMARKS.md#duplicate-detections).

Results are model suggestions, not ground truth. Live runs can disagree with
the benchmark scenes: a model may miss an item, split one item into two boxes,
or pair two items that are not a pair, and lighting, fold, and angle can change
the outcome. Because a match is only ever shown as a confident `pair_N` or a
weaker `possible_N`, treat every grouping as a proposal and use the manual
**Review detections** editor to confirm or correct it before relying on it.

Firebase and its owner credentials are unnecessary for this flow. The app
saves only corrected boxes, labels and timestamps to its private documents
directory. **Local history** works without a connection and offers **Clear
history**.

## Use your own HTTPS proxy

Enter the full endpoint URL and your proxy bearer token. The endpoint must
accept a JSON `POST` with `Authorization: Bearer <token>` and the body
`{"imageBase64":"…","mimeType":"image/jpeg"}`. Return HTTP 200 and JSON
`{"detections":[{"box_2d":[100,200,300,400],"label":"pair_1"}]}`.
Use `{"detections":[]}` for a successful empty result. Box coordinates are
`[ymin,xmin,ymax,xmax]` normalized to 0–1000. Labels are `pair_N`,
`possible_N` or `single`. Use standard HTTP errors for failed requests.

The [Cloudflare Worker example](../examples/cloudflare-worker/index.js)
implements this contract at `/analyze` with a 2 MiB JSON request limit and
one OpenRouter call. To operate it on your own account, run Wrangler from
`examples/cloudflare-worker`, set the `PAIRSORTER_TOKEN` and
`OPENROUTER_API_KEY` Worker secrets, then deploy the Worker. Set the optional
`OPENROUTER_MODEL` variable to override the Flash-Lite default
(`google/gemini-3.1-flash-lite`). In the app, enter the
deployed HTTPS URL ending in `/analyze` and the value of `PAIRSORTER_TOKEN`.
The upstream OpenRouter API key stays in the Worker secret store.

The example Worker sends its single upstream request with redirects disabled by
the `manual` fetch mode and rejects any upstream HTTP 3xx before reading the
response body. It needs no Cloudflare compatibility flag.

## Experimental on-device matching

An optional on-device matching module appears as **On-device ONNX
(experimental)** in onboarding and **Recognition settings** when a native
implementation is present. This source snapshot ships only the stub module,
which reports itself unavailable, so the app uses an online provider for
full-photo detection. A build that supplies the module's ResNet-18 weights
performs the on-device comparison described below. Choose 2–24 different,
tight, upright crops with one sock per image, then tap **Compare locally**. It
uses the Android Files picker with its local-only option, requests no API key
and makes no network requests for matching. Keep the files on the device for
airplane-mode use. Select an online provider such as OpenRouter / Gemini 3.1 Flash-Lite for full-photo detection. The ONNX model compares crops supplied by the
user. Full-photo sock detection, drawing boxes and hybrid reranking are
outside this experimental flow.

Review **Confirmed candidates**, **Possible pairs** and **Unmatched**. Tap
a crop to edit its label. Use the same pair number and tier on both matching
crops. These edits last for the current crop session. The app does not save
crop files or corrections from this flow. Confirmed candidates are model
suggestions without a calibrated probability. Review each suggested pair.

For the strongest available mode, export a manually outlined transparent
PNG per sock. The alpha channel is composited on neutral gray. When any
image is opaque the app retains its background and limits all suggestions
to **Possible**. There is no automatic foreground mask. A batch of only
two crops also tops out at **Possible**, since there is no competing
candidate. Use images of at most 8 megapixels.

The candidate rule requires whole-crop cosine strictly above .80 and a
positive margin over every competitor at either endpoint in both views.
It requires both margins to exceed .02 for **Confirmed**. The first view
uses the prototype's center-window and wood hue filter. The second fits
the whole crop inside 208 × 208 on a 224 × 224 gray canvas. The app's
transparent crop affects both views, and it uses bilinear resizing for the
whole view. The earlier experiments used an opaque hand-oriented baseline,
a separate manual outline in the whole view and Lanczos resizing. The app
uses the orientation the user supplies after Android applies image metadata.
The app's thresholds carry over from the experiment and have no independent
calibration for these inputs. In a host replay of the earlier 17-crop photo,
the alpha-cutout path marked I–Q possible. The opaque path marked I–Q and
H–O possible. The earlier manually outlined pipeline surfaced I–Q as
confirmed and H–O as possible on that layout.

The owner corrected the reference for the 09:49:56 validation photo to four
true pairs, three clear. The fluorescent label is hidden and the exact
crop IDs for the other pairs remain unconfirmed. The original annotation
covered two candidate edges. Any recall derived from that two-pair
denominator is superseded. No corrected recall can be calculated without
the owner-confirmed crop-to-pair mapping. In the app-equivalent host
replay, J–O was the only suggestion, confirmed with alpha cutouts and
possible with opaque crops. Both runs abstained on the provisional G–I
edge.

The reference weights for this experimental flow are not included in this
source snapshot because their redistribution terms are unresolved.
