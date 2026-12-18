# Local Android development

Use Node.js 20.19.4 or newer, Java 21 and the Android API 36 SDK for native
builds. Install JavaScript dependencies from the repository root:

```bash
npm ci
npm run lint
npm test -- --runInBand
EXPO_NO_DOTENV=1 npx expo install --check
```

The current app runs without Firebase. Start Metro with
`EXPO_NO_DOTENV=1 npx expo start --max-workers 1` for a compatible development
client. Use a fresh checkout for a standalone release build:

```bash
EXPO_NO_DOTENV=1 npx expo prebuild --platform android --no-install
cd android
EXPO_NO_DOTENV=1 ./gradlew :app:assembleRelease --max-workers=1 --no-daemon
```

A release APK embeds the JS bundle and works without Metro. The generated
Expo template signs the APK with a development key. See the [release notes](PUBLIC_RELEASE.md)
for SDK and signing details.

## Verify the recognition flow

Run the Jest suite for mocked provider requests, error handling, profile
storage, corrections, and overlay layout. For on-device QA, use a physical
Android device and a synthetic image from the
[benchmark generator](VISION_BENCHMARKS.md#reproduce-the-synthetic-scenes).
Point the app at a test HTTPS endpoint that implements the
[proxy contract](RECOGNITION.md#use-your-own-https-proxy).

1. On a fresh install, skip setup, choose a synthetic image and reopen
   Recognition settings.
2. Select the test HTTPS endpoint and enter its test token. Relaunch the app
   and check that the destination is restored and the token field is blank.
3. Tap **Analyze** and confirm the test endpoint receives one request.
   Return detections, tap a badge, change its label, and save corrections.
4. Disconnect the phone from the network and open **Local history**. Check
   that the edited label survives a relaunch and that **Clear history** works.
5. Remove the saved configuration and confirm the app offers setup again.

Provider errors appear separately from an empty detection result. Check the
selected model, API access, billing and quota if a live request fails. The
[historical Firebase notes](BACKEND.md) apply to the legacy Functions service.
