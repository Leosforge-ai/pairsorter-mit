# Operate your own Firebase backend

These notes describe the historical Firebase implementation. The current
app uses [user-configured recognition](RECOGNITION.md) and local corrections.

Install the backend dependencies with `npm ci --prefix firebase/functions`.
The historical service uses Node 20 and the Firebase CLI. The checked-in
demo config is separate from the cloud Functions configuration.

For an operator-owned installation, create or select your own Firebase
project and enable billing for 2nd-generation Functions. Create the default
Firestore database in the region appropriate for your users. Grant the
Functions service identity only the database and secret access it needs.
The legacy client uses HTTP functions, so Firestore can deny direct client
reads and writes. The Functions Admin SDK uses IAM and bypasses those rules.
Configure Firestore rules and retention for your project before allowing real
traffic. The checked-in deny-all emulator rules apply to the demo only.

When authorized to configure and deploy to your own project, run:

```bash
cd firebase
firebase login
firebase functions:secrets:set OPENROUTER_API_KEY --project "$PROJECT_ID"
firebase deploy --only functions:analyzeSocks,functions:saveFeedback --project "$PROJECT_ID"
```

Set `PROJECT_ID` to your own project ID before running the commands. The
explicit flag overrides the repository's existing project alias. Enter the
OpenRouter key at the secret prompt. Configure OpenRouter provider policy
and billing for your application. Review
[Firebase Functions setup](https://firebase.google.com/docs/functions/get-started)
and the [runtime support schedule](https://cloud.google.com/functions/docs/runtime-support)
before deployment. The emulator tests use Node 20 and do not verify
availability of a new cloud deployment.

Legacy clients can be built with a public HTTPS base URL. The base is the common
regional prefix for both Functions URLs and excludes the function names:

```bash
EXPO_NO_DOTENV=1 \
  EXPO_PUBLIC_FIREBASE_FUNCTIONS_BASE_URL="https://us-central1-${PROJECT_ID}.cloudfunctions.net" \
  npx expo start
```

Check the exact URLs in your Firebase project after deployment. Use the same
base URL when generating a release bundle. The app appends `/analyzeSocks`
and `/saveFeedback`. Without the override, legacy clients use their bundled
deployed URLs. The base URL is public client configuration. Keep OpenRouter
credentials in Secret Manager or the ignored local emulator secret file.

## Public traffic blockers

The current HTTP handlers do not verify a user or App Check token, enforce
caller quotas, or provide abuse monitoring. A public caller can try to spend
the operator's model quota through analysis or write arbitrary feedback
through the Admin SDK. HTTPS protects transport. Publish a public backend
after enforcing an authorized caller or verified app policy, request size and
schema limits, throttling, budget protections, and monitored error handling.
Keep cloud credentials server-side and test controls against the exact
production endpoints before distributing a build.

Feedback currently stores corrected boxes and labels, image URI, a server
timestamp, and a confirmation flag in `sock_feedback`. That flag reflects a
user action. The service does not yet have a documented deletion or
retention process. Review feedback retention and deletion before processing production data.
