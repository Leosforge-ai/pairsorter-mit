# PairSorter privacy policy

Draft in-repo copy of the live privacy policy for the Play listing and in-app
link. The canonical published policy is
<https://pairsorter.leosforge.xyz/privacy/>; keep this file in step with it and
have qualified review before you rely on it for a store submission.

**Last updated:** 2026-12-06

PairSorter ("the app") is an image-sorting tool. This policy explains what the
app does with your information. The app has no user account and no sign-in.

## Information the app handles

- **Photos you choose.** You take a photo or select one from your library. The
  app keeps the photo on your device until you tap **Analyze**. Library access
  uses the Android system picker, so the app receives only the item you select.
- **Recognition settings.** The recognition service you choose, its model name,
  and the key or proxy token you enter are stored with the device's secure
  storage (Android Keystore / iOS Keychain). You can replace or remove this
  configuration at any time in Recognition settings.
- **Saved corrections.** When you save corrections, the app writes the boxes,
  labels and a timestamp to its private app storage on your device. **Local
  history** lets you review and clear this data.
- **If you use on-device matching.** The app reads only the crop files you
  select. It compares and reviews them on the device without an API key or
  upload and does not save the crops.

## When a photo leaves your device

PairSorter only sends an image when you tap **Analyze**. It then resizes and
JPEG-encodes the photo and sends the image and your credential in an
authorization header to the recognition service you configured:

- a third-party provider you selected (for example OpenRouter, OpenAI, Google
  Gemini or Anthropic), or
- your own HTTPS proxy.

A proxy you deploy may forward the image to a provider you configured for it.
Those providers process the request under their own terms and privacy
policies. Retention, logging and sharing depend on the service and account you
chose; review their policies. PairSorter does not send data anywhere on its
own and has no automatic fallback or retry.

## What PairSorter does not do

- It does not require or create an account.
- It does not include advertising or third-party analytics SDKs.
- It does not collect your name, contacts, location, or other app usage.
- It does not share your data with anyone other than the service you configure.

## Data retention and deletion

Saved corrections and recognition settings stay on your device until you clear
them (Local history / Remove saved recognition) or uninstall the app. You
control the photos you capture or select. To delete data held by a third-party
provider, use that provider's controls.

## Children

The app is not directed to children under 13.

## Changes

We may update this policy. The current version is posted at
<https://pairsorter.leosforge.xyz/privacy/> with its updated date.

## Contact

Questions about this policy: contact@leosforge.xyz.
