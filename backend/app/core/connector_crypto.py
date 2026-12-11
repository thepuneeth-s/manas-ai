from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken


def _build_fernet(secret_key: str) -> Fernet:
    normalized = secret_key.strip()
    if not normalized:
        raise ValueError('SECRET_KEY is required to encrypt connector refresh tokens.')

    digest = hashlib.sha256(normalized.encode('utf-8')).digest()
    fernet_key = base64.urlsafe_b64encode(digest)
    return Fernet(fernet_key)


def encrypt_connector_secret(secret_key: str, plain_text: str) -> str:
    if not plain_text.strip():
        raise ValueError('Connector secret cannot be empty.')

    fernet = _build_fernet(secret_key)
    token = fernet.encrypt(plain_text.encode('utf-8')).decode('utf-8')
    return f'v1:{token}'


def decrypt_connector_secret(secret_key: str, encrypted_text: str) -> str:
    value = encrypted_text.strip()
    if not value:
        return ''

    payload = value[3:] if value.startswith('v1:') else value
    fernet = _build_fernet(secret_key)

    try:
        return fernet.decrypt(payload.encode('utf-8')).decode('utf-8')
    except InvalidToken as exc:
        raise ValueError('Unable to decrypt connector refresh token. Check SECRET_KEY consistency.') from exc
