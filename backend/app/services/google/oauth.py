from __future__ import annotations

from typing import Any

import httpx


def _normalize_secret(value: str) -> str:
    return value.strip().strip("'").strip('"')


def exchange_refresh_token_for_access_token(
    *,
    client_id: str,
    client_secret: str,
    refresh_token: str,
    token_url: str = 'https://oauth2.googleapis.com/token',
    timeout_seconds: float = 20.0,
) -> str:
    normalized_client_id = _normalize_secret(client_id)
    normalized_client_secret = _normalize_secret(client_secret)
    normalized_refresh_token = _normalize_secret(refresh_token)

    if not normalized_client_id or not normalized_client_secret or not normalized_refresh_token:
        raise ValueError('Google OAuth client credentials and refresh token are required.')

    try:
        response = httpx.post(
            token_url,
            data={
                'client_id': normalized_client_id,
                'client_secret': normalized_client_secret,
                'refresh_token': normalized_refresh_token,
                'grant_type': 'refresh_token',
            },
            timeout=timeout_seconds,
        )
    except httpx.HTTPError as exc:
        raise RuntimeError('Unable to connect to Google OAuth token endpoint.') from exc

    payload: dict[str, Any] = response.json() if response.content else {}
    access_token = str(payload.get('access_token') or '').strip()

    if response.status_code == 200 and access_token:
        return access_token

    error_code = str(payload.get('error') or '').strip().lower()
    error_description = str(payload.get('error_description') or '').strip()

    if error_code == 'invalid_grant':
        raise ValueError('Google refresh token is invalid, expired, or revoked.')

    if error_code == 'unauthorized_client':
        raise ValueError('Google OAuth client is not authorized for this refresh token.')

    if error_description:
        raise RuntimeError(f'Google token exchange failed: {error_description}')

    raise RuntimeError('Google token exchange failed.')


def exchange_authorization_code_for_tokens(
    *,
    client_id: str,
    client_secret: str,
    code: str,
    redirect_uri: str,
    token_url: str = 'https://oauth2.googleapis.com/token',
    timeout_seconds: float = 20.0,
) -> dict[str, Any]:
    normalized_client_id = _normalize_secret(client_id)
    normalized_client_secret = _normalize_secret(client_secret)
    normalized_code = _normalize_secret(code)
    normalized_redirect_uri = _normalize_secret(redirect_uri)

    if not normalized_client_id or not normalized_client_secret or not normalized_code or not normalized_redirect_uri:
        raise ValueError('Google OAuth code exchange requires client_id, client_secret, code, and redirect_uri.')

    try:
        response = httpx.post(
            token_url,
            data={
                'client_id': normalized_client_id,
                'client_secret': normalized_client_secret,
                'code': normalized_code,
                'redirect_uri': normalized_redirect_uri,
                'grant_type': 'authorization_code',
            },
            timeout=timeout_seconds,
        )
    except httpx.HTTPError as exc:
        raise RuntimeError('Unable to connect to Google OAuth token endpoint.') from exc

    payload: dict[str, Any] = response.json() if response.content else {}
    if response.status_code == 200 and payload.get('access_token'):
        return payload

    error_code = str(payload.get('error') or '').strip().lower()
    error_description = str(payload.get('error_description') or '').strip()

    if error_code == 'invalid_grant':
        raise ValueError('Google OAuth authorization code is invalid or expired.')

    if error_description:
        raise RuntimeError(f'Google OAuth code exchange failed: {error_description}')

    raise RuntimeError('Google OAuth code exchange failed.')


def fetch_google_user_email(*, access_token: str, timeout_seconds: float = 20.0) -> str:
    token = _normalize_secret(access_token)
    if not token:
        raise ValueError('Access token is required to fetch Google user profile.')

    try:
        response = httpx.get(
            'https://openidconnect.googleapis.com/v1/userinfo',
            headers={'Authorization': f'Bearer {token}'},
            timeout=timeout_seconds,
        )
    except httpx.HTTPError as exc:
        raise RuntimeError('Unable to connect to Google userinfo endpoint.') from exc

    payload: dict[str, Any] = response.json() if response.content else {}
    if response.status_code != 200:
        message = str(payload.get('error_description') or payload.get('error') or '').strip()
        raise RuntimeError(message or 'Unable to fetch Google user profile.')

    email = str(payload.get('email') or '').strip()
    if not email:
        raise RuntimeError('Google user profile does not include email.')

    return email
