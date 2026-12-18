# Play Console Data safety answers

Draft answers for the Play Console **Data safety** form, derived from the
actual behavior of the current source build (`src/recognition/`,
`src/hooks/useImagePicker.js`, `src/` storage). Confirm each answer against the
final signed release before submitting. The app has no account and no
developer-operated backend, so every flow below is user-configured and
user-initiated.

## Does your app collect or share any of the required user data types?

**Yes** — photos leave the device only when the user taps **Analyze**, to the
recognition service the user configured.

## Data types

| Play data type | Collected | Shared | Notes |
|---|---|---|---|
| Photos and videos | Yes | Yes | The user's selected/captured photo is sent to the user-configured vision provider or proxy on **Analyze**. Not sent otherwise. |
| App activity (in-app actions) | No | No | Corrections are stored only in the app's private device storage. |
| Personal info | No | No | No account, name, email or phone collected by the app. |
| Location | No | No | Not requested or collected. |
| Financial info | No | No | No purchases. Provider charges are billed by the provider, not the app. |
| Health and fitness | No | No | Not applicable. |
| Messages | No | No | Not applicable. |
| Contacts | No | No | Not applicable. |
| Files and docs | No | No | On-device matching reads only user-selected crops and does not send them. |
| Device or other IDs | No | No | The app does not read an advertising ID. |

## Purposes and processing

- **Purpose:** App functionality. The image is sent solely to obtain the
  detections the user asked for.
- **Collection is required or optional:** Optional. A user can skip recognition
  setup and use the app's local correction/history features, or configure an
  on-device matching module.
- **Data is encrypted in transit:** Yes. Requests use HTTPS with redirects
  disabled.
- **Users can request data deletion:** Yes. Clear corrections with **Local
  history**; remove settings with **Remove saved recognition**. Uninstalling
  removes on-device data. Data already processed by a third-party provider is
  governed by that provider.

## Important disclosure fields (Play Console)

- The app **does not require login**.
- The app **transmits photos off-device only on an explicit user action** to a
  provider the user configures; the provider is a data recipient the user
  chooses.
- The app **does not include third-party advertising or analytics SDKs**.
- The app **does not collect data in the background**.

## Privacy policy

The live policy is at <https://pairsorter.leosforge.xyz/privacy/>; enter that
URL in **App content → Privacy policy** and in the store listing. The in-repo
[PRIVACY_POLICY.md](PRIVACY_POLICY.md) mirrors it as a draft.
