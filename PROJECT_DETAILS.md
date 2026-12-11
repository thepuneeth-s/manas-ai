# Manas AI - Project Details

## Project Overview

Manas AI is a web-based personal AI assistant focused on conversations, project context, memory views, reminders, and external productivity connectors. The repository contains a Next.js frontend and a FastAPI backend. It supports selectable hosted AI providers and a local Ollama mode, with Supabase used for frontend authentication and server-side user-session validation.

The chat prompt identifies the assistant as developed by **Prithish Groups**. The repository does not establish individual code authorship or a separate legal owner.

> **Implementation note:** This document describes the code currently in the repository. Some screens and API routes are scaffolds, and several integrations only work when their external services and credentials are configured. See [Current Implementation and Limitations](#current-implementation-and-limitations).

## Technology Stack

### Frontend

- Next.js 14.2 with the App Router
- React 18 and TypeScript
- Tailwind CSS
- Zustand for shared client state
- Supabase JavaScript client for authentication
- Firebase for browser push messaging
- Framer Motion and GSAP for animation
- Recharts for data visualization
- React Markdown and remark-gfm for rendered assistant responses
- Lucide React icons

### Backend

- Python with FastAPI and Uvicorn
- Pydantic Settings for environment configuration and request validation
- Supabase client/API for session validation and connector data
- Gemini and Ollama service adapters for AI requests
- APScheduler for periodic reminder scans
- Firebase Admin for push delivery
- Google OAuth, Gmail, and Calendar connector services
- Cryptography utilities for stored connector secrets
- Twilio dependency for message/SMS-related integration paths

The memory API persists authenticated records in ChromaDB and uses LangChain for per-user semantic retrieval. When `MEM0_API_KEY` is configured, changed records are also mirrored to Mem0 Cloud and Mem0 results can supplement search. Embeddings for the local Chroma index are generated locally.

## Main Features

### AI Chat

The main conversation workspace is implemented in `frontend/app/home/page.tsx`.

- Select a Manas AI, Google Gemini, Ollama Cloud, or local Ollama provider/model.
- Send chat requests through the Next.js `/api/chat` proxy to the FastAPI backend.
- Render assistant messages as Markdown, including GitHub-flavored Markdown.
- Keep conversation history in browser storage and show recent conversations in the workspace.
- Optionally add web-search context from the DuckDuckGo Instant Answer API. Search can return no results; it is not a general-purpose web crawler.
- Provide response style controls and guided-learning/deep-research prompt modes.
- Accept supported text-oriented attachments such as TXT, Markdown, CSV, JSON, YAML, and log files. The chat code extracts and bounds text before adding it to a request; this is not a general document-processing or image-understanding pipeline.
- Collect response feedback and use recent conversation turns as short-lived context for later requests.
- Support browser speech recognition and speech synthesis where the browser provides those APIs. The voice workflow includes wake-word and voice-command handling.

Provider access is configuration-dependent. Manas AI uses a Gemini key configured on the backend. Gemini and Ollama Cloud can use keys entered in frontend runtime settings. Local Ollama requires the Ollama service and selected model to be installed and reachable.

### Memory Vault

- Build client-side memory records from saved conversations, projects, reminders, profile data, and AI runtime preferences.
- Search memory semantically through the authenticated backend and filter by chat, preference, task, or profile; local keyword matches remain available immediately.
- Show confidence, source, recency, pinned state, memory timeline, and local/cloud/hybrid labels.
- Synchronize a snapshot with the authenticated backend memory route when the user is signed in and not in incognito mode.

The labels and dashboard views describe the product experience; they do not imply that every memory is encrypted or stored in a cloud database. Authenticated backend memory records persist locally in ChromaDB; reminders and short-lived conversation context remain in process memory.

### Reminders

- Create reminders manually and view upcoming/today reminders.
- Set due time, priority, repeat cadence, tags, notification channels, and advance notification time.
- Complete, delete, or snooze reminders from the reminder workflow.
- Generate heuristic reminder suggestions from chat/project history. These are rule-based suggestions, not a separately trained scheduling model.
- Persist reminder snapshots in browser localStorage and sync snapshots to the authenticated backend.
- Run a backend scheduler scan every 30 seconds for eligible push alerts.
- Integrate with browser push notifications and Google Calendar when configured and authorized.

The backend currently holds synced reminder data and delivery tracking in process memory. A restart loses this server-side state; browser-local reminder data may remain on that browser.

### Projects and Recent Conversations

- Organize conversations into project workspaces and retain project context in client-side state.
- Reopen recent conversations and continue their threads.
- Surface project, profile, and chat context in memory and reminder workflows.

### Dashboard and Analytics

- Display reminders due today and upcoming, conversation highlights, memory timeline, and memory/storage summaries derived from frontend data.
- Provide an analytics page and a backend analytics route.

**Important:** The current backend analytics endpoint is a placeholder that returns zero memories and zero reminders. Do not treat it as a source of production analytics.

### Authentication and Incognito

- Frontend authentication supports Supabase email/password, Google sign-in, and phone OTP flows, subject to Supabase project configuration.
- Protected backend memory, reminder, and connector routes validate Supabase bearer tokens.
- Incognito mode suppresses local persistent history updates and memory/reminder synchronization in the frontend flows that check this mode.

The backend `/api/auth/login` and `/api/auth/register` endpoints are scaffold responses; the frontend auth screen uses Supabase directly instead of those endpoints.

### Connectors and Settings

- Google OAuth connection/disconnection and connector status.
- Gmail test email and automatic-summary routes.
- Google Calendar test event and reminder synchronization routes.
- Browser push-device registration and push delivery.
- Connector runtime toggles and SMS phone-number configuration.
- Provider/model, language, and API-key settings in the frontend.

Connector features require the related OAuth scopes, Supabase tables, Firebase credentials/configuration, and in some cases Twilio credentials. A route existing does not mean the integration is enabled in a given deployment.

## Architecture

```text
Browser
  Next.js App Router (port 3010)
  - Pages, components, client state, localStorage
  - Supabase Auth, Firebase Messaging
  - /api/chat proxy
          |
          | HTTP + Supabase bearer token
          v
  FastAPI API (port 8000)
  - Chat/provider selection and request validation
  - User-session validation for protected routes
  - Connector services and reminder scheduler
  - In-process chat, memory, and reminder state
          |
          +--> Gemini API / Ollama Cloud / local Ollama
          +--> Supabase connector tables
          +--> Google Gmail and Calendar APIs
          +--> Firebase push messaging / optional SMS provider
```

### Frontend Routes

| Route | Purpose |
| --- | --- |
| `/` | Product home/onboarding page |
| `/login`, `/register` | Supabase authentication screens |
| `/home` | Main conversation workspace |
| `/new` | Redirects to `/home` |
| `/dashboard` | Reminder and memory overview |
| `/memories` | Searchable memory vault |
| `/reminders` | Reminder planning and alerts |
| `/analytics` | Analytics interface |
| `/recents/[chatId]` | Open a saved conversation |
| `/settings` | AI provider and user settings |
| `/profile` | Profile interface |
| `/customize` | Connector and personalization settings |
| `/offline-help` | Offline Ollama help |

## Backend API

The FastAPI application is versioned as `0.1.0`. Interactive OpenAPI documentation is available at `/docs` when the backend is running.

| Endpoint | Purpose and implementation status |
| --- | --- |
| `GET /health` | Health response: `{"status":"ok","service":"manas-ai"}` |
| `POST /api/chat/` | Chat using Manas AI, Gemini, Ollama Cloud, or local Ollama; checks user session unless guest chat is enabled |
| `GET /api/ollama/status?model=...` | Check local Ollama reachability and whether the requested model is installed |
| `GET /api/memory/` | List authenticated user's in-process memory records; supports query, kind, and limit filters |
| `POST /api/memory/` | Sync memory records into the in-process store |
| `GET /api/reminders/` | List authenticated user's in-process reminder snapshot |
| `POST /api/reminders/` | Replace/sync the authenticated user's reminder snapshot |
| `POST /api/reminders/sync` | Alias for reminder snapshot sync |
| `GET /api/analytics/` | Placeholder response with zero totals |
| `POST /api/auth/login` | Scaffold response only; not a real login implementation |
| `POST /api/auth/register` | Scaffold response only; not a real registration implementation |
| `/api/connectors/google/oauth/*` | Start Google OAuth, process callback, check connection, disconnect |
| `/api/connectors/state` | Get or update authenticated user's connector toggles |
| `/api/connectors/messages/phone` | Read, save, or remove a configured phone number |
| `/api/connectors/notifications/*` | Register/unregister a push device and send push notifications |
| `/api/connectors/gmail/test` | Send a test email through the connected Google account |
| `/api/connectors/gmail/auto-summary` | Send a generated summary through the Gmail connector |
| `/api/connectors/calendar/test-event` | Create a test Calendar event |
| `/api/connectors/calendar/sync-reminders` | Create Calendar events from reminder data |

## Data and Persistence

- Conversations, runtime settings, reminders, projects, and much of the displayed memory context are stored in browser localStorage.
- User authentication is handled by Supabase Auth when the frontend environment is configured.
- Backend chat context, memory records, reminders, and reminder delivery markers use Python in-process data structures in the current routes. These are not durable across backend restarts and are not shared across multiple backend workers.
- Connector tokens, device tokens, phone numbers, and runtime state use Supabase-backed connector data access, when configured. Google refresh tokens are encrypted before storage by the connector code.
- Connector table setup SQL is in `db/` at the repository root.
- The current `useChat` hook and several basic chat component files are scaffolds; the main chat behavior is implemented directly in the `/home` page and supporting libraries.

## Repository Layout

```text
.
├── backend/
│   ├── app/api/routes/       # FastAPI route handlers
│   ├── app/core/             # Settings, security, connector crypto
│   ├── app/db/               # Supabase connector data access
│   ├── app/services/         # AI, reminders, Google, and notifications
│   └── requirements.txt
├── frontend/
│   ├── app/                  # App Router pages and API proxies
│   ├── components/           # UI, chat, auth, reminders, layout
│   ├── hooks/                # Chat-adjacent state and feature hooks
│   ├── lib/                  # API, auth, storage, connector helpers
│   ├── store/                # Zustand stores
│   └── types/                # TypeScript types
├── db/                       # Supabase connector table SQL
├── assets/                   # Animation/demo assets
├── docker-compose.yml
├── start-dev.sh
├── start-dev.bat
└── PROJECT_DETAILS.md
```

## Local Development Setup

### Prerequisites

- Node.js and npm
- Python 3.9 or newer, plus `venv`
- Credentials only for the external services you intend to use

### Install Dependencies

```bash
# Backend environment
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt

# Frontend dependencies
cd frontend
npm install
cd ..
```

### Configure Environment

Backend settings are loaded from `backend/.env` when running from the backend directory. Frontend settings are loaded from `frontend/.env.local`.

Common backend variables include:

- `GEMINI_API_KEY` or `MANAS_GEMINI_API_KEY`
- `SUPABASE_URL`, `SUPABASE_KEY`
- `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`
- `FIREBASE_CREDENTIALS`
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` when using SMS-related functionality
- `CORS_ORIGINS`

Common frontend variables include:

- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- Firebase web app settings: `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`, and `NEXT_PUBLIC_FIREBASE_VAPID_KEY`

Never commit real credentials. Use the least-privileged keys supported by each integration and configure production secrets outside source control. The backend connector storage may require a Supabase service-role key; never expose that key to the browser.

### Run Locally

```bash
# Start backend from repository root
source .venv/bin/activate
cd backend
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

In another terminal:

```bash
cd frontend
npm run dev
```

- Frontend: `http://localhost:3010`
- Backend: `http://localhost:8000`
- API docs: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/health`

The repository also includes `./start-dev.sh` for macOS/Linux and `start-dev.bat` for Windows. The shell script can create `.venv` and install backend requirements when needed; install frontend npm dependencies before using it. Docker Compose publishes the same ports and expects the corresponding environment files.

## Build and Quality Commands

From `frontend/`:

```bash
npm run build
npm run lint
```

The configured lint script is `next lint`; confirm it is supported by the installed Next.js tooling if linting fails. Backend API docs are generated by FastAPI at runtime. No automated test-suite results are claimed in this document.

## Current Implementation and Limitations

- **Auth endpoints:** Backend login/register routes return scaffold messages. Real frontend authentication uses Supabase Auth.
- **Analytics API:** Returns hard-coded zero totals; dashboard analytics should not be treated as persisted server analytics.
- **Backend memory:** Memory records persist in the local ChromaDB index under `backend/data/chroma` by default; configure `CHROMA_PERSIST_DIRECTORY` to select another persistent path. Reminders remain in-process and are not durable across restarts.
- **Conversation context:** Backend conversation turns are held in a bounded in-memory cache; saved conversation history is primarily browser-side.
- **Vector memory:** The memory API upserts records into ChromaDB and performs per-user semantic retrieval through LangChain. Mem0 Cloud mirroring/search is optional and requires `MEM0_API_KEY`; without it, storage and retrieval remain local.
- **Privacy:** Browser localStorage is not encrypted storage. The UI's local-vault wording should not be interpreted as a cryptographic guarantee.
- **Connectors:** Google, Firebase, and SMS behavior requires valid provider setup, consent/scopes, and database configuration.
- **Availability:** LLM response availability, model access, quotas, browser speech APIs, and push support depend on the selected provider and runtime environment.
- **Production readiness:** Persist `CHROMA_PERSIST_DIRECTORY` on durable storage in container deployments, configure production secrets and origins, verify OAuth/push setup, and run build, lint, integration, and security checks.
