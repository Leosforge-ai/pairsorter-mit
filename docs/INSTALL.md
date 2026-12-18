# Installing PairSorter

See [GitHub Releases](https://github.com/Leosforge-ai/pairsorter-mit/releases)
for published Android APKs. A release without an APK provides source for
[building your own copy](PUBLIC_RELEASE.md). iOS installs use TestFlight
when an invitation is available, or Expo Go for development.

## Android (sideload)

1. Build a release APK (see [building and releasing](PUBLIC_RELEASE.md)) and
   copy `app-release.apk` to the device. **Use a release build for
   installing, not a debug build** — the release build embeds the JS bundle
   and runs standalone with no dev server; the debug build requires a
   reachable Metro server and is for development only.
2. On your Android phone, open the APK file. If this is your first
   time installing an app outside the Play Store, Android will prompt you
   to allow installs from that source (Settings → Apps → *your browser or
   file manager* → "Install unknown apps" → Allow). Confirm and continue
   the install.
3. Open the "Pair Sorter" app from your home screen / app drawer.
4. Grant camera and photo library permissions when prompted — the app
   needs these to analyze photos of your clothing/footwear.

A proper release keystore is required for any distribution beyond local
testing; keep signing material out of source control.

### Uninstalling
Long-press the app icon → Uninstall, same as any other Android app.

## iOS

### Option A — Expo Go (fastest, free, best for a small family group)
1. On the dev machine: `npx expo start` in the project root.
2. Install "Expo Go" from the App Store on the iPhone.
3. Scan the QR code Expo prints with the iPhone camera (or the Expo Go
   app's scanner).
4. The app loads live from the dev machine's Metro server — both devices
   need to be on the same Wi-Fi network (or use a tunnel, e.g.
   `npx expo start --tunnel`, if they aren't).

Pros: no cost, no Apple Developer account, quickest to try today.
Cons: requires the dev machine's Metro server running whenever the app is
opened; not a "just tap the icon, works offline" experience.

### Option B — EAS Build → TestFlight
1. `eas build --platform ios` (requires an Expo/EAS account and an Apple
   Developer Program membership, paid membership).
2. Submit the resulting build to TestFlight (`eas submit` or manually via
   App Store Connect).
3. Invite testers by email; they install the TestFlight app and then
   PairSorter through it, updating automatically as new builds are
   submitted.

Pros: a real, standalone app icon, works without a dev server, easy
updates for a wider group of testers.
Cons: Apple Developer membership fee, initial App Store Connect /
TestFlight setup overhead.

## Connection prerequisite (both platforms)

Current source builds use a recognition destination you configure in the app.
Full-photo recognition requires network access. Saved corrections can be read
and cleared offline. The published source ships only a stub on-device matching
module that reports itself unavailable; a build that supplies the module's own
ResNet-18 weights can compare user-supplied single-sock crops offline. Those
weights are not included here. See the [recognition setup guide](RECOGNITION.md).

## QA notes / known issues

- Release builds verified installable + bootable on Android 10 (API 29),
  Android 14 (API 34) and Android 15 (API 35) via `adb install` + launch, and
  confirmed standalone (Metro fully stopped, no `adb reverse`): renders the
  full UI with no red error screen and no dev banner.
- Expo Go camera capture and gallery selection were verified on an Android 15
  (API 35) emulator with synthetic imagery. The local guide describes the
  virtual camera setup.
