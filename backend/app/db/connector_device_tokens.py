from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.core.config import settings
from app.db.supabase import get_supabase_client


def _normalize_str(value: Any) -> str:
    return str(value or '').strip()


def _table_name() -> str:
    return settings.connector_device_tokens_table.strip() or 'connector_device_push_tokens'


def _extract_records(response_data: Any) -> list[dict[str, Any]]:
    if isinstance(response_data, list):
        return [item for item in response_data if isinstance(item, dict)]

    if isinstance(response_data, dict):
        return [response_data]

    return []


def _table_missing_message(table_name: str) -> str:
    return (
        f"Connector device token table '{table_name}' is missing. "
        'Create it before enabling Firebase push delivery.'
    )


def list_active_device_tokens(user_id: str, *, limit: int = 50) -> list[str]:
    client = get_supabase_client()
    if client is None:
        raise RuntimeError('Supabase client is not configured on server.')

    table_name = _table_name()

    try:
        response = (
            client.table(table_name)
            .select('device_token, revoked_at')
            .eq('user_id', _normalize_str(user_id))
            .is_('revoked_at', 'null')
            .limit(max(1, min(limit, 200)))
            .execute()
        )
    except Exception as exc:
        message = str(exc).lower()
        if 'does not exist' in message or 'relation' in message:
            raise RuntimeError(_table_missing_message(table_name)) from exc
        raise RuntimeError(f'Unable to read connector device tokens from database: {exc}') from exc

    tokens: list[str] = []
    for row in _extract_records(getattr(response, 'data', None)):
        token = _normalize_str(row.get('device_token'))
        if token:
            tokens.append(token)

    return list(dict.fromkeys(tokens))


def upsert_device_token(
    *,
    user_id: str,
    device_token: str,
    device_platform: str,
    timezone_name: str,
    user_agent: str,
    device_label: str,
) -> None:
    client = get_supabase_client()
    if client is None:
        raise RuntimeError('Supabase client is not configured on server.')

    table_name = _table_name()
    now_iso = datetime.now(timezone.utc).isoformat()

    payload = {
        'user_id': _normalize_str(user_id),
        'device_token': _normalize_str(device_token),
        'device_platform': _normalize_str(device_platform) or 'web',
        'timezone': _normalize_str(timezone_name),
        'user_agent': _normalize_str(user_agent),
        'device_label': _normalize_str(device_label),
        'revoked_at': None,
        'updated_at': now_iso,
    }

    try:
        client.table(table_name).upsert(payload, on_conflict='user_id,device_token').execute()
    except Exception as exc:
        message = str(exc).lower()
        if 'does not exist' in message or 'relation' in message:
            raise RuntimeError(_table_missing_message(table_name)) from exc
        raise RuntimeError(f'Unable to store connector device token in database: {exc}') from exc


def revoke_device_token(*, user_id: str, device_token: str) -> None:
    client = get_supabase_client()
    if client is None:
        raise RuntimeError('Supabase client is not configured on server.')

    table_name = _table_name()
    now_iso = datetime.now(timezone.utc).isoformat()

    try:
        (
            client.table(table_name)
            .update({'revoked_at': now_iso, 'updated_at': now_iso})
            .eq('user_id', _normalize_str(user_id))
            .eq('device_token', _normalize_str(device_token))
            .execute()
        )
    except Exception as exc:
        message = str(exc).lower()
        if 'does not exist' in message or 'relation' in message:
            raise RuntimeError(_table_missing_message(table_name)) from exc
        raise RuntimeError(f'Unable to revoke connector device token in database: {exc}') from exc
