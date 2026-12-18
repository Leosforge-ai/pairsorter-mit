# PairSorter — Google Play listing copy

Draft copy for the Play Console store listing. Use the short description and
the full description as-is (within Play's 80- and 4000-character limits). The
contact, website and privacy-policy fields are filled in; the remaining
graphics `TODO`s are owner/design items. This copy describes the actual app
behavior: no account, on-device corrections, and user-supplied recognition
credentials. It makes no performance or accuracy claims.

## App name (30 char max)

`PairSorter`

## Short description (80 char max)

`Sort photographed socks and clothing into matching pairs on your device.`

Character count: 71.

## Full description (4000 char max)

```
PairSorter helps you group physical items such as socks, gloves and shoes by
taking a photo and reviewing the matches.

Take a new photo or pick one from your library. PairSorter asks the vision
service you configure to detect the items and their positions, then draws
labels over the photo. Tap any label or open the detection list to correct a
match, and save your corrections in the app. The list shows every detection,
including items too crowded for an on-photo label, and the photo highlights the
region you select.

You choose the recognition service. PairSorter ships with presets for
OpenRouter, OpenAI, Google Gemini and Anthropic, and it also supports your own
HTTPS proxy. Enter your own key or proxy token in Recognition settings; setup
can be skipped and reopened at any time. Each Analyze tap sends one request to
the service you chose. PairSorter has no automatic fallback and no retry.

Your corrections stay on your device, in the app's private storage. Open Local
history to review them, and clear them at any time. PairSorter has no user
account and no sign-in.

An optional on-device matching mode compares crops you select and reviews them
without an API key or upload when the device build includes the matching
module.

PairSorter is open source under the MIT license.
```

## Graphics and metadata (TODO — owner/design)

- App icon (512 x 512 PNG): the project icon is available at `assets/icon.png`.
- Feature graphic (1024 x 500 PNG): TODO.
- Phone screenshots (minimum 2): TODO; a synthetic-photo screenshot is
  acceptable and avoids personal data.
- Category: `Tools` (or `Photography`).
- Contact email: `contact@leosforge.xyz`.
- Website: `https://pairsorter.leosforge.xyz/`.
- Privacy policy URL: `https://pairsorter.leosforge.xyz/privacy/`.
- Content rating questionnaire: complete in the Console; the app has no ads,
  no user-generated public content and no in-app purchases.

## Release notes (first release)

```
First release. Photograph socks and clothing and review matching pairs on
device. Configure your own recognition service and correct the results.
```
