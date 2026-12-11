from __future__ import annotations

from email.message import EmailMessage
from base64 import urlsafe_b64encode
from typing import Any

import httpx

from .oauth import exchange_refresh_token_for_access_token


class GmailService:
    def __init__(
        self,
        *,
        client_id: str,
        client_secret: str,
        refresh_token: str,
        account_email: str,
        token_url: str = 'https://oauth2.googleapis.com/token',
        timeout_seconds: float = 20.0,
    ) -> None:
        self.client_id = client_id
        self.client_secret = client_secret
        self.refresh_token = refresh_token
        self.account_email = account_email
        self.token_url = token_url
        self.timeout_seconds = timeout_seconds

    def _build_access_token(self) -> str:
        return exchange_refresh_token_for_access_token(
            client_id=self.client_id,
            client_secret=self.client_secret,
            refresh_token=self.refresh_token,
            token_url=self.token_url,
            timeout_seconds=self.timeout_seconds,
        )

    def send_email(
        self,
        *,
        to_email: str,
        subject: str,
        body: str,
        html_body: str = '',
    ) -> dict[str, str]:
        access_token = self._build_access_token()

        message = EmailMessage()
        message['To'] = to_email.strip()
        message['From'] = self.account_email.strip()
        message['Subject'] = subject.strip()
        text_body = body.strip() or 'This is a Gmail connector test from Manas AI.'
        message.set_content(text_body)

        if html_body.strip():
            message.add_alternative(html_body.strip(), subtype='html')

        raw_payload = urlsafe_b64encode(message.as_bytes()).decode('utf-8')

        try:
            response = httpx.post(
                'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
                headers={
                    'Authorization': f'Bearer {access_token}',
                    'Content-Type': 'application/json',
                },
                json={'raw': raw_payload},
                timeout=self.timeout_seconds,
            )
        except httpx.HTTPError as exc:
            raise RuntimeError('Unable to connect to Gmail API.') from exc

        payload: dict[str, Any] = response.json() if response.content else {}

        if response.status_code not in {200, 201}:
            error_message = str(payload.get('error', {}).get('message') or '').strip()
            if error_message:
                raise RuntimeError(f'Gmail send failed: {error_message}')
            raise RuntimeError('Gmail send failed.')

        message_id = str(payload.get('id') or '').strip()
        thread_id = str(payload.get('threadId') or '').strip()

        return {
            'id': message_id,
            'threadId': thread_id,
        }

    def send_test_email(
        self,
        *,
        to_email: str,
        subject: str,
        body: str,
        html_body: str = '',
    ) -> dict[str, str]:
        return self.send_email(to_email=to_email, subject=subject, body=body, html_body=html_body)
