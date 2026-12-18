# Source snapshot manifest

This is a clean, single-root MIT source snapshot of PairSorter, staged for a
public GitHub source release. It is the tested `fb98b97` snapshot with the six
launcher, splash, and favicon assets replaced by the verified website brand
mark from commit `a3c071a` ("Use website brand mark for Android launcher and
splash"), plus the publication-readiness edits listed under "Publication edits
in this snapshot". The `a3c071a` change is asset-only: it rasterizes the site's
CSS `.mark` (a `#26369a` rounded square with two `#e5ec9d` bars) and does not
change `app.json`, `app.config.js`, or any source. It is staged but not
published. No repository was pushed, created, or made public as part of
producing it.

The newer `cc045b0` "both-sides and logo" matching prompt and the owner-local
on-device matching experiments in the working tree are intentionally **not**
included; they are not part of the benchmarked release baseline.

## Publication edits in this snapshot

- `examples/cloudflare-worker/index.js`: the OpenRouter model default is pinned
  to the existing `OPENROUTER_DEFAULT_MODEL` (`google/gemini-3.1-flash-lite`)
  constant instead of the rejected Gemma id, and the single upstream call uses
  the verified `redirect: 'manual'` mode so a 3xx is rejected before its body is
  read. The Worker opts in explicitly.
- `src/recognition/recognize.js`: added an optional `redirect` argument to
  `recognizePhoto` (default `'error'`) so every existing direct adapter is
  unchanged; only the `manual` path adds the explicit 3xx rejection.
- `README.md`, `docs/RECOGNITION.md`, `docs/INSTALL.md`: state that the
  published source ships only the unavailable on-device stub, and add the
  live-run/possible-vs-manual-review limitation.
- `docs/PUBLIC_RELEASE.md`, `docs/PRIVACY_DATA_SAFETY.md`, `docs/release/*`:
  point to the live privacy policy <https://pairsorter.leosforge.xyz/privacy/>
  and contact `contact@leosforge.xyz`, and separate a GitHub source release
  from the still-draft Play submission guidance.
- `firebase/functions/aiConfig.js`: removed the historical contributor first
  name from a code comment; the technical meaning is unchanged.

## Excluded from this snapshot

| Excluded | Reason |
|---|---|
| `.company/` | Internal operations and role notes. |
| `experiments/onnx-test/` | Owner-local experiment and benchmark harness. |
| `modules/local-sock-matching/android/src/owner/` | Experimental owner on-device matching implementation. |
| `firebase/functions/models/resnet18-penultimate.onnx` | Third-party ResNet-18 weights; redistribution terms unresolved. |
| `firebase/functions/test/fixtures/embedding-pairing/*.png` | Private sock-photo crop fixtures. |
| `firebase/functions/test/fixtures/issue-14-openrouter-evidence/*.json` | Recorded provider responses and diagnostics. |
| `firebase/functions/tools/replay-*.js`, `measure-embedding-cold-start.js`, `export_onnx.py` | Replay/benchmark/export tools that depend on the private fixtures and weights. |
| `firebase/functions/test/embeddingModel*.test.js` | Tests that require the private photos and the withheld weights. |
| `.env`, `firebase/functions/.secret.local` | Never tracked; contain local credentials. |
| `android/`, `ios/`, `node_modules/`, build outputs, keystores | Generated or ignored build artifacts; regenerated per the build docs. |
| Git history | Replaced with this single tree, so private commit history and author metadata are not included. |

## Dangling references resolved

- `app.config.js`: removed the `PAIRSORTER_OWNER_ONNX` package override.
- `modules/local-sock-matching/android/build.gradle`: public-stub library only;
  removed the owner source set, weight staging and ONNX Runtime dependency.
- `docs/LOCAL_DEVELOPMENT.md`, `docs/RECOGNITION.md`, `README.md`, `App.js`:
  removed owner-local build instructions and links to excluded experiments.
- `docs/VISION_BENCHMARKS.md`: replaced links to excluded fixtures with an
  in-place description.
- `docs/PUBLIC_RELEASE.md`, `docs/INSTALL.md`: rewritten without private repo,
  release or organization references.
- `firebase/functions/aiConfig.js`: replaced the private-repo `HTTP-Referer`
  with a `PAIRSORTER_REFERER` environment override.
- `.pre-commit-config.yaml`, `scripts/check-mdx-compat.py`: removed internal
  issue/ops references.
- `firebase/functions/models/README.md`: documents the withheld weights.
- `firebase/functions/aiConfig.js`: removed the historical contributor first
  name from a code comment.

## Verification performed in this snapshot

- `npm ci && npm run lint` — clean.
- `npx jest --runInBand` — 45 tests, 8 suites, all passing (2 new Worker
  regression tests: manual redirect with 3xx rejection, and the model
  override).
- `npm ci --prefix firebase/functions && npm --prefix firebase/functions run lint` — clean.
- `node --test test/*.test.js` in `firebase/functions` — 83 tests passing.
- Direct adapters unchanged: the existing recognition test still asserts
  `redirect: 'error'` for app calls; only the example Worker uses `manual`.
- Live links checked with `curl -L`: <https://pairsorter.leosforge.xyz/>
  and <https://pairsorter.leosforge.xyz/privacy/> both return HTTP 200.
- Brand assets: all six PNGs are re-rendered from the site's CSS `.mark`
  (`docs`/`assets` only); `icon` 1024×1024, `splash-icon` 1024×1024,
  `android-icon-foreground`/`background`/`monochrome` 512×512, `favicon` 48×48.
- `expo prebuild --platform android` then
  `./gradlew :app:bundleRelease --max-workers=1 --no-daemon --no-parallel` —
  BUILD SUCCESSFUL (validated for the `fb98b97` base; the asset-only change
  does not affect the manifest, SDK levels or native libraries).
- bundletool `validate` — passes.
- Base manifest — `minSdkVersion 29`, `targetSdkVersion 36`, versionCode 2,
  `allowBackup="false"`, no broad storage/media/audio permission.
- Bundle config — `PAGE_ALIGNMENT_16K` native library alignment.
- Universal APK — ABIs `arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`; all 30
  64-bit shared libraries pass ELF LOAD 16 KB alignment; zip 16 KB alignment
  verified.
- Hermes bundle scanned — no private strings, fixture names, or credentials.

## Honest limitations in this snapshot

- Results are model suggestions. Live runs can disagree with the benchmark
  scenes: a model can miss an item, split one into two boxes, or pair two
  items that are not a pair, and fold, angle, and lighting change outcomes.
  Matches are shown as confident `pair_N` or weaker `possible_N`; every
  grouping is a proposal for manual review.
- The published source ships only the unavailable on-device stub; real
  on-device matching needs the withheld ResNet-18 weights.
- `firebase/functions` code comments still carry other historical development
  references (issue/PR numbers such as `#14`). Not secrets, but internal
  context a public release may want to scrub further.
- `LICENSE` names the copyright holder (`Leo Hollnagel de Araujo`), unchanged.
- The bundled backend ResNet-18 weights, the private sock-photo crop fixtures,
  and the owner-local matching experiment remain excluded. No redistribution
  decision is implied by this snapshot.
- The six brand PNGs derive from the project's own website CSS mark. The live
  privacy policy and homepage are confirmed reachable; the Play listing
  graphics (feature graphic, screenshots) remain owner/design `TODO`s.
