from __future__ import annotations

import json
from pathlib import Path
from threading import Lock
from typing import Optional

import firebase_admin
from firebase_admin import credentials, messaging

from app.core.config import settings


_firebase_app_lock = Lock()


def _load_firebase_credentials_source() -> credentials.Base:
    source = settings.firebase_credentials.strip()
    if not source:
        raise RuntimeError('FIREBASE_CREDENTIALS is not configured on backend.')

    source_path = Path(source)
    if source_path.exists() and source_path.is_file():
        return credentials.Certificate(str(source_path))

    try:
        payload = json.loads(source)
    except json.JSONDecodeError as exc:
        raise RuntimeError(
            'FIREBASE_CREDENTIALS must be either a valid JSON string or a path to a service-account JSON file.'
        ) from exc

    if not isinstance(payload, dict):
        raise RuntimeError('FIREBASE_CREDENTIALS JSON must decode to an object.')

    return credentials.Certificate(payload)


def _get_firebase_app() -> firebase_admin.App:
    with _firebase_app_lock:
        try:
            return firebase_admin.get_app()
        except ValueError:
            cred = _load_firebase_credentials_source()
            return firebase_admin.initialize_app(cred)


def send_push_to_device_tokens(
    *,
    device_tokens: list[str],
    title: str,
    body: str,
    data: Optional[dict[str, str]] = None,
) -> dict[str, object]:
    filtered_tokens = list(dict.fromkeys(token.strip() for token in device_tokens if token and token.strip()))
    if not filtered_tokens:
        return {
            'sent_count': 0,
            'failed_count': 0,
            'invalid_tokens': [],
        }

    _get_firebase_app()

    safe_data = {str(key): str(value) for key, value in (data or {}).items()}

    multicast_message = messaging.MulticastMessage(
        tokens=filtered_tokens,
        notification=messaging.Notification(title=title.strip(), body=body.strip()),
        data=safe_data,
        android=messaging.AndroidConfig(priority='high'),
        apns=messaging.APNSConfig(
            headers={'apns-priority': '10'},
            payload=messaging.APNSPayload(aps=messaging.Aps(sound='default')),
        ),
        webpush=messaging.WebpushConfig(
            headers={'Urgency': 'high'},
            notification=messaging.WebpushNotification(
                title=title.strip(),
                body=body.strip(),
                icon='/brand/manas-ai-logo.png',
            ),
            fcm_options=messaging.WebpushFCMOptions(link=safe_data.get('link', '/home')),
        ),
    )

    batch_response = messaging.send_each_for_multicast(multicast_message)

    invalid_tokens: list[str] = []
    for index, response in enumerate(batch_response.responses):
        if response.success:
            continue

        error_message = str(response.exception or '').lower()
        if 'registration-token-not-registered' in error_message or 'invalid-argument' in error_message:
            invalid_tokens.append(filtered_tokens[index])

    return {
        'sent_count': int(batch_response.success_count),
        'failed_count': int(batch_response.failure_count),
        'invalid_tokens': invalid_tokens,
    }
