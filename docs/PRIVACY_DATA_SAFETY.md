# Privacy and Play Data safety preparation

This inventory describes current source builds. The release operator must
review the actual release against the live privacy policy
(<https://pairsorter.leosforge.xyz/privacy/>) and support contact
(`contact@leosforge.xyz`).

| Action | Data flow |
|---|---|
| Camera or Library | The app accepts an explicitly selected or captured photo. Android Library uses the system picker. Camera access is requested on use. |
| Configure recognition | The active destination, model, and credential are kept in SecureStore. The user can replace or remove the configuration. |
| Compare locally (owner-local build) | The app reads explicitly selected crop files from the Android Files picker. It compares and reviews them on-device without an API key or uploads. The app keeps crop URIs and labels in session memory. |
| Analyze | The app resizes and JPEG-encodes the photo. The selected provider or HTTPS proxy receives the image and the credential in an authorization header. A proxy may forward the image to its configured provider. |
| Save corrections | The app saves the boxes, labels, and timestamp in its private documents directory. Local history can be cleared in the app. |

Provider and proxy operators may process request metadata and image data
under their own terms. Retention and sharing depend on the selected service
and account settings. Review those policies and the final transport paths
when preparing Play Console disclosures. The app has no user account flow.

[Play Data safety guidance](https://support.google.com/googleplay/android-developer/answer/10787469) · [Play App content and privacy policy](https://support.google.com/googleplay/android-developer/answer/9859455)
