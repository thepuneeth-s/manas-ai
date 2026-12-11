from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.core.config import settings
from app.db.supabase import get_supabase_client


DEFAULT_CONNECTOR_STATE = {
    'messages': False,
    'notifications': False,
    'gmail': False,
    'google-calendar': False,
}


def _normalize_str(value: Any) -> str:
    return str(value or '').strip()


def _normalize_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value

    if isinstance(value, (int, float)):
        return bool(value)

    return str(value or '').strip().lower() in {'1', 'true', 'yes', 'on'}


def _table_name() -> str:
    return settings.connector_runtime_state_table.strip() or 'connector_runtime_state'


def _extract_single_record(response_data: Any) -> dict[str, Any] | None:
    if isinstance(response_data, dict):
        return response_data

    if isinstance(response_data, list) and response_data:
        first = response_data[0]
        if isinstance(first, dict):
            return first

    return None


def _table_missing_message(table_name: str) -> str:
    return (
        f"Connector runtime state table '{table_name}' is missing. "
        'Create it before syncing server-side connector toggles.'
    )


def load_connector_runtime_state(user_id: str) -> dict[str, bool]:
    client = get_supabase_client()
    if client is None:
        raise RuntimeError('Supabase client is not configured on server.')

    table_name = _table_name()

    try:
        response = (
            client.table(table_name)
            .select('messages_enabled, notifications_enabled, gmail_enabled, google_calendar_enabled')
            .eq('user_id', _normalize_str(user_id))
            .limit(1)
            .execute()
        )
    except Exception as exc:
        message = str(exc).lower()
        if 'does not exist' in message or 'relation' in message:
            raise RuntimeError(_table_missing_message(table_name)) from exc
        raise RuntimeError(f'Unable to read connector runtime state from database: {exc}') from exc

    record = _extract_single_record(getattr(response, 'data', None))
    if not record:
        return dict(DEFAULT_CONNECTOR_STATE)

    return {
        'messages': _normalize_bool(record.get('messages_enabled')),
        'notifications': _normalize_bool(record.get('notifications_enabled')),
        'gmail': _normalize_bool(record.get('gmail_enabled')),
        'google-calendar': _normalize_bool(record.get('google_calendar_enabled')),
    }


def upsert_connector_runtime_state(
    *,
    user_id: str,
    messages_enabled: bool,
    notifications_enabled: bool,
    gmail_enabled: bool,
    google_calendar_enabled: bool,
) -> None:
    client = get_supabase_client()
    if client is None:
        raise RuntimeError('Supabase client is not configured on server.')

    table_name = _table_name()
    now_iso = datetime.now(timezone.utc).isoformat()

    payload = {
        'user_id': _normalize_str(user_id),
        'messages_enabled': bool(messages_enabled),
        'notifications_enabled': bool(notifications_enabled),
        'gmail_enabled': bool(gmail_enabled),
        'google_calendar_enabled': bool(google_calendar_enabled),
        'updated_at': now_iso,
    }

    try:
        client.table(table_name).upsert(payload, on_conflict='user_id').execute()
    except Exception as exc:
        message = str(exc).lower()
        if 'does not exist' in message or 'relation' in message:
            raise RuntimeError(_table_missing_message(table_name)) from exc
        raise RuntimeError(f'Unable to store connector runtime state in database: {exc}') from exc