from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import analytics, auth, chat, connectors, memory, ollama, reminders
from app.core.config import settings

app = FastAPI(title='Manas AI API', version='0.1.0')

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)

app.include_router(auth.router, prefix='/api/auth', tags=['auth'])
app.include_router(chat.router, prefix='/api/chat', tags=['chat'])
app.include_router(ollama.router, prefix='/api/ollama', tags=['ollama'])
app.include_router(memory.router, prefix='/api/memory', tags=['memory'])
app.include_router(reminders.router, prefix='/api/reminders', tags=['reminders'])
app.include_router(analytics.router, prefix='/api/analytics', tags=['analytics'])
app.include_router(connectors.router, prefix='/api/connectors', tags=['connectors'])


@app.on_event('startup')
def on_startup() -> None:
    reminders.start_reminder_scheduler()


@app.on_event('shutdown')
def on_shutdown() -> None:
    reminders.stop_reminder_scheduler()


@app.get('/health')
def health_check() -> dict[str, str]:
    return {'status': 'ok', 'service': 'manas-ai'}
