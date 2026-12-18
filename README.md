# PairSorter 🧦👟

PairSorter is a React Native app that analyzes photos of socks, clothing, and
footwear and groups matching items. Take a photo or select one from the gallery,
then review and correct the labels on the image. Confirmed edits are saved
on the device.

- [Install a release build](docs/INSTALL.md)
- [Run PairSorter locally on Android](docs/LOCAL_DEVELOPMENT.md)
- [Read the December 2026 vision benchmarks](docs/VISION_BENCHMARKS.md)
- [Read the legacy Firebase backend notes](docs/BACKEND.md)
- [Review public source and Google Play release preparation](docs/PUBLIC_RELEASE.md)

## Recognition setup

Choose a destination in **Recognition settings** and enter your own key or
proxy token. OpenRouter defaults to Gemini 3.1 Flash-Lite. OpenAI, Google Gemini,
Anthropic, and your own HTTPS proxy are also available. Setup can be skipped
and reopened from the home screen. Selecting or taking a photo keeps it on
the device until you tap **Analyze**.

PairSorter sends one request to the selected destination. A failure appears
in the app so you can retry or change the settings. Tap a badge or open
**Review detections** to correct a label. The list includes every detection,
including items too crowded for an image badge. The photo highlights the
selected region after you close the editor. Use **Save corrections** to keep
your changes. **Local history** shows the saved labels and can delete the
correction history.

The published source ships only a stub on-device matching module that reports
itself unavailable, so full-photo detection uses an online provider. A build
that supplies the module's own ResNet-18 weights can compare pre-cropped socks
on the device without uploading them or a key; those weights are not included
here. See [recognition setup](docs/RECOGNITION.md) for what the stub does and
does not do.

## Vision model benchmarks

**December 2, 2026.** The first three rounds used small, labeled synthetic
image sets. A separate benchmark used three related real photos. The accuracy,
latency, and costs describe these runs.

- **Initial screen (5 scenes).** Paid Gemma 4 26B localized all 12 socks and
  linked all four pairs, but reported three false positives on the negative.
  Grok 4.7 counted correctly on all five scenes. Swapping Qwen3-VL 30B's X/Y
  coordinates raised box F1 from 0.26 to 0.96. Llama Scout and Qwen3.8 Flash
  returned HTTP 429 on their probes.
- **Fresh holdout (7 scenes).** Paid Gemma matched all 18 boxes and three of
  five pairs at a 2.12 s median. Swapping Qwen's axes raised box F1 from 0.22
  to 1.00, but pair F1 reached only 0.42. Grok returned four usable responses
  at a 25.41 s median across all attempts. The other three reached the
  deadline without usable output.
- **Free-route retest (3 scenes).** Both free Gemma routes returned HTTP 429.
  Neither NVIDIA route produced JSON at 600 tokens. At 3,000 tokens, Nemotron
  3.5 Super VL returned valid results on 2/3 scenes at an 8.40 s median, and
  Nano Omni on 1/3 at a 29.72 s median. Neither completed the overlap scene.
  OpenRouter reported $0 in returned usage.
- **Real-photo cost benchmark (3 related photos).** Grok led with box and
  pair F1 of 1.00, versus 0.91 and 0.50 for paid Gemma 4 26B. At one request
  per photo, 15 photos per week project to **$0.00249 for paid Gemma** and
  **$0.33516 for Grok** before retries and fees. At 65 photos per month, the
  same rates project to **$0.0107887 for paid Gemma** and **$1.45236 for Grok**.
- **Flagship ZDR check (2 synthetic scenes).** Paid Gemma and GPT-6.2 Astra
  both matched all eight boxes and all three pairs. Their measured costs for
  the two attempts were $0.000304 and $0.047028, respectively.

**December 4, 2026.** A 42-call comparison on seven photos tested a second
inference pass and a contrast change against the current single unadjusted
full-photo Gemini 3.1 Flash-Lite call. Neither improved results consistently, so
the app keeps the current call. The detector-crop arm tied **5/7 strict
confirmations** and lower false confirmations but recovered fewer provisional
pairs and raised the modeled cost from **$0.08396 to $0.10441** at 65 photos
per month. A duplicate filter also did not ship: its only candidate depicted two
distinct socks, and no exact genuine duplicate has saved box geometry, so repeat
detections with little overlap remain and the user corrects labels.

See the [full benchmark report](docs/VISION_BENCHMARKS.md) for per-model
scores, cost, routing details, and reproducible synthetic inputs.

## Checks

From the repository root:

```bash
npm ci
npm ci --prefix firebase/functions
npm run lint
npm test -- --runInBand
npm --prefix firebase/functions run lint
npm --prefix firebase/functions test
```
