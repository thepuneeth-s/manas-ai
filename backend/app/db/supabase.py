from __future__ import annotations

from typing import Any, Optional

import httpx
from supabase import Client, create_client

from app.core.config import settings


def get_supabase_client() -> Optional[Client]:
    if not settings.supabase_url or not settings.supabase_key:
        return None
    return create_client(settings.supabase_url, settings.supabase_key)


def get_supabase_user_from_token(access_token: str) -> dict[str, Any]:
    token = access_token.strip()
    if not token:
        raise ValueError('Supabase access token is required.')

    supabase_url = settings.supabase_url.strip().strip("'").strip('"')
    supabase_key = settings.supabase_key.strip().strip("'").strip('"')
    if not supabase_url or not supabase_key:
        raise RuntimeError('Supabase auth verification is not configured on server.')

    user_url = f"{supabase_url.rstrip('/')}/auth/v1/user"
    response = httpx.get(
        user_url,
        headers={
            'Authorization': f'Bearer {token}',
            'apikey': supabase_key,
        },
        timeout=10.0,
    )
    response.raise_for_status()

    payload = response.json()
    if not isinstance(payload, dict) or not payload.get('id'):
        raise RuntimeError('Invalid user payload returned by Supabase auth endpoint.')

    return payload
