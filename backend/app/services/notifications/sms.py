from __future__ import annotations

from twilio.rest import Client

from app.core.config import settings


def _clean_setting(value: str) -> str:
    return value.strip().strip("'").strip('"')


def _require_twilio_settings() -> tuple[str, str, str]:
    account_sid = _clean_setting(settings.twilio_account_sid)
    auth_token = _clean_setting(settings.twilio_auth_token)
    from_number = _clean_setting(settings.twilio_from_number)

    missing = [
        name
        for name, value in {
            'TWILIO_ACCOUNT_SID': account_sid,
            'TWILIO_AUTH_TOKEN': auth_token,
            'TWILIO_FROM_NUMBER': from_number,
        }.items()
        if not value
    ]

    if missing:
        raise RuntimeError(f"Missing Twilio configuration: {', '.join(missing)}")

    return account_sid, auth_token, from_number


def send_sms_to_phone_number(*, phone_number: str, body: str) -> str:
    clean_body = ' '.join((body or '').strip().split())
    if not clean_body:
        raise ValueError('SMS body is required.')

    account_sid, auth_token, from_number = _require_twilio_settings()
    client = Client(account_sid, auth_token)

    message = client.messages.create(
        to=phone_number,
        from_=from_number,
        body=clean_body,
    )

    return str(getattr(message, 'sid', '') or '')
