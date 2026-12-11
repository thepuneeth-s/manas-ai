from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.core.config import settings
from app.db.supabase import get_supabase_client


def _normalize_str(value: Any) -> str:
    return str(value or '').strip()


def _table_name() -> str:
    return settings.connector_sms_numbers_table.strip() or 'connector_sms_numbers'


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
        f"Connector SMS numbers table '{table_name}' is missing. "
        'Create it before enabling SMS delivery.'
    )


def get_active_user_phone_number(user_id: str) -> str | None:
    client = get_supabase_client()
    if client is None:
        raise RuntimeError('Supabase client is not configured on server.')

    table_name = _table_name()

    try:
        response = (
            client.table(table_name)
            .select('phone_number, revoked_at')
            .eq('user_id', _normalize_str(user_id))
            .is_('revoked_at', 'null')
            .limit(1)
            .execute()
        )
    except Exception as exc:
        message = str(exc).lower()
        if 'does not exist' in message or 'relation' in message:
            raise RuntimeError(_table_missing_message(table_name)) from exc
        raise RuntimeError(f'Unable to read SMS connector phone number from database: {exc}') from exc

    record = _extract_single_record(getattr(response, 'data', None))
    if not record:
        return None

    phone_number = _normalize_str(record.get('phone_number'))
    return phone_number or None


def upsert_user_phone_number(*, user_id: str, phone_number: str) -> None:
    client = get_supabase_client()
    if client is None:
        raise RuntimeError('Supabase client is not configured on server.')

    table_name = _table_name()
    now_iso = datetime.now(timezone.utc).isoformat()

    payload = {
        'user_id': _normalize_str(user_id),
        'phone_number': _normalize_str(phone_number),
        'revoked_at': None,
        'updated_at': now_iso,
    }

    try:
        client.table(table_name).upsert(payload, on_conflict='user_id').execute()
    except Exception as exc:
        message = str(exc).lower()
        if 'does not exist' in message or 'relation' in message:
            raise RuntimeError(_table_missing_message(table_name)) from exc
        raise RuntimeError(f'Unable to store SMS connector phone number in database: {exc}') from exc


def revoke_user_phone_number(*, user_id: str) -> None:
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
            .execute()
        )
    except Exception as exc:
        message = str(exc).lower()
        if 'does not exist' in message or 'relation' in message:
            raise RuntimeError(_table_missing_message(table_name)) from exc
        raise RuntimeError(f'Unable to revoke SMS connector phone number in database: {exc}') from exc
