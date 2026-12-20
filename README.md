# Manas AI - Premium AI Memory Assistant

A full-stack AI assistant with a Next.js frontend and FastAPI backend for chat, memory management, reminders, and analytics.

## 🌐 Live Website

[https://manas-ai-web.vercel.app/](https://manas-ai-web.vercel.app/)

## Built With

[![Next.js](https://img.shields.io/badge/Next.js-14-000000?logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Python](https://img.shields.io/badge/Python-3.9%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

**Vector memory search:**
[![ChromaDB](https://img.shields.io/badge/ChromaDB-5A67D8)](https://www.trychroma.com/)
[![LangChain](https://img.shields.io/badge/LangChain-1C3C3C)](https://www.langchain.com/)
[![Mem0](https://img.shields.io/badge/Mem0-optional-303030)](https://mem0.ai/)

## ✨ Features

- **🤖 AI Chat** - Conversational interface powered by Gemini
- **🧠 Memory Management** - Vector memory search with ChromaDB and LangChain. Optional Mem0 Cloud sync and search are available with `MEM0_API_KEY`.
- **⏰ Reminders** - Schedule and manage reminders with intelligent scheduling
- **📊 Analytics** - Track memory usage and interaction patterns
- **🎨 Modern UI** - Beautiful, responsive interface built with Next.js and Tailwind CSS
- **🔐 Authentication** - Secure user management and API authentication
- **⚡ Real-time Updates** - Live updates and notifications

## 📂 Project Structure

```
manas-ai/
├── frontend/              # Next.js 14 TypeScript Application
│   ├── app/              # App Router with pages and API routes
│   ├── components/       # Reusable React components
│   ├── hooks/            # Custom React hooks
│   ├── store/            # State management with Zustand
│   ├── types/            # TypeScript type definitions
│   └── lib/              # Utilities and helpers
├── backend/              # FastAPI Python Application
│   ├── app/
│   │   ├── api/         # API route handlers
│   │   ├── core/        # Configuration and security
│   │   ├── db/          # Database integrations
│   │   ├── models/      # Database models
│   │   ├── schemas/     # Pydantic validation schemas
│   │   ├── services/    # Business logic
│   │   └── utils/       # Helper utilities
│   └── requirements.txt  # Python dependencies
├── docker-compose.yml   # Docker configuration
└── .env*               # Environment files (create for local dev)
```

## 🚀 Quick Start

### Prerequisites

- Node.js 18+ and npm
- Python 3.9+
- Virtual environment (`venv` or `conda`)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/thepuneeth-s/manas-ai.git
   cd manas-ai
   ```

2. **Setup backend:**
   ```bash
   # Create virtual environment
   python3 -m venv .venv
   source .venv/bin/activate  # On Windows: .venv\Scripts\activate
   
   # Install dependencies
   cd backend
   pip install -r requirements.txt
   cd ..
   ```

3. **Setup frontend:**
   ```bash
   cd frontend
   npm install
   cd ..
   ```

### Environment Configuration

1. **Backend:**
   ```bash
   cp backend/.env.example backend/.env
   # Edit backend/.env with your API keys:
   # - GEMINI_API_KEY: Get from Google AI Studio
   # - SUPABASE_URL & SUPABASE_KEY: From Supabase dashboard
   # - MEM0_API_KEY: From Mem0 platform
   ```

2. **Frontend:**
   ```bash
   cp frontend/.env.local.example frontend/.env.local
   # Update with your API endpoints
   ```

## 🏃 Running the Application

### Option 1: Automated Script (macOS/Linux)

```bash
./start-dev.sh
```

This starts both backend and frontend in the background with proper logging.

### Option 2: Manual - Backend & Frontend Separately

**Start Backend:**
```bash
source .venv/bin/activate
cd backend
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Backend will be available at: `http://localhost:8000`
- API Documentation: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`
- Health Check: `http://localhost:8000/health`

**Start Frontend (in a new terminal):**
```bash
cd frontend
npm run dev
```

Frontend will be available at: `http://localhost:3010`

For the deployed production website, visit [https://manas-ai-web.vercel.app/](https://manas-ai-web.vercel.app/).

### Option 3: Docker

```bash
docker-compose up
```

## 📦 Available Commands

### Frontend

```bash
npm run dev      # Start development server
npm run build    # Production build
npm run start    # Start production server
npm run lint     # Run ESLint
```

### Backend

```bash
# Development server with auto-reload
uvicorn app.main:app --reload --port 8000

# Production server
uvicorn app.main:app --host 0.0.0.0 --port 8000

# Run tests (when tests are added)
pytest

# Database migrations (when using alembic)
alembic upgrade head
```

## 🛠️ Tech Stack

### Frontend
- **Framework:** Next.js 14 with App Router
- **Language:** TypeScript
- **Styling:** Tailwind CSS
- **UI Components:** Custom React components and Radix UI primitives
- **State Management:** Zustand
- **HTTP Client:** Axios/Fetch API
- **Icons:** Lucide React

### Backend
- **Framework:** FastAPI with Python 3.9+
- **Server:** Uvicorn
- **Database:** Supabase (PostgreSQL)
- **AI:** Gemini API and Ollama for chat
- **Vector index:** Persistent ChromaDB collection with local embeddings
- **Semantic retrieval:** LangChain retriever with per-user filtering
- **Optional cloud memory:** Mem0 Cloud sync and search (`MEM0_API_KEY`)
- **Authentication:** JWT with python-jose
- **Validation:** Pydantic v2 with pydantic-settings
- **Task Scheduling:** APScheduler

## 🔑 API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user

### Chat
- `POST /api/chat/` - Send a chat message

### Memory
- `GET /api/memory/?query=...&kind=preference&limit=5` - List memories or semantically search the authenticated user's Chroma index
- `POST /api/memory/` - Save or sync memories to persistent Chroma storage

### Reminders
- `GET /api/reminders/` - List logged-in user's synced reminders
- `POST /api/reminders/` - Sync full reminder snapshot for logged-in user
- `POST /api/reminders/sync` - Sync full reminder snapshot (alias endpoint)

### Analytics
- `GET /api/analytics/` - Get analytics for the current user

### Connectors
- `GET /api/connectors/google/oauth/start` - Start per-user Google OAuth flow
- `GET /api/connectors/google/oauth/callback` - Backend callback for Google OAuth code exchange
- `GET /api/connectors/google/status` - Check logged-in user's Google connector status
- `POST /api/connectors/google/disconnect` - Revoke logged-in user's Google connector connection
- `GET /api/connectors/state` - Fetch logged-in user's server-side connector runtime toggles
- `POST /api/connectors/state` - Sync logged-in user's server-side connector runtime toggles
- `POST /api/connectors/gmail/test` - Send Gmail connector test email
- `POST /api/connectors/gmail/auto-summary` - Send realtime Gmail summary for logged-in user
- `POST /api/connectors/calendar/test-event` - Create Google Calendar test event
- `POST /api/connectors/calendar/sync-reminders` - Sync realtime reminders into Google Calendar

Google Cloud OAuth setup notes:
- Add backend callback URI to your Google OAuth client redirect URIs: `http://localhost:8000/api/connectors/google/oauth/callback`
- For production, replace localhost with your API domain callback URL.

## 🌐 Environment Variables

### Backend (.env)
```env
GEMINI_API_KEY=your_api_key
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your_service_key
# Optional: enables Mem0 Cloud memory sync and search
MEM0_API_KEY=your_mem0_api_key
CHROMA_PERSIST_DIRECTORY=./data/chroma
CHROMA_MAX_DISTANCE=0.75
SECRET_KEY=your_jwt_secret
FIREBASE_CREDENTIALS=path_to_firebase_json
GOOGLE_OAUTH_CLIENT_ID=your_google_oauth_client_id
GOOGLE_OAUTH_CLIENT_SECRET=your_google_oauth_client_secret
GOOGLE_OAUTH_TOKEN_URL=https://oauth2.googleapis.com/token
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:8000/api/connectors/google/oauth/callback
GOOGLE_OAUTH_FRONTEND_REDIRECT_URL=http://localhost:3010/customize
GOOGLE_CONNECTOR_TOKENS_TABLE=connector_google_oauth_tokens
CONNECTOR_DEVICE_TOKENS_TABLE=connector_device_push_tokens
CONNECTOR_RUNTIME_STATE_TABLE=connector_runtime_state
GOOGLE_CALENDAR_ID=primary
GOOGLE_CALENDAR_TIMEZONE=Asia/Kolkata
CORS_ORIGINS=["http://localhost:3010"]
```

Memory data is persisted locally in `backend/data/chroma` by default. Chroma downloads its embedding model on first use and then embeds and searches locally. Mem0 Cloud sync and search are optional and require `MEM0_API_KEY`; without it, vector search remains local.

Important:
- `SUPABASE_KEY` must be a `service_role` key for backend connector token storage.
- Using the anon key will fail when storing encrypted refresh tokens.

### Connector Token Table

Run this SQL in Supabase SQL editor before enabling per-user Google OAuth storage:

```sql
-- file: backend/db/google_connector_tokens.sql
create table if not exists public.connector_google_oauth_tokens (
   user_id text not null,
   provider text not null default 'google',
   account_email text not null,
   scopes text[] not null default '{}',
   refresh_token_encrypted text not null,
   revoked_at timestamptz,
   created_at timestamptz not null default now(),
   updated_at timestamptz not null default now(),
   primary key (user_id, provider)
);
```

### Connector Device Token Table

Run this SQL in Supabase SQL editor before enabling realtime Firebase push delivery:

```sql
-- file: backend/db/connector_device_tokens.sql
create table if not exists public.connector_device_push_tokens (
   user_id text not null,
   device_token text not null,
   device_platform text not null default 'web',
   timezone text,
   user_agent text,
   device_label text,
   revoked_at timestamptz,
   created_at timestamptz not null default now(),
   updated_at timestamptz not null default now(),
   primary key (user_id, device_token)
);
```

### Connector Runtime State Table

Run this SQL in Supabase SQL editor before enabling server-originated connector dispatch:

```sql
-- file: backend/db/connector_runtime_state.sql
create table if not exists public.connector_runtime_state (
   user_id text primary key,
   messages_enabled boolean not null default false,
   notifications_enabled boolean not null default false,
   gmail_enabled boolean not null default false,
   google_calendar_enabled boolean not null default false,
   created_at timestamptz not null default now(),
   updated_at timestamptz not null default now()
);
```

### Frontend (.env.local)
```env
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
NEXT_PUBLIC_FIREBASE_API_KEY=your_firebase_web_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_firebase_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=your_firebase_app_id
NEXT_PUBLIC_FIREBASE_VAPID_KEY=your_firebase_web_push_vapid_key
```

## 📚 Key Components

### Frontend Components
- **Navbar** - Fixed header with navigation
- **Sidebar** - Dashboard navigation menu
- **ChatWindow** - Main chat interface
- **MemoryCard** - Simple memory item display
- **ReminderForm** - Create/edit reminders
- **Analytics** - Usage statistics and charts
- **ThemeToggle** - Dark/light mode switcher

### Backend Services
- **GeminiService** - Handles Gemini AI API calls
- **LangChainService** - Retrieves semantically relevant memories through the per-user Chroma index
- **ChromaService** - Persists, updates, lists, and semantically searches local memory records
- **Mem0Service** - Optionally mirrors and searches memories in Mem0 Cloud when configured
- **SchedulerService** - Handles reminder scheduling
- **GmailService** - Sends Gmail test/delivery messages via OAuth refresh token
- **GoogleCalendarService** - Creates Calendar events via OAuth refresh token

## 🔒 Security Best Practices

- Never commit `.env` files (already in .gitignore)
- Use environment-specific configurations
- Validate all API inputs with Pydantic
- Implement rate limiting in production
- Use CORS whitelist for frontend URLs
- Rotate API keys regularly
- Enable HTTPS in production
- Use secure cookies with HttpOnly flag

## 🚨 Troubleshooting

### Backend won't start
```bash
# Check Python version (need 3.9+)
python3 --version

# Verify virtual environment is activated
which python  # Should show path in .venv

# Try reinstalling dependencies
pip install --force-reinstall -r requirements.txt
```

### Frontend build fails
```bash
# Clear Next.js cache
rm -rf frontend/.next

# Reinstall node modules
cd frontend && rm -rf node_modules && npm install
```

### Port already in use
```bash
# Change port for backend
uvicorn app.main:app --port 8001

# Run the frontend on a different port
npx next dev -p 3001
```

## 📖 Documentation

- [Next.js Documentation](https://nextjs.org/docs)
- [FastAPI Documentation](https://fastapi.tiangolo.com)
- [Tailwind CSS](https://tailwindcss.com/docs)
- [TypeScript Handbook](https://www.typescriptlang.org/docs)

## 🤝 Contributing

1. Create a feature branch: `git checkout -b feature/amazing-feature`
2. Commit changes: `git commit -m 'Add amazing feature'`
3. Push to branch: `git push origin feature/amazing-feature`
4. Open a Pull Request

## 🙋 Support

For issues, questions, or suggestions:
- Open an issue on GitHub
- Check existing documentation
- Review API documentation at `/docs` endpoint

---

**Built with ❤️ for Manas AI**
