from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', env_file_encoding='utf-8', extra='ignore')

    gemini_api_key: str = ''
    manas_gemini_api_key: str = ''
    ollama_cloud_api_key: str = ''
    ollama_cloud_chat_url: str = 'https://ollama.com/api/chat'
    ollama_local_chat_url: str = 'http://localhost:11434/api/chat'
    llm_request_timeout_seconds: float = 60.0
    supabase_url: str = ''
    supabase_key: str = ''
    allow_guest_chat: bool = False
    mem0_api_key: str = ''
    chroma_persist_directory: str = str(Path(__file__).resolve().parents[2] / 'data' / 'chroma')
    chroma_collection_name: str = 'manas_memories'
    chroma_max_distance: float = 0.75
    secret_key: str = 'change-me'
    firebase_credentials: str = ''
    google_oauth_client_id: str = ''
    google_oauth_client_secret: str = ''
    google_oauth_token_url: str = 'https://oauth2.googleapis.com/token'
    google_oauth_redirect_uri: str = 'http://localhost:8000/api/connectors/google/oauth/callback'
    google_oauth_frontend_redirect_url: str = 'http://localhost:3010/customize'
    google_connector_tokens_table: str = 'connector_google_oauth_tokens'
    connector_device_tokens_table: str = 'connector_device_push_tokens'
    connector_sms_numbers_table: str = 'connector_sms_numbers'
    connector_runtime_state_table: str = 'connector_runtime_state'
    google_calendar_id: str = 'primary'
    google_calendar_timezone: str = 'Asia/Kolkata'
    twilio_account_sid: str = ''
    twilio_auth_token: str = ''
    twilio_from_number: str = ''
    cors_origins: list[str] = Field(default_factory=lambda: ['http://localhost:3010'])


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
