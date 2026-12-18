# Building and releasing PairSorter

This repository is a clean MIT source snapshot of PairSorter. It contains the
application source, the recognition client, the legacy Firebase function
source, documentation, and the interface assets required to build the app. It
does not contain private operation notes, personal photos, recorded provider
responses, signing material, or third-party model weights.

## What is not in this snapshot

These items are part of the internal development workflow but are withheld
here because their provenance or redistribution terms are unresolved, or
because they contain private data:

- Third-party ResNet-18 embedding weights (`firebase/functions/models/`).
  The server-side embedding-pairing code is present but disabled by default
  (`EMBEDDING_PAIRING_ENABLED` in `firebase/functions/aiConfig.js`). To use it,
  supply a model with terms you have verified and place it at the path the code
  expects.
- Recorded provider responses and sock-photo crop fixtures that were used for
  offline benchmark replay.
- The optional owner-local on-device matching implementation and its weights.
  This snapshot ships only the stub module, which reports itself unavailable,
  so the app uses an online provider for full-photo detection.

A license grant for the code does not clear third-party assets or personal
photos. Confirm the origin and redistribution rights of any material you add
before publishing it.

## Requirements

Use Node.js 20.19.4 or newer, Java 21, and the Android API 36 SDK for native
builds.

```bash
npm ci
npm run lint
npm test -- --runInBand
```

The Firebase Functions tree carries its own lint and test surface:

```bash
npm ci --prefix firebase/functions
npm --prefix firebase/functions run lint
npm --prefix firebase/functions test
```

## Android build and validation

Google Play requires new phone apps and updates to target API 36. Expo SDK 54
targets Android 16, API 36. The app sets a minimum of Android 10, API 29, in
`app.config.js`, so the generated manifest reports `minSdkVersion` 29.
PairSorter uses `com.leosforge.pairsorter`, version name `1.0.0`, and version
code `2`. Choose a version code greater than every uploaded build before
publishing. An existing installation signed with another key requires an
appropriate update signing strategy.

Use a fresh checkout and the Android API 36 SDK, Build Tools 36.0.0, NDK
27.1.12297006, and CMake 3.22.1. The generated Gradle wrapper is 8.14.3. Keep
signing files and credentials outside the repository.

```bash
npm ci
EXPO_NO_DOTENV=1 npx expo prebuild --platform android --no-install
cd android
EXPO_NO_DOTENV=1 ./gradlew :app:bundleRelease
```

This produces a local validation bundle at
`android/app/build/outputs/bundle/release/app-release.aab`. The generated Expo
template signs this local release build with its debug key. A production build
needs upload signing configured through your release process and Play App
Signing. Keep signing material and credentials out of Git. Users supply their
own recognition credentials in the app after installation.

Use bundletool to validate structure, extract the base manifest, and check the
packaging alignment. Verify each native shared library's ELF LOAD alignment,
then generate APKs and check their 16 KB zip alignment. A bundle setting alone
does not establish device compatibility.

```bash
java -jar "$BUNDLETOOL" validate --bundle="$AAB"
java -jar "$BUNDLETOOL" dump manifest --bundle="$AAB" --module=base
java -jar "$BUNDLETOOL" dump config --bundle="$AAB" | grep PAGE_ALIGNMENT
zipalign -c -P 16 4 "$APK"
```

Use a 16 KB Android device or emulator and verify with
`adb shell getconf PAGE_SIZE`. Smoke the installed non-debug build without
Metro, verify camera and selected-only Library access, and run tests against a
user-configured recognition destination. Inspect the base manifest for broad
storage, photo and audio permissions, debug components, and cleartext transport
settings. Android Library uses the system picker, camera is requested on use,
the config blocks broad media/audio access, and Android backups are disabled.

### Release validation summary

A scratch build produced a test-key AAB that passed bundletool validation. Its
manifest reported target API 36, minimum API 29, version code 2, backups
disabled, and no broad media, storage, audio or overlay permission. The AAB
requested 16 KB packaging. All packaged 64-bit shared libraries passed the ELF
LOAD alignment check, and the derived universal APK passed the 16 KB zip
alignment and signature checks. A standalone APK launched on API 29,
API 35 and API 36 devices with `getconf PAGE_SIZE` reporting `16384`; Library
selected a synthetic photo through the system picker and Camera captured a
synthetic frame. The reserved HTTPS endpoint intentionally prevented successful
live analysis in that smoke run.

[Play target API](https://support.google.com/googleplay/android-developer/answer/11926878) · [Expo SDK 54](https://expo.dev/changelog/sdk-54) · [Android 16 KB guidance](https://developer.android.com/guide/practices/page-sizes) · [Android App Bundles](https://developer.android.com/guide/app-bundle)

## Release ownership and blockers

A GitHub source release and a Google Play release are separate steps with
separate requirements. This snapshot can be published as source on GitHub
without any Play action: it needs no Play Console account, listing, or
signing, and publishing it does not create a store listing or a downloadable
binary. Everything under "Play" below applies only if the owner later pursues
a store release, and the drafts in [`docs/release/`](release/) remain drafts
until then.

For Play, the publisher needs an eligible Play Console account, verified
identity and package ownership, a protected upload key, the final listing
assets, and a support contact. For applicable new personal accounts, Play
requires at least 12 opted-in testers continuously for 14 days before applying
for production access. Complete app content and Data safety declarations
against the final release, and link a public privacy policy in the listing and
app.

The published privacy policy lives at
<https://pairsorter.leosforge.xyz/privacy/> and the support contact is
`contact@leosforge.xyz`. The in-repo [privacy policy](release/PRIVACY_POLICY.md)
and [Data safety answers](release/DATA_SAFETY.md) mirror that policy and stay
drafts until the owner confirms them for a final signed release. Store listing
copy is in [docs/release/PLAY_LISTING.md](release/PLAY_LISTING.md). See also
[privacy and Data safety preparation](PRIVACY_DATA_SAFETY.md).

[Play review requirements](https://support.google.com/googleplay/android-developer/answer/9859455) · [Play personal account testing](https://support.google.com/googleplay/android-developer/answer/14151465)

## Signed mobile release workflow

Link this checkout to your Expo project with `eas init` and commit the
resulting EAS project ID. Configure signing credentials in EAS before using CI.
For an existing Play app, use its registered upload key. For iOS, register or
confirm `com.leosforge.pairsorter` in your Apple Developer team and create
the App Store Connect app record. Initialize EAS remote versions at or above
the latest uploaded versions. Add `EXPO_TOKEN` to the GitHub repository's
Actions secrets.

From **Actions → Build signed mobile release**, choose a profile. EAS returns
the signed artifact and build details in the workflow log.

| Profile | Output | Distribution |
| --- | --- | --- |
| `android-apk` | APK | Verify on an Android emulator, then attach to a GitHub Release for sideloading |
| `android-play` | AAB | Upload to the Play Console testing track |
| `ios-testflight` | IPA | Submit through EAS or App Store Connect and distribute through TestFlight |

Use the same Android signing identity for subsequent sideload updates. A Play
installation can replace a sideload build only when their app signing
identities match. The iOS store IPA is for Apple submission. TestFlight
supplies the install on the device. Run store submissions after reviewing the
signed artifacts and their versions.
