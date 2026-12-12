# CognitiveAid Firebase setup

One Firebase project serves one organisation. The Android app connects automatically to the default CognitiveAid project. It can also read a trusted organisation's HTTPS setup link. Deploying rules, changing project configuration and granting staff roles require the appropriate Firebase or Google Cloud permissions.

## Configure an organisation

1. Create a Firebase project with a default Cloud Firestore database. Add a Firebase **Web** app and copy its public Project ID, Web App ID, API key and Auth domain.
2. Enable **Email/Password** in Firebase Authentication. The app maps the User ID to an internal login identifier. It does not ask the player for an email address or send verification mail.
3. In this directory, install the locked dependencies with `npm ci`. Sign in to the Firebase CLI and deploy the rules and indexes. Wait for the indexes to finish building.

```bash
npx firebase login
npx firebase deploy --only firestore --project PROJECT_ID
```

4. In the trusted Firestore console, create the document `public/connection` with these fields. Use the matching project's public Web app settings.

| Field | Type | Value |
| --- | --- | --- |
| `version` | Number | `1` |
| `projectId` | String | Firebase project ID |
| `appId` | String | Firebase Web App ID |
| `apiKey` | String | Firebase public Web API key |
| `accountGeneration` | Number | `2` |
| `registrationOpen` | Boolean | `true` |
| `passwordAccounts` | Boolean | `true` |

5. Copy `public/setup.example.json` to `public/setup.json` and enter the organisation name and public Web app settings. Keep `version` at 1 and use the default `PROJECT_ID.firebaseapp.com` Auth domain. Deploy Hosting and open the resulting HTTPS `/setup.json` URL. If the project already hosts a site, add this file to that site's deployment.

```bash
npx firebase deploy --only hosting --project PROJECT_ID
```

## Manage staff

Ask the staff member to register in the app and confirm their Firebase Authentication UID. An administrator with Google Cloud IAM access can use Application Default Credentials to grant or revoke access. The role script checks that the UID belongs to a current profile.

```bash
gcloud auth application-default login
node admin.mjs PROJECT_ID role STAFF_UID specialist
node admin.mjs PROJECT_ID role ADMIN_UID admin
node admin.mjs PROJECT_ID role STAFF_UID player
```

Specialists and Admins can view synced student analytics. Their own sessions remain private practice. Staff role changes apply on the next protected request. The dashboard checks the role every 15 seconds while open.

## Data and verification

Firestore Rules restrict summaries and progress to the account owner and restrict detailed student analytics to authorised staff. The app submits the summary and detail together in a Firestore transaction, with a difficulty checkpoint when eligible. Staff analytics pages contain synced student data.

Run `npm test` with Node 24 and Java 21. This starts the Authentication and Firestore emulators for an isolated demo project. For a two-device check, play a short session with a test Player account and wait for sync. Verify the history and saved difficulty from a second sign-in, then check the student directory and CSV export with a test staff account.
