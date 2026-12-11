from __future__ import annotations

from datetime import datetime, timezone
import base64
import json
from typing import Any, Optional

from app.core.config import settings
from app.db.supabase import get_supabase_client


GOOGLE_PROVIDER = 'google'


def _normalize_str(value: Any) -> str:
    return str(value or '').strip()


def _table_name() -> str:
    return settings.google_connector_tokens_table.strip() or 'connector_google_oauth_tokens'


def _decode_jwt_payload(token: str) -> dict[str, Any]:
    compact = token.strip()
    if compact.count('.') != 2:
        return {}

    payload_segment = compact.split('.')[1]
    padding = '=' * ((4 - len(payload_segment) % 4) % 4)
    try:
        decoded = base64.urlsafe_b64decode((payload_segment + padding).encode('utf-8')).decode('utf-8')
        parsed = json.loads(decoded)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def _is_service_role_key(key: str) -> bool:
    payload = _decode_jwt_payload(key)
    return str(payload.get('role') or '').strip().lower() == 'service_role'


def _ensure_service_role_key() -> None:
    supabase_key = settings.supabase_key.strip()
    if not supabase_key:
        raise RuntimeError('SUPABASE_KEY is missing. Use service_role key for connector token storage.')

    if not _is_service_role_key(supabase_key):
        raise RuntimeError('SUPABASE_KEY must be a Supabase service_role key for connector token storage.')


def _extract_single_record(response_data: Any) -> Optional[dict[str, Any]]:
    if isinstance(response_data, dict):
        return response_data

    if isinstance(response_data, list) and response_data:
        first = response_data[0]
        if isinstance(first, dict):
            return first

    return None


def _table_missing_message(table_name: str) -> str:
    return (
        f"Google connector tokens table '{table_name}' is missing. "
        'Create it before enabling per-user OAuth flow.'
    )


def load_google_connector_token(user_id: str) -> Optional[dict[str, Any]]:
    _ensure_service_role_key()
    client = get_supabase_client()
    if client is None:
        raise RuntimeError('Supabase client is not configured on server.')

    table_name = _table_name()

    try:
        response = (
            client.table(table_name)
            .select('user_id, provider, account_email, scopes, refresh_token_encrypted, revoked_at, updated_at')
            .eq('user_id', user_id)
            .eq('provider', GOOGLE_PROVIDER)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        message = str(exc).lower()
        if 'does not exist' in message or 'relation' in message:
            raise RuntimeError(_table_missing_message(table_name)) from exc
        raise RuntimeError(f'Unable to read Google connector token from database: {exc}') from exc

    record = _extract_single_record(getattr(response, 'data', None))
    if not record:
        return None

    if record.get('revoked_at'):
        return None

    return record


def upsert_google_connector_token(
    *,
    user_id: str,
    account_email: str,
    scopes: list[str],
    refresh_token_encrypted: str,
) -> None:
    _ensure_service_role_key()
    client = get_supabase_client()
    if client is None:
        raise RuntimeError('Supabase client is not configured on server.')

    table_name = _table_name()
    now_iso = datetime.now(timezone.utc).isoformat()

    payload = {
        'user_id': _normalize_str(user_id),
        'provider': GOOGLE_PROVIDER,
        'account_email': _normalize_str(account_email),
        'scopes': scopes,
        'refresh_token_encrypted': _normalize_str(refresh_token_encrypted),
        'revoked_at': None,
        'updated_at': now_iso,
    }

    try:
        client.table(table_name).upsert(payload, on_conflict='user_id,provider').execute()
    except Exception as exc:
        message = str(exc).lower()
        if 'does not exist' in message or 'relation' in message:
            raise RuntimeError(_table_missing_message(table_name)) from exc
        raise RuntimeError(f'Unable to store Google connector token in database: {exc}') from exc


def revoke_google_connector_token(user_id: str) -> None:
    _ensure_service_role_key()
    client = get_supabase_client()
    if client is None:
        raise RuntimeError('Supabase client is not configured on server.')

    table_name = _table_name()
    now_iso = datetime.now(timezone.utc).isoformat()

    try:
        (
            client.table(table_name)
            .update({'revoked_at': now_iso, 'updated_at': now_iso})
            .eq('user_id', user_id)
            .eq('provider', GOOGLE_PROVIDER)
            .execute()
        )
    except Exception as exc:
        message = str(exc).lower()
        if 'does not exist' in message or 'relation' in message:
            raise RuntimeError(_table_missing_message(table_name)) from exc
        raise RuntimeError(f'Unable to revoke Google connector token in database: {exc}') from exc
