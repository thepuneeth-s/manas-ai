# Firebase Setup For manas-ai-pm

This project already has realtime notification code wired on frontend and backend.
To activate it for your Firebase project `manas-ai-pm`, finish the steps below.

## 1) Create Web App In Firebase Console
1. Open Firebase Console -> Project `manas-ai-pm` -> Project settings -> General.
2. Under "Your apps", click the Web icon (`</>`).
3. Register app name: `manas-ai-pm-web`.
4. Copy these values from Firebase config:
- apiKey
- appId
- messagingSenderId (already known: `944075385238`)

## 2) Enable Cloud Messaging + Web Push Certificate
1. Go to Firebase Console -> Cloud Messaging.
2. Under Web configuration, create/generate Web Push certificate key pair.
3. Copy the public key (VAPID key).

## 3) Update Frontend Environment
Edit `frontend/.env.local` and replace placeholders:
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_VAPID_KEY`

Already prefilled for your project:
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID=manas-ai-pm`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=manas-ai-pm.firebaseapp.com`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=manas-ai-pm.firebasestorage.app`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=944075385238`

## 4) Add Firebase Admin Service Account For Backend
1. Firebase Console -> Project settings -> Service accounts.
2. Click "Generate new private key" and download JSON.
3. Save as `backend/config/manas-ai-pm-firebase-admin.json`.
4. Backend env is already set:
- `FIREBASE_CREDENTIALS=./config/manas-ai-pm-firebase-admin.json`

## 5) Run Supabase SQL (Required)
Run these files in Supabase SQL editor:
- `backend/db/google_connector_tokens.sql`
- `backend/db/connector_device_tokens.sql`
- `backend/db/connector_runtime_state.sql`

## 6) Restart And Verify
1. Restart backend and frontend.
2. Sign in.
3. Enable Messages or Notifications connector in Customize.
4. Accept browser notification permission.
5. Send a chat message and verify push arrives.

## Runtime Behavior
- App open: foreground notification banner from browser Notification API.
- App closed/background: Firebase service worker notification.
- Server-originated dispatch: chat writes + reminder sync + due reminder scan from backend.
