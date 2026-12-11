# Manas AI Production Deployment Checklist

Use this file as a fill-and-copy template for production deployment.

Production frontend domain:
https://manas-ai.vercel.app

Set your backend production domain first, then replace this placeholder everywhere below:
https://YOUR_BACKEND_DOMAIN

## 1) Backend env template (host on Render/Railway/Fly/Cloud Run)

Copy these into your backend hosting provider environment variables.

MANAS_GEMINI_API_KEY=
GEMINI_API_KEY=
OLLAMA_CLOUD_API_KEY=
OLLAMA_CLOUD_CHAT_URL=https://ollama.com/api/chat
OLLAMA_LOCAL_CHAT_URL=http://localhost:11434/api/chat
LLM_REQUEST_TIMEOUT_SECONDS=60
SUPABASE_URL=
SUPABASE_KEY=
ALLOW_GUEST_CHAT=false
MEM0_API_KEY=
SECRET_KEY=
FIREBASE_CREDENTIALS=
GOOGLE_OAUTH_CLIENT_ID=
GOOGLE_OAUTH_CLIENT_SECRET=
GOOGLE_OAUTH_TOKEN_URL=https://oauth2.googleapis.com/token
GOOGLE_OAUTH_REDIRECT_URI=https://YOUR_BACKEND_DOMAIN/api/connectors/google/oauth/callback
GOOGLE_OAUTH_FRONTEND_REDIRECT_URL=https://manas-ai.vercel.app/customize
GOOGLE_CONNECTOR_TOKENS_TABLE=connector_google_oauth_tokens
CONNECTOR_DEVICE_TOKENS_TABLE=connector_device_push_tokens
CONNECTOR_SMS_NUMBERS_TABLE=connector_sms_numbers
CONNECTOR_RUNTIME_STATE_TABLE=connector_runtime_state
GOOGLE_CALENDAR_ID=primary
GOOGLE_CALENDAR_TIMEZONE=Asia/Kolkata
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM_NUMBER=
CORS_ORIGINS=["https://manas-ai.vercel.app"]

Backend start command (example):
uvicorn app.main:app --host 0.0.0.0 --port $PORT

Health check URL after deploy:
https://YOUR_BACKEND_DOMAIN/health

## 2) Vercel env template (frontend project root = frontend)

Copy these into Vercel Project Settings > Environment Variables.

NEXT_PUBLIC_API_URL=https://YOUR_BACKEND_DOMAIN
MANAS_API_URL=https://YOUR_BACKEND_DOMAIN
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_FIREBASE_VAPID_KEY=

Recommended scope in Vercel:
- Production: all above
- Preview: optional copy if you test preview deployments
- Development: optional for local parity

## 3) Provider console updates

Google Cloud OAuth:
- Authorized JavaScript origins: https://manas-ai.vercel.app
- Authorized redirect URI: https://YOUR_BACKEND_DOMAIN/api/connectors/google/oauth/callback

Supabase Auth:
- Site URL: https://manas-ai.vercel.app
- Add redirect URLs used by your app auth flow

Firebase:
- Add authorized domain: manas-ai.vercel.app

## 4) Security checklist

- Keep all secret keys only in backend host env vars.
- Use only NEXT_PUBLIC_* values for browser-exposed frontend vars.
- SUPABASE_KEY must be service_role for backend connector token operations.
- Rotate any keys that were previously exposed in local files/screenshots/logs.
- Do not commit backend .env or frontend .env.local.

## 5) Final verification

- Frontend opens at https://manas-ai.vercel.app
- Backend health is OK at https://YOUR_BACKEND_DOMAIN/health
- Login works
- Chat works
- Reminders sync works
- Google OAuth connect and callback succeed
- No CORS errors in browser console
